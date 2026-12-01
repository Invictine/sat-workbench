import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import worker from '../worker/index.js';
import { handleProfile } from '../worker/profile.js';
import { EXAMPLE_EXAM } from '../data.js';

const origin = 'https://workbench.example';
const cookie = `__Host-module_session=${'a'.repeat(43)}`;
const user = { id: 'student-a', name: 'Student A' };

test('profile storage accepts a paused attempt and its targeted practice queue', async () => {
  const exam = structuredClone(EXAMPLE_EXAM);
  exam.mode = 'sat';
  const rows = () => exam.modules.map(() => ({}));
  const item = { key: 'follow-up-item', section: 'rw', question: exam.modules[0].questions[0] };
  const snapshot = {
    exams: [], history: [],
    attempt: { exam, phase: 'paused', deadline: 0, module: 0, question: 0, paused: { phase: 'test', remaining: 45_000 }, responses: rows(), flags: rows(), crossed: rows() },
    study: { targetedSession: { item, queue: [item], recent: [], answered: 0 } },
  };
  let saved;
  const db = { prepare: () => ({ bind: (_id, serialized) => ({
    first: async () => { saved = JSON.parse(serialized); return { revision: 1 }; },
  }) }) };
  const put = () => handleProfile(new Request(`${origin}/api/profile`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ snapshot, revision: 0 }),
  }), db, user.id);
  assert.equal((await put()).status, 200);
  assert.equal(saved.attempt.paused.remaining, 45_000);
  assert.equal(saved.study.targetedSession.queue[0].key, 'follow-up-item');
  snapshot.attempt.paused.remaining = -1;
  assert.equal((await put()).status, 400);
});

function fixture() {
  const profileReads = [];
  const env = {
    APP_ORIGIN: origin,
    DB: {
      prepare(sql) {
        return {
          bind(first) {
            return {
              async first() {
                if (sql.includes('FROM sessions')) return user;
                profileReads.push(first);
                return null;
              },
            };
          },
        };
      },
    },
  };
  const request = options => worker.fetch(new Request(`${origin}/api/profile`, options), env);
  return { request, profileReads, env };
}

test('profile requests require a session and the same account on the client and server', async () => {
  const { request, profileReads } = fixture();
  assert.equal((await request({ headers: { 'X-Module-Account': user.id } })).status, 401);
  assert.equal((await request({ headers: { cookie, 'X-Module-Account': 'student-b' } })).status, 401);
  assert.equal((await request({ method: 'PUT', headers: { cookie, origin, 'X-Module-Account': 'student-b' } })).status, 401);
  assert.equal((await request({ method: 'PUT', headers: { cookie, origin: 'https://other.example', 'X-Module-Account': user.id } })).status, 403);
  assert.deepEqual(profileReads, []);
  const response = await request({ headers: { cookie, 'X-Module-Account': user.id } });
  assert.deepEqual(await response.json(), { snapshot: null, revision: 0 });
  assert.deepEqual(profileReads, [user.id]);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('Clerk profiles require a valid session from this instance and origin', async t => {
  const { request, profileReads, env } = fixture();
  const issuer = 'https://test.clerk.accounts.dev';
  env.CLERK_PUBLISHABLE_KEY = 'pk_test_' + Buffer.from('test.clerk.accounts.dev$').toString('base64url');
  env.CLERK_SECRET_KEY = 'sk_test_fixture';
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const kid = 'fixture-clerk-key';
  const previousEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  t.after(() => {
    if (previousEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnv;
  });
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(new URL(url).pathname, '/v1/jwks');
    return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256' }] });
  });

  function token(claims = {}) {
    const now = Math.floor(Date.now() / 1000);
    const payload = { iss: issuer, azp: origin, sub: 'user_first', sid: 'sess_first', iat: now, nbf: now, exp: now + 60, ...claims };
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const message = `${encode({ alg: 'RS256', typ: 'JWT', kid, cat: 'cl_B7d4PD111AAA' })}.${encode(payload)}`;
    return `${message}.${sign('RSA-SHA256', Buffer.from(message), privateKey).toString('base64url')}`;
  }

  const clerkRequest = (jwt, accountId = 'clerk:user_first') => request({
    headers: { Authorization: `Bearer ${jwt}`, cookie, 'X-Module-Account': accountId },
  });
  for (const claims of [{ iss: 'https://other.clerk.accounts.dev' }, { azp: 'https://other.example' }, { sts: 'pending' }, { exp: 0 }]) {
    assert.equal((await clerkRequest(token(claims))).status, 401);
  }
  assert.equal((await clerkRequest('invalid-token', user.id)).status, 401);
  assert.equal((await clerkRequest(token(), 'clerk:user_second')).status, 401);
  assert.equal((await clerkRequest(token(), user.id)).status, 401);
  assert.deepEqual(profileReads, []);
  assert.deepEqual(await (await clerkRequest(token())).json(), { snapshot: null, revision: 0 });
  assert.deepEqual(profileReads, ['clerk:user_first']);
});
