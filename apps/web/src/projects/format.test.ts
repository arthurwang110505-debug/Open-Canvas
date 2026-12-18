import { describe, expect, it } from 'vitest';

import { formatRelativeTime } from './format';

const now = new Date('2026-12-12T12:00:00.000Z');

describe('formatRelativeTime', () => {
  it('describes recent moments in plain language', () => {
    expect(formatRelativeTime('2026-12-12T11:59:40.000Z', now)).toBe('Just now');
    expect(formatRelativeTime('2026-12-12T11:30:00.000Z', now)).toBe('30 minutes ago');
    expect(formatRelativeTime('2026-12-12T11:00:00.000Z', now)).toBe('1 hour ago');
    expect(formatRelativeTime('2026-12-11T12:00:00.000Z', now)).toBe('1 day ago');
    expect(formatRelativeTime('2026-12-09T12:00:00.000Z', now)).toBe('3 days ago');
  });

  it('falls back to an absolute date beyond a week and ignores garbage', () => {
    expect(formatRelativeTime('2026-11-01T12:00:00.000Z', now)).toBe('Nov 1, 2026, 12:00 PM');
    expect(formatRelativeTime('not-a-date', now)).toBe('');
  });
});
