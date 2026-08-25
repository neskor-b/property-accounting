import { describe, expect, it } from 'vitest';
import { inventorySearchParamsSchema } from '../../src/features/inventory/model/inventory-search-params';

describe('inventory search params schema', () => {
  it('fills defaults when the URL carries no parameters, including state', () => {
    // Catches a production change that makes a bare /inventory URL throw or produce undefined filters.
    expect(inventorySearchParamsSchema.parse({})).toEqual({ query: '', page: 1, state: 'ACTIVE' });
  });

  it('keeps a typed query and coerces the page number from its string form', () => {
    // Catches a production change that passes the page to the query as a string and breaks the offset arithmetic.
    expect(inventorySearchParamsSchema.parse({ query: 'Ноутбук', page: '3' })).toEqual({
      query: 'Ноутбук',
      page: 3,
      state: 'ACTIVE',
    });
  });

  it('falls back to defaults instead of throwing on a hand-edited URL', () => {
    // Catches a production change that lets a malformed URL crash the screen instead of showing the first page.
    expect(inventorySearchParamsSchema.parse({ query: 42, page: -7 })).toEqual({
      query: '',
      page: 1,
      state: 'ACTIVE',
    });
    expect(inventorySearchParamsSchema.parse({ page: 'остання' })).toEqual({
      query: '',
      page: 1,
      state: 'ACTIVE',
    });
  });

  it('ignores an unknown parameter rather than rejecting the URL', () => {
    // Catches a production change to strictObject that breaks a screen on a leftover query parameter.
    expect(inventorySearchParamsSchema.parse({ page: 2, sort: 'name' })).toEqual({
      query: '',
      page: 2,
      state: 'ACTIVE',
    });
  });

  it('carries the id and text filters through untouched when set', () => {
    expect(
      inventorySearchParamsSchema.parse({
        bookId: 'book-1',
        sheet: '12',
        locationId: 'location-1',
        personId: 'person-1',
      }),
    ).toEqual({
      query: '',
      page: 1,
      bookId: 'book-1',
      sheet: '12',
      locationId: 'location-1',
      personId: 'person-1',
      state: 'ACTIVE',
    });
  });

  it('defaults state to ACTIVE when the URL omits it', () => {
    // Explicit task requirement: a bare URL must resolve to the "active" default, not an
    // undefined or missing state.
    expect(inventorySearchParamsSchema.parse({}).state).toBe('ACTIVE');
  });

  it('falls back to ACTIVE instead of throwing on a malformed state value', () => {
    // Explicit task requirement: a hand-edited URL with a garbage state must never crash the
    // screen — it silently becomes the default, same as every other filter here.
    expect(inventorySearchParamsSchema.parse({ state: 'BOGUS' }).state).toBe('ACTIVE');
  });

  it('accepts the other two concrete state values unchanged', () => {
    expect(inventorySearchParamsSchema.parse({ state: 'ARCHIVED' }).state).toBe('ARCHIVED');
    expect(inventorySearchParamsSchema.parse({ state: 'ALL' }).state).toBe('ALL');
  });
});
