import type { GrowthMetric, GrowthRecord } from './types';

export const measures: readonly GrowthMetric[] = ['height', 'weight', 'headCircumference', 'bmi'];

export function asMeasure(value: string | null) {
  return measures.find(type => type === value);
}

// Partial measurements and same-day entries are independent records.
export function measurementValue(row: GrowthRecord | undefined, type: GrowthMetric) {
  if (!row) return undefined;
  if (type !== 'bmi') return row[type];
  const { height, weight } = row;
  if (height == null || weight == null || !Number.isFinite(height) || !Number.isFinite(weight)
    || height <= 0 || weight <= 0) return undefined;
  const bmi = weight / (height / 100) ** 2;
  return Number.isFinite(bmi) && bmi > 0 ? bmi : undefined;
}

export function measurementRows(records: GrowthRecord[], type?: GrowthMetric, ascending = false) {
  return records.filter(row => !type || measurementValue(row, type) != null)
    .sort((a, b) => ascending ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date));
}

export function displayNumber(value?: number, type?: GrowthMetric) {
  if (value == null) return '—';
  if (type === 'bmi') return value.toFixed(1);
  return Number.isInteger(value) ? value.toFixed(1) : String(value);
}

export function changeLabel(current: number, previous: number, type: GrowthMetric, unit = '') {
  const precision = type === 'bmi' ? 1 : 2;
  const delta = Number((current - previous).toFixed(precision));
  return delta === 0 ? '持平' : (delta > 0 ? '+' : '') + delta + (unit ? ' ' + unit : '');
}

export function dayGap(later: string, earlier: string) {
  const days = Math.round((Date.parse(later) - Date.parse(earlier)) / 86400000);
  return days ? days + ' 天' : '同日';
}

export function intervalChange(current: number, previous: number, type: GrowthMetric, unit: string, gap: string) {
  const grams = type === 'weight' && Math.abs(current - previous) < 1;
  const amount = grams ? Math.round(Math.abs(current - previous) * 1000)
    : Number(Math.abs(current - previous).toFixed(type === 'bmi' ? 1 : 2));
  const period = gap === '同日' ? gap : gap + '内';
  if (!amount) return period + '持平';
  return period + (current > previous ? '增加 ' : '减少 ') + amount + ' ' + (grams ? 'g' : unit);
}
