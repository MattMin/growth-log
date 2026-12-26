import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthWindow, closestPoint } from '../src/lib/chart-window.ts';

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
