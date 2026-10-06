import { Link, useNavigate } from '@tanstack/react-router';
import {
  App as AntdApp,
  Button,
  Dropdown,
  Empty,
  Flex,
  Popconfirm,
  Table,
  Tag,
  Typography,
} from 'antd';
import { MoreOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { type ReactNode, useState } from 'react';
import type { DocumentTypeDto } from '../../../../shared/contracts';
import { matchesNameQuery } from '../../../../renderer/lib/match-name-query';
import { AlertState, LoadingState } from '../../../../renderer/lib/components';
import {
  failureNotification,
  publicErrorOf,
} from '../../../../renderer/lib/invoke-accounting-api';
import {
  useCreateDocumentType,
  useDeactivateDocumentType,
  useDocumentTypes,
} from '../../api/document-type-api';
import { requirementsSummary } from '../../lib/requirements-summary';
import { DocumentTypeCreateModal } from '../DocumentTypeCreateModal';

type DocumentTypeSectionProps = {
  readonly query: string;
  readonly searchField: ReactNode;
};

export function DocumentTypeSection({ query, searchField }: DocumentTypeSectionProps) {
  const { notification } = AntdApp.useApp();
  const catalog = useDocumentTypes(true);
  const creation = useCreateDocumentType();
  const deactivation = useDeactivateDocumentType();
  const navigate = useNavigate();
  const [isCreating, setIsCreating] = useState(false);
  const [deactivationTarget, setDeactivationTarget] = useState<DocumentTypeDto | null>(null);
  const [modalSession, setModalSession] = useState(0);

  function openCreate(): void {
    creation.reset();
    setModalSession((session) => session + 1);
    setIsCreating(true);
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
  // Порожня таблиця при непорожньому довіднику означає «пошук нічого не дав», а не «записів немає».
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
      render: (_, record) =>
        record.isActive ? (
          <Popconfirm
            open={deactivationTarget?.id === record.id}
            title={`Деактивувати «${record.name}»?`}
            description={
              'Деактивований тип не пропонується для нових документів і не може бути підставою. ' +
              'Повернути його активним не можна — доведеться створити тип наново.'
            }
            okText="Деактивувати"
            cancelText="Скасувати"
            onConfirm={() =>
              void deactivation
                .mutateAsync({ documentTypeId: record.id })
                .then(() => setDeactivationTarget(null))
                .catch((error: unknown) =>
                  notification.error(
                    failureNotification(error, 'Не вдалося деактивувати тип документа'),
                  ),
                )
            }
            onCancel={() => setDeactivationTarget(null)}
          >
            <Dropdown
              trigger={['click']}
              menu={{
                items: [{ key: 'deactivate', label: 'Деактивувати', danger: true }],
                onClick: () => setDeactivationTarget(record),
              }}
            >
              <Button
                type="text"
                icon={<MoreOutlined />}
                aria-label={`Дії для ${record.name}`}
                loading={
                  deactivation.isPending && deactivation.variables?.documentTypeId === record.id
                }
              />
            </Dropdown>
          </Popconfirm>
        ) : null,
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
        pagination={false}
        locale={{
          emptyText: isSearchMiss ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`Нічого не знайдено за запитом «${query.trim()}»`} />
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
      <DocumentTypeCreateModal
        key={modalSession}
        open={isCreating}
        confirmLoading={creation.isPending}
        onSubmit={async (values) => {
          const created = await creation.mutateAsync({
            name: values.name,
            causesMovement: values.causesMovement,
            requirements: values.requirements,
          });
          // Друга фаза: `create` статусів не приймає, а тип без статусів §5.2 забороняє — тож
          // екран веде на картку, де стан «маршрут не налаштовано» видно одразу.
          setIsCreating(false);
          await navigate({
            to: '/document-types/$documentTypeId',
            params: { documentTypeId: created.id },
          });
        }}
        onCancel={() => setIsCreating(false)}
      />
    </section>
  );
}
