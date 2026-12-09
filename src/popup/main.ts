import './style.css';
import { formatBytes, relativeTime } from '../shared/format';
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

  const all = el('button', 'chip', 'All');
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
          ? 'No downloads recorded yet. Download a file and it will appear here with its source page.'
          : 'No downloads match this search.',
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
    el('div', 'filename', record.filename || '(unnamed file)'),
    el('span', 'domain', record.domain || 'unknown'),
    el('span', 'time', relativeTime(record.createdAt)),
  );
  card.append(top);

  if (record.pageTitle) card.append(el('div', 'title', record.pageTitle));

  const notePreview =
    record.note ||
    (record.fileSize ? `${formatBytes(record.fileSize)} · ${record.mime || 'unknown type'}` : '');
  if (notePreview) card.append(el('div', 'note', notePreview));

  if (record.tags.length > 0) {
    const tags = el('div', 'tags');
    for (const tag of record.tags) tags.append(el('span', 'tag', tag));
    card.append(tags);
  }

  const actions = el('div', 'actions');
  actions.append(
    actionButton('Open Source', () => openSource(record), {
      disabled: !record.pageUrl,
    }),
    actionButton('Show File', () => showFile(record)),
    actionButton('Edit Note / Tags', () => {
      editingId = record.id;
      render();
    }),
    actionButton('Delete', () => void remove(record), { danger: true }),
  );
  card.append(actions);
  return card;
}

function renderEditor(record: ProvenanceRecord): HTMLElement {
  const card = el('div', 'record');
  const form = el('div', 'editor');

  const noteLabel = el('label', undefined, 'Note');
  const noteInput = el('input');
  noteInput.type = 'text';
  noteInput.value = record.note;
  noteInput.placeholder = 'Why did you download this?';
  noteLabel.htmlFor = 'note-editor';

  const tagsLabel = el('label', undefined, 'Tags (comma separated)');
  const tagsInput = el('input');
  tagsInput.type = 'text';
  tagsInput.value = record.tags.join(', ');
  tagsInput.placeholder = 'invoice, design, reference';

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
    setStatus('Saved');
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
    actionButton('Save', () => void save()),
    actionButton('Cancel', cancel),
  );

  form.append(noteLabel, noteInput, tagsLabel, tagsInput, actions);
  card.append(form);
  return card;
}

function openSource(record: ProvenanceRecord): void {
  if (!record.pageUrl) return;
  chrome.tabs.create({ url: record.pageUrl }, () => {
    if (chrome.runtime.lastError) setStatus('Could not open source page');
  });
}

function showFile(record: ProvenanceRecord): void {
  try {
    chrome.downloads.show(record.downloadId);
  } catch {
    setStatus('Could not show file (it may have been moved)');
  }
}

async function remove(record: ProvenanceRecord): Promise<void> {
  await deleteRecord(adapter, record.id);
  await load();
  setStatus('Deleted');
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
  setStatus(`Exported ${records.length} record${records.length === 1 ? '' : 's'}`);
}

async function importJson(file: File): Promise<void> {
  try {
    const parsed: unknown = JSON.parse(await file.text());
    const incoming = Array.isArray(parsed)
      ? parsed.filter(isProvenanceRecord)
      : [];
    if (incoming.length === 0) {
      setStatus('Import failed: no valid records in file');
      return;
    }
    records = await mergeRecords(adapter, incoming);
    editingId = null;
    render();
    setStatus(`Imported ${incoming.length} record${incoming.length === 1 ? '' : 's'}`);
  } catch {
    setStatus('Import failed: invalid JSON');
  } finally {
    fileInput.value = '';
  }
}

searchEl.addEventListener('input', () => {
  query = searchEl.value;
  renderList();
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

void load();
searchEl.focus();
