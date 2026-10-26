import { Alert, Button, Flex, Space } from 'antd';
import { Link, useLinkProps } from '@tanstack/react-router';
import { ColumnPicker, Page } from '../../../../renderer/lib/components';
import { RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { useOperationJournal } from '../../model/useOperationJournal';
import { OperationFilterChips } from '../../ui/OperationFilterChips';
import { operationColumns } from '../../model/operation-table-columns';
import { OperationFilterDrawer } from '../../ui/OperationFilterDrawer';
import { OperationTable } from '../../ui/OperationTable';

function journalErrorMessage(error: Error | null): string {
  return error instanceof RendererError ? error.message : 'Не вдалося завантажити журнал операцій';
}

export function OperationsPage() {
  const createLinkProps = useLinkProps({ to: '/operations/new' });
  const {
    applyFilters,
    clearFilter,
    clearFilters,
    filters,
    hasAppliedFilters,
    journal,
    page,
    pageSize,
    setPage,
  } = useOperationJournal();

  return (
    <Page
      stickyHeader={false}
      title="Журнал операцій"
      subtitle="Історія операцій, проведення, чернетки та пошук за журналом"
      actions={
        <Flex gap="middle" align="center" justify="space-between">
          <Button type="primary" href={createLinkProps.href} onClick={createLinkProps.onClick}>
            Створити операцію
          </Button>
          <ColumnPicker table={operationColumns} />
          <OperationFilterDrawer filters={filters} onApply={applyFilters} />
        </Flex>
      }
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <OperationFilterChips
          filters={filters}
          clearFilter={clearFilter}
          clearFilters={clearFilters}
        />

        {journal.isError ? (
          <Alert type="error" showIcon title={journalErrorMessage(journal.error)} />
        ) : (
          <OperationTable
            operations={journal.data?.items ?? []}
            loading={journal.isFetching}
            page={page}
            pageSize={pageSize}
            total={journal.data?.total ?? 0}
            onPageChange={setPage}
            hasAppliedFilters={hasAppliedFilters}
            onClearFilters={clearFilters}
            emptyAction={<Link to="/operations/new">Створити першу операцію</Link>}
          />
        )}
      </Space>
    </Page>
  );
}
