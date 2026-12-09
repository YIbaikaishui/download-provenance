import { describe, expect, it } from 'vitest';
import { formatBytes, relativeTime } from '../src/shared/format';

describe('relativeTime (Chinese)', () => {
  const now = Date.UTC(2026, 11, 9, 12, 0, 0);

  it('shows 刚刚 under 45 seconds, including future timestamps', () => {
    expect(relativeTime(now - 1_000, now)).toBe('刚刚');
    expect(relativeTime(now - 44_000, now)).toBe('刚刚');
    expect(relativeTime(now + 60_000, now)).toBe('刚刚');
  });

  it('shows minutes between 45 seconds and 1 hour', () => {
    expect(relativeTime(now - 45_000, now)).toBe('1 分钟前');
    expect(relativeTime(now - 60_000, now)).toBe('1 分钟前');
    expect(relativeTime(now - 5 * 60_000, now)).toBe('5 分钟前');
    expect(relativeTime(now - 59 * 60_000, now)).toBe('59 分钟前');
  });

  it('shows hours between 1 hour and 1 day', () => {
    expect(relativeTime(now - 60 * 60_000, now)).toBe('1 小时前');
    expect(relativeTime(now - 23 * 60 * 60_000, now)).toBe('23 小时前');
  });

  it('shows days between 1 day and 1 week', () => {
    expect(relativeTime(now - 24 * 60 * 60_000, now)).toBe('1 天前');
    expect(relativeTime(now - 6 * 24 * 60 * 60_000, now)).toBe('6 天前');
  });

  it('shows an absolute Chinese date beyond a week', () => {
    const old = Date.UTC(2026, 0, 15, 12, 0, 0);
    const date = new Date(old);
    expect(relativeTime(old, now)).toBe(
      `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`,
    );
  });
});

describe('formatBytes', () => {
  it('formats sizes and leaves invalid values blank', () => {
    expect(formatBytes(0)).toBe('');
    expect(formatBytes(-1)).toBe('');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
  });
});
