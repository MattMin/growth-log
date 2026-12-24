'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Baby, GrowthRecord } from '@/lib/types';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { changedFields, cloudRecord, profileFields, recordFields, SyncError, watchResume, writeGrowth } from '@/lib/growth-sync';
import { ensureIdentity, hiddenBabies, readIds, setHidden, redeem, ImportOperation } from '@/lib/cloud-access';
import {
  getLocalBabies, saveLocalBaby, deleteLocalBaby, getLocalGrowthRecords,
  saveLocalGrowthRecord, deleteLocalGrowthRecord,
} from '@/lib/local-storage';

interface DataContextType {
  isSupabase: boolean;
  userId: string;
  cloudError: boolean;
  hidden: Baby[];
  legacyIds: string[];
  babies: Baby[];
  loading: boolean;
  addBaby: (baby: Baby) => Promise<Baby>;
  updateBaby: (baby: Baby, original: Baby) => Promise<Baby>;
  removeBaby: (id: string) => Promise<void>;
  getGrowthRecords: (babyId: string) => Promise<GrowthRecord[]>;
  addGrowthRecord: (record: GrowthRecord, importing?: boolean) => Promise<GrowthRecord>;
  updateGrowthRecord: (record: GrowthRecord, original: GrowthRecord, importing?: boolean) => Promise<GrowthRecord>;
  removeGrowthRecord: (record: GrowthRecord) => Promise<void>;
  refreshBabies: () => Promise<void>;
  importBabyById: (code: string, operation: ImportOperation) => ReturnType<typeof redeem>;
  getBabyAvatar: (babyId: string) => Promise<string | undefined>;
}

const DataContext = createContext<DataContextType | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [userId, setUserId] = useState('');
  const [cloudError, setCloudError] = useState(false);
  const [babies, setBabies] = useState<Baby[]>([]);
  const [hidden, setHiddenBabies] = useState<Baby[]>([]);
  const [legacyIds, setLegacyIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const version = useRef(0);
  const [accessRevision, setAccessRevision] = useState(0);
  const authorized = useRef(new Map<string, Baby>());
  const avatarCache = useRef(new Map<string, Promise<string | undefined>>());
  const isSupabase = isSupabaseConfigured();

  const refreshBabies = useCallback(async () => {
    const request = ++version.current;
    try {
      const sb = getSupabase();
      if (!sb) {
        setBabies(getLocalBabies());
        return;
      }
      const uid = await ensureIdentity(sb);
      if (request !== version.current) return;
      setUserId(uid);
      const list: Baby[] = [];
      for (;;) {
        const { data, error, count } = await sb.from('babies')
          .select('id,name,birth_date,gender,premature_birth_date,version,updated_at,baby_members!inner(role)', { count: 'exact' })
          .order('created_at').order('id').range(list.length, list.length + 499);
        if (error || !data || count == null) throw new Error('读取宝宝列表失败');
        if (request !== version.current) return;
        for (const row of data) list.push({
          id: row.id, version: row.version, updatedAt: row.updated_at, name: row.name, birthDate: row.birth_date, gender: row.gender,
          prematureBirthDate: row.premature_birth_date ?? undefined, role: row.baby_members[0].role,
        });
        if (list.length >= count) break;
        if (!data.length) throw new Error('宝宝列表不完整');
      }
      const next = new Map(list.map(b => [b.id!, b]));
      let lostAccess = false;
      for (const [id, previous] of authorized.current) {
        const current = next.get(id);
        if (!current || (previous.role === 'owner' && current.role !== 'owner')) lostAccess = true;
        if (current?.version !== previous.version) avatarCache.current.delete(id);
      }
      authorized.current = next;
      // Unmount open forms, sharing dialogs, previews and records on membership loss.
      if (lostAccess) setAccessRevision(n => n + 1);
      const removed = new Set(hiddenBabies(uid));
      // A legacy local UUID is a migration hint only. It cannot establish membership.
      const known = new Set(list.map(baby => baby.id));
      setLegacyIds(readIds('growth-log-my-babies').filter(id => !known.has(id)));
      setHiddenBabies(list.filter(baby => removed.has(baby.id!)));
      setBabies(list.filter(baby => !removed.has(baby.id!)));
      setCloudError(false);
    } catch {
      if (request !== version.current) return;
      avatarCache.current.clear();
      authorized.current.clear();
      setLegacyIds([]);
      setBabies([]);
      setHiddenBabies([]);
      setCloudError(true);
    } finally {
      if (request === version.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshBabies();
    if (isSupabase) return watchResume(() => { void refreshBabies(); });
  }, [refreshBabies, isSupabase]);

  useEffect(() => {
    if (!userId) return;
    const sb = getSupabase();
    if (!sb) return;
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || (session && session.user.id !== userId)) {
        // Never keep another session's cached profiles or records on screen.
        version.current++;
        avatarCache.current.clear();
        authorized.current.clear();
        setBabies([]);
        setHiddenBabies([]);
        setLegacyIds([]);
        setAccessRevision(n => n + 1);
        window.location.reload();
      }
    });
    return () => data.subscription.unsubscribe();
  }, [userId]);

  const addBaby = async (baby: Baby) => {
    const sb = getSupabase();
    let saved: Baby;
    if (sb) {
      const { data, error } = await sb.rpc('create_baby', { profile: profileFields(baby) });
      if (error || !data) throw new Error('创建失败');
      saved = { ...baby, id: data, role: 'owner' };
    } else saved = saveLocalBaby(baby);
    await refreshBabies();
    return saved;
  };

  const write = async (...args: Parameters<typeof writeGrowth>) => {
    try {
      return await writeGrowth(...args);
    } catch (error) {
      if (error instanceof SyncError) await refreshBabies();
      throw error;
    }
  };

  const updateBaby = async (baby: Baby, original: Baby) => {
    const sb = getSupabase();
    let saved: Baby;
    if (sb) {
      if (!original.id || original.id !== baby.id) throw new Error('缺少宝宝 ID');
      const patch = changedFields(profileFields(baby), profileFields(original));
      const result = await write(sb, 'profile', original.id, undefined, original.version, patch);
      saved = { ...baby, ...result };
    } else saved = saveLocalBaby(baby);
    await refreshBabies();
    return saved;
  };

  const removeBaby = async (id: string) => {
    if (isSupabase) setHidden(userId, id, true);
    else deleteLocalBaby(id);
    avatarCache.current.delete(id);
    await refreshBabies();
  };

  const getGrowthRecords = useCallback(async (babyId: string): Promise<GrowthRecord[]> => {
    const sb = getSupabase();
    if (!sb) return getLocalGrowthRecords(babyId);
    const records: GrowthRecord[] = [];
    const size = 500;
    for (;;) {
      const { data, error, count } = await sb.from('growth_records')
        .select('id,baby_id,date,version,updated_at,weight,height,head_circumference', { count: 'exact' }).eq('baby_id', babyId)
        .order('date').order('id').range(records.length, records.length + size - 1);
      if (error || !data || count == null) throw new Error('读取记录失败');
      for (const row of data) records.push(cloudRecord(row));
      if (!count) {
        // RLS also returns an empty list when access has been revoked.
        const check = await sb.from('babies').select('id').eq('id', babyId).maybeSingle();
        if (check.error) throw new Error('无法检查权限');
        if (!check.data) {
          await refreshBabies();
          throw new SyncError('denied');
        }
      }
      if (records.length >= count) return records;
      if (!data.length) throw new Error('记录不完整');
    }
  }, [refreshBabies]);

  const saveRecord = async (record: GrowthRecord, original?: GrowthRecord, importing = false) => {
    const sb = getSupabase();
    if (!sb) return saveLocalGrowthRecord(record);
    if (original && (!original.id || original.id !== record.id || original.babyId !== record.babyId)) {
      throw new Error('记录与原始数据不匹配');
    }
    const fields = recordFields(record);
    const action = original ? (importing ? 'import_update' : 'update') : (importing ? 'import' : 'add');
    const result = await write(sb, action, record.babyId, original?.id, original?.version,
      original ? changedFields(fields, recordFields(original)) : fields);
    return { ...record, ...result };
  };

  const removeGrowthRecord = async (record: GrowthRecord) => {
    const sb = getSupabase();
    if (!sb) return deleteLocalGrowthRecord(record.recordName!);
    await write(sb, 'delete', record.babyId, record.id, record.version, {});
  };

  const getBabyAvatar = useCallback(async (id: string) => {
    const sb = getSupabase();
    if (!sb) return undefined;
    const cache = avatarCache.current;
    if (!cache.has(id)) {
      const request = async () => {
        const { data, error } = await sb.from('babies').select('avatar').eq('id', id).single();
        if (error) {
          cache.delete(id);
          if (error.code === 'PGRST116' || error.code === '42501') await refreshBabies();
          return undefined;
        }
        return data.avatar ?? undefined;
      };
      cache.set(id, request());
    }
    return cache.get(id);
  }, [refreshBabies]);

  const importBabyById = async (code: string, operation: ImportOperation) => {
    const sb = getSupabase();
    if (!sb) throw new Error('云端未配置');
    const result = await redeem(sb, code, operation);
    if (result.id) {
      setHidden(userId, result.id, false);
      await refreshBabies();
    }
    return result;
  };

  return (
    <DataContext.Provider key={accessRevision} value={{
      isSupabase, userId, cloudError, hidden, legacyIds, babies, loading,
      addBaby, updateBaby, removeBaby, getGrowthRecords,
      addGrowthRecord: (record, importing) => saveRecord(record, undefined, importing),
      updateGrowthRecord: saveRecord,
      removeGrowthRecord, refreshBabies, importBabyById, getBabyAvatar,
    }}>
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const context = useContext(DataContext);
  if (!context) throw new Error('useData must be used within DataProvider');
  return context;
}
