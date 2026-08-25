import { describe, expect, it } from 'vitest';
import {
  inventoryFilterChips,
  inventoryFilterPatch,
  inventoryFiltersFromParams,
  inventorySearchRequestFrom,
  type InventoryFilterValues,
} from '../../src/features/inventory/model/inventory-list-filters';
import type { InventorySearchParams } from '../../src/features/inventory/model/inventory-search-params';

function filterValues(overrides: Partial<InventoryFilterValues> = {}): InventoryFilterValues {
  return {
    bookId: null,
    sheet: '',
    locationId: null,
    personId: null,
    state: 'ACTIVE',
    ...overrides,
  };
}

function searchParams(overrides: Partial<InventorySearchParams> = {}): InventorySearchParams {
  return {
    query: '',
    bookId: undefined,
    sheet: undefined,
    locationId: undefined,
    personId: undefined,
    state: 'ACTIVE',
    page: 1,
    ...overrides,
  };
}

describe('inventoryFiltersFromParams', () => {
  it('reproduces the route params as filter values, defaulting unset ids, sheet and state', () => {
    // Catches a production change that breaks the route-params-to-filter-values mapping the
    // filters panel and the drawer draft both read.
    const filters = inventoryFiltersFromParams(searchParams());

    expect(filters).toEqual(filterValues());
  });

  it('carries a set filter straight through', () => {
    const filters = inventoryFiltersFromParams(
      searchParams({
        bookId: 'book-1',
        sheet: '12',
        locationId: 'location-1',
        personId: 'person-1',
        state: 'ARCHIVED',
      }),
    );

    expect(filters).toEqual(
      filterValues({
        bookId: 'book-1',
        sheet: '12',
        locationId: 'location-1',
        personId: 'person-1',
        state: 'ARCHIVED',
      }),
    );
  });
});

describe('inventorySearchRequestFrom', () => {
  it('omits an unset optional filter, and the default state, from the request', () => {
    // Catches a production change that sends '' or null filters, or an explicit 'ACTIVE' state,
    // over IPC instead of leaving them out, which would narrow the search unexpectedly.
    const request = inventorySearchRequestFrom(searchParams({ query: 'ноутбук' }), 0);

    expect(request).toEqual({ query: 'ноутбук', limit: 20, offset: 0 });
  });

  it('passes every set filter through, including a non-default state', () => {
    // Catches a production change to the request shape the search query sends over IPC.
    const request = inventorySearchRequestFrom(
      searchParams({
        bookId: 'book-1',
        sheet: '12',
        locationId: 'location-1',
        personId: 'person-1',
        state: 'ARCHIVED',
      }),
      40,
    );

    expect(request).toEqual({
      query: '',
      bookId: 'book-1',
      sheet: '12',
      locationId: 'location-1',
      personId: 'person-1',
      state: 'ARCHIVED',
      limit: 20,
      offset: 40,
    });
  });
});

describe('inventoryFilterPatch', () => {
  it('drops a sheet carried in the draft when the draft has no book at all', () => {
    // Catches a production change that lets a sheet survive in the URL for a book the user no
    // longer has selected — decision 36, "аркуш без книги ігнорується".
    const draft = filterValues({ bookId: null, sheet: '12' });

    const patch = inventoryFilterPatch(draft);

    expect(patch.bookId).toBeUndefined();
    expect(patch.sheet).toBeUndefined();
  });

  it('passes a freshly chosen book and its sheet through together on a single Apply', () => {
    // Regression test mirroring the bug task 10 fixed for documentFilterPatch: a two-argument
    // version comparing the draft's bookId against whatever was *previously applied* on the route
    // would strip sheet whenever they differed — including the primary supported case, a user
    // opening the drawer with nothing applied, picking a book and a sheet together, and clicking
    // Застосувати once. inventoryFilterPatch is a value rule on the draft alone from the start, so
    // a draft with a non-null bookId and a sheet is trusted as-is and both reach the patch.
    const draft = filterValues({ bookId: 'book-1', sheet: '12' });

    const patch = inventoryFilterPatch(draft);

    expect(patch.bookId).toBe('book-1');
    expect(patch.sheet).toBe('12');
  });

  it('keeps the sheet when the book is unchanged from a prior apply', () => {
    const draft = filterValues({ bookId: 'book-1', sheet: '7' });

    const patch = inventoryFilterPatch(draft);

    expect(patch).toEqual({
      bookId: 'book-1',
      sheet: '7',
      locationId: undefined,
      personId: undefined,
      state: 'ACTIVE',
    });
  });

  it('turns a cleared sheet or id filter back into undefined, never an empty string', () => {
    // Catches a production change that writes '' back into the route, which would defeat the
    // route schema's own absent-filter shape and desync the two directions.
    const draft = filterValues({ bookId: 'book-1', sheet: '', locationId: null, personId: null });

    const patch = inventoryFilterPatch(draft);

    expect(patch.sheet).toBeUndefined();
    expect(patch.locationId).toBeUndefined();
    expect(patch.personId).toBeUndefined();
  });

  it('passes state through unchanged regardless of the other filters', () => {
    const draft = filterValues({ state: 'ALL' });

    const patch = inventoryFilterPatch(draft);

    expect(patch.state).toBe('ALL');
  });
});

describe('inventoryFilterChips', () => {
  const names = {
    bookName: (id: string) => ({ 'book-1': 'Книга №1' })[id],
    locationName: (id: string) => ({ 'location-1': 'Основний склад' })[id],
    personName: (id: string) => ({ 'person-1': 'Іваненко І.І.' })[id],
  };

  it('produces no chips for default, unset filter values', () => {
    // Catches a production change that renders an empty chip row's worth of chips for nothing.
    expect(inventoryFilterChips(filterValues(), names)).toEqual([]);
  });

  it('produces a chip with a Ukrainian label and a stable key for an applied id filter', () => {
    const chips = inventoryFilterChips(filterValues({ bookId: 'book-1' }), names);

    expect(chips).toEqual([{ key: 'bookId', label: 'Книга: Книга №1' }]);
  });

  it('produces one chip per applied filter, including sheet and a non-default state', () => {
    const chips = inventoryFilterChips(
      filterValues({
        bookId: 'book-1',
        sheet: '12',
        locationId: 'location-1',
        personId: 'person-1',
        state: 'ALL',
      }),
      names,
    );

    expect(chips).toEqual([
      { key: 'bookId', label: 'Книга: Книга №1' },
      { key: 'sheet', label: 'Аркуш: 12' },
      { key: 'locationId', label: 'Склад: Основний склад' },
      { key: 'personId', label: 'Особа: Іваненко І.І.' },
      { key: 'state', label: 'Стан: Усі' },
    ]);
  });

  it('produces a chip for state ARCHIVED distinct from ALL', () => {
    const chips = inventoryFilterChips(filterValues({ state: 'ARCHIVED' }), names);

    expect(chips).toEqual([{ key: 'state', label: 'Стан: Архівні' }]);
  });

  it('omits a chip for an id whose display name is not yet known', () => {
    // Catches a production change that would show a raw id (or crash) while a reference list is
    // still loading.
    const chips = inventoryFilterChips(filterValues({ bookId: 'unknown-book' }), names);

    expect(chips).toEqual([]);
  });
});
