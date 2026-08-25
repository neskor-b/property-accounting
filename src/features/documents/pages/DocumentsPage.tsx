import { Alert, Button, Input, Space } from 'antd';
import { Link } from '@tanstack/react-router';
import { DocumentsRendererError } from '../api/document-api';
import type { DocumentFilterValues } from '../model/document-list-filters';
import { useDocumentSearch } from '../model/useDocumentSearch';
import { DocumentFilters } from '../ui/DocumentFilters';
import { DocumentTable } from '../ui/DocumentTable';
import { PageTitle } from '../../../renderer/lib/components';

function documentSearchErrorMessage(error: Error | null): string {
  return error instanceof DocumentsRendererError
    ? error.message
    : 'Не вдалося завантажити документи';
}

export function DocumentsPage() {
  const {
    applyFilters,
    clearFilters,
    enteredQuery,
    filters,
    hasAppliedFilters,
    page,
    pageSize,
    query,
    search,
    setEnteredQuery,
    setPage,
  } = useDocumentSearch();

  // Temporary adapter (deleted with `DocumentFilters.tsx` in task 10): `useDocumentSearch` now
  // exposes a single `applyFilters(next)` call instead of a per-field `setFilter`/`setDateRange`
  // pair, but `DocumentFilters.tsx` isn't rebuilt around the filter drawer until tasks 10-11. These
  // closures translate its old per-field callback shape into one full-draft `applyFilters` call so
  // each field change still triggers exactly one immediate navigation, unchanged from today.
  function handleFilterChange<Key extends keyof DocumentFilterValues>(
    key: Key,
    value: DocumentFilterValues[Key],
  ): void {
    applyFilters({ ...filters, [key]: value });
  }

  function handleDateRangeChange(nextDateFrom: string, nextDateTo: string): void {
    applyFilters({ ...filters, dateFrom: nextDateFrom, dateTo: nextDateTo });
  }

  return (
    <section aria-labelledby="documents-page-title">
      <PageTitle id="documents-page-title">Документи</PageTitle>
      <Space orientation="vertical" size="middle" className="documents-page-controls">
        <Link to="/documents/new">
          <Button type="primary">Створити документ</Button>
        </Link>
        <Input.Search
          aria-label="Пошук документів"
          type="search"
          allowClear
          placeholder="Номер, тип або статус"
          value={enteredQuery}
          onChange={(event) => setEnteredQuery(event.target.value)}
        />
        <DocumentFilters
          filters={filters}
          onFilterChange={handleFilterChange}
          onDateRangeChange={handleDateRangeChange}
        />
        {search.isError ? (
          <Alert type="error" showIcon title={documentSearchErrorMessage(search.error)} />
        ) : (
          <DocumentTable
            documents={search.data?.items ?? []}
            loading={search.isLoading}
            page={page}
            pageSize={pageSize}
            total={search.data?.total ?? 0}
            onPageChange={setPage}
            hasQuery={query !== ''}
            hasAppliedFilters={hasAppliedFilters}
            onClearFilters={clearFilters}
            emptyAction={<Link to="/documents/new">Створити перший документ</Link>}
          />
        )}
      </Space>
    </section>
  );
}
