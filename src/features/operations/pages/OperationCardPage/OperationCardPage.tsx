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
import dayjs from 'dayjs';
import type { ReactNode } from 'react';
import {
  AlertState,
  EmptyState,
  LoadingState,
  Page,
  TagEditor,
} from '../../../../renderer/lib/components';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type { OperationCardDto } from '../../../../shared/contracts';
import { invalidateDocument } from '../../../documents';
import { invalidateInventory } from '../../../inventory';
import {
  useDeleteDraftOperationMutation,
  useOperationCardQuery,
  useOperationTagsMutation,
  useUpdateOperationMutation,
} from '../../api/operation-api';
import { operationFormValuesFromCard } from '../../model/operation-form-values';
import { operationPostRequest } from '../../model/operation-post-request';
import { useCommissionOffer } from '../../ui/CommissionOffer';
import { OperationMovementTable } from '../../ui/OperationMovementTable';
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

export function OperationCardPage() {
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

  if (card.isLoading || card.isError || !card.data) {
    return (
      <Page
        backTo="/operations"
        title="Картка операції"
        subtitle="Опис операції, документи, майно, рух і стан проведення"
      >
        {card.isLoading ? <LoadingState description="Завантаження картки операції…" /> : null}
        {card.isError ? <AlertState description="Не вдалося завантажити картку операції" /> : null}
        {!card.isLoading && !card.isError && !card.data ? (
          <EmptyState description="Операцію не знайдено" />
        ) : null}
      </Page>
    );
  }

  const operation = card.data;
  const isPosted = operation.state === 'POSTED';

  return (
    <Page
      backTo="/operations"
      title={operation.operationTypeName}
      subtitle={
        <>
          <Typography.Text type="secondary">
            {operationDateLabel(operation.operationDate)}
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
      }
      actions={
        isPosted ? undefined : (
          <>
            <Button href={editLinkProps.href} onClick={editLinkProps.onClick}>
              Редагувати
            </Button>
            <Popconfirm
              title="Провести операцію?"
              description={operation.primitive === 'COMMISSION' || operation.primitive === 'DECOMMISSION' ? 'Стан зазначеної кількості майна зміниться одразу. Місце та відповідальна особа залишаться тими самими.' : 'Операція вплине на залишки одразу після проведення.'}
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
        )
      }
    >
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <TagEditor
          value={operation.tags}
          disabled={setTags.isPending}
          onChange={(next) =>
            void setTags
              .mutateAsync(next)
              .catch((error: unknown) =>
                notification.error(
                  failureNotification(error, 'Не вдалося зберегти позначки'),
                ),
              )
          }
        />

        <Card title={`${operation.primitive === 'COMMISSION' || operation.primitive === 'DECOMMISSION' ? 'Зміна стану майна' : 'Рух майна'} · ${positionCountLabel(operation.lines.length)}`}>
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
    </Page>
  );
}
