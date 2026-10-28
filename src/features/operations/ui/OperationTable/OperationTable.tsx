import type { KeyboardEvent, ReactNode } from 'react';
import { Button, Empty, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useNavigate } from '@tanstack/react-router';
import { TagChips } from '../../../../renderer/lib/components';
import type { OperationJournalRowDto } from '../../../../shared/operations/contract';
import { formatShareState } from '../../../inventory';
import { formatDate } from '../../../../renderer/lib/format-date';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import { useVisibleColumns } from '../../../../renderer/lib/use-column-visibility';
import { operationColumns } from '../../model/operation-table-columns';

type OperationTableProps = {
  readonly operations: readonly OperationJournalRowDto[];
  readonly loading: boolean;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly onPageChange: (page: number) => void;
  readonly hasAppliedFilters: boolean;
  readonly onClearFilters: () => void;
  readonly emptyAction?: ReactNode;
};

// «2 позиції», not a list of numbers: a row that opens its own entity carries no nested links
// (specification §8).
const positionForms = { one: 'позиція', few: 'позиції', many: 'позицій', other: 'позиції' };

function documentLabel(operation: OperationJournalRowDto): string {
  const [basis] = operation.basisDocuments;
  if (basis === undefined) {
    return '—';
  }
  return `${basis.documentTypeName} ${basis.number ?? 'без номера'}`;
}

function movementLabel(operation: OperationJournalRowDto): string {
  const source = [
    operation.sourceLocationName,
    operation.sourcePersonName ?? 'Без відповідальної особи',
  ]
    .filter(Boolean)
    .join(' · ');
  const destination = [
    operation.destinationLocationName,
    operation.destinationPersonName ?? 'Без відповідальної особи',
  ]
    .filter(Boolean)
    .join(' · ');
  const shareStates = operation.sourceServedSinceDates.map(formatShareState).join('; ');
  if (operation.primitive === 'COMMISSION') {
    return `${source} · на зберіганні → ${formatShareState(operation.operationDate)}`;
  }
  if (operation.primitive === 'DECOMMISSION') {
    return `${source} · ${shareStates} → на зберіганні`;
  }
  if (operation.primitive === 'INCOMING') {
    return `→ ${destination} · на зберіганні`;
  }
  if (operation.primitive === 'OUTGOING') {
    return `${source} · ${shareStates} →`;
  }
  return `${source} → ${destination} · ${shareStates}`;
}

const columns: ColumnsType<OperationJournalRowDto> = [
  {
    key: 'date',
    title: operationColumns.labels.date,
    dataIndex: 'operationDate',
    width: 112,
    render: (date: string) => formatDate(date),
  },
  {
    key: 'type',
    title: operationColumns.labels.type,
    dataIndex: 'operationTypeName',
    width: 170,
  },
  {
    key: 'state',
    title: operationColumns.labels.state,
    width: 112,
    render: (_: unknown, operation) =>
      operation.state === 'POSTED' ? (
        <Tag color="green" aria-label="Операцію проведено">
          Проведено
        </Tag>
      ) : (
        <Tag color="orange" aria-label="Чернетка операції">
          Чернетка
        </Tag>
      ),
  },
  {
    key: 'tags',
    title: operationColumns.labels.tags,
    render: (_: unknown, operation: OperationJournalRowDto) => <TagChips labels={operation.tags} />,
  },
  {
    key: 'document',
    title: operationColumns.labels.document,
    width: 196,
    render: (_: unknown, operation) => documentLabel(operation),
  },
  {
    key: 'movement',
    title: operationColumns.labels.movement,
    width: 288,
    render: (_: unknown, operation) => movementLabel(operation),
  },
  {
    key: 'lineCount',
    title: operationColumns.labels.lineCount,
    width: 112,
    render: (_: unknown, operation) => formatUkrainianCount(operation.lineCount, positionForms),
  },
];

export function OperationTable({
  operations,
  loading,
  page,
  pageSize,
  total,
  onPageChange,
  hasAppliedFilters,
  onClearFilters,
  emptyAction,
}: OperationTableProps) {
  const navigate = useNavigate();
  const visibleColumns = useVisibleColumns(operationColumns, columns);

  function openOperationCard(operationId: string): void {
    navigate({ to: '/operations/$operationId', params: { operationId } });
  }

  function onRow(operation: OperationJournalRowDto) {
    return {
      tabIndex: 0,
      'aria-label': `Відкрити картку операції ${operation.operationTypeName} від ${operation.operationDate}; натисніть Enter або Пробіл`,
      onClick: () => openOperationCard(operation.id),
      onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
        if (
          event.target instanceof Element &&
          event.target.closest('button, a, input, select, textarea, [role="button"], [role="link"]')
        ) {
          return;
        }
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openOperationCard(operation.id);
        }
      },
    };
  }

  // Two reasons for an empty table, not three: the journal has no search string,
  // so «nothing found» does not exist here as a state.
  const emptyDescription = hasAppliedFilters
    ? 'За застосованими фільтрами операцій немає'
    : 'Операцій ще немає';

  return (
    <Table
      rowKey="id"
      columns={visibleColumns}
      dataSource={operations}
      loading={{ spinning: loading, description: 'Завантаження журналу операцій…' }}
      locale={{
        emptyText: (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyDescription}>
            {hasAppliedFilters ? (
              <Button onClick={onClearFilters}>Скинути фільтри</Button>
            ) : (
              (emptyAction ?? null)
            )}
          </Empty>
        ),
      }}
      onRow={onRow}
      scroll={{ x: 990 }}
      pagination={{
        current: page,
        pageSize,
        total,
        showSizeChanger: false,
        onChange: onPageChange,
      }}
    />
  );
}
