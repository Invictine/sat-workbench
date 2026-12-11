import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccountSync } from '../account-sync.js';

test('choosing remote preserves edits queued while the remote profile is loading', async () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  const key = 'module.sat-account.pending.student-a';
  values.set(key, JSON.stringify({ snapshot: { exams: ['old'] }, revision: 0 }));

  let finishFetch;
  globalThis.fetch = () => new Promise(resolve => {
    finishFetch = () => resolve({ ok: true, json: async () => ({ snapshot: { exams: ['server'] }, revision: 1 }) });
  });
  const sync = createAccountSync({ userId: 'student-a', remote: { snapshot: {}, revision: 1 } });
  const choice = sync.useRemote();
  await new Promise(resolve => setImmediate(resolve));

  sync.queue({ exams: ['new'] });
  finishFetch();

  assert.equal(await choice, null);
  assert.deepEqual(sync.getSnapshot(), { exams: ['new'] });
  assert.equal(sync.status(), 'conflict');
  assert.equal(values.has(key), true);
  sync.dispose();
});
