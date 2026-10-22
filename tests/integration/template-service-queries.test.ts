import { describe, expect, it, vi } from 'vitest';
import { TemplateServiceQueries } from '../../src/application/document-templates/template-service-queries';
import { documentTemplatesChannels } from '../../src/shared/document-templates/contract';

describe('TemplateServiceQueries.values', () => {
  it('formats every date for the same day and keeps the order of the request', async () => {
    const today = vi.fn(() => '2026-10-22');
    const queries = new TemplateServiceQueries(today);

    const result = await queries.values({
      dates: ['2024-07-17', null, '2026-10-22', '2027-01-01'],
    });

    expect(result).toEqual({
      ok: true,
      value: {
        asOf: '2026-10-22',
        values: [
          { servedSince: '2024-07-17', start: '17.07.2024', term: '2 роки 3 місяці 5 днів' },
          { servedSince: null, start: '', term: '' },
          { servedSince: '2026-10-22', start: '22.10.2026', term: '0 днів' },
          { servedSince: '2027-01-01', start: '01.01.2027', term: '0 днів' },
        ],
      },
    });
    expect(today).toHaveBeenCalledTimes(1);
  });

  it('gives empty texts for storage values', async () => {
    const queries = new TemplateServiceQueries(() => '2026-10-22');

    const result = await queries.values({ dates: [null, null] });

    expect(result.ok && result.value.values).toEqual([
      { servedSince: null, start: '', term: '' },
      { servedSince: null, start: '', term: '' },
    ]);
  });
});

describe('documentTemplates.serviceValues request schema', () => {
  const schema = documentTemplatesChannels.serviceValues.request;

  it.each([
    [{ dates: ['2024-02-29'] }],
    [{ dates: [null] }],
    [{ dates: Array.from({ length: 200 }, () => '2026-01-01') }],
  ])('accepts %j', (request) => {
    expect(schema.safeParse(request).success).toBe(true);
  });

  it.each([
    [{ dates: [] }],
    [{ dates: ['2026-02-30'] }],
    [{ dates: ['2025-02-29'] }],
    [{ dates: ['22.10.2026'] }],
    [{ dates: [''] }],
    [{ dates: Array.from({ length: 201 }, () => '2026-01-01') }],
    [{ dates: [null], extra: true }],
    [{}],
  ])('rejects %j', (request) => {
    expect(schema.safeParse(request).success).toBe(false);
  });
});
