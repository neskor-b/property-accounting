import {
  Alert,
  Button,
  Dropdown,
  Empty,
  Flex,
  Popconfirm,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import { EditOutlined, MoreOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import type { OperationTypeDto } from '../../../../shared/contracts';
import { AlertState, InfoHint, LoadingState } from '../../../../renderer/lib/components';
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
  const [deactivationTarget, setDeactivationTarget] = useState<OperationTypeDto | null>(null);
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
    return {
      name: documentType?.name ?? 'Невідомий тип',
      isActive: documentType?.isActive ?? true,
    };
  };

  const columns: ColumnsType<OperationTypeDto> = [
    { title: 'Назва', dataIndex: 'name', align: 'left' },
    {
      title: 'Примітив руху',
      align: 'center',
      render: (_, record) => movementPrimitiveLabel(record.primitive),
    },
    {
      title: 'Підстава обовʼязкова',
      align: 'center',
      render: (_, record) => (
        <Switch
          size="small"
          checked={record.basisDocumentRequired}
          disabled={!record.isActive}
          loading={
            basisRequired.isPending && basisRequired.variables?.operationTypeId === record.id
          }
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
      align: 'center',
      width: 280,
      render: (_, record) => (
        <Flex vertical align="center" gap={4} style={{ width: '100%', maxWidth: 280 }}>
          {record.allowedDocumentTypeIds.length === 0 ? (
            <Typography.Text type="secondary">Не налаштовано</Typography.Text>
          ) : (
            <Flex wrap gap={4} justify="center">
              {record.allowedDocumentTypeIds.map((documentTypeId) => {
                const documentType = documentTypeById(documentTypeId);
                return (
                  <Tag
                    key={documentTypeId}
                    color={documentType.isActive ? undefined : 'warning'}
                    aria-label={
                      documentType.isActive
                        ? documentType.name
                        : `${documentType.name}, неактивний тип документа`
                    }
                  >
                    {documentType.name}
                    {documentType.isActive ? null : ' · неактивний'}
                  </Tag>
                );
              })}
            </Flex>
          )}
          {record.isActive ? (
            <Button
              type="link"
              icon={<EditOutlined />}
              aria-label={`Змінити допустимі підстави для ${record.name}`}
              onClick={() => {
                allowedTypes.reset();
                setModalSession((session) => session + 1);
                setEditingAllowed(record);
              }}
              size="small"
            >
              Змінити
            </Button>
          ) : null}
        </Flex>
      ),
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
      render: (_, record) => (
        <Popconfirm
          open={deactivationTarget?.id === record.id}
          title={`Деактивувати «${record.name}»?`}
          description={
            'Деактивований тип не пропонується в майстрі операції. Повернути його активним ' +
            'не можна — доведеться створити тип наново.'
          }
          okText="Деактивувати"
          cancelText="Скасувати"
          onConfirm={() =>
            void deactivation
              .mutateAsync(record.id)
              .then(() => setDeactivationTarget(null))
              .catch(() => undefined)
          }
          onCancel={() => setDeactivationTarget(null)}
        >
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'rename', label: 'Перейменувати' },
                ...(record.isActive
                  ? [{ key: 'deactivate', label: 'Деактивувати', danger: true }]
                  : []),
              ],
              onClick: ({ key }) => {
                if (key === 'rename') {
                  rename.reset();
                  setModalSession((session) => session + 1);
                  setRenaming(record);
                }
                if (key === 'deactivate') setDeactivationTarget(record);
              },
            }}
          >
            <Button
              type="text"
              icon={<MoreOutlined />}
              aria-label={`Дії для ${record.name}`}
              loading={deactivation.isPending && deactivation.variables === record.id}
            />
          </Dropdown>
        </Popconfirm>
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
        <Flex align="center" gap={6}>
          <Typography.Title id="operation-types-title" level={4} style={{ margin: 0 }}>
            Типи операцій
          </Typography.Title>
          <InfoHint text="Примітив руху — надходження, переміщення чи вибуття — обирається при створенні типу й далі незмінний: саме від нього залежить, як операція вплине на залишок." />
        </Flex>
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
