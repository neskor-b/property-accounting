import type { InventorySortKey } from '../../../shared/inventory/contract';
import { getRouteApi } from '@tanstack/react-router';
import { useInventorySearchQuery } from '../api/inventory-api';
import { useInventoryPageSize } from './inventory-page-size';
import {
  clearedFilterValues,
  filtersAfterClearing,
  hasAppliedFilters,
  inventoryFilterPatch,
  inventoryFiltersFromParams,
  inventorySearchRequestFrom,
  type InventoryFilterValues,
  type InventoryHolderScope,
} from './inventory-list-filters';

export type { InventoryFilterValues, InventoryHolderScope } from './inventory-list-filters';

export type InventorySort = {
  readonly key: InventorySortKey;
  readonly direction: 'ASC' | 'DESC';
};

const inventoryListRoute = getRouteApi('/inventory');

export function useInventorySearch() {
  const {
    query,
    page,
    bookId,
    categoryId,
    sourceId,
    sheet,
    locationId,
    personId,
    documentId,
    state,
    serviceState,
    positiveBalanceOnly,
    balanceServiceState,
    holderScope,
    sortKey,
    sortDirection,
  } = inventoryListRoute.useSearch();
  const navigate = inventoryListRoute.useNavigate();
  const { pageSize, setPageSize } = useInventoryPageSize();
  const params = {
    query,
    page,
    bookId,
    categoryId,
    sourceId,
    sheet,
    locationId,
    personId,
    documentId,
    state,
    serviceState,
    positiveBalanceOnly,
    balanceServiceState,
    holderScope,
    sortKey,
    sortDirection,
  };
  const filters = inventoryFiltersFromParams(params);

  /** Applies a full filter draft in one navigation and returns to page 1. */
  function applyFilters(next: InventoryFilterValues): void {
    const patch = inventoryFilterPatch(next);
    navigate({ search: (current) => ({ ...current, ...patch, page: 1 }) });
  }

  /** Clears exactly one applied filter. Clearing `bookId` also clears `sheet`, through the same
   * rule the Apply path uses. */
  function clearFilter(key: keyof InventoryFilterValues): void {
    applyFilters(filtersAfterClearing(filters, key));
  }

  function clearFilters(): void {
    applyFilters(clearedFilterValues);
  }

  /** Switches which balance the list's quantity/value columns show. Display only (14a design,
   * "Перемикач на бекенд не їде") — it never changes the result set, so it never resets `page`. */
  function setHolderScope(next: InventoryHolderScope): void {
    navigate({ search: (current) => ({ ...current, holderScope: next }) });
  }

  /** Orders the whole list by a column and returns to page 1; `null` restores the default order. */
  function setSort(next: InventorySort | null): void {
    navigate({
      search: (current) => ({
        ...current,
        sortKey: next?.key,
        sortDirection: next?.direction ?? 'ASC',
        page: 1,
      }),
    });
  }

  const offset = (page - 1) * pageSize;
  const search = useInventorySearchQuery(
    inventorySearchRequestFrom(params, { offset, limit: pageSize }),
  );

  const allInventory = useInventorySearchQuery({ query: '', state: 'ALL', limit: 1, offset: 0 });

  return {
    allInventory,
    query,
    /** Writes the search text committed by the list's search field and returns to page 1. */
    commitQuery: (text: string) =>
      navigate({ search: (current) => ({ ...current, query: text, page: 1 }) }),
    filters,
    applyFilters,
    clearFilter,
    clearFilters,
    hasAppliedFilters: hasAppliedFilters(filters),
    holderScope,
    setHolderScope,
    sort: sortKey ? { key: sortKey, direction: sortDirection } : null,
    setSort,
    page,
    setPage: (nextPage: number) =>
      navigate({ search: (current) => ({ ...current, page: nextPage }) }),
    pageSize,
    onPageSizeChange: (nextPageSize: number) => {
      navigate({ search: (current) => ({ ...current, page: 1 }), replace: true });
      setPageSize(nextPageSize);
    },
    search,
  };
}
