import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firebaseGoogleConfig, handleGoogleOAuth } from '../worker/google-oauth.js';

const origin = 'https://workbench.example';
const projectId = 'module-sat-auth';
const config = {
  apiKey: 'AIzaSyFixturePublicWebApiKey',
  authDomain: `${projectId}.firebaseapp.com`,
  projectId,
  appId: '1:123456789:web:abcdef123456',
  messagingSenderId: '123456789',
  storageBucket: `${projectId}.firebasestorage.app`,
};

function fixture() {
  const persisted = { users: [], sessions: [] };
  const statements = [];
  let limited = false;
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          const statement = {
            sql,
            values,
            async run() {
              statements.push({ sql, values });
              if (sql.includes('INSERT INTO users')) {
                const [id, name] = values;
                const existing = persisted.users.find(user => user.id === id);
                if (existing) existing.name = name;
                else persisted.users.push({ id, name });
              } else if (sql.includes('INSERT INTO sessions')) {
                persisted.sessions.push(values);
              }
              return { success: true };
            },
          };
          return statement;
        },
      };
    },
    async batch(batchStatements) {
      for (const statement of batchStatements) await statement.run();
      return [];
    },
  };
  const env = {
    DB: db,
    AUTH_LIMIT: { limit: async () => ({ success: !limited }) },
    FIREBASE_GOOGLE_CONFIG: JSON.stringify({ ...config, untrusted: 'must-not-be-returned' }),
  };
  const request = (body, init = {}) => handleGoogleOAuth(new Request(`${origin}/api/auth/google/session`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), ...init,
  }), env);
  return { request, db, env, persisted, statements, setLimited: value => { limited = value; } };
}

function idToken(overrides = {}) {
  const claims = {
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'firebase-user-uid',
    firebase: { sign_in_provider: 'google.com' },
    ...overrides,
  };
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'RS256', kid: 'fixture-only' })}.${encode(claims)}.fixture-signature`;
}

function lookupResponse(overrides = {}) {
  return Response.json({
    users: [{
      localId: 'firebase-user-uid',
      email: 'student@example.com',
      emailVerified: true,
      displayName: 'SAT Student',
      providerUserInfo: [{ providerId: 'google.com', displayName: 'SAT Student' }],
      ...overrides,
    }],
  });
}

function cookie(response, name) {
  const lines = response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie') ?? ''];
  return lines.find(line => line.startsWith(`${name}=`)) ?? '';
}

test('Firebase Google config returns only validated public web config fields', () => {
  const result = firebaseGoogleConfig({ FIREBASE_GOOGLE_CONFIG: JSON.stringify({ ...config, secret: 'never-return', projectNumber: 'private-extra' }) });
  assert.deepEqual(result, config);
  assert.equal(firebaseGoogleConfig({ FIREBASE_GOOGLE_CONFIG: '{' }), null);
  assert.equal(firebaseGoogleConfig({ FIREBASE_GOOGLE_CONFIG: JSON.stringify({ ...config, projectId: 'bad project id' }) }), null);
  assert.equal(firebaseGoogleConfig({}), null);
});

test('Google session validates the ID token with Firebase then issues a namespaced session', async t => {
  const fx = fixture();
  let lookupCount = 0;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    lookupCount++;
    const url = new URL(input);
    assert.equal(url.origin, 'https://identitytoolkit.googleapis.com');
    assert.equal(url.pathname, '/v1/accounts:lookup');
    assert.equal(url.searchParams.get('key'), config.apiKey);
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'manual');
    assert.equal(init.signal.aborted, false);
    assert.deepEqual(JSON.parse(init.body), { idToken: idToken() });
    return lookupResponse();
  });

  const response = await fx.request({ idToken: idToken() });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { user: { id: `google:${projectId}:firebase-user-uid`, name: 'SAT Student' } });
  assert.match(cookie(response, '__Host-module_session'), /; Secure; HttpOnly; SameSite=Strict/i);
  assert.equal(fx.persisted.users.length, 1);
  assert.deepEqual(fx.persisted.users[0], { id: `google:${projectId}:firebase-user-uid`, name: 'SAT Student' });
  assert.equal(fx.persisted.sessions.length, 1);
  assert.equal(lookupCount, 1);
  assert.doesNotMatch(response.headers.get('set-cookie') ?? '', /fixture-signature|AIzaSy|idToken/i);
});

test('the same Firebase account maps to a stable user id across Google sessions', async t => {
  const fx = fixture();
  t.mock.method(globalThis, 'fetch', async () => lookupResponse());
  const first = await fx.request({ idToken: idToken() });
  const second = await fx.request({ idToken: idToken() });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.deepEqual(fx.persisted.users, [{ id: `google:${projectId}:firebase-user-uid`, name: 'SAT Student' }]);
  assert.equal(fx.persisted.sessions.length, 2);
  assert.equal(fx.statements.filter(statement => statement.sql.includes('ON CONFLICT(id) DO UPDATE')).length, 2);
});

test('Google session fails closed for a provider, UID, audience, issuer, or email-verification mismatch', async t => {
  const cases = [
    { name: 'different sign-in provider', token: idToken({ firebase: { sign_in_provider: 'password' } }), response: lookupResponse() },
    { name: 'different project audience', token: idToken({ aud: 'other-project' }), response: lookupResponse() },
    { name: 'different issuer', token: idToken({ iss: 'https://attacker.example' }), response: lookupResponse() },
    { name: 'different Firebase UID', token: idToken(), response: lookupResponse({ localId: 'other-uid' }) },
    { name: 'Google provider absent', token: idToken(), response: lookupResponse({ providerUserInfo: [{ providerId: 'password' }] }) },
    { name: 'email not verified', token: idToken(), response: lookupResponse({ emailVerified: false }) },
  ];
  for (const entry of cases) {
    await t.test(entry.name, async t2 => {
      const fx = fixture();
      t2.mock.method(globalThis, 'fetch', async () => entry.response.clone());
      const response = await fx.request({ idToken: entry.token });
      assert.equal(response.status, 401);
      assert.equal(fx.persisted.users.length, 0);
      assert.equal(fx.persisted.sessions.length, 0);
      assert.equal(cookie(response, '__Host-module_session'), '');
    });
  }
});

test('invalid token, unsupported request, rate limit, and missing config never create a session', async t => {
  const fx = fixture();
  let providerCalls = 0;
  t.mock.method(globalThis, 'fetch', async () => { providerCalls++; return lookupResponse(); });

  const invalid = await fx.request({ idToken: 'not-a-jwt' });
  assert.equal(invalid.status, 401);
  const malformed = await handleGoogleOAuth(new Request(`${origin}/api/auth/google/session`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
  }), fx.env);
  assert.equal(malformed.status, 400);
  const wrongMethod = await handleGoogleOAuth(new Request(`${origin}/api/auth/google/session`, { method: 'GET' }), fx.env);
  assert.equal(wrongMethod.status, 405);
  const largeBody = await handleGoogleOAuth(new Request(`${origin}/api/auth/google/session`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: 'x'.repeat(17 * 1024) }),
  }), fx.env);
  assert.equal(largeBody.status, 400);

  fx.setLimited(true);
  const limited = await fx.request({ idToken: idToken() });
  assert.equal(limited.status, 429);
  fx.setLimited(false);
  fx.env.FIREBASE_GOOGLE_CONFIG = '{';
  const unavailable = await fx.request({ idToken: idToken() });
  assert.equal(unavailable.status, 503);

  assert.equal(providerCalls, 1, 'only the syntactically valid request reaches Firebase for validation');
  assert.equal(fx.persisted.users.length, 0);
  assert.equal(fx.persisted.sessions.length, 0);
});

test('Firebase Identity Toolkit outages return 503 without creating a user', async t => {
  const fx = fixture();
  t.mock.method(globalThis, 'fetch', async () => new Response('Unavailable', { status: 503 }));
  const response = await fx.request({ idToken: idToken() });
  assert.equal(response.status, 503);
  assert.deepEqual(fx.persisted.users, []);
  assert.deepEqual(fx.persisted.sessions, []);
});
