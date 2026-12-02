import { json, newToken, sessionCookies, tokenFrom, tokenHash } from './auth.js';

const PREFIX = '/api/auth/github';
const CHALLENGE_COOKIE = '__Host-module_github_oauth';
const CHALLENGE_AGE = 600;
const USER_AGENT = 'Module-SAT-Workbench';
const FAILURE_REASONS = new Set([
  'state', 'expired', 'incomplete', 'retry', 'verify-email', 'provider', 'configuration', 'disabled',
]);

export function githubOAuthConfigured(env) {
  return Boolean(env.GITHUB_OAUTH_CLIENT_ID?.trim() && env.GITHUB_OAUTH_CLIENT_SECRET?.trim());
}

function challengeCookie(state, age) {
  return `${CHALLENGE_COOKIE}=${state}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
}

function backToApp(status, cookies = [], reason = null) {
  const destination = new URL('/', 'https://workbench.invalid');
  destination.searchParams.set('auth', status);
  if (status === 'github_failed' && FAILURE_REASONS.has(reason)) destination.searchParams.set('reason', reason);
  const headers = new Headers({
    Location: `${destination.pathname}${destination.search}`,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
}

function failed(reason, cookies = []) {
  return backToApp('github_failed', cookies, reason);
}

async function startOAuth(db, clientId, redirectUri) {
  const state = newToken();
  const verifier = newToken();
  const now = Date.now();
  const [stateHash, challenge] = await Promise.all([tokenHash(state), tokenHash(verifier)]);
  await db.batch([
    db.prepare('DELETE FROM oauth_challenges WHERE expires_at <= ?').bind(now),
    db.prepare('INSERT INTO oauth_challenges (state_hash, verifier, expires_at) VALUES (?, ?, ?)')
      .bind(stateHash, verifier, now + CHALLENGE_AGE * 1000),
  ]);
  const authorization = new URL('https://github.com/login/oauth/authorize');
  authorization.search = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, scope: '', state, code_challenge: challenge, code_challenge_method: 'S256',
  });
  return json({ authorizationUrl: authorization.href }, 200, [challengeCookie(state, CHALLENGE_AGE)]);
}

async function providerJson(response) {
  try {
    const value = await response.json();
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function tokenErrorReason(error) {
  // Treat provider error values as untrusted input; expose only these fixed categories.
  switch (typeof error === 'string' ? error : '') {
    case 'incorrect_client_credentials':
    case 'redirect_uri_mismatch':
      return 'configuration';
    case 'bad_verification_code':
    case 'invalid_grant':
    case 'incorrect_code':
      return 'retry';
    case 'unverified_user_email':
      return 'verify-email';
    default:
      return null;
  }
}

async function githubUser(env, code, redirectUri, verifier) {
  let tokenResponse;
  try {
    tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': USER_AGENT,
      },
      body: new URLSearchParams({
        client_id: env.GITHUB_OAUTH_CLIENT_ID.trim(),
        client_secret: env.GITHUB_OAUTH_CLIENT_SECRET.trim(),
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
      }),
      // Reject redirect responses below without forwarding OAuth credentials.
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { reason: 'provider' };
  }

  const token = await providerJson(tokenResponse);
  if (token?.error) return { reason: tokenErrorReason(token.error) ?? 'provider' };
  if (!tokenResponse.ok) return { reason: 'provider' };
  if (typeof token?.access_token !== 'string' || !token.access_token) return { reason: 'provider' };

  let profileResponse;
  try {
    profileResponse = await fetch('https://api.github.com/user', {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token.access_token}`,
        'User-Agent': USER_AGENT,
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { reason: 'provider' };
  }

  if (!profileResponse.ok) return { reason: 'provider' };
  const profile = await providerJson(profileResponse);
  if (!Number.isSafeInteger(profile?.id) || profile.id < 1 || typeof profile.login !== 'string' || !profile.login) {
    return { reason: 'provider' };
  }
  const name = typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim() : profile.login;
  return { user: { id: `github:${profile.id}`, name: name.slice(0, 60) } };
}

async function finishOAuth(request, env, url, redirectUri) {
  const state = tokenFrom(request, CHALLENGE_COOKIE);
  if (!state || url.searchParams.get('state') !== state) return failed('state');

  const cleared = challengeCookie('', 0);
  const challenge = await env.DB.prepare(`DELETE FROM oauth_challenges WHERE state_hash = ? AND expires_at > ?
    RETURNING verifier`).bind(await tokenHash(state), Date.now()).first();
  if (!challenge) return failed('expired', [cleared]);

  const code = url.searchParams.get('code');
  const callbackError = url.searchParams.get('error');
  if (callbackError === 'access_denied') return backToApp('github_cancelled', [cleared]);
  if (callbackError) return failed(tokenErrorReason(callbackError) ?? 'incomplete', [cleared]);
  if (!code || code.length > 512) return failed('incomplete', [cleared]);

  const result = await githubUser(env, code, redirectUri, challenge.verifier);
  if (!result.user) return failed(result.reason, [cleared]);

  const cookies = await sessionCookies(env.DB, result.user, [env.DB.prepare(`INSERT INTO users (id, display_name, created_at)
    VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET display_name = excluded.display_name`)
    .bind(result.user.id, result.user.name, Date.now())]);
  return backToApp('github', [cleared, ...cookies]);
}

export async function handleGitHubOAuth(request, env, url, origin) {
  const start = url.pathname === `${PREFIX}/start`;
  const callback = url.pathname === `${PREFIX}/callback`;
  if (!start && !callback) return json({ error: 'Unknown account endpoint.' }, 404);
  if (request.method !== (start ? 'POST' : 'GET')) return json({ error: 'Method not allowed.' }, 405);
  if (!githubOAuthConfigured(env)) {
    if (callback) return failed('disabled', [challengeCookie('', 0)]);
    return json({ error: 'GitHub sign-in is unavailable.', reason: 'disabled' }, 503);
  }
  const limit = await env.AUTH_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' });
  if (!limit.success) return json({ error: 'Too many sign-in requests. Try again in a minute.' }, 429);
  const redirectUri = `${origin}${PREFIX}/callback`;
  if (start) return startOAuth(env.DB, env.GITHUB_OAUTH_CLIENT_ID.trim(), redirectUri);
  return finishOAuth(request, env, url, redirectUri);
}
