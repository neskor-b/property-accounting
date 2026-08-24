import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useDebouncedCallback } from '../../../renderer/lib/hooks';
import { useDocumentSearchQuery, type DocumentSearchParameters } from '../api/document-api';

const documentsRoute = getRouteApi('/documents');
const documentsPageSize = 20;
const documentSearchDelayMilliseconds = 300;

export type DocumentFilterValues = {
  readonly documentTypeId: string | null;
  readonly statusId: string | null;
  readonly registerId: string | null;
  readonly dateFrom: string;
  readonly dateTo: string;
  readonly completion: 'UNFINISHED' | 'FINAL' | null;
};

function filterValuesFromParams(
  params: ReturnType<typeof documentsRoute.useSearch>,
): DocumentFilterValues {
  return {
    documentTypeId: params.documentTypeId ?? null,
    statusId: params.statusId ?? null,
    registerId: params.registerId ?? null,
    dateFrom: params.dateFrom ?? '',
    dateTo: params.dateTo ?? '',
    completion: params.completion ?? null,
  };
}

function buildSearchParameters(
  params: ReturnType<typeof documentsRoute.useSearch>,
  offset: number,
): DocumentSearchParameters {
  return {
    query: params.query,
    ...(params.documentTypeId ? { documentTypeIds: [params.documentTypeId] } : {}),
    ...(params.statusId ? { statusId: params.statusId } : {}),
    ...(params.registerId ? { registerId: params.registerId } : {}),
    ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
    ...(params.dateTo ? { dateTo: params.dateTo } : {}),
    ...(params.completion ? { completion: params.completion } : {}),
    limit: documentsPageSize,
    offset,
  };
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

  function setFilter<Key extends keyof DocumentFilterValues>(
    key: Key,
    value: DocumentFilterValues[Key],
  ): void {
    const nextValue = value === null || value === '' ? undefined : value;
    navigate({
      search: (current) => ({
        ...current,
        ...(key === 'documentTypeId' ? { statusId: undefined } : {}),
        [key]: nextValue,
        page: 1,
      }),
    });
  }

  function setDateRange(nextDateFrom: string, nextDateTo: string): void {
    navigate({
      search: (current) => ({
        ...current,
        dateFrom: nextDateFrom === '' ? undefined : nextDateFrom,
        dateTo: nextDateTo === '' ? undefined : nextDateTo,
        page: 1,
      }),
    });
  }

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
  const offset = (page - 1) * documentsPageSize;
  const search = useDocumentSearchQuery(buildSearchParameters(params, offset));

  function clearFilters(): void {
    navigate({
      search: (current) => ({
        ...current,
        documentTypeId: undefined,
        statusId: undefined,
        registerId: undefined,
        dateFrom: undefined,
        dateTo: undefined,
        completion: undefined,
        page: 1,
      }),
    });
  }

  return {
    query,
    enteredQuery,
    setEnteredQuery,
    filters: filterValuesFromParams(params),
    setFilter,
    setDateRange,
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
