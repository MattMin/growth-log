import assert from 'node:assert/strict';
import test from 'node:test';
import { ensureIdentity, hiddenBabies, setHidden, readIds, redeem, manageAccess } from '../src/lib/cloud-access.ts';

test('existing sessions are reused, concurrent initialization signs in only once', async () => {
  let session = null;
  let calls = 0;
  const auth = {
    async getSession() { return { data: { session } }; },
    async signInAnonymously() {
      calls++;
      session = { user: { id: 'device' } };
      return { data: { session } };
    },
  };
  assert.deepEqual(await Promise.all([ensureIdentity({ auth }), ensureIdentity({ auth })]), ['device', 'device']);
  assert.equal(await ensureIdentity({ auth }), 'device');
  assert.equal(calls, 1);
});

test('an auth failure must not silently replace the current identity', async () => {
  let calls = 0;
  const auth = {
    getSession: async () => ({ error: true }),
    signInAnonymously: async () => { calls++; return { error: true }; },
  };
  await assert.rejects(ensureIdentity({ auth }), /读取登录状态失败/);
  assert.equal(calls, 0);
  auth.getSession = async () => ({ data: { session: null } });
  await assert.rejects(ensureIdentity({ auth }), /匿名登录失败/);
  assert.equal(calls, 1);
});

test('device hiding is per user and preserves legacy migration hints', () => {
  const key = 'growth-log-my-babies';
  const memory = new Map([[key, '["legacy"]']]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: k => memory.get(k), setItem: (k, v) => memory.set(k, v),
  } });
  try {
    assert.deepEqual(hiddenBabies('first'), []);
    setHidden('first', 'legacy', true);
    setHidden('first', 'legacy', true);
    assert.deepEqual(hiddenBabies('first'), ['legacy']);
    assert.deepEqual(hiddenBabies('second'), []);
    setHidden('first', 'legacy', false);
    assert.deepEqual(hiddenBabies('first'), []);
    assert.deepEqual(readIds(key), ['legacy']);
  } finally {
    delete globalThis.localStorage;
  }
});

test('RPC calls omit caller identity and never surface raw server errors', async () => {
  const calls = [];
  const client = { rpc: async (name, params) => {
    calls.push([name, params]);
    return { data: null, error: { message: 'private diagnostic' } };
  } };
  await assert.rejects(redeem(client, ' sample ', 'sync'), /凭证无效或操作失败/);
  await assert.rejects(manageAccess(client, 'baby', 'remove', 'editor'), /无权限或请求失败/);
  assert.deepEqual(calls, [
    ['import_baby', { code: 'sample', operation: 'sync' }],
    ['manage_baby', { target: 'baby', operation: 'remove', member_id: 'editor' }],
  ]);
});
