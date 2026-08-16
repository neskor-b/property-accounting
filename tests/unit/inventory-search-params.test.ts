import { describe, expect, it } from 'vitest';
import { parseInventorySearchParams } from '../../src/features/inventory/model/inventory-search-params';

describe('inventory search params', () => {
  it('defaults an empty URL to the first page and an empty query', () => {
    // Catches a production change that makes a bare /inventory URL throw or render nothing.
    expect(parseInventorySearchParams({})).toEqual({ query: '', page: 1 });
  });

  it('reads a query and a page from the URL', () => {
    // Catches a production change that ignores search parameters and always shows the first page.
    expect(parseInventorySearchParams({ query: 'Ноутбук', page: '3' })).toEqual({ query: 'Ноутбук', page: 3 });
  });

  it('falls back to defaults for values a user could hand-edit into nonsense', () => {
    // Catches a production change that trusts the URL and crashes the screen on a malformed parameter.
    expect(parseInventorySearchParams({ query: 42, page: 'остання' })).toEqual({ query: '', page: 1 });
    expect(parseInventorySearchParams({ page: '0' })).toEqual({ query: '', page: 1 });
    expect(parseInventorySearchParams({ page: '-2' })).toEqual({ query: '', page: 1 });
  });
});
