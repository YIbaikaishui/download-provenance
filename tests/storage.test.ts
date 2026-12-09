import { describe, expect, it } from 'vitest';
import {
  MAX_RECORDS,
  STORAGE_KEY,
  addRecord,
  capRecords,
  createMemoryStorage,
  deleteRecord,
  getRecords,
  isProvenanceRecord,
  mergeRecords,
  saveRecords,
  updateRecord,
} from '../src/shared/storage';
import type { ProvenanceRecord } from '../src/shared/types';

function makeRecord(overrides: Partial<ProvenanceRecord> = {}): ProvenanceRecord {
  return {
    id: 'r1',
    downloadId: 1,
    filename: 'report.pdf',
    downloadUrl: 'https://example.com/files/report.pdf',
    pageUrl: 'https://example.com/reports',
    pageTitle: 'Reports',
    contextSnippet: 'Quarterly reports',
    domain: 'example.com',
    mime: 'application/pdf',
    fileSize: 1024,
    createdAt: 1_000,
    note: '',
    tags: [],
    ...overrides,
  };
}

describe('storage adapter', () => {
  it('reads an empty store as no records', async () => {
    const adapter = createMemoryStorage();
    expect(await getRecords(adapter)).toEqual([]);
  });

  it('round-trips records through the adapter key', async () => {
    const adapter = createMemoryStorage();
    const record = makeRecord();
    await saveRecords(adapter, [record]);
    expect(await getRecords(adapter)).toEqual([record]);
    expect(await adapter.get(STORAGE_KEY)).toEqual({ [STORAGE_KEY]: [record] });
  });

  it('ignores malformed records in storage', async () => {
    const adapter = createMemoryStorage({
      [STORAGE_KEY]: [makeRecord(), { id: 'broken' }, null, 'nope'],
    });
    const records = await getRecords(adapter);
    expect(records).toHaveLength(1);
    expect(records[0].id).toBe('r1');
  });

  it('validates record shape', () => {
    expect(isProvenanceRecord(makeRecord())).toBe(true);
    expect(isProvenanceRecord({ ...makeRecord(), tags: 'nope' })).toBe(false);
    expect(isProvenanceRecord(null)).toBe(false);
  });
});

describe('record CRUD', () => {
  it('adds a record and keeps it newest first', async () => {
    const adapter = createMemoryStorage();
    await addRecord(adapter, makeRecord({ id: 'old', createdAt: 1 }));
    await addRecord(adapter, makeRecord({ id: 'new', createdAt: 2 }));
    const records = await getRecords(adapter);
    expect(records.map((r) => r.id)).toEqual(['new', 'old']);
  });

  it('updates a record by id and persists the patch', async () => {
    const adapter = createMemoryStorage();
    await addRecord(adapter, makeRecord());
    const updated = await updateRecord(adapter, 'r1', {
      note: 'keep for tax',
      tags: ['tax', '2026'],
    });
    expect(updated?.note).toBe('keep for tax');
    expect(updated?.tags).toEqual(['tax', '2026']);
    const [stored] = await getRecords(adapter);
    expect(stored.note).toBe('keep for tax');
  });

  it('returns null when updating a missing record', async () => {
    const adapter = createMemoryStorage();
    expect(await updateRecord(adapter, 'missing', { note: 'x' })).toBeNull();
  });

  it('deletes a record by id', async () => {
    const adapter = createMemoryStorage();
    await addRecord(adapter, makeRecord({ id: 'a', createdAt: 1 }));
    await addRecord(adapter, makeRecord({ id: 'b', createdAt: 2 }));
    expect(await deleteRecord(adapter, 'a')).toBe(true);
    expect((await getRecords(adapter)).map((r) => r.id)).toEqual(['b']);
    expect(await deleteRecord(adapter, 'a')).toBe(false);
  });
});

describe('FIFO cap', () => {
  it('sorts newest first and slices to the cap', () => {
    const records = [1, 2, 3].map((n) =>
      makeRecord({ id: `r${n}`, createdAt: n }),
    );
    expect(capRecords(records, 2).map((r) => r.id)).toEqual(['r3', 'r2']);
  });

  it(`keeps only the newest ${MAX_RECORDS} records`, async () => {
    const adapter = createMemoryStorage();
    const records = Array.from({ length: MAX_RECORDS + 5 }, (_, i) =>
      makeRecord({ id: `rec-${i}`, downloadId: i, createdAt: i + 1 }),
    );
    const saved = await saveRecords(adapter, records);
    expect(saved).toHaveLength(MAX_RECORDS);
    const ids = new Set(saved.map((r) => r.id));
    expect(ids.has('rec-0')).toBe(false);
    expect(ids.has('rec-4')).toBe(false);
    expect(ids.has('rec-5')).toBe(true);
    expect(ids.has(`rec-${MAX_RECORDS + 4}`)).toBe(true);
    expect(await getRecords(adapter)).toHaveLength(MAX_RECORDS);
  });

  it('evicts the oldest record as new ones are added past the cap', async () => {
    const adapter = createMemoryStorage();
    const seed = Array.from({ length: MAX_RECORDS }, (_, i) =>
      makeRecord({ id: `seed-${i}`, downloadId: i, createdAt: i + 1 }),
    );
    await saveRecords(adapter, seed);
    await addRecord(
      adapter,
      makeRecord({ id: 'fresh', downloadId: 9999, createdAt: MAX_RECORDS + 100 }),
    );
    const records = await getRecords(adapter);
    expect(records).toHaveLength(MAX_RECORDS);
    expect(records[0].id).toBe('fresh');
    expect(records.some((r) => r.id === 'seed-0')).toBe(false);
  });
});

describe('mergeRecords (import)', () => {
  it('merges by id, replacing with the newer copy and dropping invalid rows', async () => {
    const adapter = createMemoryStorage();
    await addRecord(adapter, makeRecord({ id: 'a', note: 'old note', createdAt: 1 }));
    await addRecord(adapter, makeRecord({ id: 'b', note: 'b note', createdAt: 2 }));

    const merged = await mergeRecords(adapter, [
      makeRecord({ id: 'a', note: 'new note', createdAt: 10 }),
      makeRecord({ id: 'c', note: 'c note', createdAt: 3 }),
      { id: 'bad' } as unknown as ProvenanceRecord,
    ]);

    const byId = Object.fromEntries(merged.map((r) => [r.id, r]));
    expect(Object.keys(byId).sort()).toEqual(['a', 'b', 'c']);
    expect(byId.a.note).toBe('new note');
    expect(merged[0].id).toBe('a'); // newest createdAt first
  });
});
