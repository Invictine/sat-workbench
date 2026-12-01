import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker from '../worker/index.js';

const origin = 'https://workbench.example';
const stateCookieName = '__Host-module_github_oauth';
const sessionCookieName = '__Host-module_session';
const sha256 = value => createHash('sha256').update(value).digest('base64url');

function fixture() {
  const challenges = new Map();
  const persisted = { users: [], sessions: [] };
  let sessionUser = null;

  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          const statement = {
            sql,
            values,
            async first() {
              if (sql.includes('DELETE FROM oauth_challenges') && sql.includes('RETURNING')) {
                const [stateHash, now] = values;
                const row = challenges.get(stateHash);
                if (!row || row.expiresAt <= now) return null;
                challenges.delete(stateHash);
                return { verifier: row.verifier };
              }
              if (sql.includes('FROM sessions')) return sessionUser;
              return null;
            },
            async run() {
              if (sql.includes('INSERT INTO oauth_challenges')) {
                const [stateHash, verifier, expiresAt] = values;
                challenges.set(stateHash, { verifier, expiresAt });
              } else if (sql.includes('INSERT INTO users')) {
                const [id, name] = values;
                persisted.users.push({ id, name });
                sessionUser = { id, name };
              } else if (sql.includes('INSERT INTO sessions')) {
                persisted.sessions.push(values);
              } else if (sql.includes('DELETE FROM oauth_challenges')) {
                for (const [key, value] of challenges) {
                  if (value.expiresAt <= values[0]) challenges.delete(key);
                }
              }
              return { success: true };
            },
          };
          return statement;
        },
      };
    },
    async batch(statements) {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    },
  };

  const env = {
    APP_ORIGIN: origin,
    DB: db,
    AUTH_LIMIT: { limit: async () => ({ success: true }) },
    GITHUB_OAUTH_CLIENT_ID: 'github-client-fixture',
    GITHUB_OAUTH_CLIENT_SECRET: 'github-secret-fixture',
  };
  const request = (path, init = {}) => worker.fetch(new Request(`${origin}${path}`, init), env);
  return { request, challenges, persisted, env };
}

function cookieValue(response, name) {
  const headers = response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie') ?? ''];
  const line = headers.find(value => value.startsWith(`${name}=`));
  return line?.slice(name.length + 1).split(';', 1)[0] ?? '';
}

function callbackRequest(state, value, suffix = '&code=fixture-code') {
  return new Request(`${origin}/api/auth/github/callback?state=${encodeURIComponent(value)}${suffix}`, {
    headers: { Cookie: `${stateCookieName}=${state}` },
  });
}

function callbackLocation(response) {
  return new URL(response.headers.get('location'), origin);
}

test('GitHub OAuth start issues a state cookie and stores only its hash with an S256 verifier', async () => {
  const { request, challenges } = fixture();
  const response = await request('/api/auth/github/start', {
    method: 'POST', headers: { Origin: origin },
  });

  assert.equal(response.status, 200);
  const { authorizationUrl } = await response.json();
  const authorization = new URL(authorizationUrl);
  assert.equal(authorization.origin, 'https://github.com');
  assert.equal(authorization.pathname, '/login/oauth/authorize');
  assert.equal(authorization.searchParams.get('state'), cookieValue(response, stateCookieName));
  assert.equal(authorization.searchParams.get('redirect_uri'), `${origin}/api/auth/github/callback`);
  assert.equal(authorization.searchParams.get('code_challenge_method'), 'S256');

  const state = authorization.searchParams.get('state');
  const challenge = challenges.get(sha256(state));
  assert.ok(challenge, 'state is stored by hash');
  assert.equal(challenges.has(state), false, 'raw state is not stored');
  assert.equal(authorization.searchParams.get('code_challenge'), sha256(challenge.verifier));
  assert.match(challenge.verifier, /^[A-Za-z0-9._~-]{43,128}$/);

  const stateCookie = (response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie') ?? ''])
    .find(value => value.startsWith(`${stateCookieName}=`));
  assert.match(stateCookie, /; Path=\//i);
  assert.match(stateCookie, /; Secure/i);
  assert.match(stateCookie, /; HttpOnly/i);
  assert.match(stateCookie, /; SameSite=Lax/i);
  assert.doesNotMatch(JSON.stringify({ authorizationUrl }), /client_secret|access_token|verifier/i);
});

test('GitHub OAuth rejects a state mismatch without consuming or clearing the in-flight state', async t => {
  const fx = fixture();
  const start = await fx.request('/api/auth/github/start', { method: 'POST', headers: { Origin: origin } });
  const state = cookieValue(start, stateCookieName);
  let providerCalls = 0;
  t.mock.method(globalThis, 'fetch', async () => { providerCalls++; throw new Error('unexpected provider request'); });

  const response = await worker.fetch(callbackRequest(state, `${state}-wrong`), fx.env);
  assert.equal(response.status, 303);
  assert.equal(callbackLocation(response).searchParams.get('auth'), 'github_failed');
  assert.equal(fx.challenges.has(sha256(state)), true);
  assert.equal((response.headers.getSetCookie?.() ?? []).some(value => value.startsWith(`${stateCookieName}=`)), false);
  assert.equal(providerCalls, 0);
});

test('GitHub OAuth callback consumes state once, exchanges PKCE, and creates a namespaced session', async t => {
  const fx = fixture();
  const start = await fx.request('/api/auth/github/start', { method: 'POST', headers: { Origin: origin } });
  const state = cookieValue(start, stateCookieName);
  const authorization = new URL((await start.json()).authorizationUrl);
  const saved = fx.challenges.get(sha256(state));
  const providerCalls = [];
  t.mock.method(globalThis, 'fetch', async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input);
    providerCalls.push({ url, init });
    if (url.hostname === 'github.com' && url.pathname === '/login/oauth/access_token') {
      const body = new URLSearchParams(init.body);
      assert.equal(body.get('code'), 'fixture-code');
      assert.equal(body.get('code_verifier'), saved.verifier);
      assert.equal(body.get('redirect_uri'), authorization.searchParams.get('redirect_uri'));
      return Response.json({ access_token: 'provider-access-token', token_type: 'bearer' });
    }
    if (url.hostname === 'api.github.com' && url.pathname === '/user') {
      assert.match(new Headers(init.headers).get('authorization'), /^Bearer provider-access-token$/);
      return Response.json({ id: 123456, name: 'SAT Student', login: 'sat-student' });
    }
    throw new Error(`Unexpected provider request: ${url}`);
  });

  const callback = await worker.fetch(callbackRequest(state, state), fx.env);
  assert.equal(callback.status, 303);
  assert.equal(callbackLocation(callback).searchParams.get('auth'), 'github');
  assert.equal(cookieValue(callback, sessionCookieName).length > 0, true);
  assert.equal(cookieValue(callback, stateCookieName), '');
  assert.deepEqual(fx.persisted.users, [{ id: 'github:123456', name: 'SAT Student' }]);
  assert.equal(fx.persisted.sessions.length, 1);
  assert.equal(providerCalls.length, 2);
  assert.doesNotMatch(callback.headers.get('location'), /provider-access-token|fixture-code|code_verifier/i);
  assert.doesNotMatch(callback.headers.get('set-cookie') ?? '', /provider-access-token|fixture-code|code_verifier/i);

  const session = await fx.request('/api/auth/session', {
    headers: { Cookie: `${sessionCookieName}=${cookieValue(callback, sessionCookieName)}` },
  });
  assert.equal(session.status, 200);
  assert.deepEqual(await session.json(), {
    user: { id: 'github:123456', name: 'SAT Student' },
    clerkPublishableKey: null,
    githubOAuth: true,
  });

  const replay = await worker.fetch(callbackRequest(state, state), fx.env);
  assert.equal(replay.status, 303);
  assert.equal(callbackLocation(replay).searchParams.get('auth'), 'github_failed');
  assert.equal(cookieValue(replay, stateCookieName), '');
  assert.equal(providerCalls.length, 2, 'replay does not contact GitHub');
});

test('expired GitHub OAuth state fails closed and clears its cookie', async t => {
  const fx = fixture();
  const start = await fx.request('/api/auth/github/start', { method: 'POST', headers: { Origin: origin } });
  const state = cookieValue(start, stateCookieName);
  fx.challenges.get(sha256(state)).expiresAt = 0;
  let providerCalls = 0;
  t.mock.method(globalThis, 'fetch', async () => { providerCalls++; throw new Error('unexpected provider request'); });

  const response = await worker.fetch(callbackRequest(state, state), fx.env);
  assert.equal(response.status, 303);
  assert.equal(callbackLocation(response).searchParams.get('auth'), 'github_failed');
  assert.equal(cookieValue(response, stateCookieName), '');
  assert.equal(providerCalls, 0);
});

test('GitHub OAuth provider failure clears state without creating a user or session', async t => {
  const fx = fixture();
  const start = await fx.request('/api/auth/github/start', { method: 'POST', headers: { Origin: origin } });
  const state = cookieValue(start, stateCookieName);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'bad_verification_code' }, { status: 200 }));

  const response = await worker.fetch(callbackRequest(state, state), fx.env);
  assert.equal(response.status, 303);
  assert.equal(callbackLocation(response).searchParams.get('auth'), 'github_failed');
  assert.equal(cookieValue(response, stateCookieName), '');
  assert.deepEqual(fx.persisted.users, []);
  assert.deepEqual(fx.persisted.sessions, []);
});

test('GitHub access denial is reported as cancellation and clears the consumed state', async () => {
  const fx = fixture();
  const start = await fx.request('/api/auth/github/start', { method: 'POST', headers: { Origin: origin } });
  const state = cookieValue(start, stateCookieName);

  const response = await worker.fetch(callbackRequest(state, state, '&error=access_denied'), fx.env);
  assert.equal(response.status, 303);
  assert.equal(callbackLocation(response).searchParams.get('auth'), 'github_cancelled');
  assert.equal(cookieValue(response, stateCookieName), '');
  assert.equal(fx.challenges.has(sha256(state)), false);
  assert.deepEqual(fx.persisted.users, []);
  assert.deepEqual(fx.persisted.sessions, []);
});
