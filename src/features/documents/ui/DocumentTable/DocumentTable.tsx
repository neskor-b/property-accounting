import type { KeyboardEvent, ReactNode } from 'react';
import { Button, Empty, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useNavigate } from '@tanstack/react-router';
import type { DocumentDto } from '../../../../shared/documents/contract';
import { TagChips } from '../../../../renderer/lib/components';
import { useVisibleColumns } from '../../../../renderer/lib/use-column-visibility';
import { documentColumns } from '../../model/document-table-columns';

type DocumentTableProps = {
  readonly documents: readonly DocumentDto[];
  readonly loading: boolean;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly onPageChange: (page: number) => void;
  readonly hasQuery: boolean;
  readonly hasAppliedFilters: boolean;
  readonly onClearFilters: () => void;
  readonly emptyAction?: ReactNode;
};

const columns: ColumnsType<DocumentDto> = [
  {
    key: 'number',
    title: documentColumns.labels.number,
    dataIndex: 'number',
    render: (value: string | null) => value ?? '—',
  },
  { key: 'type', title: documentColumns.labels.type, dataIndex: 'documentTypeName' },
  {
    key: 'date',
    title: documentColumns.labels.date,
    dataIndex: 'documentDate',
    render: (value: string | null) => value ?? '—',
  },
  { key: 'status', title: documentColumns.labels.status, dataIndex: 'statusName' },
  {
    key: 'tags',
    title: documentColumns.labels.tags,
    render: (_: unknown, document: DocumentDto) => <TagChips labels={document.tags} />,
  },
  {
    key: 'register',
    title: documentColumns.labels.register,
    dataIndex: 'registerName',
    render: (value: string | null) => value ?? '—',
  },
  {
    key: 'signed',
    title: documentColumns.labels.signed,
    render: (_: unknown, document: DocumentDto) =>
      document.isSigned ? (
        <Tag color="green" aria-label="Документ підписано">
          Так
        </Tag>
      ) : (
        <Tag color="orange" aria-label="Документ не підписано">
          Ні
        </Tag>
      ),
  },
];

export function DocumentTable({
  documents,
  loading,
  page,
  pageSize,
  total,
  onPageChange,
  hasQuery,
  hasAppliedFilters,
  onClearFilters,
  emptyAction,
}: DocumentTableProps) {
  const navigate = useNavigate();
  const visibleColumns = useVisibleColumns(documentColumns, columns);

  function openDocumentCard(documentId: string): void {
    navigate({ to: '/documents/$documentId', params: { documentId } });
  }

  function onRow(document: DocumentDto) {
    return {
      tabIndex: 0,
      'aria-label': `Відкрити картку документа ${document.documentTypeName}; натисніть Enter або Пробіл`,
      onClick: () => openDocumentCard(document.id),
      onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
        if (
          event.target instanceof Element &&
          event.target.closest('button, a, input, select, textarea, [role="button"], [role="link"]')
        ) {
          return;
        }
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openDocumentCard(document.id);
        }
      },
    };
  }

  // Three different reasons for an empty table are three different sentences (§8.7). Computed in render:
  // this is a value derived from props, not state.
  const emptyDescription = hasAppliedFilters
    ? 'За застосованими фільтрами документів немає'
    : hasQuery
      ? 'Документи не знайдено'
      : 'Документів ще немає';

  return (
    <Table
      rowKey="id"
      columns={visibleColumns}
      dataSource={documents}
      loading={{ spinning: loading, description: 'Завантаження документів…' }}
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
