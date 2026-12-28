import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartView, monthWindow, closestPoint } from '../src/lib/chart-window.ts';

test('pinch preserves the age under the fingers, including when the midpoint pans', () => {
  assert.deepEqual(monthWindow(24, 8, 6, 0.25), { min: 4, max: 12 });
  assert.deepEqual(monthWindow(24, 8, 6, 0.5), { min: 2, max: 10 });
});

test('pan clamps at both ends and zoom cannot invert or exceed the time axis', () => {
  assert.deepEqual(monthWindow(24, 5, -10, 0.5), { min: 0, max: 5 });
  assert.deepEqual(monthWindow(24, 5, 50, 0.5), { min: 19, max: 24 });
  assert.deepEqual(monthWindow(24, 50, 8, 0.2), { min: 0, max: 24 });
  assert.deepEqual(monthWindow(24, 0, 8, 0.5), { min: 7.5, max: 8.5 });
});

test('inspection uses visible measurements only and distinguishes same-day values', () => {
  const points = [{ x: 1, y: 10 }, { x: 2, y: 8 }, { x: 2, y: 11 }];
  const view = { min: 2, max: 5 };
  assert.equal(closestPoint(points, view, 1, 10), 2);
  assert.equal(closestPoint(points, view, 2, 8.4), 1);
  assert.equal(closestPoint(points, { min: 3, max: 5 }, 4, 10), -1);
  assert.equal(closestPoint([], view, 2, 7), -1);
});

test('quick ranges follow new entries but a manually positioned window stays put', () => {
  assert.deepEqual(chartView(3, 10, 12), { min: 7, max: 10.15 });
  assert.deepEqual(chartView(3, 11, 13), { min: 8, max: 11.15 });
  const manual = { min: 1, max: 4 };
  assert.deepEqual(chartView(manual, 11, 13), manual);
  assert.deepEqual(chartView(undefined, 11, 13), { min: 0, max: 13 });
});

test('ranges stay within the axis after deletions and at the start of life', () => {
  assert.deepEqual(chartView(3, 2, 4), { min: 0, max: 3 });
  assert.deepEqual(chartView(3, undefined, 14), { min: 0, max: 14 });
  assert.deepEqual(chartView(6, 2, 4), { min: 0, max: 4 });
  assert.deepEqual(chartView({ min: 7, max: 10 }, 2, 4), { min: 0, max: 4 });
});
