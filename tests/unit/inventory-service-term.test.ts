import { describe, expect, it } from 'vitest';
import {
  currentServicePeriod,
  describeServiceTerm,
  formatServiceTerm,
  servedSinceDate,
  validateServiceTermParts,
  type ServiceMovement,
} from '../../src/domain/inventory-service-term';

let sequence = 0;
function m(operationDate: string, deltaMilli: number, postedAt = 'T0'): ServiceMovement {
  sequence += 1;
  return { operationId: `op-${String(sequence).padStart(3, '0')}`, operationDate, postedAt, deltaMilli };
}

describe('service period', () => {
  it('has no period without posted movements', () => expect(currentServicePeriod([])).toBeNull());

  it('starts the period at the first receipt and keeps it open', () =>
    expect(currentServicePeriod([m('2024-01-01', 5000)])).toEqual({ start: '2024-01-01', end: null }));

  it('freezes the period when the balance returns to zero', () =>
    expect(currentServicePeriod([m('2024-01-01', 5000), m('2025-01-01', -5000)])).toEqual({
      start: '2024-01-01',
      end: '2025-01-01',
    }));

  it('restarts after a new receipt (spec example)', () => {
    const term = describeServiceTerm({
      movements: [m('2024-01-01', 1000), m('2025-01-01', -1000), m('2025-06-01', 1000)],
      override: null,
      today: '2026-10-04',
    });
    expect(term).toMatchObject({ years: 1, months: 4, days: 3, since: '2025-06-01', until: null, isManual: false });
  });

  it('ignores a transfer (zero delta)', () =>
    expect(currentServicePeriod([m('2024-01-01', 1000), m('2024-05-01', 0)])).toEqual({
      start: '2024-01-01',
      end: null,
    }));

  it('orders by date, then postedAt, then id; zero and receipt on one day start a new period that day', () =>
    expect(
      currentServicePeriod([m('2025-01-01', 1000, 'T2'), m('2024-01-01', 1000, 'T0'), m('2025-01-01', -1000, 'T1')]),
    ).toEqual({ start: '2025-01-01', end: null }));

  it('treats a balance below zero as zero', () =>
    expect(currentServicePeriod([m('2024-01-01', -1000), m('2024-02-01', 2000)])).toEqual({
      start: '2024-02-01',
      end: null,
    }));
});

describe('service term', () => {
  it('measures from servedSince while the override belongs to the period', () =>
    expect(
      describeServiceTerm({
        movements: [m('2026-01-01', 1)],
        override: { periodStart: '2026-01-01', servedSince: '2024-10-04' },
        today: '2026-10-04',
      }),
    ).toMatchObject({ years: 2, months: 0, days: 0, since: '2024-10-04', isManual: true }));

  it('ignores an override bound to another period start', () =>
    expect(
      describeServiceTerm({
        movements: [m('2026-02-01', 1)],
        override: { periodStart: '2026-01-01', servedSince: '2024-10-04' },
        today: '2026-10-04',
      }),
    ).toMatchObject({ since: '2026-02-01', isManual: false }));

  it('counts a frozen term up to the end date', () =>
    expect(
      describeServiceTerm({ movements: [m('2024-01-01', 1), m('2025-01-01', -1)], override: null, today: '2026-10-04' }),
    ).toMatchObject({ years: 1, months: 0, days: 0, until: '2025-01-01' }));

  it('computes the served-since date from entered parts', () =>
    expect(servedSinceDate('2026-10-04', { years: 2, months: 1, days: 3 })).toBe('2024-09-01'));
});

describe('service term parts', () => {
  it('validates the bounds', () => {
    expect(validateServiceTermParts({ years: 101, months: 0, days: 0 }).ok).toBe(false);
    expect(validateServiceTermParts({ years: 0, months: 12, days: 0 }).ok).toBe(false);
    expect(validateServiceTermParts({ years: 0, months: 0, days: 31 }).ok).toBe(false);
    expect(validateServiceTermParts({ years: 0, months: 0, days: 1.5 }).ok).toBe(false);
    expect(validateServiceTermParts({ years: 100, months: 11, days: 30 }).ok).toBe(true);
  });
});

describe('formatServiceTerm', () => {
  it.each([
    [{ years: 1, months: 5, days: 23 }, '1 рік 5 місяців 23 дні'],
    [{ years: 2, months: 2, days: 2 }, '2 роки 2 місяці 2 дні'],
    [{ years: 11, months: 0, days: 21 }, '11 років 21 день'],
    [{ years: 22, months: 1, days: 0 }, '22 роки 1 місяць'],
    [{ years: 0, months: 0, days: 0 }, '0 днів'],
  ])('formats %o as %s', (parts, text) =>
    expect(formatServiceTerm({ ...parts, since: '2020-01-01', until: null, isManual: false })).toBe(text),
  );

  it('formats a missing term', () => expect(formatServiceTerm(null)).toBe('не в експлуатації'));
});
