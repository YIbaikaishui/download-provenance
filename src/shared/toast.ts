/** How long the in-page toast stays fully visible before it fades out. */
export const TOAST_DURATION_MS = 3000;

/** Fixed id so repeated downloads reuse (and replace) the same element. */
export const TOAST_ELEMENT_ID = 'download-provenance-toast';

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
 * Runs inside the page through `chrome.scripting.executeScript`. Chrome
 * serializes only this function's source, so it must be self-contained:
 * every value it needs arrives through `args` and it touches nothing else
 * from module scope. It shows a non-interactive toast fixed to the bottom
 * right corner, then removes it after `durationMs`.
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
    'max-width: 360px',
    'padding: 10px 14px',
    'border-radius: 10px',
    'background: rgba(28, 25, 23, 0.92)',
    'color: #ffffff',
    'font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    'box-shadow: 0 6px 24px rgba(0, 0, 0, 0.28)',
    'opacity: 1',
    'transition: opacity 240ms ease',
    'white-space: normal',
  ].join(';');

  document.body.append(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => {
      toast.remove();
    }, 240);
  }, durationMs);
}
