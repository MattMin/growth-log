'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Baby, GrowthRecord } from '@/lib/types';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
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
  updateBaby: (baby: Baby) => Promise<Baby>;
  removeBaby: (id: string) => Promise<void>;
  getGrowthRecords: (babyId: string) => Promise<GrowthRecord[]>;
  addGrowthRecord: (record: GrowthRecord) => Promise<GrowthRecord>;
  updateGrowthRecord: (record: GrowthRecord) => Promise<GrowthRecord>;
  removeGrowthRecord: (id: string, babyId: string) => Promise<void>;
  refreshBabies: () => Promise<void>;
  importBabyById: (code: string, operation: ImportOperation) => ReturnType<typeof redeem>;
  getBabyAvatar: (babyId: string) => Promise<string | undefined>;
}

const DataContext = createContext<DataContextType | null>(null);

function profile(baby: Baby) {
  return {
    name: baby.name, gender: baby.gender, birth_date: baby.birthDate,
    premature_birth_date: baby.prematureBirthDate || null,
    // The list omits lazy-loaded avatars. Do not clear them on a name change.
    ...(baby.avatar !== undefined && { avatar: baby.avatar }),
  };
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [userId, setUserId] = useState('');
  const [cloudError, setCloudError] = useState(false);
  const [babies, setBabies] = useState<Baby[]>([]);
  const [hidden, setHiddenBabies] = useState<Baby[]>([]);
  const [legacyIds, setLegacyIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const version = useRef(0);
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
          .select('id,name,birth_date,gender,premature_birth_date,baby_members!inner(role)', { count: 'exact' })
          .order('created_at').order('id').range(list.length, list.length + 499);
        if (error || !data || count == null) throw new Error('读取宝宝列表失败');
        if (request !== version.current) return;
        for (const row of data) list.push({
          id: row.id, name: row.name, birthDate: row.birth_date, gender: row.gender,
          prematureBirthDate: row.premature_birth_date ?? undefined, role: row.baby_members[0].role,
        });
        if (list.length >= count) break;
        if (!data.length) throw new Error('宝宝列表不完整');
      }
      const removed = new Set(hiddenBabies(uid));
      // A legacy local UUID is a migration hint only. It cannot establish membership.
      const known = new Set(list.map(baby => baby.id));
      setLegacyIds(readIds('growth-log-my-babies').filter(id => !known.has(id)));
      setHiddenBabies(list.filter(baby => removed.has(baby.id!)));
      setBabies(list.filter(baby => !removed.has(baby.id!)));
      setCloudError(false);
    } catch {
      if (request !== version.current) return;
      setBabies([]);
      setHiddenBabies([]);
      setCloudError(true);
    } finally {
      if (request === version.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshBabies();
  }, [refreshBabies]);

  useEffect(() => {
    if (!userId) return;
    const sb = getSupabase();
    if (!sb) return;
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || (session && session.user.id !== userId)) {
        // Never keep another session's cached profiles or records on screen.
        window.location.reload();
      }
    });
    return () => data.subscription.unsubscribe();
  }, [userId]);

  const addBaby = async (baby: Baby) => {
    const sb = getSupabase();
    let saved: Baby;
    if (sb) {
      const { data, error } = await sb.rpc('create_baby', { profile: profile(baby) });
      if (error || !data) throw new Error('创建失败');
      saved = { ...baby, id: data, role: 'owner' };
    } else saved = saveLocalBaby(baby);
    await refreshBabies();
    return saved;
  };

  const updateBaby = async (baby: Baby) => {
    const sb = getSupabase();
    if (sb) {
      const { error } = await sb.from('babies').update(profile(baby)).eq('id', baby.id).select('id').single();
      if (error) throw new Error('更新失败');
      if (baby.id && baby.avatar !== undefined) avatarCache.current.set(baby.id, Promise.resolve(baby.avatar));
    } else saveLocalBaby(baby);
    await refreshBabies();
    if (sb && baby.avatar !== undefined) {
      setBabies(list => list.map(item => item.id === baby.id ? { ...item, avatar: baby.avatar } : item));
    }
    return baby;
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
        .select('*', { count: 'exact' }).eq('baby_id', babyId)
        .order('date').order('id').range(records.length, records.length + size - 1);
      if (error || !data || count == null) throw new Error('读取记录失败');
      for (const row of data) records.push({
        id: row.id, babyId: row.baby_id, date: row.date, weight: row.weight ?? undefined,
        height: row.height ?? undefined, headCircumference: row.head_circumference ?? undefined,
      });
      if (records.length >= count) return records;
      if (!data.length) throw new Error('记录不完整');
    }
  }, []);

  const saveRecord = async (record: GrowthRecord, update: boolean) => {
    const sb = getSupabase();
    if (!sb) return saveLocalGrowthRecord(record);
    const fields = {
      date: record.date, weight: record.weight ?? null, height: record.height ?? null,
      head_circumference: record.headCircumference ?? null,
    };
    const query = update
      ? sb.from('growth_records').update(fields).eq('id', record.id).eq('baby_id', record.babyId)
      : sb.from('growth_records').insert({ ...fields, baby_id: record.babyId });
    const { data, error } = await query.select('id').single();
    if (error || !data) throw new Error('保存记录失败');
    return { ...record, id: data.id };
  };

  const removeGrowthRecord = async (id: string, babyId: string) => {
    const sb = getSupabase();
    if (!sb) return deleteLocalGrowthRecord(id);
    const { error } = await sb.from('growth_records').delete()
      .eq('id', id).eq('baby_id', babyId).select('id').single();
    if (error) throw new Error('删除记录失败');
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
          return undefined;
        }
        return data.avatar ?? undefined;
      };
      cache.set(id, request());
    }
    return cache.get(id);
  }, []);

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
    <DataContext.Provider value={{
      isSupabase, userId, cloudError, hidden, legacyIds, babies, loading,
      addBaby, updateBaby, removeBaby, getGrowthRecords,
      addGrowthRecord: record => saveRecord(record, false),
      updateGrowthRecord: record => saveRecord(record, true),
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
