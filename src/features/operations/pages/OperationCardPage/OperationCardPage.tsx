import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi, Link, useLinkProps, useNavigate } from '@tanstack/react-router';
import {
  App as AntdApp,
  Button,
  Card,
  Descriptions,
  Popconfirm,
  Space,
  Tag,
  Typography,
} from 'antd';
import type { ReactNode } from 'react';
import {
  Page,
  QueryState,
  TagEditor,
} from '../../../../renderer/lib/components';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import type { OperationCardDto } from '../../../../shared/contracts';
import { invalidateDocument } from '../../../documents';
import { invalidateInventory } from '../../../inventory';
import {
  useDeleteDraftOperationMutation,
  useOperationCardQuery,
  useOperationTagsMutation,
  useUpdateOperationMutation,
} from '../../api/operation-api';
import { mechanismCopy } from '../../model/mechanism-copy';
import { operationFormValuesFromCard } from '../../model/operation-form-values';
import { operationPostRequest } from '../../model/operation-post-request';
import { useCommissionOffer } from '../../ui/CommissionOffer';
import { OperationMovementTable } from '../../ui/OperationMovementTable';
import styles from './OperationCardPage.module.css';
import { formatDate, formatDateTime } from '../../../../renderer/lib/format-date';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';

const operationCardRoute = getRouteApi('/operations/$operationId');

function timestampLabel(timestamp: string | null): string {
  return timestamp === null ? '—' : formatDateTime(timestamp);
}

const positionForms = { one: 'позиція', few: 'позиції', many: 'позицій', other: 'позиції' };

export function OperationCardPage() {
  const toastFailure = useFailureToast();
  const { notification } = AntdApp.useApp();
  const { operationId } = operationCardRoute.useParams();
  const editLinkProps = useLinkProps({
    to: '/operations/$operationId/edit',
    params: { operationId },
  });
  const card = useOperationCardQuery(operationId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const deleteDraft = useDeleteDraftOperationMutation(operationId);
  const postDraft = useUpdateOperationMutation(operationId);
  const setTags = useOperationTagsMutation(operationId);
  const offerCommission = useCommissionOffer();

  /** Обидва стани операції видимі в історії майна й зв'язках документа. */
  async function invalidateAffectedCards(operation: OperationCardDto): Promise<void> {
    const inventoryIds = new Set(operation.lines.map((line) => line.inventoryItemId));
    await Promise.all([
      ...[...inventoryIds].map((inventoryId) => invalidateInventory(queryClient, inventoryId)),
      ...(operation.documentId ? [invalidateDocument(queryClient, operation.documentId)] : []),
    ]);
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
    const posted = await postDraft.mutateAsync(request);
    await invalidateAffectedCards(operation);
    offerCommission(posted);
  }

  function runMutation(
    mutation: () => Promise<void>,
    failureMessage: string,
    recoveryAction?: ReactNode,
  ): void {
    void mutation().catch((error: unknown) => {
      const failure = failureNotification(error, failureMessage);
      notification.error({
        ...failure,
        description: recoveryAction ? (
          <>
            {failure.description}
            {failure.description ? <br /> : null}
            {recoveryAction}
          </>
        ) : (
          failure.description
        ),
      });
    });
  }

  const cardOperation = card.data;
  const isPosted = cardOperation?.state === 'POSTED';

  return (
    <Page
      backTo="/operations"
      title={cardOperation ? cardOperation.operationTypeName : 'Картка операції'}
      subtitle={
        cardOperation ? (
          <>
            <Typography.Text type="secondary">
              {formatDate(cardOperation.operationDate)}
            </Typography.Text>
            {isPosted ? (
              <Tag color="green" aria-label="Операцію проведено">
                Проведено
              </Tag>
            ) : (
              <Tag color="orange" aria-label="Чернетка операції">
                Чернетка
              </Tag>
            )}
          </>
        ) : (
          'Опис операції, документи, майно, рух і стан проведення'
        )
      }
      actions={
        cardOperation && !isPosted ? (
          <>
            <Button href={editLinkProps.href} onClick={editLinkProps.onClick}>
              Редагувати
            </Button>
            <Popconfirm
              title="Провести операцію?"
              description={mechanismCopy(cardOperation.primitive).postConfirm}
              okText="Провести"
              cancelText="Скасувати"
              onConfirm={() =>
                runMutation(
                  confirmPostDraft,
                  'Не вдалося провести операцію',
                  <Link to="/operations/$operationId/edit" params={{ operationId }}>
                    Відкрити для редагування
                  </Link>,
                )
              }
            >
              <Button type="primary" loading={postDraft.isPending}>
                Провести операцію
              </Button>
            </Popconfirm>
          </>
        ) : undefined
      }
    >
      <QueryState
        query={card}
        loading="Завантаження картки операції…"
        failed="Не вдалося завантажити картку операції"
        missing="Операцію не знайдено"
      >
        {(operation) => (
          <Space direction="vertical" size="large" style={{ width: '100%' }}>
            <TagEditor
              value={operation.tags}
              disabled={setTags.isPending}
              onChange={(next) =>
                void setTags
                  .mutateAsync(next)
                  .catch(toastFailure('Не вдалося зберегти позначки'))
              }
            />

            <Card title={`${mechanismCopy(operation.primitive).cardMovementTitle} · ${formatUkrainianCount(operation.lines.length, positionForms)}`}>
              <OperationMovementTable
                primitive={operation.primitive}
                lines={operation.lines}
                source={{
                  locationName: operation.sourceLocationName,
                  personName: operation.sourcePersonName,
                }}
                destination={{
                  locationName: operation.destinationLocationName,
                  personName: operation.destinationPersonName,
                }}
              />
            </Card>

            <Card title="Реквізити">
              <Descriptions
                column={{ xs: 1, lg: 2 }}
                colon={false}
                items={[
                  {
                    key: 'document',
                    label: 'Документ-підстава',
                    children:
                      operation.documentId === null ? (
                        '—'
                      ) : (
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

            {!isPosted ? (
              <div className={styles.dangerZone}>
                <div className={styles.dangerCopy}>
                  <Typography.Text strong>Видалення чернетки</Typography.Text>
                  <Typography.Paragraph type="secondary" style={{ margin: '4px 0 0' }}>
                    Чернетка ще не впливає на залишки.
                  </Typography.Paragraph>
                </div>
                <Popconfirm
                  title="Видалити чернетку операції?"
                  description="Чернетка не впливає на залишки, тож видалення нічого не змінить в обліку."
                  okText="Видалити"
                  cancelText="Скасувати"
                  onConfirm={() =>
                    runMutation(confirmDeleteDraft, 'Не вдалося видалити чернетку операції')
                  }
                >
                  <Button danger loading={deleteDraft.isPending}>
                    Видалити чернетку
                  </Button>
                </Popconfirm>
              </div>
            ) : null}
          </Space>
        )}
      </QueryState>
    </Page>
  );
}
