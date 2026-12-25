import type { GrowthRecord, MeasureType } from './types';

export const measures: readonly MeasureType[] = ['height', 'weight', 'headCircumference'];

export function asMeasure(value: string | null) {
  return measures.find(type => type === value);
}

// Partial measurements and same-day entries are independent records.
export function measurementRows(records: GrowthRecord[], type?: MeasureType, ascending = false) {
  return records.filter(row => !type || row[type] != null)
    .sort((a, b) => ascending ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date));
}

export function displayNumber(value?: number) {
  if (value == null) return '—';
  return Number.isInteger(value) ? value.toFixed(1) : String(value);
}
