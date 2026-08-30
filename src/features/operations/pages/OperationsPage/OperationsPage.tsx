import { Alert, Button, Flex, Space } from 'antd';
import { Link } from '@tanstack/react-router';
import { PageTitle } from '../../../../renderer/lib/components';
import { RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { useOperationJournal } from '../../model/useOperationJournal';
import { OperationFilterChips } from '../../ui/OperationFilterChips';
import { OperationFilterDrawer } from '../../ui/OperationFilterDrawer';
import { OperationTable } from '../../ui/OperationTable';

function journalErrorMessage(error: Error | null): string {
  return error instanceof RendererError
    ? error.message
    : 'Не вдалося завантажити журнал операцій';
}

export function OperationsPage() {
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
    <section aria-labelledby="operations-page-title">
      <PageTitle id="operations-page-title">Журнал операцій</PageTitle>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Flex justify="flex-end" gap="small">
          <Link to="/operations/new">
            <Button type="primary">Створити операцію</Button>
          </Link>
          <OperationFilterDrawer filters={filters} onApply={applyFilters} />
        </Flex>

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
            loading={journal.isLoading}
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
    </section>
  );
}
