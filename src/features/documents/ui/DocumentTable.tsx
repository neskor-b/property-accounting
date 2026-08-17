import type { KeyboardEvent } from 'react';
import { Empty, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useNavigate } from '@tanstack/react-router';
import type { DocumentDto } from '../../../shared/contracts';

type DocumentTableProps = {
  readonly documents: readonly DocumentDto[];
  readonly loading: boolean;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly onPageChange: (page: number) => void;
};

const columns: ColumnsType<DocumentDto> = [
  { title: 'Номер', dataIndex: 'number', render: (value: string | null) => value ?? '—' },
  { title: 'Тип', dataIndex: 'documentTypeName' },
  { title: 'Дата документа', dataIndex: 'documentDate', render: (value: string | null) => value ?? '—' },
  { title: 'Статус', dataIndex: 'statusName' },
  { title: 'Журнал', dataIndex: 'registerName', render: (value: string | null) => value ?? '—' },
  {
    title: 'Підписано',
    render: (_: unknown, document: DocumentDto) => (
      document.isSigned
        ? <Tag color="green" aria-label="Документ підписано">Так</Tag>
        : <Tag color="orange" aria-label="Документ не підписано">Ні</Tag>
    ),
  },
  { title: 'Оновлено', dataIndex: 'updatedAt' },
];

export function DocumentTable({
  documents,
  loading,
  page,
  pageSize,
  total,
  onPageChange,
}: DocumentTableProps) {
  // Opening a card is navigation to another screen, not this list's own route state, so the
  // table performs it itself (docs/rules/renderer.md §2) instead of taking a callback prop.
  const navigate = useNavigate();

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
          event.target instanceof Element
          && event.target.closest('button, a, input, select, textarea, [role="button"], [role="link"]')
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

  return (
    <Table
      rowKey="id"
      columns={columns}
      dataSource={documents}
      loading={{ spinning: loading, description: 'Завантаження документів…' }}
      locale={{ emptyText: <Empty description="Документи не знайдено" /> }}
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
