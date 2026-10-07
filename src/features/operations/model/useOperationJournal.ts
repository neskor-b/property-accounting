import { getRouteApi } from '@tanstack/react-router';
import { useOperationJournalQuery } from '../api/operation-api';
import {
  operationFilterPatch,
  operationFiltersFromParams,
  operationJournalRequestFrom,
  operationsPageSize,
  type OperationFilterValues,
} from './operation-list-filters';

const operationsRoute = getRouteApi('/operations');

const unsetFilterValues: OperationFilterValues = {
  operationTypeId: null,
  dateFrom: '',
  dateTo: '',
  state: null,
};

function withField<Key extends keyof OperationFilterValues>(
  base: OperationFilterValues,
  key: Key,
  value: OperationFilterValues[Key],
): OperationFilterValues {
  return { ...base, [key]: value };
}

/**
 * The route is the single owner of the applied filters and the page. There is no search string
 * here at all (§8.3), so there is no debounce either, which the two other lists have:
 * each filter change is one navigation on «Застосувати».
 */
export function useOperationJournal() {
  const params = operationsRoute.useSearch();
  const navigate = operationsRoute.useNavigate();
  const filters = operationFiltersFromParams(params);

  function applyFilters(next: OperationFilterValues): void {
    const patch = operationFilterPatch(next);
    navigate({ search: (current) => ({ ...current, ...patch, page: 1 }) });
  }

  function clearFilter(key: keyof OperationFilterValues | 'dateRange'): void {
    if (key === 'dateRange') {
      applyFilters({ ...filters, dateFrom: '', dateTo: '' });
      return;
    }
    applyFilters(withField(filters, key, unsetFilterValues[key]));
  }

  function clearFilters(): void {
    applyFilters(unsetFilterValues);
  }

  const offset = (params.page - 1) * operationsPageSize;

  return {
    filters,
    applyFilters,
    clearFilter,
    clearFilters,
    hasAppliedFilters: Boolean(
      params.operationTypeId || params.dateFrom || params.dateTo || params.state,
    ),
    page: params.page,
    setPage: (nextPage: number) =>
      navigate({ search: (current) => ({ ...current, page: nextPage }) }),
    pageSize: operationsPageSize,
    journal: useOperationJournalQuery(operationJournalRequestFrom(params, offset)),
  };
}
