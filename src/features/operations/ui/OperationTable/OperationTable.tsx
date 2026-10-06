import type { KeyboardEvent, ReactNode } from 'react';
import dayjs from 'dayjs';
import { Button, Empty, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useNavigate } from '@tanstack/react-router';
import { TagChips } from '../../../../renderer/lib/components';
import type { OperationJournalRowDto } from '../../../../shared/contracts';
import { formatShareState } from '../../lib/format-share';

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

// «2 позиції», не перелік номерів: §8 забороняє посилання всередині рядка,
// який сам відкриває свою сутність (рішення 43).
const positionForms = new Intl.PluralRules('uk-UA');
const positionLabels: Record<string, string> = {
  one: 'позиція',
  few: 'позиції',
  many: 'позицій',
  other: 'позиції',
};

function positionCount(lineCount: number): string {
  return `${lineCount} ${positionLabels[positionForms.select(lineCount)] ?? 'позицій'}`;
}

function documentLabel(operation: OperationJournalRowDto): string {
  if (operation.documentId === null) {
    return '—';
  }
  return `${operation.documentTypeName ?? 'Документ'} ${operation.documentNumber ?? 'без номера'}`;
}

function movementLabel(operation: OperationJournalRowDto): string {
  const source = [operation.sourceLocationName, operation.sourcePersonName ?? 'Без відповідальної особи'].filter(Boolean).join(' · ');
  const destination = [operation.destinationLocationName, operation.destinationPersonName ?? 'Без відповідальної особи'].filter(Boolean).join(' · ');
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
  { title: 'Дата', dataIndex: 'operationDate', width: 112, render: (date: string) => dayjs(date).format('DD.MM.YYYY') },
  { title: 'Тип операції', dataIndex: 'operationTypeName', width: 170 },
  {
    title: 'Стан',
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
    title: 'Позначки',
    render: (_: unknown, operation: OperationJournalRowDto) => <TagChips labels={operation.tags} />,
  },
  {
    title: 'Документ-підстава',
    width: 196,
    render: (_: unknown, operation) => documentLabel(operation),
  },
  {
    title: 'Рух / зміна стану',
    width: 288,
    render: (_: unknown, operation) => movementLabel(operation),
  },
  {
    title: 'Позиції',
    width: 112,
    render: (_: unknown, operation) => positionCount(operation.lineCount),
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
  // Відкриття картки — навігація на інший екран, а не стан цього списку, тож
  // таблиця виконує її сама (docs/rules/renderer.md §2), а не приймає колбек.
  const navigate = useNavigate();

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

  // Дві причини порожньої таблиці, не три: пошукового рядка журнал не має,
  // тож «нічого не знайдено» тут не існує як стан.
  const emptyDescription = hasAppliedFilters
    ? 'За застосованими фільтрами операцій немає'
    : 'Операцій ще немає';

  return (
    <Table
      rowKey="id"
      columns={columns}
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
