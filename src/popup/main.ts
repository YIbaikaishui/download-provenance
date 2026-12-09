import './style.css';
import { formatBytes, relativeTime } from '../shared/format';
import { ALL_URLS_ORIGIN, hasOriginAccess } from '../shared/permissions';
import { countDomains, filterRecords, topDomains } from '../shared/search';
import {
  createChromeStorage,
  deleteRecord,
  getRecords,
  isProvenanceRecord,
  mergeRecords,
  updateRecord,
} from '../shared/storage';
import type { ProvenanceRecord } from '../shared/types';

const adapter = createChromeStorage();

const searchEl = document.getElementById('search') as HTMLInputElement;
const chipsEl = document.getElementById('chips') as HTMLDivElement;
const listEl = document.getElementById('list') as HTMLElement;
const exportBtn = document.getElementById('export') as HTMLButtonElement;
const importBtn = document.getElementById('import') as HTMLButtonElement;
const fileInput = document.getElementById('file') as HTMLInputElement;
const statusEl = document.getElementById('status') as HTMLSpanElement;
const permissionEl = document.getElementById('permission') as HTMLDivElement;
const permissionTextEl = document.getElementById(
  'permission-text',
) as HTMLSpanElement;
const permissionButton = document.getElementById(
  'permission-button',
) as HTMLButtonElement;

let records: ProvenanceRecord[] = [];
let query = '';
let domainFilter: string | null = null;
let editingId: string | null = null;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function actionButton(
  label: string,
  onClick: () => void,
  options: { disabled?: boolean; danger?: boolean } = {},
): HTMLButtonElement {
  const button = el('button', options.danger ? 'danger' : undefined, label);
  button.type = 'button';
  button.disabled = options.disabled ?? false;
  button.addEventListener('click', onClick);
  return button;
}

function setStatus(text: string): void {
  statusEl.textContent = text;
}

function renderPermission(granted: boolean): void {
  permissionEl.hidden = false;
  permissionEl.classList.toggle('granted', granted);
  permissionButton.hidden = granted;
  permissionTextEl.textContent = granted
    ? '页面内提示已开启'
    : '页面内提示未开启，下载时网页右下角不会出现提示。';
}

async function refreshPermission(): Promise<void> {
  renderPermission(await hasOriginAccess(chrome.permissions));
}

async function requestPermission(): Promise<void> {
  try {
    const granted = await chrome.permissions.request({
      origins: [ALL_URLS_ORIGIN],
    });
    renderPermission(granted);
    setStatus(
      granted ? '页面内提示已开启' : '未获得授权，页面内提示保持关闭',
    );
  } catch {
    setStatus('无法请求授权，请在扩展设置中开启');
  }
}

async function load(): Promise<void> {
  records = await getRecords(adapter);
  render();
}

function render(): void {
  renderChips();
  renderList();
}

function renderChips(): void {
  chipsEl.replaceChildren();

  const all = el('button', 'chip', '全部');
  all.type = 'button';
  if (domainFilter === null) all.classList.add('active');
  all.addEventListener('click', () => {
    domainFilter = null;
    render();
  });
  chipsEl.append(all);

  const chips = topDomains(records, 5);
  if (domainFilter && !chips.some((chip) => chip.domain === domainFilter)) {
    const count =
      countDomains(records).find((chip) => chip.domain === domainFilter)?.count ?? 0;
    chips.unshift({ domain: domainFilter, count });
  }
  for (const chip of chips) {
    const button = el('button', 'chip', `${chip.domain} (${chip.count})`);
    button.type = 'button';
    if (chip.domain === domainFilter) button.classList.add('active');
    button.addEventListener('click', () => {
      domainFilter = domainFilter === chip.domain ? null : chip.domain;
      render();
    });
    chipsEl.append(button);
  }
}

function renderList(): void {
  const visible = filterRecords(records, { query, domain: domainFilter });
  listEl.replaceChildren();

  if (visible.length === 0) {
    listEl.append(
      el(
        'div',
        'empty',
        records.length === 0
          ? '还没有记录任何下载。下载一个文件后，它会连同来源页面一起出现在这里。'
          : '没有找到符合当前搜索的下载记录。',
      ),
    );
    return;
  }

  for (const record of visible) {
    listEl.append(editingId === record.id ? renderEditor(record) : renderRow(record));
  }
}

function renderRow(record: ProvenanceRecord): HTMLElement {
  const card = el('div', 'record');

  const top = el('div', 'row-top');
  top.append(
    el('div', 'filename', record.filename || '(未命名文件)'),
    el('span', 'domain', record.domain || '未知来源'),
    el('span', 'time', relativeTime(record.createdAt)),
  );
  card.append(top);

  if (record.pageTitle) card.append(el('div', 'title', record.pageTitle));

  const notePreview =
    record.note ||
    (record.fileSize
      ? `${formatBytes(record.fileSize)} · ${record.mime || '未知类型'}`
      : '');
  if (notePreview) card.append(el('div', 'note', notePreview));

  if (record.tags.length > 0) {
    const tags = el('div', 'tags');
    for (const tag of record.tags) tags.append(el('span', 'tag', tag));
    card.append(tags);
  }

  const actions = el('div', 'actions');
  actions.append(
    actionButton('打开来源页', () => openSource(record), {
      disabled: !record.pageUrl,
    }),
    actionButton('打开文件位置', () => showFile(record)),
    actionButton('备注与标签', () => {
      editingId = record.id;
      render();
    }),
    actionButton('删除', () => void remove(record), { danger: true }),
  );
  card.append(actions);
  return card;
}

function renderEditor(record: ProvenanceRecord): HTMLElement {
  const card = el('div', 'record');
  const form = el('div', 'editor');

  const noteLabel = el('label', undefined, '备注');
  const noteInput = el('input');
  noteInput.type = 'text';
  noteInput.value = record.note;
  noteInput.placeholder = '为什么下载它？（例如：报销凭证）';
  noteLabel.htmlFor = 'note-editor';

  const tagsLabel = el('label', undefined, '标签（用英文逗号分隔）');
  const tagsInput = el('input');
  tagsInput.type = 'text';
  tagsInput.value = record.tags.join(', ');
  tagsInput.placeholder = '发票, 设计, 参考';

  const save = async (): Promise<void> => {
    const tags = tagsInput.value
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
    await updateRecord(adapter, record.id, {
      note: noteInput.value.trim(),
      tags,
    });
    editingId = null;
    await load();
    setStatus('已保存');
  };

  const cancel = (): void => {
    editingId = null;
    render();
  };

  for (const input of [noteInput, tagsInput]) {
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        void save();
      } else if (event.key === 'Escape') {
        cancel();
      }
    });
  }

  const actions = el('div', 'actions');
  actions.append(
    actionButton('保存', () => void save()),
    actionButton('取消', cancel),
  );

  form.append(noteLabel, noteInput, tagsLabel, tagsInput, actions);
  card.append(form);
  return card;
}

function openSource(record: ProvenanceRecord): void {
  if (!record.pageUrl) return;
  chrome.tabs.create({ url: record.pageUrl }, () => {
    if (chrome.runtime.lastError) setStatus('无法打开来源页');
  });
}

function showFile(record: ProvenanceRecord): void {
  try {
    chrome.downloads.show(record.downloadId);
  } catch {
    setStatus('无法定位文件（文件可能已被移动）');
  }
}

async function remove(record: ProvenanceRecord): Promise<void> {
  await deleteRecord(adapter, record.id);
  await load();
  setStatus('已删除');
}

function exportJson(): void {
  const blob = new Blob([JSON.stringify(records, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `download-provenance-${new Date()
    .toISOString()
    .slice(0, 10)}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus(`已导出 ${records.length} 条记录`);
}

async function importJson(file: File): Promise<void> {
  try {
    const parsed: unknown = JSON.parse(await file.text());
    const incoming = Array.isArray(parsed)
      ? parsed.filter(isProvenanceRecord)
      : [];
    if (incoming.length === 0) {
      setStatus('导入失败：文件中没有有效的记录');
      return;
    }
    records = await mergeRecords(adapter, incoming);
    editingId = null;
    render();
    setStatus(`已导入 ${incoming.length} 条记录`);
  } catch {
    setStatus('导入失败：JSON 格式不正确');
  } finally {
    fileInput.value = '';
  }
}

searchEl.addEventListener('input', () => {
  query = searchEl.value;
  renderList();
});

permissionButton.addEventListener('click', () => {
  void requestPermission();
});

exportBtn.addEventListener('click', exportJson);

importBtn.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) void importJson(file);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.provenance_records) void load();
});

void refreshPermission();
void load();
searchEl.focus();
