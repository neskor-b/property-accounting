import { catalogTableProps, type CatalogPagination } from '../../../../renderer/lib/catalog-table';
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
import { useNavigate } from '@tanstack/react-router';
import { MoreOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { type ReactNode, useState } from 'react';
import { useModalTarget } from '../../../../renderer/lib/use-modal-target';
import type { ReferenceDto, ReferenceKind } from '../../../../shared/references/contract';
import {
  useCreateReference,
  useDeactivateReference,
  useReferenceOptions,
  useRenameReference,
} from '../../api/reference-api';
import { referenceCopy } from '../../lib/reference-copy';
import { ReferenceNameModal } from '../ReferenceNameModal';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { matchesNameQuery } from '../../../../renderer/lib/match-name-query';
import { AlertState, InfoHint, LoadingState } from '../../../../renderer/lib/components';
import { formatDateTime } from '../../../../renderer/lib/format-date';

type ReferenceSectionProps = {
  readonly kind: ReferenceKind;
  readonly query: string;
  readonly pagination: CatalogPagination;
  readonly searchField: ReactNode;
  // The content of the «Назва» cell when the record has its own card: the card address is known by the consumer, not by this section.
  readonly renderName?: (record: ReferenceDto) => ReactNode;
};

// One ReferenceNameModal serves both creation and rename: the mode decides which mutation runs
// on confirm and which initial value the field shows.
type NameModalState =
  { readonly mode: 'create' } | { readonly mode: 'rename'; readonly record: ReferenceDto };

/** Edits one catalog; creating a location opens its card to complete assignments. */
export function ReferenceSection({
  kind,
  query,
  searchField,
  renderName,
  pagination,
}: ReferenceSectionProps) {
  const navigate = useNavigate();
  const { notification } = AntdApp.useApp();
  const copy = referenceCopy[kind];
  const catalog = useReferenceOptions(kind);
  const creation = useCreateReference(kind);
  const rename = useRenameReference(kind);
  const deactivation = useDeactivateReference(kind);

  const nameModal = useModalTarget<NameModalState>();
  const [deactivationTarget, setDeactivationTarget] = useState<ReferenceDto | null>(null);

  function openCreate(): void {
    creation.reset();
    nameModal.open({ mode: 'create' });
  }

  function openRename(record: ReferenceDto): void {
    rename.reset();
    nameModal.open({ mode: 'rename', record });
  }

  async function submitNameModal(name: string): Promise<void> {
    const target = nameModal.target;
    if (!target) return;
    if (target.mode === 'create') {
      const created = await creation.mutateAsync(name);
      nameModal.close();
      if (kind === 'LOCATION') {
        void navigate({
          to: '/settings/locations/$locationId',
          params: { locationId: created.id },
          search: { mode: 'edit' },
        });
      }
      return;
    } else {
      await rename.mutateAsync({ id: target.record.id, name });
    }
    nameModal.close();
  }

  async function deactivateRecord(record: ReferenceDto): Promise<void> {
    try {
      await deactivation.mutateAsync(record.id);
      setDeactivationTarget(null);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося деактивувати довідниковий запис'));
    }
  }

  if (catalog.isLoading) {
    return <LoadingState description="Завантаження довідника…" />;
  }
  if (catalog.isError) {
    return (
      <AlertState
        description={publicErrorOf(catalog.error, 'Не вдалося завантажити довідник')?.message}
      />
    );
  }

  const allRows = catalog.data ?? [];
  const visibleRows = allRows.filter((row) => matchesNameQuery(row.name, query));
  // An empty table with a non-empty catalog means «the search found nothing», not «there are no records».
  const isSearchMiss = allRows.length > 0 && visibleRows.length === 0;

  const columns: ColumnsType<ReferenceDto> = [
    {
      title: 'Назва',
      align: 'left',
      render: (_, record) => (renderName ? renderName(record) : record.name),
    },
    {
      title: 'Стан',
      align: 'center',
      render: (_, record) =>
        record.isActive ? 'Активний' : <Tag aria-label="Неактивний запис">Неактивний</Tag>,
    },
    {
      title: 'Оновлено',
      align: 'center',
      render: (_, record) => formatDateTime(record.updatedAt),
    },
    {
      title: 'Дії',
      align: 'center',
      width: 72,
      render: (_, record) => (
        <Popconfirm
          open={deactivationTarget?.id === record.id}
          title={`Деактивувати «${record.name}»?`}
          description={copy.deactivateConfirm}
          okText="Деактивувати"
          cancelText="Скасувати"
          onConfirm={() => void deactivateRecord(record)}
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
                if (key === 'rename') openRename(record);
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

  const target = nameModal.target;

  return (
    <section aria-labelledby={`reference-section-${kind}-title`}>
      <Flex justify="space-between" align="center" style={{ marginBottom: 16 }}>
        <Flex align="center" gap={6}>
          <Typography.Title id={`reference-section-${kind}-title`} level={4} style={{ margin: 0 }}>
            {copy.sectionTitle}
          </Typography.Title>
          <InfoHint text={copy.hint} />
        </Flex>
        <Button type="primary" onClick={openCreate}>
          {copy.createLabel}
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
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={copy.emptyMessage}>
              <Button onClick={openCreate}>{copy.createLabel}</Button>
            </Empty>
          ),
        }}
      />
      <ReferenceNameModal
        key={nameModal.session}
        open={target !== null}
        title={target?.mode === 'rename' ? copy.renameLabel : copy.createLabel}
        okText={target?.mode === 'rename' ? 'Перейменувати' : 'Створити'}
        initialValue={target?.mode === 'rename' ? target.record.name : ''}
        confirmLoading={target?.mode === 'rename' ? rename.isPending : creation.isPending}
        onSubmit={submitNameModal}
        onCancel={nameModal.close}
      />
    </section>
  );
}
