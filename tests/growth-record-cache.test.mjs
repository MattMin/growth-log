import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GrowthRecordCache } from '../src/lib/growth-record-cache.ts';

const babyId = 'baby-a';
const record = { id: 'record-a', babyId, date: '2026-11-01', version: 1 };
const updated = { ...record, version: 2, weight: 7 };

test('shows cached records during a refresh and shares an in-flight read', async () => {
  const cache = new GrowthRecordCache();
  await cache.read(babyId, async () => [record]);
  const response = Promise.withResolvers();
  const first = cache.read(babyId, () => response.promise);
  const second = cache.read(babyId, async () => assert.fail('started a duplicate request'));

  assert.deepEqual(cache.snapshot(babyId), { records: [record] });
  assert.equal(cache.snapshot('baby-b'), undefined);
  response.resolve([updated]);
  assert.deepEqual(await Promise.all([first, second]), [[updated], [updated]]);
  assert.deepEqual(cache.snapshot(babyId), { records: [updated] });
});

test('preserves cached records on failure and distinguishes an empty response', async () => {
  const cache = new GrowthRecordCache();
  const offline = async () => { throw new Error('offline'); };
  await assert.rejects(cache.read(babyId, offline), /offline/);
  assert.deepEqual(cache.snapshot(babyId), { records: undefined, failed: true });

  await cache.read(babyId, async () => []);
  await assert.rejects(cache.read(babyId, offline), /offline/);
  assert.deepEqual(cache.snapshot(babyId), { records: [], failed: true });

  await cache.read(babyId, async () => [record]);
  assert.deepEqual(cache.snapshot(babyId), { records: [record] });
});

test('a confirmed write wins over an earlier read', async () => {
  const cache = new GrowthRecordCache();
  await cache.read(babyId, async () => [record]);
  const response = Promise.withResolvers();
  const oldRead = cache.read(babyId, () => response.promise);
  const update = cache.prepareUpdate(babyId);

  update(() => [updated]);
  assert.deepEqual(cache.snapshot(babyId), { records: [updated] });
  response.resolve([record]);
  await assert.rejects(oldRead, /已失效/);
  assert.deepEqual(cache.snapshot(babyId), { records: [updated] });
});

test('eviction and sign-out prevent late reads and writes from refilling the cache', async () => {
  for (const evict of [cache => cache.delete(babyId), cache => cache.clear()]) {
    const cache = new GrowthRecordCache();
    await cache.read(babyId, async () => [record]);
    const response = Promise.withResolvers();
    const read = cache.read(babyId, () => response.promise);
    const update = cache.prepareUpdate(babyId);

    evict(cache);
    await cache.read(babyId, async () => []);
    update(() => [updated]);
    response.resolve([record]);
    await assert.rejects(read, /已失效/);
    assert.deepEqual(cache.snapshot(babyId), { records: [] });
  }
});

test('a forced read for CSV validation bypasses the cache and earlier reads', async () => {
  const cache = new GrowthRecordCache();
  const response = Promise.withResolvers();
  const earlier = cache.read(babyId, () => response.promise);
  assert.deepEqual(await cache.read(babyId, async () => [updated], true), [updated]);

  response.resolve([record]);
  await assert.rejects(earlier, /已失效/);
  assert.deepEqual(cache.snapshot(babyId), { records: [updated] });
});

test('read time tracks only successful current reads and is cleared on eviction', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 100 });
  const cache = new GrowthRecordCache();
  await cache.read(babyId, async () => [record]);
  const response = Promise.withResolvers();
  const pending = cache.read(babyId, () => response.promise);
  t.mock.timers.tick(3001);
  assert.equal(cache.snapshot(babyId).slow, true);
  assert.equal(cache.lastReadAt(babyId), 100);
  response.reject(new Error('offline'));
  await assert.rejects(pending);
  assert.equal(cache.snapshot(babyId).slow, undefined);
  assert.equal(cache.lastReadAt(babyId), 100);
  await cache.read(babyId, async () => []);
  assert.equal(cache.lastReadAt(babyId), 3101);
  assert.equal(cache.lastReadAt('another'), undefined);
  cache.delete(babyId);
  assert.equal(cache.lastReadAt(babyId), undefined);
});
