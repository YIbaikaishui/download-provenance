import { describe, expect, it, vi } from 'vitest';
import { ALL_URLS_ORIGIN, hasOriginAccess } from '../src/shared/permissions';

describe('hasOriginAccess', () => {
  it('queries the <all_urls> origin and returns the result', async () => {
    const contains = vi.fn(async () => true);
    expect(await hasOriginAccess({ contains })).toBe(true);
    expect(contains).toHaveBeenCalledWith({ origins: [ALL_URLS_ORIGIN] });
  });

  it('returns false when the permission is not granted', async () => {
    expect(await hasOriginAccess({ contains: async () => false })).toBe(false);
  });

  it('returns false when the permissions API is missing', async () => {
    expect(await hasOriginAccess(undefined)).toBe(false);
  });

  it('returns false when the check rejects', async () => {
    expect(
      await hasOriginAccess({
        contains: async () => {
          throw new Error('permissions unavailable');
        },
      }),
    ).toBe(false);
  });
});
