import { describe, expect, it } from 'vitest';
import { DataQualityQueries } from '../../src/application/data-quality/data-quality-queries';
import { err, ok } from '../../src/domain/result';

describe('DataQualityQueries', () => {
  it('stamps the groups with the time of the check', async () => {
    const queries = new DataQualityQueries(
      { groups: () => ok([{ code: 'CARD_WITHOUT_PRICE', items: [] }]) },
      () => new Date('2026-10-16T09:30:00.000Z'),
    );

    expect(await queries.report()).toEqual({
      ok: true,
      value: {
        checkedAt: '2026-10-16T09:30:00.000Z',
        groups: [{ code: 'CARD_WITHOUT_PRICE', items: [] }],
      },
    });
  });

  it('passes a storage failure through untouched', async () => {
    const failure = { code: 'STORAGE_FAILURE', message: 'Недоступне сховище' } as const;
    const queries = new DataQualityQueries({ groups: () => err(failure) });

    expect(await queries.report()).toEqual({ ok: false, error: failure });
  });
});
