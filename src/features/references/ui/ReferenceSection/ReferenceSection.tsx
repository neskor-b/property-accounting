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
import type { ReferenceDto } from '../../../../shared/contracts';
import type { ReferenceKind } from '../../../../shared/schemas';
import {
  useCreateReference,
  useDeactivateReference,
  useReferenceOptions,
  useRenameReference,
} from '../../api/reference-api';
import { referenceCopy } from '../../lib/reference-copy';
import { ReferenceNameModal } from '../ReferenceNameModal';
import {
  failureNotification,
  publicErrorOf,
} from '../../../../renderer/lib/invoke-accounting-api';
import { matchesNameQuery } from '../../../../renderer/lib/match-name-query';
import { AlertState, InfoHint, LoadingState } from '../../../../renderer/lib/components';
import { formatDateTime } from '../../../../renderer/lib/format-date';

type ReferenceSectionProps = {
  readonly kind: ReferenceKind;
  readonly query: string;
  readonly searchField: ReactNode;
  // Вміст клітинки «Назва», коли запис має власну картку: адресу картки знає споживач, не ця секція.
  readonly renderName?: (record: ReferenceDto) => ReactNode;
};

// Один спільний ReferenceNameModal обслуговує і створення, і перейменування (рішення 65): режим
// визначає, яку мутацію викликати на підтвердження, і яке початкове значення показати.
type NameModalState =
  { readonly mode: 'create' } | { readonly mode: 'rename'; readonly record: ReferenceDto };

export function ReferenceSection({ kind, query, searchField, renderName }: ReferenceSectionProps) {
  const { notification } = AntdApp.useApp();
  const copy = referenceCopy[kind];
  const catalog = useReferenceOptions(kind);
  const creation = useCreateReference(kind);
  const rename = useRenameReference(kind);
  const deactivation = useDeactivateReference(kind);

  const [nameModal, setNameModal] = useState<NameModalState | null>(null);
  const [deactivationTarget, setDeactivationTarget] = useState<ReferenceDto | null>(null);
  // ReferenceNameModal keeps rendering across separate opens (only `open` toggles) — see the
  // comment in ReferenceNameModal.tsx. Bumping this on every open (create, or renaming a
  // different row) forces a fresh mount so stale typed text never leaks between targets.
  const [nameModalSession, setNameModalSession] = useState(0);

  function openCreate(): void {
    creation.reset();
    setNameModalSession((session) => session + 1);
    setNameModal({ mode: 'create' });
  }

  function openRename(record: ReferenceDto): void {
    rename.reset();
    setNameModalSession((session) => session + 1);
    setNameModal({ mode: 'rename', record });
  }

  async function submitNameModal(name: string): Promise<void> {
    if (!nameModal) return;
    if (nameModal.mode === 'create') {
      await creation.mutateAsync(name);
    } else {
      await rename.mutateAsync({ id: nameModal.record.id, name });
    }
    setNameModal(null);
  }

  async function deactivateRecord(record: ReferenceDto): Promise<void> {
    try {
      await deactivation.mutateAsync(record.id);
      setDeactivationTarget(null);
    } catch (error) {
      notification.error(
        failureNotification(error, 'Не вдалося деактивувати довідниковий запис'),
      );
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
  // Порожня таблиця при непорожньому довіднику означає «пошук нічого не дав», а не «записів немає».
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
        pagination={false}
        locale={{
          emptyText: isSearchMiss ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`Нічого не знайдено за запитом «${query.trim()}»`} />
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={copy.emptyMessage}>
              <Button onClick={openCreate}>{copy.createLabel}</Button>
            </Empty>
          ),
        }}
      />
      <ReferenceNameModal
        key={nameModalSession}
        open={nameModal !== null}
        title={nameModal?.mode === 'rename' ? copy.renameLabel : copy.createLabel}
        okText={nameModal?.mode === 'rename' ? 'Перейменувати' : 'Створити'}
        initialValue={nameModal?.mode === 'rename' ? nameModal.record.name : ''}
        confirmLoading={nameModal?.mode === 'rename' ? rename.isPending : creation.isPending}
        onSubmit={submitNameModal}
        onCancel={() => setNameModal(null)}
      />
    </section>
  );
}
