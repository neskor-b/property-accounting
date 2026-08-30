import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { ArrowRightOutlined } from '@ant-design/icons';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Empty,
  Popconfirm,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { PageTitle } from '../../../../renderer/lib/components';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import type { OperationCardDto } from '../../../../shared/contracts';
import { invalidateDocument } from '../../../documents';
import { invalidateInventory } from '../../../inventory';
import {
  useDeleteDraftOperationMutation,
  useDeletePostedOperationMutation,
  useOperationCardQuery,
  useUpdateOperationMutation,
} from '../../api/operation-api';
import { deletionConsequences } from '../../model/deletion-consequences';
import { operationFormValuesFromCard } from '../../model/operation-form-values';
import { operationPostRequest } from '../../model/operation-post-request';
import { DeletePostedOperationModal } from '../../ui/DeletePostedOperationModal';
import { OperationLinesTable } from '../../ui/OperationLinesTable';
import styles from './OperationCardPage.module.css';

const operationCardRoute = getRouteApi('/operations/$operationId');

function operationDateLabel(date: string): string {
  return dayjs(date).format('DD.MM.YYYY');
}

function timestampLabel(timestamp: string | null): string {
  return timestamp === null ? '—' : dayjs(timestamp).format('DD.MM.YYYY HH:mm');
}

const positionPluralRules = new Intl.PluralRules('uk-UA');
const positionLabels: Record<string, string> = {
  one: 'позиція',
  few: 'позиції',
  many: 'позицій',
  other: 'позиції',
};

function positionCountLabel(count: number): string {
  return `${count} ${positionLabels[positionPluralRules.select(count)] ?? 'позицій'}`;
}

function OperationEndpoint({
  side,
  locationName,
  personName,
}: {
  readonly side: 'Звідки' | 'Куди';
  readonly locationName: string | null;
  readonly personName: string | null;
}) {
  const isOutsideAccounting = locationName === null;
  return (
    <div className={styles.endpoint}>
      <Typography.Text className={styles.endpointLabel}>{side}</Typography.Text>
      <Typography.Text className={styles.endpointTitle}>
        {isOutsideAccounting ? 'Поза обліком' : locationName}
      </Typography.Text>
      <Typography.Text className={styles.endpointPerson}>
        {isOutsideAccounting
          ? 'Зовнішня сторона операції'
          : (personName ?? 'Без відповідальної особи')}
      </Typography.Text>
    </div>
  );
}

export function OperationCardPage() {
  const { operationId } = operationCardRoute.useParams();
  const card = useOperationCardQuery(operationId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const deleteDraft = useDeleteDraftOperationMutation(operationId);
  const deletePosted = useDeletePostedOperationMutation(operationId);
  const postDraft = useUpdateOperationMutation(operationId);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  /** Обидва стани операції видимі в історії майна й зв'язках документа. */
  async function invalidateAffectedCards(operation: OperationCardDto): Promise<void> {
    const inventoryIds = new Set(
      operation.lines.map((line) => line.inventoryItemId),
    );
    await Promise.all([
      ...[...inventoryIds].map((inventoryId) => invalidateInventory(queryClient, inventoryId)),
      ...(operation.documentId ? [invalidateDocument(queryClient, operation.documentId)] : []),
    ]);
  }

  async function confirmDeletePosted(): Promise<void> {
    const operation = card.data;
    if (!operation) return;
    await deletePosted.mutateAsync();
    await invalidateAffectedCards(operation);
    closeDeleteDialog();
    navigate({ to: '/operations' });
  }

  async function confirmDeleteDraft(): Promise<void> {
    const operation = card.data;
    if (!operation) return;
    await deleteDraft.mutateAsync();
    await invalidateAffectedCards(operation);
    navigate({ to: '/operations' });
  }

  // Той самий конвертер, яким користується форма (рішення 49) — картка не
  // вчиться другого способу зібрати запит. Вміст незмінений, лише стан
  // форсується в `POSTED`; успіх лишає нас на картці, яка вже показує новий стан.
  async function confirmPostDraft(): Promise<void> {
    const operation = card.data;
    if (!operation) return;
    const request = operationPostRequest(
      operationFormValuesFromCard(operation),
      operation.primitive,
      'POSTED',
    );
    await postDraft.mutateAsync(request);
    await invalidateAffectedCards(operation);
  }

  // `mutateAsync` кидає при відмові, тож ані інвалідація, ані навігація не
  // станеться після невдачі — мутація вже записала причину у свій стан, і
  // відповідний `Alert` її покаже. Обгортка лише ковтає відхилення проміса,
  // щоб воно не спливло як unhandled rejection.
  function runMutation(mutation: () => Promise<void>): void {
    void mutation().catch(() => undefined);
  }

  function openDeleteDialog(): void {
    deletePosted.reset();
    setIsDeleteDialogOpen(true);
  }

  function closeDeleteDialog(): void {
    if (deletePosted.isPending) {
      return;
    }
    deletePosted.reset();
    setIsDeleteDialogOpen(false);
  }

  if (card.isLoading) {
    return <Spin description="Завантаження картки операції…" />;
  }
  if (card.isError) {
    return <Alert type="error" showIcon title="Не вдалося завантажити картку операції" />;
  }
  if (!card.data) {
    return <Empty description="Операцію не знайдено" />;
  }

  const operation = card.data;
  const isPosted = operation.state === 'POSTED';

  return (
    <section aria-labelledby="operation-card-title">
      <Space direction="vertical" size="large" className={styles.stack}>
        <header className={styles.header}>
          <div className={styles.headerMain}>
            <PageTitle id="operation-card-title" fallbackTo="/operations">
              {operation.operationTypeName}
            </PageTitle>
            <div className={styles.headerMeta}>
              <Typography.Text type="secondary">
                {operationDateLabel(operation.operationDate)}
              </Typography.Text>
              {isPosted
                ? <Tag color="green" aria-label="Операцію проведено">Проведено</Tag>
                : <Tag color="orange" aria-label="Чернетка операції">Чернетка</Tag>}
            </div>
          </div>
          <div className={styles.headerActions}>
            <Link to="/operations/$operationId/edit" params={{ operationId }}>
              <Button>Редагувати</Button>
            </Link>
            {!isPosted ? (
              <Popconfirm
                title="Провести операцію?"
                description="Операція вплине на залишки одразу після проведення."
                okText="Провести"
                cancelText="Скасувати"
                onConfirm={() => runMutation(confirmPostDraft)}
              >
                <Button type="primary" loading={postDraft.isPending}>
                  Провести операцію
                </Button>
              </Popconfirm>
            ) : null}
          </div>
        </header>

        <Card title="Рух майна">
          <div className={styles.route}>
            <OperationEndpoint
              side="Звідки"
              locationName={operation.sourceLocationName}
              personName={operation.sourcePersonName}
            />
            <span className={styles.routeArrow} aria-hidden="true">
              <ArrowRightOutlined />
            </span>
            <OperationEndpoint
              side="Куди"
              locationName={operation.destinationLocationName}
              personName={operation.destinationPersonName}
            />
          </div>
        </Card>

        <Card
          title={`Майно в операції · ${positionCountLabel(operation.lines.length)}`}
          styles={{ body: { padding: 0 } }}
        >
          <OperationLinesTable lines={operation.lines} />
        </Card>

        <Card title="Реквізити">
          <Descriptions
            column={{ xs: 1, lg: 2 }}
            colon={false}
            items={[
              {
                key: 'document',
                label: 'Документ-підстава',
                children: operation.documentId === null ? '—' : (
                  <Link to="/documents/$documentId" params={{ documentId: operation.documentId }}>
                    {`${operation.documentTypeName ?? 'Документ'} ${operation.documentNumber ?? 'без номера'}`}
                  </Link>
                ),
              },
              {
                key: 'editedAt',
                label: 'Редаговано',
                children: timestampLabel(operation.editedAt),
              },
              {
                key: 'note',
                label: 'Примітка',
                span: 'filled',
                children: operation.note ?? '—',
              },
              {
                key: 'createdAt',
                label: 'Створено',
                children: timestampLabel(operation.createdAt),
              },
              {
                key: 'updatedAt',
                label: 'Оновлено',
                children: timestampLabel(operation.updatedAt),
              },
            ]}
          />
        </Card>

        {postDraft.error ? (
          <Alert
            type="error"
            showIcon
            title={publicErrorOf(postDraft.error, 'Не вдалося провести операцію')?.message
              ?? 'Не вдалося провести операцію'}
            description={
              <Link to="/operations/$operationId/edit" params={{ operationId }}>
                Відкрити для редагування
              </Link>
            }
          />
        ) : null}

        {deleteDraft.error ? (
          <Alert
            type="error"
            showIcon
            title={publicErrorOf(deleteDraft.error, 'Не вдалося видалити чернетку операції')?.message
              ?? 'Не вдалося видалити чернетку операції'}
          />
        ) : null}

        <div className={styles.dangerZone}>
          <div className={styles.dangerCopy}>
            <Typography.Text strong>
              {isPosted ? 'Видалення проведеної операції' : 'Видалення чернетки'}
            </Typography.Text>
            <Typography.Paragraph type="secondary" style={{ margin: '4px 0 0' }}>
              {isPosted
                ? 'Вплив операції на залишки буде прибрано.'
                : 'Чернетка ще не впливає на залишки.'}
            </Typography.Paragraph>
          </div>
          {isPosted ? (
            <Button danger onClick={openDeleteDialog}>
              Видалити проведену операцію
            </Button>
          ) : (
            <Popconfirm
              title="Видалити чернетку операції?"
              description="Чернетка не впливає на залишки, тож видалення нічого не змінить в обліку."
              okText="Видалити"
              cancelText="Скасувати"
              onConfirm={() => runMutation(confirmDeleteDraft)}
            >
              <Button danger loading={deleteDraft.isPending}>Видалити чернетку</Button>
            </Popconfirm>
          )}
        </div>

        {isPosted ? (
          <DeletePostedOperationModal
            open={isDeleteDialogOpen}
            confirming={deletePosted.isPending}
            consequences={deletionConsequences(operation)}
            failureMessage={publicErrorOf(deletePosted.error, 'Не вдалося видалити проведену операцію')?.message ?? null}
            onConfirm={() => runMutation(confirmDeletePosted)}
            onCancel={closeDeleteDialog}
          />
        ) : null}
      </Space>
    </section>
  );
}
