import type { GrowthRecord } from './types';

interface RecordSnapshot {
  records?: GrowthRecord[];
  failed?: boolean;
}

interface CacheEntry {
  snapshot: RecordSnapshot;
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
    if (entry.snapshot.failed) {
      entry.snapshot = { records: entry.snapshot.records };
      this.publish();
    }
    const isCurrent = () => this.entries.get(babyId) === entry && entry.pending === request;
    const request = Promise.resolve().then(() => load(isCurrent)).then(records => {
      if (!isCurrent()) throw new Error('记录读取已失效');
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
