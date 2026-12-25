import test from 'node:test';
import assert from 'node:assert/strict';
import { asMeasure, displayNumber, measurementRows, measurementValue } from '../src/lib/growth-view.ts';

test('overview keeps partial records, repeated dates and the original order of ties', () => {
  const rows = [
    { date: '2026-03-01', height: 67.25 },
    { date: '2026-06-01', weight: 8.32 },
    { date: '2026-03-01', height: 67.5 },
    { date: '2026-02-01', height: 65, weight: 6 },
  ];
  assert.deepEqual(measurementRows(rows), [rows[1], rows[0], rows[2], rows[3]]);
  assert.deepEqual(measurementRows(rows, 'height'), [rows[0], rows[2], rows[3]]);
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
