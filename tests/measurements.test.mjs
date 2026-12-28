import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyImport, csvHeaders, planImport, submitOnce, validateMeasurement,
} from '../src/lib/measurements.ts';

const bounds = { babyId: 'baby', birthDate: '2024-01-01', today: '2025-03-01' };
const header = csvHeaders.join(',');
const plan = (rows, existing = []) => planImport([header, ...rows].join('\n'), bounds, existing);
const original = { babyId: 'baby', date: '2024-01-01', weight: 5, height: 61, headCircumference: 41 };

test('measurement boundaries include birth, leap day and today without timezone conversion', () => {
  for (const date of [bounds.birthDate, '2024-02-29', bounds.today]) {
    assert.deepEqual(validateMeasurement({ date, weight: ' 5.125 ' }, bounds),
      { record: { babyId: 'baby', date, weight: 5.125 } });
  }
  for (const date of ['', '2024-02-31', '2025-02-29', '2024-13-01', '2023-12-31', '2025-03-02', '2024-03-01T05:00Z']) {
    assert.ok(validateMeasurement({ date, height: '50' }, bounds).error, date);
  }
});

test('all measurements require positive finite decimal numbers, even if another field is valid', () => {
  assert.ok(validateMeasurement({ date: bounds.today, weight: ' ' }, bounds).error);
  for (const key of ['weight', 'height', 'headCircumference']) {
    for (const value of ['0', '-1', '5kg', '1e2', 'Infinity', 'NaN', '1.2.3', '9'.repeat(400)]) {
      assert.ok(validateMeasurement({ date: bounds.today, height: '62', [key]: value }, bounds).error);
    }
  }
});

test('export header, spaced columns, reordered subset, BOM, CRLF and spreadsheet dates', () => {
  const text = '\uFEFF Head Circumference (cm), DATE, Weight (kg) \r\n 41 ,1/1/2024, 5\r\n\r\n';
  const result = planImport(text, bounds, []);
  assert.deepEqual(result.changes[0].record,
    { babyId: 'baby', date: '2024-01-01', headCircumference: 41, weight: 5 });
  assert.equal(planImport(csvHeaders.join(', ') + '\n2024/1/1,5,61,41', bounds, [original]).skipped, 1);
  assert.equal(planImport('Date\tHeight (cm)\n2024-1-1\t61', bounds, [original]).skipped, 1);
});

test('malformed files and duplicate headers never produce an import plan', () => {
  for (const text of ['', header, 'Date,Other\n2024-02-01,5', 'Weight (kg),Height (cm)\n5,6',
    'Date,Weight (kg),weight (kg)\n2024-02-01,5,6', header + '\n2024-02-01,"5,,']) {
    assert.throws(() => planImport(text, bounds, []));
  }
});

test('invalid rows are reported without partially applying a row', () => {
  const result = plan(['2024-02-31,5,,', '2024-02-02,5kg,64,', '2024-02-03,,,',
    '2024-02-04,6,,', '2024-02-05,7,,,extra']);
  assert.deepEqual(result.issues.map(issue => issue.row), [2, 3, 4, 6]);
  assert.deepEqual(result.changes.map(c => c.record.date), ['2024-02-04']);
});

for (const identity of [{ id: 'cloud' }, { recordName: 'local' }]) {
  test('empty or omitted columns preserve old fields and ' + Object.keys(identity)[0], () => {
    const existing = Object.freeze({ ...identity, ...original });
    for (const csv of [header + '\n2024-01-01,5.2,,', 'Date,Weight (kg)\n2024-01-01,5.2']) {
      const result = planImport(csv, bounds, [existing]);
      assert.equal(result.changes[0].action, 'update');
      assert.deepEqual(result.changes[0].record, { ...existing, weight: 5.2 });
      assert.equal(planImport(csv, bounds, [result.changes[0].record]).skipped, 1);
    }
  });
}

test('complementary and identical same-day rows collapse before writing', () => {
  const result = plan(['2024-01-01,5,,', '2024/1/1,,61,', '2024-01-01,5.0,,41']);
  assert.deepEqual(result.changes, [{ action: 'add', record: original }]);
  assert.equal(result.merged, 2);
  assert.equal(result.issues.length, 0);
});

test('ambiguous historical and conflicting CSV dates are isolated, other dates still import', () => {
  const existing = [{ ...original, id: 'a' }, { ...original, id: 'b' }, { ...original, babyId: 'other', date: '2024-01-03' }];
  const result = plan(['2024-01-01,7,,', '2024-01-02,5,,', '2024-01-02,6,,',
    '2024-01-02,,62,', '2024-01-03,7,,'], existing);
  assert.deepEqual(result.issues.map(issue => issue.row), [2, 3, 4, 5]);
  assert.equal(result.changes.length, 1);
  assert.equal(result.changes[0].action, 'add');
  assert.equal(result.changes[0].record.date, '2024-01-03');
});

test('reimporting 51 exported rows writes nothing', async () => {
  const rows = Array.from({ length: 51 }, (_, i) =>
    new Date(Date.UTC(2024, 0, i + 1)).toISOString().slice(0, 10) + ',5,61,41');
  const stored = [];
  const save = { add: async record => {
    record.recordName = String(stored.length);
    stored.push(record);
    return record;
  }, update: assert.fail };
  const first = plan(rows);
  assert.equal((await applyImport(first, save)).add, 51);
  assert.equal(first.changes[0].record.recordName, undefined);
  const again = plan(rows, stored);
  assert.equal(again.skipped, 51);
  assert.equal((await applyImport(again, save)).add, 0);
  assert.equal(stored.length, 51);
});

test('partial failure stops at first uncertain write, retry plans against fresh data', async () => {
  const rows = ['2024-01-01,6,,', '2024-01-02,7,,', '2024-01-03,8,,'];
  const stored = [{ ...original, id: 'old' }];
  const result = await applyImport(plan(rows, stored), {
    update: async record => (stored[0] = record),
    add: async record => {
      stored.push({ ...record, id: 'new' });
      throw new Error('response lost');
    },
  });
  assert.deepEqual(result, { add: 0, update: 1, failedDate: '2024-01-02' });
  const retry = plan(rows, stored);
  assert.equal(retry.skipped, 2);
  assert.deepEqual(retry.changes.map(c => c.record.date), ['2024-01-03']);
});

test('rapid simultaneous submissions write once and unlock after failure', async () => {
  const lock = { current: false };
  let calls = 0;
  const run = async () => { calls++; };
  await Promise.all([submitOnce(lock, run), submitOnce(lock, run)]);
  assert.equal(calls, 1);
  await assert.rejects(submitOnce(lock, async () => { throw new Error('offline'); }), /offline/);
  await submitOnce(lock, run);
  assert.equal(calls, 2);
});

test('review uses the latest earlier measurement for each field and skips other babies', async () => {
  const { reviewChanges } = await import('../src/lib/measurements.ts');
  const rows = [original, { ...original, babyId: 'other', weight: 95 },
    { ...original, date: '2026-01-01', weight: 95 }];
  const next = { babyId: 'baby', date: '2025-01-01', weight: 95 };
  assert.deepEqual(reviewChanges(next, rows), ['体重从 5 变为 95 kg']);
  assert.deepEqual(reviewChanges({ ...next, weight: 2.5 }, rows), ['体重从 5 变为 2.5 kg']);
  assert.deepEqual(reviewChanges(original, rows, original), []);
  assert.deepEqual(reviewChanges(next, []), []);
  const sameDay = [{ ...next, weight: 5 }, { ...next, weight: 9 }];
  assert.deepEqual(reviewChanges(next, sameDay), ['体重从 9 变为 95 kg']);
});

test('deletion summary identifies every recorded measurement and omits blanks', async () => {
  const { measurementSummary } = await import('../src/lib/measurements.ts');
  assert.equal(measurementSummary(original), '体重 5 kg · 身高 61 cm · 头围 41 cm');
  assert.equal(measurementSummary({ weight: 7.3 }), '体重 7.3 kg');
});
