import type { GrowthRecord } from './types';

interface RecordSnapshot {
  records?: GrowthRecord[];
  failed?: boolean;
  slow?: boolean;
}

interface CacheEntry {
  snapshot: RecordSnapshot;
  lastReadAt?: number;
  pending?: Promise<GrowthRecord[]>;
}

export class GrowthRecordCache {
  private entries = new Map<string, CacheEntry>();
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  snapshot = (babyId: string) => this.entries.get(babyId)?.snapshot;

  lastReadAt = (babyId: string) => this.entries.get(babyId)?.lastReadAt;

  private publish() {
    for (const listener of this.listeners) listener();
  }

  private entry(babyId: string): CacheEntry {
    let entry = this.entries.get(babyId);
    if (!entry) {
      entry = { snapshot: {} };
      this.entries.set(babyId, entry);
    }
    return entry;
  }

  async read(babyId: string, load: (isCurrent: () => boolean) => Promise<GrowthRecord[]>, fresh = false) {
    const entry = this.entry(babyId);
    if (!fresh && entry.pending) return entry.pending;
    if (entry.snapshot.failed || entry.snapshot.slow) {
      entry.snapshot = { records: entry.snapshot.records };
      this.publish();
    }
    const isCurrent = () => this.entries.get(babyId) === entry && entry.pending === request;
    const timer = setTimeout(() => {
      if (!isCurrent()) return;
      entry.snapshot = { ...entry.snapshot, slow: true };
      this.publish();
    }, 3000);
    const request = Promise.resolve().then(() => load(isCurrent)).then(records => {
      if (!isCurrent()) throw new Error('记录读取已失效');
      entry.lastReadAt = Date.now();
      entry.snapshot = { records };
      this.publish();
      return records;
    }).catch(error => {
      if (isCurrent()) {
        entry.snapshot = { records: entry.snapshot.records, failed: true };
        this.publish();
      }
      throw error;
    }).finally(() => {
      clearTimeout(timer);
      if (isCurrent()) entry.pending = undefined;
    });
    entry.pending = request;
    return request;
  }

  prepareUpdate(babyId: string) {
    const entry = this.entry(babyId);
    return (update: (records: GrowthRecord[]) => GrowthRecord[]) => {
      if (this.entries.get(babyId) !== entry) return;
      // An earlier read may contain the version from before the confirmed write.
      entry.pending = undefined;
      const { records } = entry.snapshot;
      if (records) {
        entry.snapshot = { records: update(records) };
        this.publish();
      }
    };
  }

  delete(babyId: string) {
    if (this.entries.delete(babyId)) this.publish();
  }

  clear() {
    this.entries.clear();
    this.publish();
  }
}
