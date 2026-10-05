import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useDebouncedCallback } from '../../../renderer/lib/hooks';
import { useInventorySearchQuery } from '../api/inventory-api';
import {
  inventoryFilterPatch,
  inventoryFiltersFromParams,
  inventorySearchRequestFrom,
  type InventoryFilterValues,
  type InventoryHolderScope,
} from './inventory-list-filters';

export type { InventoryFilterValues, InventoryHolderScope } from './inventory-list-filters';

const inventoryListRoute = getRouteApi('/inventory');
const inventoryPageSize = 20;
const inventorySearchDelayMilliseconds = 300;

const unsetFilterValues: InventoryFilterValues = {
  bookId: null,
  categoryId: null,
  sheet: '',
  locationId: null,
  personId: null,
  documentId: null,
  state: 'ACTIVE',
  serviceState: null,
};

export function useInventorySearch() {
  const { query, page, bookId, categoryId, sheet, locationId, personId, documentId, state, serviceState, holderScope } =
    inventoryListRoute.useSearch();
  const navigate = inventoryListRoute.useNavigate();
  const [enteredQuery, setEnteredQuery] = useState(query);

  useEffect(() => {
    // The route is the authority: returning to a filtered list must refill the input.
    // This is the sanctioned "follow an authoritative value that arrives later" effect
    // (docs/rules/renderer.md §8), not a derived value that belongs in render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEnteredQuery(query);
  }, [query]);

  useDebouncedCallback(
    () => {
      if (enteredQuery !== query) {
        navigate({ search: (current) => ({ ...current, query: enteredQuery, page: 1 }) });
      }
    },
    inventorySearchDelayMilliseconds,
    [enteredQuery],
  );

  const params = {
    query,
    page,
    bookId,
    categoryId,
    sheet,
    locationId,
    personId,
    documentId,
    state,
    serviceState,
    holderScope,
  };
  const filters = inventoryFiltersFromParams(params);

  /** Applies a full filter draft in one navigation (`docs/rules/renderer.md` §6b): computes the
   * patch from the draft alone (`inventoryFilterPatch` is a value rule on the draft, not a
   * comparison against what's currently applied — see its own doc comment) and resets to page 1. */
  function applyFilters(next: InventoryFilterValues): void {
    const patch = inventoryFilterPatch(next);
    navigate({ search: (current) => ({ ...current, ...patch, page: 1 }) });
  }

  /** Clears exactly one applied filter. Clearing `bookId` also clears `sheet` — a sheet without a
   * book is meaningless (decision 36), so leaving a stale `sheet` behind would create the exact
   * inconsistency `inventoryFilterPatch` already prevents on the Apply path. Routed through
   * `applyFilters` so the result runs through `inventoryFilterPatch` again rather than duplicating
   * its value rule here. */
  function clearFilter(key: keyof InventoryFilterValues): void {
    if (key === 'bookId') {
      applyFilters({ ...filters, bookId: null, sheet: '' });
      return;
    }
    applyFilters({ ...filters, [key]: unsetFilterValues[key] });
  }

  function clearFilters(): void {
    applyFilters(unsetFilterValues);
  }

  /** Switches which balance the list's quantity/value columns show. Display only (14a design,
   * "Перемикач на бекенд не їде") — it never changes the result set, so it never resets `page`. */
  function setHolderScope(next: InventoryHolderScope): void {
    navigate({ search: (current) => ({ ...current, holderScope: next }) });
  }

  const offset = (page - 1) * inventoryPageSize;
  const search = useInventorySearchQuery(inventorySearchRequestFrom(params, offset));

  return {
    params,
    query,
    enteredQuery,
    setEnteredQuery,
    filters,
    applyFilters,
    clearFilter,
    clearFilters,
    hasAppliedFilters: Boolean(
      bookId || categoryId || sheet || locationId || personId || documentId || serviceState || state !== 'ACTIVE',
    ),
    holderScope,
    setHolderScope,
    page,
    setPage: (nextPage: number) =>
      navigate({ search: (current) => ({ ...current, page: nextPage }) }),
    pageSize: inventoryPageSize,
    search,
  };
}
