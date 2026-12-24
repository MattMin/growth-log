import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { bootstrap, owner, editor, other, legacy } from './pg-fixture.mjs';

const sql = name => readFile(new URL('../supabase/' + name + '.sql', import.meta.url), 'utf8');
const setup = await sql('01-access');
const install = await sql('04-versioning');
const enforce = await sql('05-enforce-versioning');
const review = await sql('06-review-duplicates');
const merge = await sql('07-merge-reviewed');

test('versioned writes and migration on populated PostgreSQL', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const as = uid => db.exec(`reset role; set request.jwt.claim.sub='${uid ?? ''}'; set role ${uid ? 'authenticated' : 'anon'}`);
  const rows = async (q, args = []) => (await db.query(q,args)).rows;
  const first = async (q, args) => (await rows(q,args))[0];
  const write = async (action, item, expected, changes = {}) =>
    (await first('select write_growth($1,$2,$3,$4,$5) result',[legacy,action,item,expected,changes])).result;
  const denied = promise => assert.rejects(promise,{code:'42501'});
  const record = async id => first('select id,version,height::int,weight::int from growth_records where id=$1',[id]);
  await db.exec(bootstrap);
  await db.exec(setup);
  await db.exec(`
    insert into babies(id,name,gender,birth_date,avatar) values('${legacy}','Example','male','2023-01-01','fixture');
    insert into baby_members(baby_id,user_id,role) values('${legacy}','${owner}','owner'),('${legacy}','${editor}','editor');
    insert into growth_records(baby_id,date,height,weight) values
      ('${legacy}','2024-01-01',65,7), ('${legacy}','2024-01-02',66,null),
      ('${legacy}','2024-01-02',null,8), ('${legacy}','2024-01-03',70,9),
      ('${legacy}','2024-01-03',70,9), ('${legacy}','2024-01-04',70,9),
      ('${legacy}','2024-01-04',71,9);
  `);
  const {id} = await first('select id from growth_records order by date limit 1');
  await db.exec(install);
  await as(owner);
  assert.deepEqual(await record(id), { id,version:1,height:65,weight:7 });
  await db.exec('update growth_records set height=64 where date=\'2024-01-01\'');
  await db.exec('reset role');
  await db.exec(enforce);
  await db.exec(install);
  await db.exec(enforce);
  await t.test('repeated migrations keep values and versions, block legacy writes', async () => {
    const verification = await rows(await sql('08-verify-versioning'));
    assert.equal(verification.length,2);
    assert.ok(verification.every(v => v.valid_versions && v.version_trigger && v.rpc_permissions &&
      !v.direct_insert && !v.direct_update && !v.direct_delete && !v.anon_write));
    await as(owner);
    assert.deepEqual(await record(id), { id,version:2,height:64,weight:7 });
    assert.equal((await rows('select * from growth_records')).length,7);
    await denied(db.exec('update growth_records set weight=1'));
    await denied(db.exec('delete from growth_records'));
    await denied(db.exec("update babies set name='bad'"));
    await denied(db.exec(`insert into growth_records(baby_id,date) values('${legacy}',current_date)`));
    await as(null);
    await denied(write('delete',id,2));
    await as(other);
    assert.equal((await write('update',id,2,{weight:10})).status,'denied');
    assert.equal((await write('add',null,null,{date:'2024-02-01',weight:1})).status,'denied');
  });
  await t.test('two editors reading the same version cannot clobber a save or delete it', async () => {
    await as(editor);
    const old = await record(id);
    await as(owner);
    const saved = await write('update',id,old.version,{height:66});
    assert.equal(saved.version,3);
    assert.ok(Date.parse(saved.updated_at));
    await as(editor);
    assert.equal((await write('update',id,old.version,{weight:8})).status,'conflict');
    assert.equal((await write('delete',id,old.version)).status,'conflict');
    assert.equal((await write('update',id,saved.version,{weight:8})).version,4);
    assert.deepEqual(await record(id), {id,version:4,height:66,weight:8});
    await assert.rejects(write('update',id,4,{baby_id:other}),/Invalid measurement fields/);
  });
  await t.test('profile patches preserve avatar and reject stale edits and metadata changes', async () => {
    await as(owner);
    assert.equal((await write('profile',null,1,{name:'After'})).version,2);
    await as(editor);
    assert.equal((await write('profile',null,1,{name:'Before'})).status,'conflict');
    await assert.rejects(write('profile',null,2,{version:99}),/Invalid profile fields/);
    assert.deepEqual(await first('select name,avatar,version from babies'),{name:'After',avatar:'fixture',version:2});
  });
  await t.test('CSV checks late inserts and ambiguous dates, while manual entries remain compatible', async () => {
    const values = {date:'2024-02-01',weight:8};
    const created = await write('import',null,null,values);
    assert.equal(created.version,1);
    assert.equal((await write('import',null,null,values)).status,'conflict');
    const manual = await write('add',null,null,values);
    assert.equal((await write('import_update',created.id,1,{weight:9})).status,'conflict');
    assert.equal((await write('delete',manual.id,1)).status,'ok');
    assert.equal((await write('delete',manual.id,1)).status,'conflict');
    assert.equal((await write('import_update',created.id,1,{weight:9})).version,2);
  });
  await t.test('revocation blocks stale requests and independent copies still work', async () => {
    await as(owner);
    await db.exec(`select manage_baby('${legacy}','remove','${editor}')`);
    await as(editor);
    assert.equal((await write('delete',id,4)).status,'denied');
    assert.equal(await record(id),undefined);
    await as(owner);
    const copy = (await first("select import_baby($1,'copy') result",[legacy])).result;
    assert.equal((await rows('select id from growth_records where baby_id=$1',[copy.id])).length,8);
    assert.equal((await write('delete', (await first('select id from growth_records where baby_id=$1',[copy.id])).id,1)).status,'conflict');
  });
  await t.test('review and archive only a confirmed, unchanged group', async () => {
    await db.exec('reset role');
    const groups = (await rows(review)).filter(g => g.baby_id === legacy);
    assert.deepEqual(groups.map(g => g.classification),['complementary','identical','conflict']);
    const run = (day, group) => db.exec(merge.replace('REPLACE_BABY_UUID',legacy)
      .replace('REPLACE_DATE',day).replace('REPLACE_SNAPSHOT',JSON.stringify(group.snapshot)));
    await assert.rejects(run('2024-01-04',groups[2]),/conflicting/);
    await db.exec('rollback');
    await db.exec(`update growth_records set height=75 where baby_id='${legacy}' and date='2024-01-03'`);
    await assert.rejects(run('2024-01-03',groups[1]),/Changed/);
    await db.exec('rollback');
    await run('2024-01-02',groups[0]);
    const survivor = await record(groups[0].measurements[0].id);
    assert.deepEqual(survivor,{id:survivor.id,version:2,height:66,weight:8});
    assert.equal((await first('select originals from growth_private.merge_history')).originals.length,2);
    assert.equal((await rows(review)).filter(g=>g.baby_id===legacy).length,2);
    await as(owner);
    await denied(db.exec('select * from growth_private.merge_history'));
  });
});
