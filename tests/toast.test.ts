import { describe, expect, it } from 'vitest';
import {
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
  setAttribute(name: string, value: string): void;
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
        setAttribute(name: string, value: string) {
          node.attributes[name] = value;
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
function loadInjectedToast() {
  const dom = createFakeDom();
  const make = new Function(
    'document',
    'setTimeout',
    `return (${showDownloadToast.toString()})`,
  ) as unknown as (
    document: unknown,
    setTimeout: unknown,
  ) => typeof showDownloadToast;
  const fn = make(dom.document, dom.setTimeout);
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
