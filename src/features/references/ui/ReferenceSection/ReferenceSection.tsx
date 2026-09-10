import { Alert, Button, Dropdown, Empty, Flex, Popconfirm, Table, Tag, Typography } from 'antd';
import { MoreOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import dayjs from 'dayjs';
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
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { AlertState, InfoHint, LoadingState } from '../../../../renderer/lib/components';

type ReferenceSectionProps = {
  readonly kind: ReferenceKind;
};

// Один спільний ReferenceNameModal обслуговує і створення, і перейменування (рішення 65): режим
// визначає, яку мутацію викликати на підтвердження, і яке початкове значення показати.
type NameModalState =
  { readonly mode: 'create' } | { readonly mode: 'rename'; readonly record: ReferenceDto };

export function ReferenceSection({ kind }: ReferenceSectionProps) {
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
    try {
      if (nameModal.mode === 'create') {
        await creation.mutateAsync(name);
      } else {
        await rename.mutateAsync({ id: nameModal.record.id, name });
      }
      setNameModal(null);
    } catch {
      // A refusal keeps the modal and the typed name (§9): the mutation's own `error` drives
      // `errorMessage` below, so nothing needs to be mirrored into local state.
      return;
    }
  }

  async function deactivateRecord(record: ReferenceDto): Promise<void> {
    try {
      await deactivation.mutateAsync(record.id);
      setDeactivationTarget(null);
    } catch {
      // The refusal already lives in the mutation state, and `deactivateFailure` below reads it
      // from `deactivation.error` (§9).
      return;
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

  const entries = catalog.data ?? [];

  const columns: ColumnsType<ReferenceDto> = [
    {
      title: 'Назва',
      dataIndex: 'name',
      align: 'left',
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
      render: (_, record) => dayjs(record.updatedAt).format('DD.MM.YYYY HH:mm'),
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

  // While a deactivation is in flight, a previous attempt's error must not show as stale.
  const deactivateFailure = !deactivation.isPending
    ? (publicErrorOf(deactivation.error, 'Не вдалося деактивувати довідниковий запис')?.message ??
      null)
    : null;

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
      {deactivateFailure ? (
        <Alert type="error" showIcon title={deactivateFailure} style={{ marginBottom: 16 }} />
      ) : null}
      <Table
        rowKey="id"
        columns={columns}
        dataSource={entries}
        pagination={false}
        locale={{
          emptyText: (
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
        errorMessage={
          nameModal
            ? (publicErrorOf(
                nameModal.mode === 'rename' ? rename.error : creation.error,
                'Не вдалося зберегти довідниковий запис',
              )?.message ?? null)
            : null
        }
        onSubmit={(name) => void submitNameModal(name)}
        onCancel={() => setNameModal(null)}
      />
    </section>
  );
}
