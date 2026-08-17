import type React from 'react';
import { Alert, Empty, Input, Space, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useNavigate } from '@tanstack/react-router';
import type { DocumentDto } from '../../../shared/contracts';
import { DocumentsRendererError } from '../api/document-api';
import { useDocumentSearch } from '../model/useDocumentSearch';
import { DocumentFilters } from '../ui/DocumentFilters';

function documentSearchErrorMessage(error: Error | null): string {
  return error instanceof DocumentsRendererError ? error.message : 'Не вдалося завантажити документи';
}

export function DocumentsPage() {
  const { enteredQuery, filters, page, pageSize, search, setEnteredQuery, setFilter, setPage } = useDocumentSearch();
  const navigate = useNavigate();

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

  // Task 6 registers only the list route; `/documents/$documentId` is not yet part of the typed
  // route tree, so the literal below cannot type-check until Task 7 adds the card route to
  // `createDocumentRoutes`. The `@ts-expect-error` is the forcing function: Task 7 must touch
  // this line (removing the suppression) or the build fails once the route starts type-checking.
  function openDocumentCard(documentId: string): void {
    // @ts-expect-error -- '/documents/$documentId' is registered by Task 7's card route.
    navigate({ to: '/documents/$documentId', params: { documentId } });
  }

  function onRow(document: DocumentDto) {
    return {
      tabIndex: 0,
      'aria-label': `Відкрити картку документа ${document.documentTypeName}; натисніть Enter або Пробіл`,
      onClick: () => openDocumentCard(document.id),
      onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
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
    <section aria-labelledby="documents-page-title">
      <Typography.Title id="documents-page-title" level={1}>
        Документи
      </Typography.Title>
      <Space orientation="vertical" size="middle" className="documents-page-controls">
        <Input.Search
          aria-label="Пошук документів"
          type="search"
          allowClear
          placeholder="Номер, тип або статус"
          value={enteredQuery}
          onChange={(event) => setEnteredQuery(event.target.value)}
        />
        <DocumentFilters filters={filters} setFilter={setFilter} />
        {search.isError ? (
          <Alert type="error" showIcon title={documentSearchErrorMessage(search.error)} />
        ) : (
          <Table
            rowKey="id"
            columns={columns}
            dataSource={search.data?.items ?? []}
            loading={{ spinning: search.isLoading, description: 'Завантаження документів…' }}
            locale={{ emptyText: <Empty description="Документи не знайдено" /> }}
            onRow={onRow}
            pagination={{
              current: page,
              pageSize,
              total: search.data?.total ?? 0,
              showSizeChanger: false,
              onChange: (nextPage) => setPage(nextPage),
            }}
          />
        )}
      </Space>
    </section>
  );
}
