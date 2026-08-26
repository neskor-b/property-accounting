import { Alert, Flex, Space } from 'antd';
import { Link } from '@tanstack/react-router';
import { PageTitle } from '../../../renderer/lib/components';
import { RendererError } from '../../../renderer/lib/invoke-accounting-api';
import { useOperationJournal } from '../model/useOperationJournal';
import { OperationFilterChips } from '../ui/OperationFilterChips';
import { OperationFilterDrawer } from '../ui/OperationFilterDrawer';
import { OperationTable } from '../ui/OperationTable';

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
        {/*
          Кнопки «Створити операцію» тут немає навмисно (рішення 42): майстер
          з'являється в пункті 7b, а кнопка в нікуди — той самий глухий кут,
          який §8.7 забороняє, лише гірше замаскований. Порожній стан нижче
          натомість веде туди, де операцію справді можна завести сьогодні.
        */}
        <Flex justify="flex-end">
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
            emptyAction={
              <Link to="/inventory/new">
                Операції поки заводяться разом із карткою майна — створити картку
              </Link>
            }
          />
        )}
      </Space>
    </section>
  );
}
