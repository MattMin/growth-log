import { calendarAge, localDate } from '../src/lib/calendar-age.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateAgeInMonths as age, calculateMeasurementAge, calculatePercentile as percentile,
  getStandardData, getPercentileData, formatPercentile } from '../src/lib/growth-standards.ts';

function near(actual, expected, tolerance = 1e-8) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `expected ${expected} ± ${tolerance}, got ${actual}`);
}

test('UTC days across month ends, leap years, year ends and DST', () => {
  for (const [start, end, days] of [
    ['2024-02-29', '2024-02-29', 0], ['2024-01-31', '2024-02-01', 1],
    ['2024-02-28', '2024-03-01', 2], ['2023-12-31', '2024-01-01', 1],
    ['2024-03-09', '2024-03-11', 2], ['2024-01-01', '2028-01-01', 1461],
  ]) near(age(start, end), days / 30.4375);
});

test('reject invalid dates, negative ages and invalid measurements', () => {
  for (const date of ['', '2023-02-29', '2024-04-31', 'bad', '2023-12-31']) {
    assert.ok(Number.isNaN(age('2024-01-01', date)));
  }
  for (const n of [-1, NaN, Infinity]) {
    assert.equal(percentile(3, n, 'weight', 'male'), null);
    assert.equal(percentile(n, 0, 'weight', 'male'), null);
  }
  assert.equal(percentile(0, 0, 'weight', 'male'), null);
});

// Published columns from the WHO expanded tables, WHO 2007 and CDC 2000 CSVs.
// These fixtures are independent of the generator and the inverse LMS code.
test('published WHO medians and tail percentiles', () => {
  near(percentile(3.3464, 0, 'weight', 'male'), 50);
  near(percentile(3.3174, age('2024-01-31', '2024-02-01'), 'weight', 'male'), 50);
  near(percentile(49.9225, 1826 / 30.4375, 'headCircumference', 'female'), 50);
  near(percentile(31.8578, 120, 'weight', 'female'), 50);
  near(percentile(48.299, 120, 'weight', 'male'), 99, 0.001);
  near(percentile(160.784, 204, 'height', 'male'), 3, 0.001);
  near(percentile(175.489, 216, 'height', 'female'), 97, 0.001);
});

test('CDC 2000 includes fractional ages and percentiles between plotted lines', () => {
  near(percentile(35.81366835, 0, 'headCircumference', 'male', 'CDC'), 50);
  near(percentile(31.48762321, 0, 'headCircumference', 'male', 'CDC'), 3, 1e-5);
  // CDC's published P25 is slightly different from the LMS result (Python NormalDist).
  const p25 = percentile(72.40632639, 12.5, 'height', 'female', 'CDC');
  near(p25, 24.99998057868139, 1e-10);
  assert.equal(formatPercentile(p25), 'P25');
  near(percentile(43.85001322, 120.5, 'weight', 'female', 'CDC'), 90, 1e-5);
  near(percentile((4.003106424 + 4.879525083) / 2, 1, 'weight', 'male', 'CDC'), 50);
});

test('length and stature have distinct limits at age two', () => {
  near(percentile(87.8018, 730 / 30.4375, 'height', 'male'), 50);
  near(percentile(87.1303, 731 / 30.4375, 'height', 'male'), 50);
  near(percentile(87.8161, 24 - 1e-10, 'height', 'male'), 50);
  near(percentile(87.1161, 24, 'height', 'male'), 50);
  near(percentile(87.24989222, 24 - 1e-10, 'height', 'male', 'CDC'), 50);
  near(percentile(86.45220101, 24, 'height', 'male', 'CDC'), 50);
});

test('tail labels distinguish outside values from exact P1 and P99', () => {
  assert.equal(formatPercentile(null), '—');
  assert.equal(formatPercentile(percentile(2, 0, 'weight', 'male')), '<P1');
  assert.equal(formatPercentile(percentile(5, 0, 'weight', 'male')), '>P99');
  for (const p of [1, 50, 99]) assert.equal(formatPercentile(p), 'P' + p);
});

for (const standard of ['WHO', 'CDC']) {
  for (const gender of ['male', 'female']) {
    for (const type of ['weight', 'height', 'headCircumference']) {
      test(`${standard} ${gender} ${type} chart knots, interpolation and age limits`, () => {
        const limit = type === 'headCircumference' ? (standard === 'WHO' ? 60 : 36)
          : type === 'weight' && standard === 'WHO' ? 120 : 216;
        const data = getPercentileData(standard, type, gender, [3.123, 3.123, 60.25, limit + 1]);
        assert.equal(data.months[0], 0);
        assert.equal(data.months.at(-1), limit);
        assert.equal(data.months.filter(m => m === 3.123).length, 1);
        assert.equal(percentile(30, limit + 0.001, type, gender, standard), null);
        for (const [i, month] of data.months.entries()) {
          if (i) assert.ok(month >= data.months[i - 1]);
          if (month === data.months[i + 1]) {
            assert.equal(type, 'height');
            assert.equal(month, 24);
            assert.ok(data.P50[i] > data.P50[i + 1]);
            continue;
          }
          let last = 0;
          for (const p of [1, 3, 15, 50, 85, 97, 99]) {
            const value = data['P' + p][i];
            assert.ok(value > last);
            near(percentile(value, month, type, gender, standard), p);
            last = value;
          }
        }
      });
    }
  }
}

test('calendar age and the default date use the local calendar day', () => {
  assert.equal(localDate(new Date(2024, 1, 29, 0, 1)), '2024-02-29');
  assert.equal(localDate(new Date(2024, 1, 29, 23, 59)), '2024-02-29');
  assert.equal(calendarAge('2024-01-31', '2024-02-29'), '1 月 0 天');
  assert.equal(calendarAge('2024-01-31', '2024-03-01'), '1 月 1 天');
  assert.equal(calendarAge('2024-02-29', '2025-02-28'), '1 年 0 天');
  assert.equal(calendarAge('2024-01-31', '2024-02-01'), '1 天');
});

test('reference curves match the published columns used in the audit', () => {
  const who = getStandardData('WHO');
  const cdc = getStandardData('CDC');
  const weight = who.weight.boys;
  const height = who.height.boys;
  near(weight.P1[0], 2.331, 0.00051);
  near(weight.P99.at(-1), 48.299, 0.00051);
  near(height.P3[height.months.indexOf(204)], 160.784, 0.00051);
  near(who.headCircumference.girls.P50.at(-1), 49.9229);
  near(cdc.headCircumference.boys.P50[0], 35.81366835);
  near(cdc.headCircumference.girls.P50.at(-1), 48.63342328);
  near(cdc.weight.girls.P99.at(-1), 106.0, 0.05);
  near(cdc.height.girls.P50.at(-1), 163.12397695);
});

test('BMI switches on the second birthday and keeps the eighteenth birthday in range', () => {
  for (const [birth, before, second, after] of [
    ['2021-01-01', '2022-12-31', '2023-01-01', '2023-01-02'],
    ['2024-02-29', '2026-02-27', '2026-02-28', '2026-03-01'],
    ['2023-05-01', '2025-04-30', '2025-05-01', '2025-05-02'],
  ]) {
    const ageOf = date => calculateMeasurementAge(birth, date, 'bmi');
    assert.equal(percentile(16, ageOf(before), 'bmi', 'male', 'CDC'), null);
    assert.equal(ageOf(second), 24);
    near(percentile(16.57502768, ageOf(second), 'bmi', 'male', 'CDC'), 50);
    assert.ok(ageOf(after) > 24);
  }
  assert.equal(calculateMeasurementAge('2008-02-29', '2026-02-28', 'bmi'), 216);
  assert.equal(percentile(20, 216.01, 'bmi', 'male', 'CDC'), null);
  assert.equal(percentile(20, 216.01, 'bmi', 'female', 'WHO'), null);
});

test('WHO BMI uses sex-specific medians and the posture and age transitions', () => {
  near(percentile(13.4069, 0, 'bmi', 'male'), 50);
  near(percentile(13.3363, 0, 'bmi', 'female'), 50);
  near(percentile(15.7356, 730 / 30.4375, 'bmi', 'male'), 50);
  near(percentile(16.0189, 24, 'bmi', 'male'), 50);
  near(percentile(15.6881, 24, 'bmi', 'female'), 50);
  near(percentile(15.2747, 60, 'bmi', 'female'), 50);
  near(percentile(15.2441, 61, 'bmi', 'female'), 50);
  near(percentile(18.845, 61, 'bmi', 'male'), 99, 0.001);
});

test('CDC BMI agrees with the official examples below and above P95', () => {
  near(percentile(21.2, 114.5, 'bmi', 'female', 'CDC'), 92.2, 0.05);
  near(percentile(22.6, 50.5, 'bmi', 'male', 'CDC'), 99.77, 0.01);
  near(percentile(17.8219, 50.5, 'bmi', 'male', 'CDC'), 95, 0.001);
  assert.ok(percentile(17.821, 50.5, 'bmi', 'male', 'CDC') < 95);
  assert.ok(percentile(17.823, 50.5, 'bmi', 'male', 'CDC') > 95);
  near(getStandardData('CDC').bmi.boys.P99[0], 21.1009, 0.0001);
});

for (const standard of ['WHO', 'CDC']) {
  for (const gender of ['male', 'female']) {
    test(`${standard} ${gender} BMI chart matches reported percentiles at observation ages`, () => {
      const observations = [12.125, 23.75, 24, 27.75, 60.25, 217];
      const data = getPercentileData(standard, 'bmi', gender, observations);
      assert.equal(data.months[0], standard === 'CDC' ? 24 : 0);
      assert.equal(data.months.at(-1), 216);
      assert.equal(data.months.includes(12.125), standard === 'WHO');
      assert.equal(data.months.includes(217), false);
      for (const month of [24, 27.75, 60.25, 216]) {
        const i = data.months.lastIndexOf(month);
        assert.ok(i >= 0);
        for (const p of [1, 3, 15, 50, 85, 97, 99]) {
          near(percentile(data['P' + p][i], month, 'bmi', gender, standard), p);
        }
      }
    });
  }
}
