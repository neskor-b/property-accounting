import { Alert, Button, Empty, Flex, Popconfirm, Space, Table, Tag, Typography } from 'antd';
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
import { RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { AlertState, LoadingState } from '../../../../renderer/lib/components';

type ReferenceSectionProps = {
  readonly kind: ReferenceKind;
};

// Один спільний ReferenceNameModal обслуговує і створення, і перейменування (рішення 65): режим
// визначає, яку мутацію викликати на підтвердження, і яке початкове значення показати.
type NameModalState =
  | { readonly mode: 'create' }
  | { readonly mode: 'rename'; readonly record: ReferenceDto };

export function ReferenceSection({ kind }: ReferenceSectionProps) {
  const copy = referenceCopy[kind];
  const catalog = useReferenceOptions(kind);
  const creation = useCreateReference(kind);
  const rename = useRenameReference(kind);
  const deactivation = useDeactivateReference(kind);

  const [nameModal, setNameModal] = useState<NameModalState | null>(null);
  const [nameModalError, setNameModalError] = useState<string | null>(null);
  // ReferenceNameModal keeps rendering across separate opens (only `open` toggles) — see the
  // comment in ReferenceNameModal.tsx. Bumping this on every open (create, or renaming a
  // different row) forces a fresh mount so stale typed text never leaks between targets.
  const [nameModalSession, setNameModalSession] = useState(0);

  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);

  function openCreate(): void {
    setNameModalError(null);
    setNameModalSession((session) => session + 1);
    setNameModal({ mode: 'create' });
  }

  function openRename(record: ReferenceDto): void {
    setNameModalError(null);
    setNameModalSession((session) => session + 1);
    setNameModal({ mode: 'rename', record });
  }

  async function submitNameModal(name: string): Promise<void> {
    if (!nameModal) return;
    setNameModalError(null);
    try {
      if (nameModal.mode === 'create') {
        await creation.mutateAsync(name);
      } else {
        await rename.mutateAsync({ id: nameModal.record.id, name });
      }
      setNameModal(null);
    } catch (error) {
      // A refusal keeps the modal and the typed name (§9): the user fixes the name in place.
      setNameModalError(
        error instanceof RendererError
          ? error.message
          : 'Не вдалося зберегти довідниковий запис',
      );
    }
  }

  async function deactivateRecord(id: string): Promise<void> {
    setDeactivatingId(id);
    try {
      await deactivation.mutateAsync(id);
    } catch (error) {
      // A refusal is not swallowed: the mutation's own `error` drives the Alert below. Anything
      // that is not a typed `RendererError` is unexpected and must not disappear silently.
      if (!(error instanceof RendererError)) {
        throw error;
      }
    } finally {
      setDeactivatingId(null);
    }
  }

  if (catalog.isLoading) {
    return <LoadingState description="Завантаження довідника…" />;
  }
  if (catalog.isError) {
    return (
      <AlertState
        description={
          catalog.error instanceof RendererError
            ? catalog.error.message
            : 'Не вдалося завантажити довідник'
        }
      />
    );
  }

  const entries = catalog.data ?? [];

  const columns: ColumnsType<ReferenceDto> = [
    {
      title: 'Назва',
      dataIndex: 'name',
    },
    {
      title: 'Стан',
      render: (_, record) =>
        record.isActive ? 'Активний' : <Tag aria-label="Неактивний запис">Неактивний</Tag>,
    },
    {
      title: 'Оновлено',
      render: (_, record) => dayjs(record.updatedAt).format('DD.MM.YYYY HH:mm'),
    },
    {
      title: 'Дії',
      render: (_, record) => (
        <Space>
          <Button type="link" onClick={() => openRename(record)}>
            Перейменувати
          </Button>
          {record.isActive ? (
            <Popconfirm
              title={`Деактивувати «${record.name}»?`}
              description={copy.deactivateConfirm}
              okText="Деактивувати"
              cancelText="Скасувати"
              onConfirm={() => void deactivateRecord(record.id)}
            >
              <Button type="link" danger loading={deactivatingId === record.id}>
                Деактивувати
              </Button>
            </Popconfirm>
          ) : null}
        </Space>
      ),
    },
  ];

  const deactivateFailure =
    deactivation.isError && !deactivatingId
      ? deactivation.error instanceof RendererError
        ? deactivation.error.message
        : 'Не вдалося деактивувати довідниковий запис'
      : null;

  return (
    <section aria-labelledby={`reference-section-${kind}-title`}>
      <Flex justify="space-between" align="center" style={{ marginBottom: 16 }}>
        <Typography.Title id={`reference-section-${kind}-title`} level={4} style={{ margin: 0 }}>
          {copy.sectionTitle}
        </Typography.Title>
        <Button type="primary" onClick={openCreate}>
          {copy.createLabel}
        </Button>
      </Flex>
      {deactivateFailure ? (
        <Alert
          type="error"
          showIcon
          title={deactivateFailure}
          style={{ marginBottom: 16 }}
        />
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
        errorMessage={nameModalError}
        onSubmit={(name) => void submitNameModal(name)}
        onCancel={() => setNameModal(null)}
      />
    </section>
  );
}
