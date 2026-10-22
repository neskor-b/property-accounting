import { describe, expect, it } from 'vitest';
import {
  operationServiceStart,
  shareServiceValues,
} from '../../src/domain/document-templates/share-service-values';
import type { MovementPrimitive } from '../../src/domain/operations/movement';

describe('shareServiceValues', () => {
  it('returns two empty texts when the share is not in service', () => {
    expect(shareServiceValues({ servedSince: null, today: '2026-10-22' })).toEqual({
      start: '',
      term: '',
    });
  });

  it('formats the start date and the elapsed years, months and days', () => {
    expect(shareServiceValues({ servedSince: '2024-07-17', today: '2026-10-22' })).toEqual({
      start: '17.07.2024',
      term: '2 роки 3 місяці 5 днів',
    });
  });

  it('reads 0 днів when the start is the day of generation', () => {
    expect(shareServiceValues({ servedSince: '2026-10-22', today: '2026-10-22' })).toEqual({
      start: '22.10.2026',
      term: '0 днів',
    });
  });

  it('keeps days when the month before the end date falls before the start', () => {
    expect(shareServiceValues({ servedSince: '2026-01-31', today: '2026-02-28' })).toEqual({
      start: '31.01.2026',
      term: '28 днів',
    });
  });

  it('turns days beside a shorter month into a month', () => {
    expect(shareServiceValues({ servedSince: '2026-02-28', today: '2026-03-31' })).toEqual({
      start: '28.02.2026',
      term: '1 місяць',
    });
  });

  it('reads 0 днів for a start after the day of generation', () => {
    expect(shareServiceValues({ servedSince: '2026-12-01', today: '2026-10-22' })).toEqual({
      start: '01.12.2026',
      term: '0 днів',
    });
  });
});

describe('operationServiceStart', () => {
  const operationDate = '2026-10-05';
  const servedSince = '2024-07-17';

  it.each<[MovementPrimitive, string | null, string | null]>([
    ['COMMISSION', servedSince, operationDate],
    ['COMMISSION', null, operationDate],
    ['DECOMMISSION', servedSince, servedSince],
    ['DECOMMISSION', null, null],
    ['TRANSFER', servedSince, servedSince],
    ['TRANSFER', null, null],
    ['OUTGOING', servedSince, servedSince],
    ['OUTGOING', null, null],
    ['INCOMING', servedSince, servedSince],
    ['INCOMING', null, null],
  ])('%s with line date %s starts on %s', (primitive, lineDate, expected) => {
    expect(operationServiceStart({ primitive, operationDate, servedSince: lineDate })).toBe(
      expected,
    );
  });
});
