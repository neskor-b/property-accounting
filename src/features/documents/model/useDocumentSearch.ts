import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useDebouncedCallback } from '../../../renderer/lib/hooks';
import { useDocumentSearchQuery } from '../api/document-api';
import {
  documentFilterPatch,
  documentFiltersFromParams,
  documentSearchRequestFrom,
  type DocumentFilterValues,
} from './document-list-filters';

export type { DocumentFilterValues } from './document-list-filters';

const documentsRoute = getRouteApi('/documents');
// document-list-filters.ts keeps its own page-size constant private (it is an implementation
// detail of documentSearchRequestFrom's `limit`); this hook independently needs the same number
// for offset math and for the `pageSize` it hands to the table, so it keeps its own copy rather
// than reaching into that module's internals.
const documentsPageSize = 20;
const documentSearchDelayMilliseconds = 300;

const unsetFilterValues: DocumentFilterValues = {
  documentTypeId: null,
  statusId: null,
  registerId: null,
  dateFrom: '',
  dateTo: '',
  completion: null,
};

function withField<Key extends keyof DocumentFilterValues>(
  base: DocumentFilterValues,
  key: Key,
  value: DocumentFilterValues[Key],
): DocumentFilterValues {
  return { ...base, [key]: value };
}

export function useDocumentSearch() {
  const { query, page, documentTypeId, statusId, registerId, dateFrom, dateTo, completion } =
    documentsRoute.useSearch();
  const navigate = documentsRoute.useNavigate();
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
    documentSearchDelayMilliseconds,
    [enteredQuery],
  );

  const params = {
    query,
    page,
    documentTypeId,
    statusId,
    registerId,
    dateFrom,
    dateTo,
    completion,
  };
  const filters = documentFiltersFromParams(params);

  /** Applies a full filter draft in one navigation (`docs/rules/renderer.md` §6b): computes the
   * patch from the draft alone (`documentFilterPatch` is a value rule on the draft, not a
   * comparison against what's currently applied — see its own doc comment) and resets to page 1. */
  function applyFilters(next: DocumentFilterValues): void {
    const patch = documentFilterPatch(next);
    navigate({ search: (current) => ({ ...current, ...patch, page: 1 }) });
  }

  /** Clears exactly one applied filter, keyed the same way `documentFilterChips` names its chips
   * (`'dateRange'` clears both date bounds together). Routed through `applyFilters` so clearing the
   * type still applies `documentFilterPatch`'s own type→status value rule instead of duplicating it. */
  function clearFilter(key: keyof DocumentFilterValues | 'dateRange'): void {
    if (key === 'dateRange') {
      applyFilters({ ...filters, dateFrom: '', dateTo: '' });
      return;
    }
    applyFilters(withField(filters, key, unsetFilterValues[key]));
  }

  function clearFilters(): void {
    applyFilters(unsetFilterValues);
  }

  const offset = (page - 1) * documentsPageSize;
  const search = useDocumentSearchQuery(documentSearchRequestFrom(params, offset));

  return {
    query,
    enteredQuery,
    setEnteredQuery,
    filters,
    applyFilters,
    clearFilter,
    hasAppliedFilters: Boolean(
      documentTypeId || statusId || registerId || dateFrom || dateTo || completion,
    ),
    clearFilters,
    page,
    setPage: (nextPage: number) =>
      navigate({ search: (current) => ({ ...current, page: nextPage }) }),
    pageSize: documentsPageSize,
    search,
  };
}
