'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useSyncExternalStore } from 'react';
import { GrowthRecordCache } from '@/lib/growth-record-cache';
import { Baby, GrowthRecord } from '@/lib/types';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { changedFields, cloudRecord, mergeSavedRecord, profileFields, recordFields, SyncError, watchResume, writeGrowth } from '@/lib/growth-sync';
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
  growthRecords: GrowthRecordCache;
  getGrowthRecords: (babyId: string, fresh?: boolean) => Promise<GrowthRecord[]>;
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
  const identity = useRef('');
  const [growthRecords] = useState(() => new GrowthRecordCache());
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
      if (identity.current !== uid) {
        if (identity.current) {
          growthRecords.clear();
          avatarCache.current.clear();
          authorized.current.clear();
          setBabies([]);
          setHiddenBabies([]);
          setLegacyIds([]);
          setAccessRevision(n => n + 1);
        }
        identity.current = uid;
        setUserId(uid);
      }
      const list: Baby[] = [];
      for (;;) {
        const { data, error, count, status } = await sb.from('babies')
          .select('id,name,birth_date,gender,premature_birth_date,version,updated_at,baby_members!inner(role)', { count: 'exact' })
          .order('created_at').order('id').range(list.length, list.length + 499);
        if (request !== version.current) return;
        // A temporary connection failure does not confirm a membership change.
        if (error && authorized.current.size && (status === 0 || status === 429 || status >= 500)) return;
        if (error || !data || count == null) throw new Error('读取宝宝列表失败');
        for (const row of data) list.push({
          id: row.id, version: row.version, updatedAt: row.updated_at, name: row.name, birthDate: row.birth_date, gender: row.gender,
          prematureBirthDate: row.premature_birth_date ?? undefined, role: row.baby_members[0].role,
        });
        if (list.length >= count) break;
        if (!data.length) throw new Error('宝宝列表不完整');
      }
      const next = new Map(list.map(b => [b.id!, b]));
      const removed = new Set(hiddenBabies(uid));
      let lostAccess = false;
      for (const [id, previous] of authorized.current) {
        const current = next.get(id);
        const revoked = !current || (previous.role === 'owner' && current.role !== 'owner');
        if (revoked || removed.has(id)) growthRecords.delete(id);
        if (revoked) lostAccess = true;
        if (current?.version !== previous.version) avatarCache.current.delete(id);
      }
      authorized.current = next;
      // Unmount open forms, sharing dialogs, previews and records on membership loss.
      if (lostAccess) setAccessRevision(n => n + 1);
      // A legacy local UUID is a migration hint only. It cannot establish membership.
      const known = new Set(list.map(baby => baby.id));
      setLegacyIds(readIds('growth-log-my-babies').filter(id => !known.has(id)));
      setHiddenBabies(list.filter(baby => removed.has(baby.id!)));
      setBabies(list.filter(baby => !removed.has(baby.id!)));
      setCloudError(false);
    } catch {
      if (request !== version.current) return;
      growthRecords.clear();
      avatarCache.current.clear();
      authorized.current.clear();
      setLegacyIds([]);
      setBabies([]);
      setHiddenBabies([]);
      setCloudError(true);
    } finally {
      if (request === version.current) setLoading(false);
    }
  }, [growthRecords]);

  useEffect(() => {
    void refreshBabies();
    if (isSupabase) return watchResume(() => { void refreshBabies(); });
  }, [refreshBabies, isSupabase]);

  useEffect(() => {
    if (isSupabase) return;
    const syncProfiles = (event: StorageEvent) => {
      if (event.key !== 'growth-log-babies' && event.key !== null) return;
      const remaining = new Set(getLocalBabies().map(baby => baby.id || baby.recordName));
      for (const baby of babies) {
        const id = baby.id || baby.recordName;
        if (id && !remaining.has(id)) growthRecords.delete(id);
      }
      void refreshBabies();
    };
    window.addEventListener('storage', syncProfiles);
    return () => window.removeEventListener('storage', syncProfiles);
  }, [babies, refreshBabies, isSupabase, growthRecords]);

  useEffect(() => {
    if (!userId) return;
    const sb = getSupabase();
    if (!sb) return;
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || (session && session.user.id !== userId)) {
        // Never keep another session's cached profiles or records on screen.
        version.current++;
        identity.current = '';
        growthRecords.clear();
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
  }, [growthRecords, userId]);

  const publishBaby = (saved: Baby) => {
    if (saved.id) {
      authorized.current.set(saved.id, saved);
      avatarCache.current.delete(saved.id);
    }
    const id = saved.id ?? saved.recordName;
    setBabies(current => current.some(baby => (baby.id ?? baby.recordName) === id)
      ? current.map(baby => (baby.id ?? baby.recordName) === id ? saved : baby)
      : [...current, saved]);
  };

  const addBaby = async (baby: Baby) => {
    const sb = getSupabase();
    const uid = identity.current;
    let saved: Baby;
    if (sb) {
      const { data, error } = await sb.rpc('create_baby', { profile: profileFields(baby) });
      if (error || !data) throw new Error('创建失败');
      saved = { ...baby, id: data, role: 'owner' };
    } else saved = await localWrite(() => saveLocalBaby(baby));
    if (uid === identity.current) {
      publishBaby(saved);
      if (sb) void refreshBabies();
    }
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
    const uid = identity.current;
    let saved: Baby;
    if (sb) {
      if (!original.id || original.id !== baby.id) throw new Error('缺少宝宝 ID');
      const patch = changedFields(profileFields(baby), profileFields(original));
      const result = await write(sb, 'profile', original.id, undefined, original.version, patch);
      saved = { ...baby, ...result };
    } else saved = await localWrite(() => {
      if (!original.recordName || baby.recordName !== original.recordName) throw new SyncError('conflict');
      requireLocalBaby(original.recordName);
      return saveLocalBaby(baby);
    });
    const current = saved.id ? authorized.current.get(saved.id) : undefined;
    if (!sb || (uid === identity.current && current?.role === 'owner' && (current.version ?? 0) <= (saved.version ?? 0)
      && !hiddenBabies(uid).includes(saved.id!))) {
      publishBaby(saved);
      if (sb) void refreshBabies();
    }
    return saved;
  };

  const removeBaby = async (id: string) => {
    if (isSupabase) {
      setHidden(userId, id, true);
      const baby = authorized.current.get(id);
      if (baby) setHiddenBabies(current => [...current.filter(item => item.id !== id), baby]);
    } else await localWrite(() => deleteLocalBaby(id));
    growthRecords.delete(id);
    avatarCache.current.delete(id);
    setBabies(current => current.filter(baby => (baby.id ?? baby.recordName) !== id));
    void refreshBabies();
  };

  const readGrowthRecords = useCallback(async (babyId: string, isCurrent: () => boolean): Promise<GrowthRecord[]> => {
    const sb = getSupabase();
    if (!sb) return getLocalGrowthRecords(babyId);
    const uid = identity.current;
    const role = authorized.current.get(babyId)?.role;
    const records: GrowthRecord[] = [];
    const size = 500;
    for (;;) {
      const { data, error, count } = await sb.from('growth_records')
        .select('id,baby_id,date,version,updated_at,weight,height,head_circumference', { count: 'exact' }).eq('baby_id', babyId)
        // Keep creation order even when an edit moves a record to another date.
        .order('created_at', { nullsFirst: true }).order('id').range(records.length, records.length + size - 1);
      if (error || !data || count == null) throw new Error('读取记录失败');
      for (const row of data) records.push(cloudRecord(row));
      if (!count) {
        // RLS also returns an empty list when access has been revoked.
        const check = await sb.from('babies').select('id').eq('id', babyId).maybeSingle();
        if (check.error) throw new Error('无法检查权限');
        if (!check.data) {
          if (isCurrent() && identity.current === uid && authorized.current.get(babyId)?.role === role) {
            growthRecords.delete(babyId);
            authorized.current.delete(babyId);
            avatarCache.current.delete(babyId);
            setBabies(current => current.filter(baby => baby.id !== babyId));
            setAccessRevision(n => n + 1);
            void refreshBabies();
          }
          throw new SyncError('denied');
        }
      }
      if (records.length >= count) return records;
      if (!data.length) throw new Error('记录不完整');
    }
  }, [growthRecords, refreshBabies]);

  const getGrowthRecords = useCallback(async (babyId: string, fresh = false) => {
    if (isSupabase && (!authorized.current.has(babyId) || hiddenBabies(identity.current).includes(babyId))) {
      throw new SyncError('denied');
    }
    return growthRecords.read(babyId, isCurrent => readGrowthRecords(babyId, isCurrent), fresh);
  }, [growthRecords, isSupabase, readGrowthRecords]);

  // All babies share one localStorage array. Serialize the read/check/write across tabs.
  async function localWrite<T>(write: () => T): Promise<T> {
    if (navigator.locks) return navigator.locks.request('growth-log-records', write);
    // Overlapping readwrite transactions on one empty store serialize across tabs.
    // Never copy profiles or measurements to IndexedDB.
    return new Promise<T>((resolve, reject) => {
      const request = indexedDB.open('growth-log-coordination', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('mutex');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        try {
          const tx = db.transaction('mutex', 'readwrite');
          const gate = tx.objectStore('mutex').get('records');
          gate.onsuccess = () => {
            try { resolve(write()); } catch (error) { reject(error); }
          };
          tx.onabort = () => reject(tx.error);
        } catch (error) {
          reject(error);
        } finally {
          db.close();
        }
      };
    });
  }

  function requireLocalBaby(id: string) {
    if (!getLocalBabies().some(baby => (baby.id || baby.recordName) === id)) {
      throw new SyncError('conflict');
    }
  }

  // Don't recreate a measurement deleted elsewhere or overwrite a newer local edit.
  function checkLocalOriginal(original: GrowthRecord) {
    const current = getLocalGrowthRecords(original.babyId).find(row => row.recordName === original.recordName);
    if (!current || Object.keys(changedFields(recordFields(current), recordFields(original))).length) {
      throw new SyncError('conflict');
    }
  }

  const saveRecord = async (record: GrowthRecord, original?: GrowthRecord, importing = false) => {
    const sb = getSupabase();
    const updateCache = growthRecords.prepareUpdate(record.babyId);
    if (!sb) {
      return localWrite(() => {
        requireLocalBaby(record.babyId);
        if (original) checkLocalOriginal(original);
        const saved = saveLocalGrowthRecord(record);
        updateCache(() => getLocalGrowthRecords(record.babyId));
        return saved;
      });
    }
    if (original && (!original.id || original.id !== record.id || original.babyId !== record.babyId)) {
      throw new Error('记录与原始数据不匹配');
    }
    const fields = recordFields(record);
    const action = original ? (importing ? 'import_update' : 'update') : (importing ? 'import' : 'add');
    const result = await write(sb, action, record.babyId, original?.id, original?.version,
      original ? changedFields(fields, recordFields(original)) : fields);
    const saved = { ...record, ...result };
    updateCache(records => mergeSavedRecord(records, saved));
    return saved;
  };

  const removeGrowthRecord = async (record: GrowthRecord) => {
    const sb = getSupabase();
    const updateCache = growthRecords.prepareUpdate(record.babyId);
    if (!sb) {
      return localWrite(() => {
        checkLocalOriginal(record);
        deleteLocalGrowthRecord(record.recordName!);
        updateCache(() => getLocalGrowthRecords(record.babyId));
        return;
      });
    }
    await write(sb, 'delete', record.babyId, record.id, record.version, {});
    updateCache(records => records.filter(row => row.id !== record.id));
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
      addBaby, updateBaby, removeBaby, growthRecords, getGrowthRecords,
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

const serverSnapshot = () => undefined;

export function useGrowthRecords(babyId: string) {
  const { growthRecords } = useData();
  const getSnapshot = useCallback(() => growthRecords.snapshot(babyId), [babyId, growthRecords]);
  return useSyncExternalStore(growthRecords.subscribe, getSnapshot, serverSnapshot);
}
