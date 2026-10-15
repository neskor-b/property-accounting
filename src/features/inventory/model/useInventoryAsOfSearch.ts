import { getRouteApi } from '@tanstack/react-router';
import { useInventoryAsOfSearchQuery } from '../api/inventory-api';
import {
  inventoryFilterPatch,
  inventoryFiltersFromParams,
  inventorySearchRequestFrom,
  type InventoryFilterValues,
  type InventoryHolderScope,
} from './inventory-list-filters';
import type { InventorySort } from './useInventorySearch';

const asOfRoute = getRouteApi('/tools/inventory-as-of');
const inventoryPageSize = 20;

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

function todayCalendarDate(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Route state of the as-of screen: the date, the list's filters, paging and sort. */
export function useInventoryAsOfSearch() {
  const params = asOfRoute.useSearch();
  const navigate = asOfRoute.useNavigate();
  const asOf = params.asOf ?? todayCalendarDate();
  const filters = inventoryFiltersFromParams(params);
  const offset = (params.page - 1) * inventoryPageSize;
  const search = useInventoryAsOfSearchQuery({
    ...inventorySearchRequestFrom(params, offset),
    asOf,
  });

  function applyFilters(next: InventoryFilterValues): void {
    const patch = inventoryFilterPatch(next);
    navigate({ search: (current) => ({ ...current, ...patch, page: 1 }) });
  }

  function clearFilter(key: keyof InventoryFilterValues): void {
    if (key === 'bookId') {
      applyFilters({ ...filters, bookId: null, sheet: '' });
      return;
    }
    applyFilters({ ...filters, [key]: unsetFilterValues[key] });
  }

  return {
    asOf,
    today: todayCalendarDate(),
    /** Writes the date; `undefined` means "today" and leaves the URL clean. */
    setAsOf: (next: string | undefined) =>
      navigate({ search: (current) => ({ ...current, asOf: next, page: 1 }) }),
    query: params.query,
    commitQuery: (text: string) =>
      navigate({ search: (current) => ({ ...current, query: text, page: 1 }) }),
    filters,
    applyFilters,
    clearFilter,
    clearFilters: () => applyFilters(unsetFilterValues),
    hasAppliedFilters: Boolean(
      params.bookId ||
      params.categoryId ||
      params.sheet ||
      params.locationId ||
      params.personId ||
      params.documentId ||
      params.serviceState ||
      params.state !== 'ACTIVE',
    ),
    holderScope: params.holderScope,
    setHolderScope: (next: InventoryHolderScope) =>
      navigate({ search: (current) => ({ ...current, holderScope: next }) }),
    sort: params.sortKey ? { key: params.sortKey, direction: params.sortDirection } : null,
    setSort: (next: InventorySort | null) =>
      navigate({
        search: (current) => ({
          ...current,
          sortKey: next?.key,
          sortDirection: next?.direction ?? 'ASC',
          page: 1,
        }),
      }),
    page: params.page,
    setPage: (page: number) => navigate({ search: (current) => ({ ...current, page }) }),
    pageSize: inventoryPageSize,
    search,
  };
}
