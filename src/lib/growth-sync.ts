import type { SupabaseClient } from '@supabase/supabase-js';
import type { Baby, GrowthRecord } from './types';

type Action = 'profile' | 'add' | 'import' | 'update' | 'import_update' | 'delete';
type Fields = Record<string, string | number | null>;
export class SyncError extends Error {
  readonly reason: 'conflict' | 'denied';
  constructor(reason: 'conflict' | 'denied') {
    super(reason === 'conflict' ? '数据已被修改或删除，请重新核对。' : '共享权限已失效。');
    this.reason = reason;
  }
}

export function profileFields(baby: Baby): Fields {
  return {
    name: baby.name, gender: baby.gender, birth_date: baby.birthDate,
    premature_birth_date: baby.prematureBirthDate || null,
    ...(baby.avatar !== undefined && { avatar: baby.avatar }),
  };
}

export function cloudRecord(row: {
  id: string; baby_id: string; version: number; updated_at: string; date: string;
  weight: number | null; height: number | null; head_circumference: number | null;
}): GrowthRecord {
  if (!Number.isSafeInteger(row.version) || row.version < 1) throw new Error('云端记录缺少版本号');
  return {
    id: row.id, babyId: row.baby_id, date: row.date, version: row.version, updatedAt: row.updated_at,
    weight: row.weight ?? undefined, height: row.height ?? undefined,
    headCircumference: row.head_circumference ?? undefined,
  };
}

// Editing or completing an older measurement must not make it the newest entry.
export function mergeSavedRecord(records: GrowthRecord[], saved: GrowthRecord & { id: string }) {
  const index = records.findIndex(row => row.id === saved.id);
  if (index < 0) return [...records, saved];
  const next = records.slice();
  next[index] = saved;
  return next;
}

export function recordFields(record: GrowthRecord): Fields {
  return {
    date: record.date, weight: record.weight ?? null, height: record.height ?? null,
    head_circumference: record.headCircumference ?? null,
  };
}

// Compare against the snapshot the user edited, never the latest background refresh.
export function changedFields(current: Fields, original: Fields): Fields {
  return Object.fromEntries(Object.entries(current).filter(([key, value]) => original[key] !== value));
}

export async function writeGrowth(client: SupabaseClient, action: Action, target: string,
  item: string | undefined, expected: number | undefined, changes: Fields) {
  const insert = action === 'add' || action === 'import';
  if (!insert && (expected == null || !Number.isSafeInteger(expected) || expected < 1)) throw new SyncError('conflict');
  const { data, error } = await client.rpc('write_growth', {
    action, target, item: item ?? null, expected: expected ?? null, changes,
  });
  if (error?.code === '42501' || error?.code === 'PGRST301') throw new SyncError('denied');
  if (error) throw new Error('无法确认写入结果');
  if (data?.status === 'denied' || data?.status === 'conflict') throw new SyncError(data.status);
  if (data?.status !== 'ok' || !data.id || (action !== 'delete' && !Number.isInteger(data.version))) {
    throw new Error('缺少写入结果');
  }
  return { id: data.id as string, version: data.version as number, updatedAt: data.updated_at as string };
}

export function watchResume(refresh: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    if (!document.hidden) timer = setTimeout(refresh, 150);
  };
  window.addEventListener('focus', schedule);
  window.addEventListener('pageshow', schedule);
  window.addEventListener('online', schedule);
  document.addEventListener('visibilitychange', schedule);
  // An already-visible shared tab may never receive another focus event.
  const poll = setInterval(() => {
    if (!document.hidden && navigator.onLine) schedule();
  }, 60_000);
  return () => {
    clearInterval(poll);
    clearTimeout(timer);
    window.removeEventListener('focus', schedule);
    window.removeEventListener('pageshow', schedule);
    window.removeEventListener('online', schedule);
    document.removeEventListener('visibilitychange', schedule);
  };
}
