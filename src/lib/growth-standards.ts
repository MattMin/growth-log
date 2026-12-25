import type { GrowthMetric, GrowthStandard, GrowthStandardData, PercentileData } from './types';
import tables from './growth-lms.json' with { type: 'json' };

export const AVAILABLE_STANDARDS: GrowthStandard[] = ['WHO', 'CDC'];
// Standard normal quantiles for each plotted percentile.
const quantiles = {
  P1: -2.326347874040841, P3: -1.880793608151251, P15: -1.03643338949379,
  P50: 0,
  P85: 1.03643338949379, P97: 1.880793608151251, P99: 2.326347874040841,
};
export const percentileKeys = Object.keys(quantiles) as (keyof typeof quantiles)[];

function parseDate(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const time = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date ? time : NaN;
}

export function calculateAgeInMonths(birthDate: string, measureDate: string): number {
  const days = (parseDate(measureDate) - parseDate(birthDate)) / 86400000;
  return days >= 0 ? days / 30.4375 : NaN;
}

export function calculateMeasurementAge(birthDate: string, measureDate: string, type: GrowthMetric) {
  const age = calculateAgeInMonths(birthDate, measureDate);
  if (type !== 'bmi' || !Number.isFinite(age)) return age;

  // Resolve the two coverage boundaries on the birthday, including leap-day births.
  const boundary = [24, 216].find(months => Math.abs(age - months) < 1 / 30.4375);
  if (boundary == null) return age;
  const birth = new Date(parseDate(birthDate));
  const year = birth.getUTCFullYear() + boundary / 12;
  const month = birth.getUTCMonth();
  const day = Math.min(birth.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
  return parseDate(measureDate) === Date.UTC(year, month, day) ? boundary : age;
}

function seriesFor(standard: string, type: GrowthMetric, gender: 'male' | 'female') {
  return tables[standard === 'CDC' ? 'CDC' : 'WHO'][type][gender === 'male' ? 'boys' : 'girls'];
}

// Upper bound selects standing height at exactly 24 months. Before 24,
// interpolate only towards the recumbent length endpoint.
function interpolate(series: number[][], age: number) {
  if (!Number.isFinite(age) || age < series[0][0] || age > series[series.length - 1][0]) return null;
  let lo = 0;
  let hi = series.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (series[mid][0] <= age) lo = mid + 1;
    else hi = mid;
  }
  const left = series[lo - 1];
  if (left[0] === age) return left;
  const right = series[lo];
  const fraction = (age - left[0]) / (right[0] - left[0]);
  return left.map((v, i) => v + fraction * (right[i] - v));
}

function normalCdf(z: number): number {
  if (z <= -8) return 0;
  if (z >= 8) return 1;
  // Integrate the standard normal density by its convergent series.
  let term = z;
  let sum = z;
  for (let i = 3; i < 301 && Math.abs(term) > 1e-16; i += 2) {
    term *= z * z / i;
    sum += term;
  }
  return Math.max(0, Math.min(1, 0.5 + sum * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI)));
}

const p95Z = 1.6448536269514722;
// Inverse normal quantiles of (percentile - 90) / 10, per CDC 2022.
const extendedQuantiles = { P97: 0.5244005127080409, P99: 1.2815515655446004 };

function lmsValue(l: number, m: number, s: number, z: number) {
  const sz = s * z;
  return m * Math.exp(l === 0 ? sz : Math.log1p(l * sz) / l);
}

function cdcBmiSigma(ageMonths: number, gender: 'male' | 'female') {
  const years = ageMonths / 12;
  return gender === 'female'
    ? 0.8334 + 0.3712 * years - 0.0011 * years ** 2
    : 0.3728 + 0.5196 * years - 0.0091 * years ** 2;
}

export function calculatePercentile(
  value: number, ageMonths: number, measureType: GrowthMetric,
  gender: 'male' | 'female', standard: string = 'WHO'
): number | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  const params = interpolate(seriesFor(standard, measureType, gender), ageMonths);
  if (!params) return null;
  const [, l, m, s] = params;
  if (standard === 'CDC' && measureType === 'bmi') {
    const p95 = lmsValue(l, m, s, p95Z);
    if (value > p95) return 90 + 10 * normalCdf((value - p95) / cdcBmiSigma(ageMonths, gender));
  }
  const logRatio = Math.log(value / m);
  const z = l === 0 ? logRatio / s : Math.expm1(l * logRatio) / (l * s);
  return 100 * normalCdf(z);
}

export function formatPercentile(p: number | null) {
  if (p == null || !Number.isFinite(p)) return '—';
  if (p < 1 - 1e-10) return '<P1';
  if (p > 99 + 1e-10) return '>P99';
  return 'P' + Math.round(p);
}

export function getPercentileData(
  standard: string, type: GrowthMetric, gender: 'male' | 'female', observations: number[] = []
): PercentileData {
  const series = seriesFor(standard, type, gender);
  // Include measurement ages so the chart agrees with the list between LMS knots.
  const ages = new Set(observations);
  for (const [age] of series) ages.delete(age);
  const extra = [...ages].map(age => interpolate(series, age))
    .filter((row): row is number[] => row != null);
  const rows = extra.length ? [...series, ...extra].sort((a, b) => a[0] - b[0]) : series;
  const result: PercentileData = {
    months: rows.map(row => row[0]), P1: [], P3: [], P15: [], P50: [], P85: [], P97: [], P99: [],
  };
  const extendedBmi = standard === 'CDC' && type === 'bmi';
  for (const [age, l, m, s] of rows) {
    for (const key of percentileKeys) {
      const value = extendedBmi && (key === 'P97' || key === 'P99')
        ? lmsValue(l, m, s, p95Z) + cdcBmiSigma(age, gender) * extendedQuantiles[key]
        : lmsValue(l, m, s, quantiles[key]);
      result[key].push(value);
    }
  }
  return result;
}

// Preserve the original lookup API without building every curve on page load.
function standardData(standard: GrowthStandard): GrowthStandardData {
  function bySex(type: GrowthMetric) {
    return {
      get boys() { return getPercentileData(standard, type, 'male'); },
      get girls() { return getPercentileData(standard, type, 'female'); },
    };
  }
  return { weight: bySex('weight'), height: bySex('height'), headCircumference: bySex('headCircumference'), bmi: bySex('bmi') };
}

export const WHO_DATA = standardData('WHO');
export const CDC_DATA = standardData('CDC');

export function getStandardData(standard: string): GrowthStandardData {
  return standard === 'CDC' ? CDC_DATA : WHO_DATA;
}

export function getPercentileLabel(percentile: string): string {
  return Object.hasOwn(quantiles, percentile) ? percentile.slice(1) + '%' : percentile;
}

export function getMeasureTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    weight: '体重',
    height: '身高',
    headCircumference: '头围',
    bmi: 'BMI',
  };
  return labels[type] || type;
}

export function getMeasureTypeUnit(type: string): string {
  const units: Record<string, string> = {
    weight: 'kg',
    height: 'cm',
    headCircumference: 'cm',
    bmi: 'kg/m²',
  };
  return units[type] || '';
}
