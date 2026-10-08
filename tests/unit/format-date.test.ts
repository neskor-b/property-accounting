import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime } from '../../src/renderer/lib/format-date';

describe('formatDate', () => {
  it('formats a calendar date', () => expect(formatDate('2026-10-06')).toBe('06.10.2026'));
});

describe('formatDateTime', () => {
  it('formats a timestamp', () =>
    expect(formatDateTime('2026-10-06T09:05:00')).toBe('06.10.2026 09:05'));
});
