import { Alert, Button, Empty, Flex, Popconfirm, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import type { OperationTypeDto } from '../../../../shared/contracts';
import { AlertState, LoadingState } from '../../../../renderer/lib/components';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useDocumentTypes } from '../../../document-types';
import { ReferenceNameModal } from '../../../references';
import {
  useCreateOperationType,
  useDeactivateOperationType,
  useOperationTypes,
  useRenameOperationType,
  useSetAllowedDocumentTypes,
  useSetBasisDocumentRequired,
} from '../../api/operation-type-api';
import { movementPrimitiveLabel } from '../../lib/primitive-label';
import { AllowedDocumentTypesModal } from '../AllowedDocumentTypesModal';
import { OperationTypeCreateModal } from '../OperationTypeCreateModal';

export function OperationTypeSection() {
  const catalog = useOperationTypes(true);
  const documentTypes = useDocumentTypes(true);
  const creation = useCreateOperationType();
  const rename = useRenameOperationType();
  const basisRequired = useSetBasisDocumentRequired();
  const allowedTypes = useSetAllowedDocumentTypes();
  const deactivation = useDeactivateOperationType();

  const [isCreating, setIsCreating] = useState(false);
  const [renaming, setRenaming] = useState<OperationTypeDto | null>(null);
  const [editingAllowed, setEditingAllowed] = useState<OperationTypeDto | null>(null);
  // Модалки перемонтовуються на кожне відкриття, щоб набране в попередній цілі не протікало
  // в наступну — той самий засіб, що ReferenceSection застосовує до ReferenceNameModal.
  const [modalSession, setModalSession] = useState(0);

  function openCreate(): void {
    creation.reset();
    setModalSession((session) => session + 1);
    setIsCreating(true);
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

  const documentTypeById = (id: string): { name: string; isActive: boolean } => {
    const documentType = documentTypes.data?.find((type) => type.id === id);
    return { name: documentType?.name ?? 'Невідомий тип', isActive: documentType?.isActive ?? true };
  };

  const columns: ColumnsType<OperationTypeDto> = [
    { title: 'Назва', dataIndex: 'name' },
    { title: 'Примітив руху', render: (_, record) => movementPrimitiveLabel(record.primitive) },
    {
      title: 'Підстава обовʼязкова',
      render: (_, record) => (
        <Switch
          checked={record.basisDocumentRequired}
          disabled={!record.isActive}
          loading={basisRequired.isPending && basisRequired.variables?.operationTypeId === record.id}
          onChange={(required) =>
            void basisRequired
              .mutateAsync({ operationTypeId: record.id, required })
              .catch(() => undefined)
          }
        />
      ),
    },
    {
      title: 'Допустимі підстави',
      render: (_, record) => (
        <Space direction="vertical" size={4}>
          {record.allowedDocumentTypeIds.length === 0 ? (
            <Typography.Text type="secondary">Не налаштовано</Typography.Text>
          ) : (
            <Space size={[4, 4]} wrap>
              {record.allowedDocumentTypeIds.map((documentTypeId) => {
                const documentType = documentTypeById(documentTypeId);
                return (
                  <Typography.Text key={documentTypeId}>
                    {documentType.name}
                    {documentType.isActive ? null : (
                      <Tag aria-label="Неактивний тип документа">Неактивний</Tag>
                    )}
                  </Typography.Text>
                );
              })}
            </Space>
          )}
          {record.isActive ? (
            <Button
              type="link"
              onClick={() => {
                allowedTypes.reset();
                setModalSession((session) => session + 1);
                setEditingAllowed(record);
              }}
            >
              Змінити
            </Button>
          ) : null}
        </Space>
      ),
    },
    {
      title: 'Стан',
      render: (_, record) =>
        record.isActive ? 'Активний' : <Tag aria-label="Неактивний тип">Неактивний</Tag>,
    },
    {
      title: 'Дії',
      render: (_, record) => (
        <Space>
          <Button
            type="link"
            onClick={() => {
              rename.reset();
              setModalSession((session) => session + 1);
              setRenaming(record);
            }}
          >
            Перейменувати
          </Button>
          {record.isActive ? (
            <Popconfirm
              title={`Деактивувати «${record.name}»?`}
              description={
                'Деактивований тип не пропонується в майстрі операції. Повернути його активним ' +
                'не можна — доведеться створити тип наново.'
              }
              okText="Деактивувати"
              cancelText="Скасувати"
              onConfirm={() => void deactivation.mutateAsync(record.id).catch(() => undefined)}
            >
              <Button
                type="link"
                danger
                loading={deactivation.isPending && deactivation.variables === record.id}
              >
                Деактивувати
              </Button>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

  // Поки мутація в польоті, відмова попередньої спроби не показується як свіжа.
  const rowFailure =
    [
      !basisRequired.isPending
        ? publicErrorOf(basisRequired.error, 'Не вдалося змінити обовʼязковість підстави')?.message
        : null,
      !deactivation.isPending
        ? publicErrorOf(deactivation.error, 'Не вдалося деактивувати тип операції')?.message
        : null,
    ].find((message) => message) ?? null;

  return (
    <section aria-labelledby="operation-types-title">
      <Flex justify="space-between" align="center" style={{ marginBottom: 16 }}>
        <Typography.Title id="operation-types-title" level={4} style={{ margin: 0 }}>
          Типи операцій
        </Typography.Title>
        <Button type="primary" onClick={openCreate}>
          Створити тип операції
        </Button>
      </Flex>
      {rowFailure ? (
        <Alert type="error" showIcon title={rowFailure} style={{ marginBottom: 16 }} />
      ) : null}
      <Table
        rowKey="id"
        columns={columns}
        dataSource={catalog.data ?? []}
        pagination={false}
        locale={{
          emptyText: (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Типів операцій ще немає">
              <Button onClick={openCreate}>Створити тип операції</Button>
            </Empty>
          ),
        }}
      />
      <OperationTypeCreateModal
        key={`create-${modalSession}`}
        open={isCreating}
        confirmLoading={creation.isPending}
        errorMessage={
          publicErrorOf(creation.error, 'Не вдалося створити тип операції')?.message ?? null
        }
        onSubmit={(values) =>
          void creation
            .mutateAsync(values)
            .then(() => setIsCreating(false))
            .catch(() => undefined)
        }
        onCancel={() => setIsCreating(false)}
      />
      <ReferenceNameModal
        key={`rename-${modalSession}`}
        open={renaming !== null}
        title="Перейменувати тип операції"
        okText="Перейменувати"
        initialValue={renaming?.name ?? ''}
        confirmLoading={rename.isPending}
        errorMessage={
          publicErrorOf(rename.error, 'Не вдалося перейменувати тип операції')?.message ?? null
        }
        onSubmit={(name) => {
          if (!renaming) return;
          void rename
            .mutateAsync({ operationTypeId: renaming.id, name })
            .then(() => setRenaming(null))
            .catch(() => undefined);
        }}
        onCancel={() => setRenaming(null)}
      />
      {editingAllowed ? (
        <AllowedDocumentTypesModal
          key={`allowed-${modalSession}`}
          open
          operationTypeName={editingAllowed.name}
          selectedIds={editingAllowed.allowedDocumentTypeIds}
          confirmLoading={allowedTypes.isPending}
          errorMessage={
            publicErrorOf(allowedTypes.error, 'Не вдалося зберегти перелік допустимих підстав')
              ?.message ?? null
          }
          onSubmit={(documentTypeIds) =>
            void allowedTypes
              .mutateAsync({
                operationTypeId: editingAllowed.id,
                documentTypeIds: [...documentTypeIds],
              })
              .then(() => setEditingAllowed(null))
              .catch(() => undefined)
          }
          onCancel={() => setEditingAllowed(null)}
        />
      ) : null}
    </section>
  );
}
