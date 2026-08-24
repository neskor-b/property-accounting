import { Alert, Button, Input, Space } from 'antd';
import { Link } from '@tanstack/react-router';
import { DocumentsRendererError } from '../api/document-api';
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
    clearFilters,
    enteredQuery,
    filters,
    hasAppliedFilters,
    page,
    pageSize,
    query,
    search,
    setEnteredQuery,
    setFilter,
    setDateRange,
    setPage,
  } = useDocumentSearch();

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
          onFilterChange={setFilter}
          onDateRangeChange={setDateRange}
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
