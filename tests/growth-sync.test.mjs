import assert from 'node:assert/strict';
import test from 'node:test';
import { cloudRecord, mergeSavedRecord, changedFields, profileFields, recordFields, SyncError, watchResume, writeGrowth } from '../src/lib/growth-sync.ts';
import { applyImport, duplicateDays, planImport } from '../src/lib/measurements.ts';

const original = { id:'r', babyId:'b', date:'2024-01-01', weight:5, height:60, version:3 };
test('send edited fields only, preserving lazy avatars and intentional clears', () => {
  const before = { name:'Before', gender:'male', birthDate:'2023-01-01', avatar:'loaded', prematureBirthDate:'2023-01-30' };
  const after = { ...before, avatar:undefined, name:'After', prematureBirthDate:undefined };
  assert.deepEqual(changedFields(profileFields(after),profileFields(before)),{name:'After',premature_birth_date:null});
  assert.deepEqual(changedFields(recordFields({...original,weight:undefined}),recordFields(original)),{weight:null});
});

test('RPC uses the original version and a stale response never retries against a newer version', async () => {
  const calls = [];
  const client = { rpc: async (name, args) => {
    calls.push([name,args]);
    return {data:{status:'conflict'}};
  }};
  await assert.rejects(writeGrowth(client,'update','b','r',3,{weight:6}),{reason:'conflict'});
  await assert.rejects(writeGrowth(client,'delete','b','r',undefined,{}),{reason:'conflict'});
  assert.deepEqual(calls,[['write_growth',{action:'update',target:'b',item:'r',expected:3,changes:{weight:6}}]]);
});

test('permission loss, network error and success have distinct outcomes', async () => {
  const run = response => writeGrowth({rpc:async () => response},'profile','b',undefined,2,{name:'After'});
  await assert.rejects(run({data:{status:'denied'}}),{reason:'denied'});
  await assert.rejects(run({error:{code:'42501'}}),{reason:'denied'});
  await assert.rejects(run({error:{message:'raw server diagnostic'}}),/无法确认写入结果/);
  assert.deepEqual(await run({data:{status:'ok',id:'b',version:3,updated_at:'now'}}),
    {id:'b',version:3,updatedAt:'now'});
});

test('CSV keeps preview version and stops on a conflict without writing later days', async () => {
  const plan = planImport('Date,Weight (kg)\n2024-01-01,6\n2024-01-02,7',
    {babyId:'b',birthDate:'2024-01-01',today:'2025-01-01'},[original]);
  let snapshot;
  const result = await applyImport(plan,{
    add:assert.fail,
    update:async (record,previous) => {
      snapshot = [record.weight,previous.weight,previous.version];
      throw new SyncError('conflict');
    },
  });
  assert.deepEqual(snapshot,[6,5,3]);
  assert.deepEqual(result,{add:0,update:0,failedDate:original.date,reason:'conflict'});
});

test('same-day review handles legacy local IDs and leaves original rows intact', () => {
  const rows = Object.freeze([
    {date:'2024-01-01',recordName:'a',weight:4}, {date:'2024-01-01',recordName:'b',weight:4},
    {date:'2024-01-02',height:50}, {date:'2024-01-02',weight:4},
    {date:'2024-01-03',height:51}, {date:'2024-01-03',height:52},
    {date:'2024-01-04',height:53},
  ].map(Object.freeze));
  const groups = duplicateDays(rows);
  assert.deepEqual(groups.map(g=>g.kind),['数值相同','字段互补','数值冲突']);
  assert.equal(groups[0].rows[1].recordName,'b');
  assert.equal(rows.length,7);
});

test('focus/visibility bursts coalesce, hidden tabs skip refresh and teardown cancels timers', async () => {
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(),{hidden:true});
  let calls = 0;
  const stop = watchResume(()=>calls++);
  const wait = () => new Promise(resolve=>setTimeout(resolve,200));
  try {
    window.dispatchEvent(new Event('focus'));
    await wait();
    assert.equal(calls,0);
    document.hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('pageshow'));
    await wait();
    assert.equal(calls,1);
    window.dispatchEvent(new Event('online'));
    stop();
    window.dispatchEvent(new Event('focus'));
    await wait();
    assert.equal(calls,1);
  } finally {
    stop();
    delete globalThis.document;
    delete globalThis.window;
  }
});

test('server record version survives database mapping, CSV preview and submit', async () => {
  const row = {id:'r',baby_id:'b',date:'2024-01-01',version:7,updated_at:'now',weight:5,height:60,head_circumference:null};
  const loaded = cloudRecord(row);
  assert.equal(loaded.updatedAt,'now');
  assert.throws(()=>cloudRecord({...row,version:undefined}),/版本号/);
  const plan = planImport('Date,Weight (kg)\n2024-01-01,6',
    {babyId:'b',birthDate:'2023-01-01',today:'2024-03-01'},[loaded]);
  const calls = [];
  const client = { rpc: async (_,args) => {
    calls.push(args);
    return {data:{status:'ok',id:'r',version:8,updated_at:'later'}};
  }};
  const stats = await applyImport(plan, {add:assert.fail, update: (record, previous) =>
    writeGrowth(client,'import_update',record.babyId,record.id,previous.version,
      changedFields(recordFields(record),recordFields(previous)))});
  assert.equal(stats.update,1);
  assert.deepEqual(calls,[{target:'b',item:'r',action:'import_update',expected:7,changes:{weight:6}}]);
});

test('cloud updates retain creation order and new records append even with smaller IDs', () => {
  const newer = { ...original, id: 'a', weight: 6 };
  const rows = mergeSavedRecord([original], newer);
  const edited = { ...original, height: 62, version: 4 };
  assert.deepEqual(mergeSavedRecord(rows, edited), [edited, newer]);
  assert.deepEqual(rows, [original, newer]);
});
