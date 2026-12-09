import type { ProvenanceRecord } from './types';

export const STORAGE_KEY = 'provenance_records';
export const MAX_RECORDS = 2000;

export interface StorageAdapter {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

/** In-memory adapter used by unit tests and as a safe fallback. */
export function createMemoryStorage(initial?: Record<string, unknown>): StorageAdapter {
  let store: Record<string, unknown> = { ...(initial ?? {}) };
  return {
    async get(key: string) {
      return Object.prototype.hasOwnProperty.call(store, key) ? { [key]: store[key] } : {};
    },
    async set(items: Record<string, unknown>) {
      store = { ...store, ...items };
    },
  };
}

/** chrome.storage.local adapter. Packaged extension only. */
export function createChromeStorage(): StorageAdapter {
  return {
    get(key: string) {
      return new Promise((resolve, reject) => {
        chrome.storage.local.get(key, (items) => {
          const err = chrome.runtime?.lastError;
          if (err) reject(new Error(err.message));
          else resolve((items ?? {}) as Record<string, unknown>);
        });
      });
    },
    set(items: Record<string, unknown>) {
      return new Promise((resolve, reject) => {
        chrome.storage.local.set(items, () => {
          const err = chrome.runtime?.lastError;
          if (err) reject(new Error(err.message));
          else resolve();
        });
      });
    },
  };
}

export function isProvenanceRecord(value: unknown): value is ProvenanceRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.downloadId === 'number' &&
    typeof r.filename === 'string' &&
    typeof r.downloadUrl === 'string' &&
    typeof r.pageUrl === 'string' &&
    typeof r.pageTitle === 'string' &&
    typeof r.contextSnippet === 'string' &&
    typeof r.domain === 'string' &&
    typeof r.mime === 'string' &&
    typeof r.fileSize === 'number' &&
    typeof r.createdAt === 'number' &&
    typeof r.note === 'string' &&
    Array.isArray(r.tags) &&
    r.tags.every((t) => typeof t === 'string')
  );
}

/** Newest first, capped at `max` (FIFO eviction of the oldest records). */
export function capRecords(
  records: readonly ProvenanceRecord[],
  max: number = MAX_RECORDS,
): ProvenanceRecord[] {
  return [...records].sort((a, b) => b.createdAt - a.createdAt).slice(0, max);
}

export async function getRecords(adapter: StorageAdapter): Promise<ProvenanceRecord[]> {
  const stored = await adapter.get(STORAGE_KEY);
  const value = stored[STORAGE_KEY];
  if (!Array.isArray(value)) return [];
  return value.filter(isProvenanceRecord);
}

export async function saveRecords(
  adapter: StorageAdapter,
  records: readonly ProvenanceRecord[],
): Promise<ProvenanceRecord[]> {
  const capped = capRecords(records);
  await adapter.set({ [STORAGE_KEY]: capped });
  return capped;
}

export async function addRecord(
  adapter: StorageAdapter,
  record: ProvenanceRecord,
): Promise<ProvenanceRecord[]> {
  const records = await getRecords(adapter);
  return saveRecords(adapter, [record, ...records]);
}

export async function updateRecord(
  adapter: StorageAdapter,
  id: string,
  patch: Partial<Omit<ProvenanceRecord, 'id' | 'downloadId'>>,
): Promise<ProvenanceRecord | null> {
  const records = await getRecords(adapter);
  const index = records.findIndex((r) => r.id === id);
  if (index === -1) return null;
  const updated: ProvenanceRecord = { ...records[index], ...patch };
  records[index] = updated;
  await saveRecords(adapter, records);
  return updated;
}

export async function deleteRecord(
  adapter: StorageAdapter,
  id: string,
): Promise<boolean> {
  const records = await getRecords(adapter);
  const next = records.filter((r) => r.id !== id);
  if (next.length === records.length) return false;
  await saveRecords(adapter, next);
  return true;
}

export async function findByDownloadId(
  adapter: StorageAdapter,
  downloadId: number,
): Promise<ProvenanceRecord | null> {
  const records = await getRecords(adapter);
  return records.find((r) => r.downloadId === downloadId) ?? null;
}

/** Merge imported records by id, newest first, capped. Returns the saved set. */
export async function mergeRecords(
  adapter: StorageAdapter,
  incoming: readonly ProvenanceRecord[],
): Promise<ProvenanceRecord[]> {
  const existing = await getRecords(adapter);
  const byId = new Map<string, ProvenanceRecord>();
  for (const record of [...existing, ...incoming]) {
    if (!isProvenanceRecord(record)) continue;
    const previous = byId.get(record.id);
    if (!previous || record.createdAt >= previous.createdAt) byId.set(record.id, record);
  }
  return saveRecords(adapter, [...byId.values()]);
}
