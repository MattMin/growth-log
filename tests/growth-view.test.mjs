import test from 'node:test';
import assert from 'node:assert/strict';
import { asMeasure, displayNumber, measurementRows } from '../src/lib/growth-view.ts';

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
