import { describe, expect, it, vi } from 'vitest';
import {
  handleDownloadChanged,
  handleDownloadCreated,
  isRestrictedUrl,
  readPageContext,
  setupBackground,
  type ChromeApiLike,
  type DownloadDeltaLike,
  type DownloadItemLike,
  type TabLike,
} from '../src/background/index';
import {
  addRecord,
  createMemoryStorage,
  getRecords,
} from '../src/shared/storage';
import type { ProvenanceRecord } from '../src/shared/types';

interface MockOptions {
  tab?: TabLike;
  snippet?: string | Error | null;
}

function createMockChrome(options: MockOptions = {}) {
  const createdListeners: Array<(item: DownloadItemLike) => void> = [];
  const changedListeners: Array<(delta: DownloadDeltaLike) => void> = [];

  const query = vi.fn(async () => (options.tab ? [options.tab] : []));
  const executeScript = vi.fn(async () => {
    if (options.snippet instanceof Error) throw options.snippet;
    return [{ result: options.snippet ?? '' }];
  });

  const api: ChromeApiLike = {
    tabs: { query },
    scripting: { executeScript },
    downloads: {
      onCreated: {
        addListener: (cb) => {
          createdListeners.push(cb);
        },
      },
      onChanged: {
        addListener: (cb) => {
          changedListeners.push(cb);
        },
      },
    },
  };

  return { api, createdListeners, changedListeners, query, executeScript };
}

function makeRecord(overrides: Partial<ProvenanceRecord> = {}): ProvenanceRecord {
  return {
    id: 'seed',
    downloadId: 9,
    filename: 'seed.pdf',
    downloadUrl: 'https://acme.com/seed.pdf',
    pageUrl: 'https://acme.com',
    pageTitle: 'Acme',
    contextSnippet: '',
    domain: 'acme.com',
    mime: 'application/pdf',
    fileSize: 1,
    createdAt: 1,
    note: '',
    tags: [],
    ...overrides,
  };
}

describe('isRestrictedUrl', () => {
  it('flags internal and non-web schemes', () => {
    expect(isRestrictedUrl('chrome://settings')).toBe(true);
    expect(isRestrictedUrl('about:blank')).toBe(true);
    expect(isRestrictedUrl('file:///tmp/a.pdf')).toBe(true);
    expect(isRestrictedUrl('edge://extensions')).toBe(true);
    expect(isRestrictedUrl(undefined)).toBe(true);
  });

  it('allows http and https pages', () => {
    expect(isRestrictedUrl('https://acme.com/a')).toBe(false);
    expect(isRestrictedUrl('http://acme.com/a')).toBe(false);
  });
});

describe('handleDownloadCreated', () => {
  it('records the active tab source, snippet and download details', async () => {
    const adapter = createMemoryStorage();
    const { api } = createMockChrome({
      tab: {
        id: 7,
        url: 'https://www.acme.com/billing',
        title: 'Billing documents',
      },
      snippet: 'Download your monthly invoice',
    });

    const record = await handleDownloadCreated(
      api,
      adapter,
      {
        id: 42,
        url: 'https://cdn.acme.com/files/invoice.pdf',
        filename: 'invoice.pdf',
        mime: 'application/pdf',
        totalBytes: 5000,
        referrer: 'https://acme.com/',
      },
      1_234_567,
    );

    expect(record).toMatchObject({
      downloadId: 42,
      filename: 'invoice.pdf',
      downloadUrl: 'https://cdn.acme.com/files/invoice.pdf',
      pageUrl: 'https://www.acme.com/billing',
      pageTitle: 'Billing documents',
      contextSnippet: 'Download your monthly invoice',
      domain: 'acme.com',
      mime: 'application/pdf',
      fileSize: 5000,
      createdAt: 1_234_567,
      note: '',
      tags: [],
    });
    expect(record?.id).toMatch(/^rec_/);
    expect(await getRecords(adapter)).toHaveLength(1);
  });

  it('degrades silently on restricted pages and falls back to the referrer', async () => {
    const adapter = createMemoryStorage();
    const mock = createMockChrome({
      tab: { id: 3, url: 'chrome://settings', title: 'Settings' },
      snippet: 'should not be used',
    });

    const record = await handleDownloadCreated(mock.api, adapter, {
      id: 5,
      url: 'https://cdn.example.net/a/file.zip',
      filename: 'file.zip',
      referrer: 'https://source.example/post',
    });

    expect(record).not.toBeNull();
    expect(record).toMatchObject({
      pageUrl: 'https://source.example/post',
      pageTitle: '',
      contextSnippet: '',
      domain: 'source.example',
    });
    expect(mock.executeScript).not.toHaveBeenCalled();
  });

  it('keeps the record when snippet injection throws', async () => {
    const adapter = createMemoryStorage();
    const mock = createMockChrome({
      tab: { id: 8, url: 'https://acme.com/page', title: 'Acme' },
      snippet: new Error('Cannot access contents of the page'),
    });

    const record = await handleDownloadCreated(mock.api, adapter, {
      id: 11,
      url: 'https://acme.com/f.pdf',
      filename: 'f.pdf',
    });

    expect(record).not.toBeNull();
    expect(record?.contextSnippet).toBe('');
    expect(mock.executeScript).toHaveBeenCalledTimes(1);
  });

  it('prefers finalUrl and derives a filename from it when missing', async () => {
    const adapter = createMemoryStorage();
    const { api } = createMockChrome();

    const record = await handleDownloadCreated(api, adapter, {
      id: 12,
      url: 'https://acme.com/redirect',
      finalUrl: 'https://cdn.acme.com/path/My%20File.zip',
      referrer: 'https://acme.com/',
    });

    expect(record).toMatchObject({
      downloadUrl: 'https://cdn.acme.com/path/My%20File.zip',
      filename: 'My File.zip',
      pageUrl: 'https://acme.com/',
      pageTitle: '',
      contextSnippet: '',
      domain: 'acme.com',
    });
  });

  it('ignores duplicate onCreated events for the same downloadId', async () => {
    const adapter = createMemoryStorage();
    const { api } = createMockChrome();
    const item: DownloadItemLike = {
      id: 21,
      url: 'https://acme.com/a.zip',
      filename: 'a.zip',
    };

    const first = await handleDownloadCreated(api, adapter, item);
    const second = await handleDownloadCreated(api, adapter, item);

    expect(first).not.toBeNull();
    expect(second).toBeNull();
    expect(await getRecords(adapter)).toHaveLength(1);
  });
});

describe('handleDownloadChanged', () => {
  it('fills in filename, file size and mime when they change', async () => {
    const adapter = createMemoryStorage();
    await addRecord(adapter, makeRecord());

    const updated = await handleDownloadChanged(adapter, {
      id: 9,
      filename: { current: '/Users/me/Downloads/final.pdf' },
      fileSize: { current: 7777 },
      mime: { current: 'application/pdf' },
    });

    expect(updated).toMatchObject({
      downloadId: 9,
      filename: '/Users/me/Downloads/final.pdf',
      fileSize: 7777,
      mime: 'application/pdf',
    });
    const [stored] = await getRecords(adapter);
    expect(stored.filename).toBe('/Users/me/Downloads/final.pdf');
    expect(stored.fileSize).toBe(7777);
  });

  it('returns null for an unknown downloadId', async () => {
    const adapter = createMemoryStorage();
    await addRecord(adapter, makeRecord());
    const result = await handleDownloadChanged(adapter, {
      id: 404,
      filename: { current: 'other.pdf' },
    });
    expect(result).toBeNull();
    expect((await getRecords(adapter))[0].filename).toBe('seed.pdf');
  });

  it('returns null when the delta has no fields we track', async () => {
    const adapter = createMemoryStorage();
    await addRecord(adapter, makeRecord());
    expect(await handleDownloadChanged(adapter, { id: 9 })).toBeNull();
  });
});

describe('readPageContext', () => {
  it('returns the injected snippet', async () => {
    const { api } = createMockChrome({ snippet: 'selected text' });
    expect(
      await readPageContext(api, { id: 1, url: 'https://acme.com/a', title: 'A' }),
    ).toBe('selected text');
  });

  it('returns empty without a tab or tab id', async () => {
    const { api } = createMockChrome();
    expect(await readPageContext(api, undefined)).toBe('');
    expect(await readPageContext(api, { url: 'https://acme.com/a' })).toBe('');
  });

  it('returns empty for a restricted tab without injecting', async () => {
    const mock = createMockChrome({ snippet: 'nope' });
    expect(
      await readPageContext(mock.api, { id: 2, url: 'chrome://extensions' }),
    ).toBe('');
    expect(mock.executeScript).not.toHaveBeenCalled();
  });
});

describe('setupBackground', () => {
  it('registers both download listeners and records end to end', async () => {
    const adapter = createMemoryStorage();
    const mock = createMockChrome({
      tab: { id: 1, url: 'https://acme.com/page', title: 'Acme page' },
      snippet: 'page context',
    });

    setupBackground(mock.api, adapter);
    expect(mock.createdListeners).toHaveLength(1);
    expect(mock.changedListeners).toHaveLength(1);

    mock.createdListeners[0]({
      id: 55,
      url: 'https://acme.com/file.pdf',
      filename: 'file.pdf',
      mime: 'application/pdf',
      totalBytes: 10,
    });

    await vi.waitFor(async () => {
      expect(await getRecords(adapter)).toHaveLength(1);
    });

    mock.changedListeners[0]({ id: 55, fileSize: { current: 99 } });
    await vi.waitFor(async () => {
      const [record] = await getRecords(adapter);
      expect(record.fileSize).toBe(99);
    });

    const [record] = await getRecords(adapter);
    expect(record.pageUrl).toBe('https://acme.com/page');
    expect(record.contextSnippet).toBe('page context');
  });
});
