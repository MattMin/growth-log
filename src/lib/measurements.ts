import Papa from 'papaparse';
import type { GrowthRecord, MeasureType } from './types';

const fields: MeasureType[] = ['weight', 'height', 'headCircumference'];
const labels = { weight: '体重', height: '身高', headCircumference: '头围' };
export const csvHeaders = ['Date', 'Weight (kg)', 'Height (cm)', 'Head Circumference (cm)'];

type Input = { date: string } & Partial<Record<MeasureType, string>>;
type Bounds = { babyId: string; birthDate: string; today: string };

function normalizeDate(raw: string) {
  const value = raw.trim();
  const iso = /^(\d{4})([-/])(\d{1,2})\2(\d{1,2})$/.exec(value);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (!iso && !us) return null;
  const [year, month, day] = iso ? [iso[1], iso[3], iso[4]] : [us![3], us![1], us![2]];
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const time = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(date) ? date : null;
}

export function validateMeasurement(input: Input, { babyId, birthDate, today }: Bounds):
  { record: GrowthRecord } | { error: string } {
  const date = normalizeDate(input.date);
  if (!date) return { error: '日期无效，请使用 YYYY-MM-DD' };
  if (date < birthDate) return { error: '测量日期早于出生日期' };
  if (date > today) return { error: '测量日期晚于今天' };
  const record: GrowthRecord = { babyId, date };
  for (const field of fields) {
    const raw = input[field]?.trim();
    if (!raw) continue;
    const value = Number(raw);
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) || !Number.isFinite(value) || value <= 0) {
      return { error: labels[field] + '须填写大于 0 的数字，不含单位' };
    }
    record[field] = value;
  }
  return fields.some(field => record[field] != null) ? { record } : { error: '至少填写一项测量值' };
}

type Issue = { row: number; message: string };
type Change = { action: 'add'; record: GrowthRecord; previous?: never } |
  { action: 'update'; record: GrowthRecord; previous: GrowthRecord };
export type ImportPlan = {
  changes: Change[];
  skipped: number;
  merged: number;
  issues: Issue[];
};

export function planImport(text: string, bounds: Bounds, existing: GrowthRecord[]): ImportPlan {
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy' });
  if (parsed.errors.length) throw new Error('CSV 格式有误，请检查分隔符和引号。');
  const [header, ...rows] = parsed.data;
  if (!header || !rows.length) throw new Error('文件中没有测量数据。');
  const names = header.map(name => name.trim().toLowerCase());
  const indexes = csvHeaders.map(name => names.indexOf(name.toLowerCase()));
  if (indexes[0] < 0 || indexes.slice(1).every(index => index < 0)) {
    throw new Error('请提供 Date 和至少一个测量列，列名请参照示例。');
  }
  if (indexes.some(i => i >= 0 && names.lastIndexOf(names[i]) !== i)) {
    throw new Error('日期或测量列重复，请检查表头。');
  }

  const plan: ImportPlan = { changes: [], skipped: 0, merged: 0, issues: [] };
  const groups = new Map<string, { record: GrowthRecord; rows: number[]; conflict?: string }>();
  rows.forEach((values, index) => {
    const row = index + 2;
    if (values.length !== header.length) {
      plan.issues.push({ row, message: '列数与表头不一致' });
      return;
    }
    const [date, weight, height, headCircumference] = indexes.map(i => values[i]);
    const result = validateMeasurement({ date, weight, height, headCircumference }, bounds);
    if ('error' in result) {
      plan.issues.push({ row, message: result.error });
      return;
    }
    const record = result.record;
    const group = groups.get(record.date);
    if (!group) {
      groups.set(record.date, { record, rows: [row] });
      return;
    }
    group.rows.push(row);
    for (const key of fields) {
      if (record[key] == null) continue;
      if (group.record[key] != null && group.record[key] !== record[key]) {
        group.conflict = '同日' + labels[key] + '冲突';
      }
      group.record[key] = record[key];
    }
  });

  // Historical data can have multiple measurements on one date. Never pick one arbitrarily.
  const byDate = new Map<string, GrowthRecord | null>();
  for (const record of existing) {
    if (record.babyId === bounds.babyId) byDate.set(record.date, byDate.has(record.date) ? null : record);
  }
  for (const [date, group] of groups) {
    const previous = byDate.get(date);
    const conflict = previous === null ? '已有多条记录，请手动核对' : group.conflict;
    if (conflict) {
      for (const row of group.rows) plan.issues.push({ row, message: date + ' ' + conflict });
      continue;
    }
    plan.merged += group.rows.length - 1;
    if (!previous) {
      plan.changes.push({ action: 'add', record: group.record });
    } else if (fields.every(k => group.record[k] == null || group.record[k] === previous[k])) {
      plan.skipped++;
    } else {
      // validateMeasurement only sets supplied fields. Preserve IDs and omitted measurements.
      plan.changes.push({ action: 'update', previous, record: { ...previous, ...group.record } });
    }
  }
  return plan;
}

export async function applyImport(plan: ImportPlan, save: {
  add: (record: GrowthRecord) => Promise<GrowthRecord>;
  update: (record: GrowthRecord, original: GrowthRecord) => Promise<GrowthRecord>;
}) {
  const saved = { add: 0, update: 0 };
  for (const { action, record, previous } of plan.changes) {
    try {
      if (action === 'update') await save.update({ ...record }, previous);
      else await save.add({ ...record });
      saved[action]++;
    } catch (error) {
      // A failed response may follow a successful write. Re-read before any retry.
      const reason = error instanceof Error && 'reason' in error ? error.reason : undefined;
      return { ...saved, failedDate: record.date, ...(reason === 'conflict' || reason === 'denied' ? { reason } : {}) };
    }
  }
  return { ...saved, failedDate: undefined, reason: undefined };
}

// React state updates can lag a second submit in the same event loop turn.
export async function submitOnce(lock: { current: boolean }, run: () => Promise<void>) {
  if (lock.current) return;
  lock.current = true;
  try {
    await run();
  } finally {
    lock.current = false;
  }
}

// Same-day measurements are not necessarily duplicates. Group for manual review only.
export function duplicateDays(records: GrowthRecord[]) {
  const groups = new Map<string, GrowthRecord[]>();
  for (const record of records) {
    const rows = groups.get(record.date);
    if (rows) rows.push(record);
    else groups.set(record.date, [record]);
  }
  return [...groups].filter(([, rows]) => rows.length > 1).sort(([a], [b]) => a.localeCompare(b)).map(([date, rows]) => {
    const conflict = fields.some(key => new Set(rows.map(r => r[key]).filter(v => v != null)).size > 1);
    const identical = rows.every(r => fields.every(key => (r[key] ?? null) === (rows[0][key] ?? null)));
    return { date, rows, kind: conflict ? '数值冲突' : identical ? '数值相同' : '字段互补' };
  });
}

// Catch likely decimal/unit mistakes. This is a confirmation, not a growth standard.
export function reviewChanges(next: GrowthRecord, records: GrowthRecord[], original?: GrowthRecord) {
  const units = { height: 'cm', weight: 'kg', headCircumference: 'cm' };
  const candidates = records.filter(row => row.babyId === next.babyId && row.date <= next.date &&
    (!original || (row.id || row.recordName) !== (original.id || original.recordName)))
    .sort((a, b) => a.date.localeCompare(b.date)).reverse();
  return fields.flatMap(key => {
    const value = next[key];
    if (value == null || value === original?.[key]) return [];
    const prior = original?.[key] ?? candidates.find(row => row[key] != null)?.[key];
    if (!prior || (value < prior * 2 && value > prior / 2)) return [];
    return [labels[key] + '从 ' + prior + ' 变为 ' + value + ' ' + units[key]];
  });
}

export function measurementSummary(row: GrowthRecord) {
  return fields.flatMap(key => row[key] == null ? [] :
    [labels[key] + ' ' + row[key] + (key === 'weight' ? ' kg' : ' cm')]).join(' · ');
}
