import { Alert, Button, Flex, Input, Space } from 'antd';
import { Link } from '@tanstack/react-router';
import { RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { useDocumentSearch } from '../../model/useDocumentSearch';
import { DocumentFilterChips } from '../../ui/DocumentFilterChips';
import { DocumentFilterDrawer } from '../../ui/DocumentFilterDrawer';
import { DocumentTable } from '../../ui/DocumentTable';
import { Page } from '../../../../renderer/lib/components';

const searchFieldLabel = 'Номер документа або номер запису в журналі';

function documentSearchErrorMessage(error: Error | null): string {
  return error instanceof RendererError ? error.message : 'Не вдалося завантажити документи';
}

export function DocumentsPage() {
  const {
    applyFilters,
    clearFilter,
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

  return (
    <Page
      title="Документи"
      actions={<Link to="/documents/new"><Button type="primary">Створити документ</Button></Link>}
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Flex gap="middle" align="center" justify="space-between">
          <Input.Search
            aria-label={searchFieldLabel}
            type="search"
            allowClear
            placeholder={searchFieldLabel}
            style={{ maxWidth: 560, flex: 1 }}
            value={enteredQuery}
            onChange={(event) => setEnteredQuery(event.target.value)}
          />
          <DocumentFilterDrawer filters={filters} onApply={applyFilters} />
        </Flex>

        <DocumentFilterChips
          filters={filters}
          clearFilter={clearFilter}
          clearFilters={clearFilters}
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
    </Page>
  );
}
