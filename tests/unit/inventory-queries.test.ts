import { describe, expect, it } from 'vitest';
import { InventoryQueries } from '../../src/application/inventory/inventory-queries';
import type { InventoryListQuery } from '../../src/application/inventory/ports';
import { ok } from '../../src/domain/result';

/** Captures whatever `InventoryQueries.search` passes downstream, so the tests below observe the normalization. */
function setup() {
  const recorded: { lastSearch: InventoryListQuery | null } = { lastSearch: null };
  const queries = new InventoryQueries({
    search: (query) => {
      recorded.lastSearch = query;
      return ok({ items: [], total: 0, limit: query.limit, offset: query.offset });
    },
    getCard: () => ok(null),
    getShares: () => ok([]),
    listForExport: () => ok([]),
    filterOptions: () =>
      ok({ BOOK: [], CATEGORY: [], SOURCE: [], LOCATION: [], PERSON: [] }),
  });
  return { queries, recorded };
}

describe('InventoryQueries.search — normalizeInventorySearch', () => {
  it('defaults the state filter to ACTIVE when omitted', async () => {
    const { queries, recorded } = setup();
    await queries.search({ query: '' });
    expect(recorded.lastSearch?.state).toBe('ACTIVE');
  });

  it.each(['ARCHIVED', 'ALL'] as const)('passes an explicit %s state through unchanged', async (state) => {
    const { queries, recorded } = setup();
    await queries.search({ query: '', state });
    expect(recorded.lastSearch?.state).toBe(state);
  });

  it('drops a sheet filter to undefined when no book is selected', async () => {
    const { queries, recorded } = setup();
    await queries.search({ query: '', sheet: '12' });
    expect(recorded.lastSearch?.sheet).toBeUndefined();
  });

  it('drops a blank sheet filter to undefined even when a book is selected', async () => {
    const { queries, recorded } = setup();
    await queries.search({ query: '', bookId: 'book-1', sheet: '   ' });
    expect(recorded.lastSearch?.sheet).toBeUndefined();
  });

  it('keeps a non-blank sheet filter when a book is selected', async () => {
    const { queries, recorded } = setup();
    await queries.search({ query: '', bookId: 'book-1', sheet: ' 12 ' });
    expect(recorded.lastSearch?.sheet).toBe('12');
  });

  it('deduplicates the identifier filter', async () => {
    const { queries, recorded } = setup();
    await queries.search({ query: '', ids: ['inventory-a', 'inventory-b', 'inventory-a'] });
    expect(recorded.lastSearch?.ids).toEqual(['inventory-a', 'inventory-b']);
  });

  it('keeps an empty identifier filter empty: it means "nothing qualifies", not "no filter"', async () => {
    const { queries, recorded } = setup();
    await queries.search({ query: '', ids: [] });
    expect(recorded.lastSearch?.ids).toEqual([]);
  });

  it('leaves the identifier filter undefined when the caller omits it', async () => {
    const { queries, recorded } = setup();
    await queries.search({ query: '' });
    expect(recorded.lastSearch?.ids).toBeUndefined();
  });
});
