import { describe, expect, it } from 'vitest';
import {
  currentServicePeriod,
  describeServiceState,
  describeServiceTerm,
  formatServiceState,
  formatServiceTerm,
  serviceStartRefusal,
  servedSinceDate,
  validateServedSince,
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

describe('service state', () => {
  const open = [m('2025-06-01', 1000)];
  const closed = [m('2024-01-01', 1), m('2025-01-01', -1)];
  it('is NONE without a period', () =>
    expect(describeServiceState({ movements: [], start: null, today: '2026-10-04' })).toEqual({ kind: 'NONE' }));
  it('is STORED in an open period without a start', () =>
    expect(describeServiceState({ movements: open, start: null, today: '2026-10-04' })).toEqual({ kind: 'STORED' }));
  it('is IN_SERVICE from servedSince (spec example)', () =>
    expect(describeServiceState({ movements: open, start: { periodStart: '2025-06-01', servedSince: '2025-06-01' }, today: '2026-10-04' }))
      .toEqual({ kind: 'IN_SERVICE', term: { years: 1, months: 4, days: 3 }, since: '2025-06-01' }));
  it('counts a servedSince before the period (used property)', () =>
    expect(describeServiceState({ movements: open, start: { periodStart: '2025-06-01', servedSince: '2024-10-04' }, today: '2026-10-04' }))
      .toMatchObject({ kind: 'IN_SERVICE', term: { years: 2, months: 0, days: 0 } }));
  it('is WITHDRAWN with the term frozen at the period end', () =>
    expect(describeServiceState({ movements: closed, start: { periodStart: '2024-01-01', servedSince: '2024-01-01' }, today: '2026-10-04' }))
      .toEqual({ kind: 'WITHDRAWN', term: { years: 1, months: 0, days: 0 }, since: '2024-01-01', withdrawnOn: '2025-01-01' }));
  it('is NONE in a closed period without a start', () =>
    expect(describeServiceState({ movements: closed, start: null, today: '2026-10-04' })).toEqual({ kind: 'NONE' }));
  it('a start of another period does not apply', () =>
    expect(describeServiceState({ movements: [...closed, m('2025-06-01', 1)], start: { periodStart: '2024-01-01', servedSince: '2024-01-01' }, today: '2026-10-04' }))
      .toEqual({ kind: 'STORED' }));
  it('refuses to start anything but STORED', () => {
    expect(serviceStartRefusal({ kind: 'STORED' })).toBeNull();
    expect(serviceStartRefusal({ kind: 'NONE' })).toBe('ZERO_BALANCE');
    expect(serviceStartRefusal({ kind: 'WITHDRAWN', term: { years: 0, months: 0, days: 1 }, since: '2026-01-01', withdrawnOn: '2026-01-02' })).toBe('ZERO_BALANCE');
    expect(serviceStartRefusal({ kind: 'IN_SERVICE', term: { years: 0, months: 0, days: 0 }, since: '2026-10-04' })).toBe('ALREADY_IN_SERVICE');
  });
  it('validates the start date', () => {
    expect(validateServedSince({ servedSince: '2026-10-05', today: '2026-10-04' }).ok).toBe(false);
    expect(validateServedSince({ servedSince: '2026-02-30', today: '2026-10-04' }).ok).toBe(false);
    expect(validateServedSince({ servedSince: '2026-10-04', today: '2026-10-04' }).ok).toBe(true);
  });
  it('formats every state', () => {
    expect(formatServiceState({ kind: 'NONE' })).toBe('—');
    expect(formatServiceState({ kind: 'STORED' })).toBe('на зберіганні');
    expect(formatServiceState({ kind: 'IN_SERVICE', term: { years: 1, months: 5, days: 23 }, since: '2020-01-01' })).toBe('1 рік 5 місяців 23 дні');
    expect(formatServiceState({ kind: 'IN_SERVICE', term: { years: 0, months: 0, days: 0 }, since: '2026-10-04' })).toBe('0 днів');
    expect(formatServiceState({ kind: 'WITHDRAWN', term: { years: 1, months: 0, days: 0 }, since: '2024-01-01', withdrawnOn: '2025-03-01' }))
      .toBe('1 рік, знято 01.03.2025');
  });
});
