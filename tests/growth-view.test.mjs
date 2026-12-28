import test from 'node:test';
import assert from 'node:assert/strict';
import { asMeasure, displayNumber, measurementRows, measurementValue } from '../src/lib/growth-view.ts';

test('overview keeps partial records, repeated dates and newest entries first within a day', () => {
  const rows = [
    { date: '2026-03-01', height: 67.25 },
    { date: '2026-06-01', weight: 8.32 },
    { date: '2026-03-01', height: 67.5 },
    { date: '2026-02-01', height: 65, weight: 6 },
  ];
  assert.deepEqual(measurementRows(rows), [rows[1], rows[2], rows[0], rows[3]]);
  assert.deepEqual(measurementRows(rows, 'height'), [rows[2], rows[0], rows[3]]);
  assert.deepEqual(measurementRows(rows, 'height', true), [rows[3], rows[0], rows[2]]);
  assert.deepEqual(measurementRows(rows, 'weight', true), [rows[3], rows[1]]);
  assert.deepEqual(measurementRows(rows, 'headCircumference'), []);
  assert.equal(rows[0].height, 67.25);
});

test('metric shortcuts allow only supported types and values keep their precision', () => {
  assert.equal(asMeasure('headCircumference'), 'headCircumference');
  assert.equal(asMeasure('date'), undefined);
  assert.equal(asMeasure(null), undefined);
  assert.equal(displayNumber(), '—');
  assert.equal(displayNumber(90), '90.0');
  assert.equal(displayNumber(6.125), '6.125');
});

test('BMI is derived from valid measurements in the same record', () => {
  const complete = { date: '2026-02-01', height: 100, weight: 20 };
  const heightOnly = { date: '2026-01-01', height: 90 };
  const weightOnly = { date: heightOnly.date, weight: 15 };
  assert.equal(asMeasure('bmi'), 'bmi');
  assert.deepEqual(measurementRows([heightOnly, weightOnly, complete], 'bmi'), [complete]);
  assert.equal(measurementValue(complete, 'bmi'), 20);
  assert.equal(measurementValue({ ...complete, weight: 21 }, 'bmi'), 21);
  assert.equal(displayNumber(measurementValue({ ...complete, height: 99 }, 'bmi'), 'bmi'), '20.4');
  assert.equal(measurementValue(undefined, 'bmi'), undefined);
  for (const invalid of [0, -1, NaN, Infinity]) {
    assert.equal(measurementValue({ ...complete, height: invalid }, 'bmi'), undefined);
    assert.equal(measurementValue({ ...complete, weight: invalid }, 'bmi'), undefined);
  }
  assert.equal('bmi' in complete, false);
});

test('metric comparisons preserve the sign, display precision and calendar interval', async () => {
  const { changeLabel, dayGap } = await import('../src/lib/growth-view.ts');
  assert.equal(changeLabel(9.52, 9.4, 'weight'), '+0.12');
  assert.equal(changeLabel(14.53, 14.81, 'bmi'), '-0.3');
  assert.equal(changeLabel(67, 67, 'height'), '持平');
  assert.equal(dayGap('2024-03-01', '2024-02-28'), '2 天');
  assert.equal(dayGap('2024-03-01', '2024-03-01'), '同日');
});

test('public sharing uses completed calendar months without a day count', async () => {
  const { calendarAge } = await import('../src/lib/calendar-age.ts');
  assert.equal(calendarAge('2024-01-31', '2025-02-27', true), '12 月龄');
  assert.equal(calendarAge('2024-01-31', '2025-02-28', true), '13 月龄');
});

test('rounded changes include units only for nonzero deltas', async () => {
  const { changeLabel } = await import('../src/lib/growth-view.ts');
  assert.equal(changeLabel(14.51, 14.5, 'bmi', 'kg/m²'), '持平');
  assert.equal(changeLabel(9.5, 9.52, 'weight', 'kg'), '-0.02 kg');
});

test('same-day change follows entry order, including partial records and backfills', async () => {
  const { changeLabel, dayGap } = await import('../src/lib/growth-view.ts');
  const date = '2026-03-01';
  const rows = [{ date, weight: 9.52 }, { date, height: 81 }, { date, weight: 9.72 },
    { date: '2026-02-01', weight: 9 }];
  const [latest, prior] = measurementRows(rows, 'weight');
  assert.equal(latest.weight, 9.72);
  assert.equal(changeLabel(latest.weight, prior.weight, 'weight', 'kg'), '+0.2 kg');
  assert.equal(dayGap(latest.date, prior.date), '同日');
  assert.deepEqual(measurementRows(rows, 'weight', true), [rows[3], rows[0], rows[2]]);
});
