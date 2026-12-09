import {
  addRecord,
  createChromeStorage,
  getRecords,
  saveRecords,
  type StorageAdapter,
} from '../shared/storage';
import { extractDomain } from '../shared/search';
import {
  hasOriginAccess,
  type PermissionsApiLike,
} from '../shared/permissions';
import {
  buildToastMessage,
  showDownloadToast,
  TOAST_DURATION_MS,
  TOAST_ELEMENT_ID,
} from '../shared/toast';
import {
  isOpenRecordsMessage,
  RECORDS_PAGE_PATH,
} from '../shared/messages';
import type { ProvenanceRecord } from '../shared/types';

export interface DownloadItemLike {
  id: number;
  url?: string;
  finalUrl?: string;
  filename?: string;
  mime?: string;
  totalBytes?: number;
  referrer?: string;
  startTime?: string;
}

export interface DownloadDeltaLike {
  id: number;
  filename?: { current?: string; previous?: string };
  fileSize?: { current?: number; previous?: number };
  mime?: { current?: string; previous?: string };
}

export interface TabLike {
  id?: number;
  url?: string;
  title?: string;
  windowId?: number;
}

export interface CreateTabInfo {
  url?: string;
  active?: boolean;
}

export interface MessageListener {
  (message: unknown): boolean | void;
}

/** Minimal surface of the chrome APIs used here, so tests can inject a mock. */
export interface ChromeApiLike {
  tabs: {
    query(info: Record<string, unknown>): Promise<TabLike[]>;
    /** Optional so record-only mocks keep working; used by the records entry. */
    create?(
      info: CreateTabInfo,
    ): Promise<TabLike | undefined> | undefined;
  };
  scripting: {
    executeScript(details: {
      target: { tabId: number };
      func: (...args: never[]) => unknown;
      args?: unknown[];
    }): Promise<Array<{ result?: unknown }> | undefined>;
  };
  /** Optional so mocks without the permissions API degrade to "not granted". */
  permissions?: PermissionsApiLike;
  runtime?: {
    getURL?(path: string): string;
    onMessage?: { addListener(cb: MessageListener): void };
  };
  windows?: {
    update?(windowId: number, info: { focused?: boolean }): Promise<unknown> | undefined;
  };
  downloads: {
    onCreated: { addListener(cb: (item: DownloadItemLike) => void): void };
    onChanged: { addListener(cb: (delta: DownloadDeltaLike) => void): void };
  };
}

const RESTRICTED_PREFIX = /^(chrome|edge|about|devtools|view-source|chrome-extension|moz-extension|file):/i;

export function isRestrictedUrl(url: string | undefined | null): boolean {
  if (!url) return true;
  return RESTRICTED_PREFIX.test(url);
}

function makeId(): string {
  return `rec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function filenameFromUrl(url: string): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    const last = parsed.pathname.split('/').filter(Boolean).pop() ?? '';
    return decodeURIComponent(last);
  } catch {
    return '';
  }
}

export async function getActiveTab(
  chromeApi: ChromeApiLike,
): Promise<TabLike | undefined> {
  try {
    const tabs = await chromeApi.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    return tabs?.[0];
  } catch {
    return undefined;
  }
}

/**
 * Read the current page's selected text or meta description. Restricted
 * pages (chrome://, about:, …), a missing `<all_urls>` grant and any
 * injection failure degrade to ''.
 */
export async function readPageContext(
  chromeApi: ChromeApiLike,
  tab: TabLike | undefined,
): Promise<string> {
  if (!tab || typeof tab.id !== 'number' || isRestrictedUrl(tab.url)) return '';
  if (!(await hasOriginAccess(chromeApi.permissions))) return '';
  try {
    const results = await chromeApi.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const selected = (window.getSelection()?.toString() ?? '').trim();
        const description = (
          document
            .querySelector('meta[name="description"]')
            ?.getAttribute('content') ?? ''
        ).trim();
        return (selected || description).slice(0, 280);
      },
    });
    const value = results?.[0]?.result;
    return typeof value === 'string' ? value : '';
  } catch {
    return '';
  }
}

/**
 * Inject the one-shot "已记录来源" toast into the source tab. Skipped
 * silently when the tab cannot be scripted or `<all_urls>` was not granted.
 * Returns whether the injection was attempted successfully.
 */
export async function showToastForRecord(
  chromeApi: ChromeApiLike,
  tab: TabLike | undefined,
  record: Pick<ProvenanceRecord, 'filename' | 'domain'>,
): Promise<boolean> {
  if (!tab || typeof tab.id !== 'number' || isRestrictedUrl(tab.url)) return false;
  if (!(await hasOriginAccess(chromeApi.permissions))) return false;
  try {
    await chromeApi.scripting.executeScript({
      target: { tabId: tab.id },
      func: showDownloadToast,
      args: [
        buildToastMessage(record.filename, record.domain),
        TOAST_DURATION_MS,
        TOAST_ELEMENT_ID,
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export async function handleDownloadCreated(
  chromeApi: ChromeApiLike,
  adapter: StorageAdapter,
  item: DownloadItemLike,
  now: number = Date.now(),
): Promise<ProvenanceRecord | null> {
  if (!item || typeof item.id !== 'number') return null;

  // onCreated can fire more than once for the same download (e.g. retries).
  const existing = await getRecords(adapter);
  if (existing.some((record) => record.downloadId === item.id)) return null;

  const tab = await getActiveTab(chromeApi);
  const downloadUrl = item.finalUrl || item.url || '';
  const tabUrl = tab?.url && !isRestrictedUrl(tab.url) ? tab.url : '';
  const pageUrl = tabUrl || item.referrer || '';
  const contextSnippet = await readPageContext(chromeApi, tab);

  const record: ProvenanceRecord = {
    id: makeId(),
    downloadId: item.id,
    filename: item.filename || filenameFromUrl(downloadUrl),
    downloadUrl,
    pageUrl,
    pageTitle: tabUrl ? tab?.title ?? '' : '',
    contextSnippet,
    domain:
      extractDomain(pageUrl) ||
      extractDomain(downloadUrl) ||
      extractDomain(item.referrer),
    mime: item.mime ?? '',
    fileSize:
      typeof item.totalBytes === 'number' && item.totalBytes > 0
        ? item.totalBytes
        : 0,
    createdAt: now,
    note: '',
    tags: [],
  };

  const records = await addRecord(adapter, record);
  const saved = records.find((r) => r.id === record.id) ?? null;
  if (saved) await showToastForRecord(chromeApi, tab, saved);
  return saved;
}

export async function handleDownloadChanged(
  adapter: StorageAdapter,
  delta: DownloadDeltaLike,
): Promise<ProvenanceRecord | null> {
  if (!delta || typeof delta.id !== 'number') return null;

  const patch: Partial<ProvenanceRecord> = {};
  if (delta.filename?.current) patch.filename = String(delta.filename.current);
  if (typeof delta.fileSize?.current === 'number') {
    patch.fileSize = delta.fileSize.current;
  }
  if (delta.mime?.current) patch.mime = String(delta.mime.current);
  if (Object.keys(patch).length === 0) return null;

  const records = await getRecords(adapter);
  const index = records.findIndex((r) => r.downloadId === delta.id);
  if (index === -1) return null;

  const updated: ProvenanceRecord = { ...records[index], ...patch };
  records[index] = updated;
  await saveRecords(adapter, records);
  return updated;
}

/**
 * Open the full records page in a new tab and bring the window it lands in to
 * the front. Called when the toast's "查看记录" button sends its message.
 * Returns whether a tab was created (missing API or an error degrades to false).
 */
export async function openRecordsPage(
  chromeApi: ChromeApiLike,
): Promise<boolean> {
  if (typeof chromeApi.tabs.create !== 'function') return false;
  try {
    const url = chromeApi.runtime?.getURL?.(RECORDS_PAGE_PATH) ?? RECORDS_PAGE_PATH;
    const tab = await chromeApi.tabs.create({ url, active: true });
    if (
      tab &&
      typeof tab.windowId === 'number' &&
      typeof chromeApi.windows?.update === 'function'
    ) {
      try {
        await chromeApi.windows.update(tab.windowId, { focused: true });
      } catch {
        // The tab is already active; window focus is a best-effort extra.
      }
    }
    return true;
  } catch {
    return false;
  }
}

/** Handle messages from the in-page toast; ignore everything else. */
export async function handleRuntimeMessage(
  chromeApi: ChromeApiLike,
  message: unknown,
): Promise<boolean> {
  if (!isOpenRecordsMessage(message)) return false;
  return openRecordsPage(chromeApi);
}

/** Wire the listeners. Every handler swallows its own errors. */
export function setupBackground(
  chromeApi: ChromeApiLike,
  adapter: StorageAdapter,
): void {
  chromeApi.downloads.onCreated.addListener((item) => {
    void handleDownloadCreated(chromeApi, adapter, item).catch(() => undefined);
  });
  chromeApi.downloads.onChanged.addListener((delta) => {
    void handleDownloadChanged(adapter, delta).catch(() => undefined);
  });
  chromeApi.runtime?.onMessage?.addListener((message) => {
    void handleRuntimeMessage(chromeApi, message).catch(() => undefined);
  });
}

// Service worker entry: register the real listeners when running in Chrome.
if (typeof chrome !== 'undefined' && chrome.downloads?.onCreated) {
  setupBackground(chrome as unknown as ChromeApiLike, createChromeStorage());
}
