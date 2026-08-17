import { describe, expect, it } from 'vitest';
import { inventorySearchParamsSchema } from '../../src/features/inventory/model/inventory-search-params';

describe('inventory search params schema', () => {
  it('fills both defaults when the URL carries no parameters', () => {
    // Catches a production change that makes a bare /inventory URL throw or produce undefined filters.
    expect(inventorySearchParamsSchema.parse({})).toEqual({ query: '', page: 1 });
  });

  it('keeps a typed query and coerces the page number from its string form', () => {
    // Catches a production change that passes the page to the query as a string and breaks the offset arithmetic.
    expect(inventorySearchParamsSchema.parse({ query: 'Ноутбук', page: '3' })).toEqual({
      query: 'Ноутбук',
      page: 3,
    });
  });

  it('falls back to defaults instead of throwing on a hand-edited URL', () => {
    // Catches a production change that lets a malformed URL crash the screen instead of showing the first page.
    expect(inventorySearchParamsSchema.parse({ query: 42, page: -7 })).toEqual({
      query: '',
      page: 1,
    });
    expect(inventorySearchParamsSchema.parse({ page: 'остання' })).toEqual({
      query: '',
      page: 1,
    });
  });

  it('ignores an unknown parameter rather than rejecting the URL', () => {
    // Catches a production change to strictObject that breaks a screen on a leftover query parameter.
    expect(inventorySearchParamsSchema.parse({ page: 2, sort: 'name' })).toEqual({
      query: '',
      page: 2,
    });
  });
});
