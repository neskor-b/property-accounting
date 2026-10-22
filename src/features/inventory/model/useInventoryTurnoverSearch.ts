import { getRouteApi } from '@tanstack/react-router';
import { useInventoryTurnoverQuery } from '../api/inventory-api';
import { inventoryTurnoverRequestFrom } from './inventory-turnover-request';
import {
  clearedFilterValues,
  filtersAfterClearing,
  inventoryFilterPatch,
  inventoryFiltersFromParams,
  type InventoryFilterValues,
} from './inventory-list-filters';

const turnoverRoute = getRouteApi('/tools/turnover');

function calendarDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Route state of the turnover screen: the period and the list's card and holder filters. */
export function useInventoryTurnoverSearch() {
  const params = turnoverRoute.useSearch();
  const navigate = turnoverRoute.useNavigate();
  const now = new Date();
  const today = calendarDate(now);
  const from = params.from ?? calendarDate(new Date(now.getFullYear(), now.getMonth(), 1));
  const to = params.to ?? today;
  const filters = inventoryFiltersFromParams(params);
  const turnover = useInventoryTurnoverQuery(
    inventoryTurnoverRequestFrom({ query: params.query, filters, from, to }),
  );

  function applyFilters(next: InventoryFilterValues): void {
    const patch = inventoryFilterPatch(next);
    navigate({ search: (current) => ({ ...current, ...patch }) });
  }

  return {
    from,
    to,
    today,
    /** Writes the period; `undefined` means the default and leaves the URL clean. */
    setPeriod: (nextFrom: string | undefined, nextTo: string | undefined) =>
      navigate({ search: (current) => ({ ...current, from: nextFrom, to: nextTo }) }),
    query: params.query,
    commitQuery: (text: string) => navigate({ search: (current) => ({ ...current, query: text }) }),
    filters,
    applyFilters,
    clearFilter: (key: keyof InventoryFilterValues) =>
      applyFilters(filtersAfterClearing(filters, key)),
    clearFilters: () => applyFilters(clearedFilterValues),
    hasAppliedFilters: Boolean(
      params.bookId ||
      params.categoryId ||
      params.sourceId ||
      params.sheet ||
      params.locationId ||
      params.personId ||
      params.documentId ||
      params.state !== 'ACTIVE',
    ),
    turnover,
  };
}
