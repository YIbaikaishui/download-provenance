import { describe, expect, it, vi } from 'vitest';
import { OPEN_RECORDS_MESSAGE_TYPE } from '../src/shared/messages';
import {
  TOAST_ACTION_LABEL,
  TOAST_DURATION_MS,
  TOAST_ELEMENT_ID,
  buildToastMessage,
  showDownloadToast,
} from '../src/shared/toast';

interface FakeNode {
  id: string;
  textContent: string;
  style: { cssText: string; opacity: string };
  attributes: Record<string, string>;
  children: FakeNode[];
  listeners: Record<string, Array<(event?: unknown) => void>>;
  setAttribute(name: string, value: string): void;
  addEventListener(name: string, callback: (event?: unknown) => void): void;
  append(child: FakeNode): void;
  click(): void;
  remove(): void;
}

interface ScheduledTask {
  callback: () => void;
  delay: number;
}

function createFakeDom() {
  const byId = new Map<string, FakeNode>();
  const appended: FakeNode[] = [];
  const removed: FakeNode[] = [];
  const tasks: ScheduledTask[] = [];

  const document = {
    getElementById(id: string): FakeNode | null {
      return byId.get(id) ?? null;
    },
    createElement(_tag: string): FakeNode {
      const node: FakeNode = {
        id: '',
        textContent: '',
        style: { cssText: '', opacity: '' },
        attributes: {},
        children: [],
        listeners: {},
        setAttribute(name: string, value: string) {
          node.attributes[name] = value;
        },
        addEventListener(name: string, callback: (event?: unknown) => void) {
          (node.listeners[name] ??= []).push(callback);
        },
        append(child: FakeNode) {
          node.children.push(child);
        },
        click() {
          for (const callback of node.listeners.click ?? []) callback();
        },
        remove() {
          byId.delete(node.id);
          removed.push(node);
        },
      };
      return node;
    },
    body: {
      append(node: FakeNode) {
        byId.set(node.id, node);
        appended.push(node);
      },
    },
  };

  const setTimeout = (callback: () => void, delay: number): number => {
    tasks.push({ callback, delay });
    return tasks.length;
  };

  return { document, setTimeout, byId, appended, removed, tasks };
}

/** Evaluate the showDownloadToast source the way Chrome would: alone, with
 * only the globals it is allowed to touch supplied as parameters. */
function loadInjectedToast(chromeMock?: unknown) {
  const dom = createFakeDom();
  const make = new Function(
    'document',
    'setTimeout',
    'chrome',
    `return (${showDownloadToast.toString()})`,
  ) as unknown as (
    document: unknown,
    setTimeout: unknown,
    chrome: unknown,
  ) => typeof showDownloadToast;
  const fn = make(dom.document, dom.setTimeout, chromeMock);
  return { fn, dom };
}

describe('buildToastMessage', () => {
  it('formats the filename and domain', () => {
    expect(buildToastMessage('invoice.pdf', 'acme.com')).toBe(
      '已记录来源 · invoice.pdf ← acme.com',
    );
  });

  it('trims values and falls back to readable placeholders', () => {
    expect(buildToastMessage('  report.zip  ', ' docs.acme.com ')).toBe(
      '已记录来源 · report.zip ← docs.acme.com',
    );
    expect(buildToastMessage('', '')).toBe('已记录来源 · 文件 ← 未知来源');
  });

  it('exposes the configured duration and element id', () => {
    expect(TOAST_DURATION_MS).toBe(3000);
    expect(TOAST_ELEMENT_ID).toBe('download-provenance-toast');
  });
});

describe('showDownloadToast (serialized injection function)', () => {
  it('is a self-contained function Chrome can serialize', () => {
    const source = showDownloadToast.toString();
    expect(source).not.toMatch(/TOAST_|buildToastMessage/);
    expect(typeof new Function(`return (${source})`)).toBe('function');
  });

  it('renders a fixed, non-interactive toast and removes it after fading', () => {
    const { fn, dom } = loadInjectedToast();

    fn('已记录来源 · invoice.pdf ← acme.com', TOAST_DURATION_MS, 'provenance-toast');

    expect(dom.appended).toHaveLength(1);
    const [toast] = dom.appended;
    expect(toast.textContent).toBe('已记录来源 · invoice.pdf ← acme.com');
    expect(toast.attributes.role).toBe('status');
    expect(toast.style.cssText).toContain('position: fixed');
    expect(toast.style.cssText).toContain('right: 16px');
    expect(toast.style.cssText).toContain('bottom: 16px');
    expect(toast.style.cssText).toContain('pointer-events: none');
    expect(toast.style.cssText).toContain('z-index: 2147483647');
    expect(toast.style.cssText).toContain('opacity: 1');

    expect(dom.tasks).toHaveLength(1);
    expect(dom.tasks[0].delay).toBe(3000);

    dom.tasks[0].callback();
    expect(toast.style.opacity).toBe('0');
    expect(dom.tasks).toHaveLength(2);
    expect(dom.tasks[1].delay).toBe(240);

    dom.tasks[1].callback();
    expect(dom.byId.has('provenance-toast')).toBe(false);
    expect(dom.removed).toEqual([toast]);
  });

  it('replaces an existing toast instead of stacking them', () => {
    const { fn, dom } = loadInjectedToast();

    fn('first', TOAST_DURATION_MS, TOAST_ELEMENT_ID);
    fn('second', TOAST_DURATION_MS, TOAST_ELEMENT_ID);

    expect(dom.removed).toHaveLength(1);
    expect(dom.removed[0].textContent).toBe('first');
    expect(dom.byId.size).toBe(1);
    expect(dom.byId.get(TOAST_ELEMENT_ID)?.textContent).toBe('second');
  });
});

describe('toast "查看记录" action', () => {
  it('embeds the same message type the background listens for', () => {
    expect(showDownloadToast.toString()).toContain(OPEN_RECORDS_MESSAGE_TYPE);
  });

  it('appends a clickable button while the toast body stays click-through', () => {
    const { fn, dom } = loadInjectedToast();

    fn('已记录来源 · invoice.pdf ← acme.com', TOAST_DURATION_MS, TOAST_ELEMENT_ID);
    const [toast] = dom.appended;
    expect(toast.children).toHaveLength(1);

    const [action] = toast.children;
    expect(action.textContent).toBe(TOAST_ACTION_LABEL);
    expect(action.attributes['aria-label']).toBe('打开下载记录页面');
    expect(action.style.cssText).toContain('pointer-events: auto');
    expect(action.style.cssText).toContain('cursor: pointer');
  });

  it('sends the open-records message and dismisses the toast on click', () => {
    const sendMessage = vi.fn(() => Promise.resolve(true));
    const { fn, dom } = loadInjectedToast({ runtime: { sendMessage } });

    fn('已记录来源 · a.zip ← acme.com', TOAST_DURATION_MS, TOAST_ELEMENT_ID);
    const [toast] = dom.appended;
    toast.children[0].click();

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({ type: OPEN_RECORDS_MESSAGE_TYPE });
    expect(dom.removed).toEqual([toast]);
  });

  it('survives a missing background receiver and a rejected send', () => {
    const throwing = vi.fn(() => {
      throw new Error('Extension context invalidated');
    });
    const first = loadInjectedToast({ runtime: { sendMessage: throwing } });
    first.fn('msg', TOAST_DURATION_MS, TOAST_ELEMENT_ID);
    expect(() => first.dom.appended[0].children[0].click()).not.toThrow();
    expect(first.dom.removed).toHaveLength(1);

    const rejecting = vi.fn(() => Promise.reject(new Error('No receiving end')));
    const second = loadInjectedToast({ runtime: { sendMessage: rejecting } });
    second.fn('msg', TOAST_DURATION_MS, TOAST_ELEMENT_ID);
    expect(() => second.dom.appended[0].children[0].click()).not.toThrow();
    expect(rejecting).toHaveBeenCalledTimes(1);
  });
});
