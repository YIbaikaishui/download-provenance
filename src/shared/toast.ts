/** How long the in-page toast stays fully visible before it fades out. */
export const TOAST_DURATION_MS = 3000;

/** Fixed id so repeated downloads reuse (and replace) the same element. */
export const TOAST_ELEMENT_ID = 'download-provenance-toast';

/** Label of the button that jumps to the full records page. */
export const TOAST_ACTION_LABEL = '查看记录';

/**
 * Text shown in the page toast, e.g. `已记录来源 · invoice.pdf ← acme.com`.
 * Empty fields fall back to readable Chinese placeholders.
 */
export function buildToastMessage(filename: string, domain: string): string {
  const name = filename.trim() || '文件';
  const source = domain.trim() || '未知来源';
  return `已记录来源 · ${name} ← ${source}`;
}

/**
 * Runs inside the page through `chrome.scripting.executeScript` (isolated
 * world). Chrome serializes only this function's source, so it must be
 * self-contained: every value it needs arrives through `args` and it touches
 * nothing else from module scope. It shows a toast fixed to the bottom right
 * corner with a "查看记录" button that asks the background to open the full
 * records page, then removes the toast after `durationMs` (or immediately on
 * click).
 *
 * The pointer-events split keeps the page usable: the toast body ignores the
 * mouse, only the button accepts clicks.
 */
export function showDownloadToast(
  message: string,
  durationMs: number,
  elementId: string,
): void {
  const previous = document.getElementById(elementId);
  if (previous) previous.remove();

  const toast = document.createElement('div');
  toast.id = elementId;
  toast.textContent = message;
  toast.setAttribute('role', 'status');
  toast.style.cssText = [
    'position: fixed',
    'right: 16px',
    'bottom: 16px',
    'z-index: 2147483647',
    'pointer-events: none',
    'display: flex',
    'align-items: center',
    'gap: 10px',
    'max-width: 380px',
    'padding: 9px 10px 9px 14px',
    'border-radius: 10px',
    'background: rgba(23, 37, 84, 0.94)',
    'color: #ffffff',
    'font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    'box-shadow: 0 8px 28px rgba(2, 6, 23, 0.35)',
    'opacity: 1',
    'transition: opacity 240ms ease',
    'white-space: normal',
  ].join(';');

  const action = document.createElement('button');
  action.type = 'button';
  action.textContent = '查看记录';
  action.setAttribute('aria-label', '打开下载记录页面');
  action.style.cssText = [
    'pointer-events: auto',
    'flex: 0 0 auto',
    'padding: 4px 10px',
    'border: 1px solid rgba(147, 197, 253, 0.55)',
    'border-radius: 8px',
    'background: #2563eb',
    'color: #ffffff',
    'font: inherit',
    'font-size: 12px',
    'line-height: 1.3',
    'white-space: nowrap',
    'cursor: pointer',
  ].join(';');
  action.addEventListener('click', () => {
    try {
      const send = chrome.runtime.sendMessage({ type: 'provenance:open-records' });
      if (send && typeof send.catch === 'function') {
        send.catch(() => undefined);
      }
    } catch {
      // No background receiver: the records page just does not open.
    }
    toast.remove();
  });

  toast.append(action);
  document.body.append(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => {
      toast.remove();
    }, 240);
  }, durationMs);
}
