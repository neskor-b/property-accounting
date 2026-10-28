import { catalogTableProps, type CatalogPagination } from '../../../../renderer/lib/catalog-table';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button, Empty, Flex, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { ReactNode } from 'react';
import type { DocumentTypeDto } from '../../../../shared/document-types/contract';
import { matchesNameQuery } from '../../../../renderer/lib/match-name-query';
import { AlertState, LoadingState } from '../../../../renderer/lib/components';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useDocumentTypes } from '../../api/document-type-api';
import { requirementsSummary } from '../../lib/requirements-summary';
import { DocumentTypeRowActions } from '../DocumentTypeRowActions';

type DocumentTypeSectionProps = {
  readonly query: string;
  readonly pagination: CatalogPagination;
  readonly searchField: ReactNode;
};

export function DocumentTypeSection({ query, searchField, pagination }: DocumentTypeSectionProps) {
  const catalog = useDocumentTypes(true);
  const navigate = useNavigate();

  function openCreate(): void {
    void navigate({ to: '/document-types/new' });
  }

  if (catalog.isLoading) {
    return <LoadingState description="Завантаження типів документів…" />;
  }
  if (catalog.isError) {
    return (
      <AlertState
        description={
          publicErrorOf(catalog.error, 'Не вдалося завантажити типи документів')?.message
        }
      />
    );
  }

  const allRows = catalog.data ?? [];
  const visibleRows = allRows.filter((row) => matchesNameQuery(row.name, query));
  // An empty table with a non-empty catalog means «the search found nothing», not «there are no records».
  const isSearchMiss = allRows.length > 0 && visibleRows.length === 0;

  const columns: ColumnsType<DocumentTypeDto> = [
    {
      title: 'Назва',
      align: 'left',
      render: (_, record) => (
        <Link to="/document-types/$documentTypeId" params={{ documentTypeId: record.id }}>
          {record.name}
        </Link>
      ),
    },
    {
      title: 'Підстава операції',
      align: 'center',
      render: (_, record) => (record.causesMovement ? 'Так' : 'Ні'),
    },
    {
      title: 'Обовʼязкові реквізити',
      align: 'center',
      render: (_, record) => requirementsSummary(record),
    },
    {
      title: 'Стан',
      align: 'center',
      render: (_, record) =>
        record.isActive ? 'Активний' : <Tag aria-label="Неактивний тип">Неактивний</Tag>,
    },
    {
      title: 'Дії',
      align: 'center',
      width: 72,
      render: (_, record) => <DocumentTypeRowActions documentType={record} />,
    },
  ];

  return (
    <section aria-labelledby="document-types-title">
      <Flex justify="space-between" align="center" style={{ marginBottom: 16 }}>
        <Typography.Title id="document-types-title" level={4} style={{ margin: 0 }}>
          Типи документів
        </Typography.Title>
        <Button type="primary" onClick={openCreate}>
          Створити тип документа
        </Button>
      </Flex>
      <div style={{ marginBottom: 16 }}>{searchField}</div>
      <Table
        rowKey="id"
        columns={columns}
        dataSource={visibleRows}
        {...catalogTableProps(pagination)}
        locale={{
          emptyText: isSearchMiss ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={`Нічого не знайдено за запитом «${query.trim()}»`}
            />
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Типів документів ще немає">
              <Button onClick={openCreate}>Створити тип документа</Button>
            </Empty>
          ),
        }}
      />
      <Typography.Text type="secondary" style={{ display: 'block', marginTop: 16 }}>
        Назва, ознака руху, обовʼязкові реквізити й маршрут статусів редагуються на картці типу —
        відкрийте її назвою в переліку.
      </Typography.Text>
    </section>
  );
}
