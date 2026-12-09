/** The optional host permission that enables page-injected feedback. */
export const ALL_URLS_ORIGIN = '<all_urls>';

/** Minimal surface of `chrome.permissions` so tests can inject a mock. */
export interface PermissionsApiLike {
  contains(permissions: { origins?: string[] }): Promise<boolean>;
}

/**
 * Whether the extension currently holds the `<all_urls>` host permission.
 * Missing API, rejections and errors all degrade to `false` so callers can
 * silently skip page injection.
 */
export async function hasOriginAccess(
  api: PermissionsApiLike | undefined,
): Promise<boolean> {
  if (!api || typeof api.contains !== 'function') return false;
  try {
    return await api.contains({ origins: [ALL_URLS_ORIGIN] });
  } catch {
    return false;
  }
}
