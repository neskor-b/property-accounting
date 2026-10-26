import { Alert, Button, Flex, Space } from 'antd';
import { Link, useLinkProps } from '@tanstack/react-router';
import { RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { documentColumns } from '../../model/document-table-columns';
import { useDocumentSearch } from '../../model/useDocumentSearch';
import { DocumentFilterChips } from '../../ui/DocumentFilterChips';
import { DocumentFilterDrawer } from '../../ui/DocumentFilterDrawer';
import { DocumentTable } from '../../ui/DocumentTable';
import { ColumnPicker, Page, RouteSearchField } from '../../../../renderer/lib/components';

const searchFieldLabel = 'Номер документа або номер запису в журналі';

function documentSearchErrorMessage(error: Error | null): string {
  return error instanceof RendererError ? error.message : 'Не вдалося завантажити документи';
}

export function DocumentsPage() {
  const createLinkProps = useLinkProps({ to: '/documents/new' });
  const {
    applyFilters,
    clearFilter,
    clearFilters,
    commitQuery,
    filters,
    hasAppliedFilters,
    page,
    pageSize,
    query,
    search,
    setPage,
  } = useDocumentSearch();

  return (
    <Page
      stickyHeader={false}
      title="Документи"
      subtitle="Перелік документів, журнал записів, пошук і фільтрація"
      actions={
        <Button type="primary" href={createLinkProps.href} onClick={createLinkProps.onClick}>
          Створити документ
        </Button>
      }
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Flex gap="middle" align="center" justify="space-between">
          <RouteSearchField label={searchFieldLabel} routeText={query} onCommit={commitQuery} />
          <Flex gap="small">
            <ColumnPicker table={documentColumns} />
            <DocumentFilterDrawer filters={filters} onApply={applyFilters} />
          </Flex>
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
            loading={search.isFetching}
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
