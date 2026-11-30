import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const origin = 'https://workbench.example';
const cookie = `__Host-module_session=${'a'.repeat(43)}`;
const user = { id: 'student-a', name: 'Student A' };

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
  return { request, profileReads };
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
