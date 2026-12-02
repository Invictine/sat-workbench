import { json, sessionCookies } from './auth.js';

const LOOKUP_URL = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup';
const MAX_BODY_BYTES = 16 * 1024;
const MAX_ID_TOKEN_LENGTH = 12 * 1024;
const GOOGLE_PROVIDER = 'google.com';
const PUBLIC_CONFIG_FIELDS = [
  'apiKey', 'authDomain', 'projectId', 'appId', 'messagingSenderId', 'storageBucket', 'measurementId', 'databaseURL',
];

function boundedString(value, max = 512) {
  return typeof value === 'string' && value.length <= max ? value.trim() || null : null;
}

export function firebaseGoogleConfig(env) {
  if (typeof env?.FIREBASE_GOOGLE_CONFIG !== 'string' || !env.FIREBASE_GOOGLE_CONFIG.trim()) return null;
  let parsed;
  try {
    parsed = JSON.parse(env.FIREBASE_GOOGLE_CONFIG);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const apiKey = boundedString(parsed.apiKey, 256);
  const projectId = boundedString(parsed.projectId, 128);
  const appId = boundedString(parsed.appId, 256);
  if (!apiKey || !projectId || !appId || !/^[a-z0-9][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) return null;

  const config = {};
  for (const field of PUBLIC_CONFIG_FIELDS) {
    const value = boundedString(parsed[field], 512);
    if (value) config[field] = value;
  }
  return config;
}

async function readJsonBody(request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json' || !request.body) return null;
  const declaredLength = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) return null;

  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(new TextDecoder().decode(concatBytes(chunks, length)));
      length += value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function concatBytes(chunks, length) {
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function decodeVerifiedClaims(idToken) {
  const parts = idToken.split('.');
  if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) return null;
  try {
    const encoded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

async function lookupGoogleUser(idToken, config) {
  const url = new URL(LOOKUP_URL);
  url.searchParams.set('key', config.apiKey);
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { status: 503, user: null };
  }
  if (!response.ok) return { status: response.status >= 500 || response.status === 429 || response.status < 400 ? 503 : 401, user: null };

  let result;
  try {
    result = await response.json();
  } catch {
    return { status: 401, user: null };
  }
  const account = Array.isArray(result?.users) && result.users.length === 1 ? result.users[0] : null;
  if (!account || account.disabled === true || typeof account.localId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(account.localId) ||
      account.emailVerified !== true || !Array.isArray(account.providerUserInfo) ||
      !account.providerUserInfo.some(provider => provider?.providerId === GOOGLE_PROVIDER)) {
    return { status: 401, user: null };
  }

  // accounts:lookup has validated the ID token with Firebase. Claims are only
  // decoded now for project and provider cross-checks; they are never trusted
  // as the proof of identity by themselves.
  const claims = decodeVerifiedClaims(idToken);
  if (!claims || claims.aud !== config.projectId || claims.iss !== `https://securetoken.google.com/${config.projectId}` ||
      claims.sub !== account.localId || claims.firebase?.sign_in_provider !== GOOGLE_PROVIDER) {
    return { status: 401, user: null };
  }

  const provider = account.providerUserInfo.find(value => value?.providerId === GOOGLE_PROVIDER);
  const name = boundedString(provider?.displayName, 256) ?? boundedString(account.displayName, 256) ??
    boundedString(account.email, 256) ?? 'Google user';
  return { status: 200, user: { id: `google:${config.projectId}:${account.localId}`, name: name.slice(0, 60) } };
}

async function finishGoogleSession(request, env, config) {
  const body = await readJsonBody(request);
  const idToken = typeof body?.idToken === 'string' ? body.idToken : '';
  if (!idToken || idToken.length > MAX_ID_TOKEN_LENGTH) return json({ error: 'A valid Google sign-in token is required.' }, 400);

  const verified = await lookupGoogleUser(idToken, config);
  if (!verified.user) {
    return json({ error: verified.status === 503 ? 'Google sign-in is temporarily unavailable.' : 'Google sign-in could not be verified.' }, verified.status);
  }

  const user = verified.user;
  const cookies = await sessionCookies(env.DB, user, [env.DB.prepare(`INSERT INTO users (id, display_name, created_at)
    VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET display_name = excluded.display_name`)
    .bind(user.id, user.name, Date.now())]);
  return json({ user }, 200, cookies);
}

export async function handleGoogleOAuth(request, env) {
  if (new URL(request.url).pathname !== '/api/auth/google/session') return json({ error: 'Unknown account endpoint.' }, 404);
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const config = firebaseGoogleConfig(env);
  if (!config) return json({ error: 'Google sign-in is unavailable.' }, 503);

  const limit = await env.AUTH_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' });
  if (!limit.success) return json({ error: 'Too many sign-in requests. Try again in a minute.' }, 429);
  return finishGoogleSession(request, env, config);
}
