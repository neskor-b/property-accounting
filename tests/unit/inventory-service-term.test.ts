import { describe, expect, it } from 'vitest';
import {
  formatServiceState,
  formatServicePeriod,
  formatShareService,
  summarizeService,
  type ServiceShare,
} from '../../src/domain/inventory/inventory-service-term';

const share = (quantityMilli: number, servedSince: string | null): ServiceShare => ({
  quantityMilli,
  servedSince,
});
const formatQuantity = (milli: number) => String(milli / 1000);

describe('formatServicePeriod', () => {
  it.each([
    ['2025-08-04', '2026-10-06', '1 рік, 2 місяці, 2 дні'],
    ['2024-05-01', '2026-10-06', '2 роки, 5 місяців, 5 днів'],
    ['2026-09-28', '2026-10-06', '8 днів'],
    ['2026-10-05', '2026-10-06', '1 день'],
    ['2026-10-06', '2026-10-06', '0 днів'],
    ['2026-10-07', '2026-10-06', '0 днів'],
  ])('formats %s through %s', (since, today, expected) => {
    expect(formatServicePeriod(since, today)).toBe(expected);
  });
});

describe('summarizeService', () => {
  it('summarizes stored shares', () =>
    expect(
      summarizeService({
        shares: [share(10000, null), share(5000, null)],
        today: '2026-10-12',
      }),
    ).toEqual({ kind: 'STORED' }));

  it('summarizes a fully launched card with the oldest date', () =>
    expect(
      summarizeService({
        shares: [share(10000, '2026-10-12'), share(5000, '2026-10-05')],
        today: '2026-10-12',
      }),
    ).toEqual({
      kind: 'IN_SERVICE',
      since: '2026-10-05',
      term: { years: 0, months: 0, days: 7 },
    }));

  it('summarizes a partial card', () =>
    expect(
      summarizeService({
        shares: [share(10000, '2026-10-05'), share(10000, '2026-10-12'), share(5000, null)],
        today: '2026-10-12',
      }),
    ).toEqual({
      kind: 'PARTIAL',
      inServiceMilli: 20000,
      totalMilli: 25000,
      since: '2026-10-05',
      term: { years: 0, months: 0, days: 7 },
    }));

  it('ignores zero shares', () =>
    expect(
      summarizeService({
        shares: [share(0, '2026-01-01'), share(0, null), share(3000, null)],
        today: '2026-10-12',
      }),
    ).toEqual({ kind: 'STORED' }));

  it('returns NONE for no positive share', () => {
    expect(summarizeService({ shares: [], today: '2026-10-12' })).toEqual({
      kind: 'NONE',
    });
    expect(summarizeService({ shares: [share(0, null)], today: '2026-10-12' })).toEqual({
      kind: 'NONE',
    });
  });
});

describe('formatShareService', () => {
  it('formats a share', () => {
    expect(formatShareService(null, '2026-10-12')).toBe('на зберіганні');
    expect(formatShareService('2026-10-05', '2026-10-12')).toBe(
      'в експлуатації з 05.10.2026 · 7 днів',
    );
    expect(formatShareService('2025-03-01', '2026-10-12')).toBe(
      'в експлуатації з 01.03.2025 · 1 рік 7 місяців 11 днів',
    );
  });
});

describe('formatServiceState', () => {
  it('formats each state', () => {
    expect(formatServiceState({ kind: 'NONE' }, formatQuantity)).toBe('—');
    expect(formatServiceState({ kind: 'STORED' }, formatQuantity)).toBe('на зберіганні');
    expect(
      formatServiceState(
        {
          kind: 'IN_SERVICE',
          since: '2025-03-01',
          term: { years: 1, months: 7, days: 0 },
        },
        formatQuantity,
      ),
    ).toBe('в експлуатації · найдовше: 1 р. 7 міс.');
    expect(
      formatServiceState(
        {
          kind: 'PARTIAL',
          inServiceMilli: 20000,
          totalMilli: 25000,
          since: '2026-10-05',
          term: { years: 0, months: 0, days: 7 },
        },
        formatQuantity,
      ),
    ).toBe('в експлуатації: 20 з 25 · найдовше: 7 днів');
  });

  it.each([
    [{ years: 1, months: 5, days: 23 }, '1 р. 5 міс. 23 дні'],
    [{ years: 11, months: 0, days: 21 }, '11 р. 21 день'],
    [{ years: 0, months: 0, days: 0 }, '0 днів'],
  ])('formats the term %o as %s', (term, text) =>
    expect(
      formatServiceState({ kind: 'IN_SERVICE', term, since: '2020-01-01' }, formatQuantity),
    ).toBe(`в експлуатації · найдовше: ${text}`),
  );
});

describe('formatShareService term text', () => {
  it.each([
    ['2024-05-01', '2026-10-01', '2 роки 5 місяців'],
    ['2015-10-01', '2026-10-22', '11 років 21 день'],
    ['2004-09-01', '2026-10-01', '22 роки 1 місяць'],
    ['2026-10-12', '2026-10-12', '0 днів'],
  ])('formats %s to %s as %s', (since, today, text) =>
    expect(formatShareService(since, today)).toBe(
      `в експлуатації з ${since.split('-').reverse().join('.')} · ${text}`,
    ),
  );
});

describe('compact day plural forms', () => {
  it.each([
    [1, 'день'],
    [2, 'дні'],
    [5, 'днів'],
    [11, 'днів'],
    [12, 'днів'],
    [14, 'днів'],
    [21, 'день'],
    [22, 'дні'],
  ])('%i -> %s', (days, word) =>
    expect(
      formatServiceState(
        {
          kind: 'IN_SERVICE',
          since: '2026-01-01',
          term: { years: 0, months: 0, days },
        },
        formatQuantity,
      ),
    ).toBe(`в експлуатації · найдовше: ${days} ${word}`),
  );
});
