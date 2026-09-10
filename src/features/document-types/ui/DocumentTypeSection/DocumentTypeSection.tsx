import { Link, useNavigate } from '@tanstack/react-router';
import { Alert, Button, Dropdown, Empty, Flex, Popconfirm, Table, Tag, Typography } from 'antd';
import { MoreOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import type { DocumentTypeDto } from '../../../../shared/contracts';
import { AlertState, InfoHint, LoadingState } from '../../../../renderer/lib/components';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import {
  useCreateDocumentType,
  useDeactivateDocumentType,
  useDocumentTypes,
} from '../../api/document-type-api';
import { requirementsSummary } from '../../lib/requirements-summary';
import { DocumentTypeCreateModal } from '../DocumentTypeCreateModal';

export function DocumentTypeSection() {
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
      title: 'Спричиняє рух',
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
                .catch(() => undefined)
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

  const deactivateFailure = !deactivation.isPending
    ? (publicErrorOf(deactivation.error, 'Не вдалося деактивувати тип документа')?.message ?? null)
    : null;

  return (
    <section aria-labelledby="document-types-title">
      <Flex justify="space-between" align="center" style={{ marginBottom: 16 }}>
        <Flex align="center" gap={6}>
          <Typography.Title id="document-types-title" level={4} style={{ margin: 0 }}>
            Типи документів
          </Typography.Title>
          <InfoHint text="Тип документа володіє обовʼязковими реквізитами, ознакою «спричиняє рух майна» й маршрутом статусів, тому налаштовується на власній картці, а не рядком таблиці." />
        </Flex>
        <Button type="primary" onClick={openCreate}>
          Створити тип документа
        </Button>
      </Flex>
      {deactivateFailure ? (
        <Alert type="error" showIcon title={deactivateFailure} style={{ marginBottom: 16 }} />
      ) : null}
      <Table
        rowKey="id"
        columns={columns}
        dataSource={catalog.data ?? []}
        pagination={false}
        locale={{
          emptyText: (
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
        errorMessage={
          publicErrorOf(creation.error, 'Не вдалося створити тип документа')?.message ?? null
        }
        onSubmit={(values) =>
          void creation
            .mutateAsync({
              name: values.name,
              causesMovement: values.causesMovement,
              requirements: values.requirements,
            })
            .then((created) => {
              // Друга фаза: `create` статусів не приймає, а тип без статусів §5.2 забороняє — тож
              // екран веде на картку, де стан «маршрут не налаштовано» видно одразу (прецедент
              // створення майна з початковим залишком, рішення 23–24).
              setIsCreating(false);
              void navigate({
                to: '/document-types/$documentTypeId',
                params: { documentTypeId: created.id },
              });
            })
            .catch(() => undefined)
        }
        onCancel={() => setIsCreating(false)}
      />
    </section>
  );
}
