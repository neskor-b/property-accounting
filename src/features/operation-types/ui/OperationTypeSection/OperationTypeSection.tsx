import { catalogTableProps, type CatalogPagination } from '../../../../renderer/lib/catalog-table';
import { useNavigate } from '@tanstack/react-router';
import { Button, Checkbox, Empty, Flex, Segmented, Table, Typography } from 'antd';
import type { ReactNode } from 'react';
import { matchesNameQuery } from '../../../../renderer/lib/match-name-query';
import { AlertState, InfoHint, LoadingState } from '../../../../renderer/lib/components';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useOperationTypes } from '../../api/operation-type-api';
import {
  matchesMechanismFilter,
  mechanismFilterOptions,
  type OperationTypeListFilter,
} from '../../model/operation-type-list-filter';
import { operationTypeColumns } from './operation-type-columns';

type OperationTypeSectionProps = {
  readonly query: string;
  /** The applied mechanism filter and inactive toggle; owned by the settings route. */
  readonly filter: OperationTypeListFilter;
  readonly onFilterChange: (next: OperationTypeListFilter) => void;
  readonly pagination: CatalogPagination;
  readonly searchField: ReactNode;
};

/**
 * The «Типи операцій» settings tab: search, mechanism filter and inactive toggle above the
 * read-only table, and the way to the create screen.
 */
export function OperationTypeSection({
  query,
  filter,
  onFilterChange,
  searchField,
  pagination,
}: OperationTypeSectionProps) {
  const catalog = useOperationTypes(true);
  const navigate = useNavigate();

  function openCreate(): void {
    void navigate({ to: '/operation-types/new' });
  }

  if (catalog.isLoading) {
    return <LoadingState description="Завантаження типів операцій…" />;
  }
  if (catalog.isError) {
    return (
      <AlertState
        description={publicErrorOf(catalog.error, 'Не вдалося завантажити типи операцій')?.message}
      />
    );
  }

  const allRows = catalog.data ?? [];
  const searchedRows = allRows.filter(
    (row) => matchesNameQuery(row.name, query) && (filter.showInactive || row.isActive),
  );
  const visibleRows = searchedRows.filter((row) =>
    matchesMechanismFilter(filter.mechanism, row.primitive),
  );
  const mechanismOptions = mechanismFilterOptions(searchedRows.map((row) => row.primitive));
  // An empty table with a non-empty catalog means «the search found nothing», not «there are no records».
  const isSearchMiss = allRows.length > 0 && visibleRows.length === 0;

  return (
    <section aria-labelledby="operation-types-title">
      <Flex justify="space-between" align="center" style={{ marginBottom: 16 }}>
        <Flex align="center" gap={6}>
          <Typography.Title id="operation-types-title" level={4} style={{ margin: 0 }}>
            Типи операцій
          </Typography.Title>
          <Typography.Text type="secondary">{allRows.length}</Typography.Text>
          <InfoHint text="Механізм — рух майна або зміна його стану — обирається при створенні типу й далі незмінний: саме від нього залежить, як операція вплине на залишок." />
        </Flex>
        <Button type="primary" onClick={openCreate}>
          Створити тип операції
        </Button>
      </Flex>
      <Flex align="center" gap={12} wrap style={{ marginBottom: 16 }}>
        {searchField}
        <Segmented
          aria-label="Механізм"
          value={filter.mechanism}
          onChange={(mechanism) => onFilterChange({ ...filter, mechanism })}
          options={mechanismOptions.map((option) => ({
            value: option.value,
            label: `${option.label} · ${option.count}`,
          }))}
        />
        <Checkbox
          checked={filter.showInactive}
          onChange={(event) => onFilterChange({ ...filter, showInactive: event.target.checked })}
          style={{ marginInlineStart: 'auto' }}
        >
          Показувати неактивні
        </Checkbox>
      </Flex>
      <Table
        rowKey="id"
        columns={operationTypeColumns}
        dataSource={visibleRows}
        {...catalogTableProps(pagination)}
        locale={{
          emptyText: isSearchMiss ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                query.trim()
                  ? `Нічого не знайдено за запитом «${query.trim()}»`
                  : 'Немає типів за вибраними умовами'
              }
            >
              {filter.mechanism !== 'ALL' || !filter.showInactive ? (
                <Button onClick={() => onFilterChange({ mechanism: 'ALL', showInactive: true })}>
                  Скинути фільтр
                </Button>
              ) : null}
            </Empty>
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Типів операцій ще немає">
              <Button onClick={openCreate}>Створити тип операції</Button>
            </Empty>
          ),
        }}
      />
    </section>
  );
}
