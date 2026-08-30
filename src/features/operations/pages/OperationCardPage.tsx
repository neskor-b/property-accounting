import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { Alert, Button, Descriptions, Empty, Flex, Popconfirm, Space, Spin, Tag } from 'antd';
import { PageTitle } from '../../../renderer/lib/components';
import { publicErrorOf } from '../../../renderer/lib/invoke-accounting-api';
import type { OperationCardDto } from '../../../shared/contracts';
import { invalidateDocument } from '../../documents';
import { invalidateInventory } from '../../inventory';
import {
  useDeleteDraftOperationMutation,
  useDeletePostedOperationMutation,
  useOperationCardQuery,
} from '../api/operation-api';
import { deletionConsequences, holderLabel } from '../model/deletion-consequences';
import { DeletePostedOperationModal } from '../ui/DeletePostedOperationModal';
import { OperationLinesTable } from '../ui/OperationLinesTable';

const operationCardRoute = getRouteApi('/operations/$operationId');

export function OperationCardPage() {
  const { operationId } = operationCardRoute.useParams();
  const card = useOperationCardQuery(operationId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const deleteDraft = useDeleteDraftOperationMutation(operationId);
  const deletePosted = useDeletePostedOperationMutation(operationId);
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

  // `mutateAsync` кидає при відмові, тож ані інвалідація, ані навігація не
  // станеться після невдачі — діалог лишається відкритим і показує причину.
  // Обгортка ковтає відхилення проміса після того, як мутація вже записала
  // помилку у свій стан.
  function runDeletion(deletion: () => Promise<void>): void {
    void deletion().catch(() => undefined);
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

  return (
    <section aria-labelledby="operation-card-title">
      <PageTitle id="operation-card-title" fallbackTo="/operations">
        {`${operation.operationTypeName} від ${operation.operationDate}`}
      </PageTitle>

      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Descriptions bordered column={2} size="small">
          <Descriptions.Item label="Дата операції">{operation.operationDate}</Descriptions.Item>
          <Descriptions.Item label="Тип операції">{operation.operationTypeName}</Descriptions.Item>
          <Descriptions.Item label="Стан">
            {operation.state === 'POSTED'
              ? <Tag color="green" aria-label="Операцію проведено">Проведено</Tag>
              : <Tag color="orange" aria-label="Чернетка операції">Чернетка</Tag>}
          </Descriptions.Item>
          <Descriptions.Item label="Редаговано">
            {operation.editedAt === null
              ? '—'
              : (
                <Tag color="blue" aria-label="Операцію редаговано">
                  {operation.editedAt.slice(0, 10)}
                </Tag>
              )}
          </Descriptions.Item>
          <Descriptions.Item label="Документ-підстава">
            {operation.documentId === null ? '—' : (
              <Link to="/documents/$documentId" params={{ documentId: operation.documentId }}>
                {`${operation.documentTypeName ?? 'Документ'} ${operation.documentNumber ?? 'без номера'}`}
              </Link>
            )}
          </Descriptions.Item>
          <Descriptions.Item label="Примітка">{operation.note ?? '—'}</Descriptions.Item>
          {/* Місце й особа власного екрана не мають (§8), тому лишаються текстом. */}
          <Descriptions.Item label="Джерело">
            {holderLabel(operation.sourceLocationName, operation.sourcePersonName)}
          </Descriptions.Item>
          <Descriptions.Item label="Отримувач">
            {holderLabel(operation.destinationLocationName, operation.destinationPersonName)}
          </Descriptions.Item>
        </Descriptions>

        <OperationLinesTable lines={operation.lines} primitive={operation.primitive} />

        <Flex gap="small">
          <Link to="/operations/$operationId/edit" params={{ operationId }}>
            <Button>Редагувати</Button>
          </Link>
          {operation.state === 'DRAFT' ? (
            <Popconfirm
              title="Видалити чернетку операції?"
              description="Чернетка не впливає на залишки, тож видалення нічого не змінює в обліку."
              okText="Так"
              cancelText="Ні"
              onConfirm={() => runDeletion(confirmDeleteDraft)}
            >
              <Button danger loading={deleteDraft.isPending}>Видалити чернетку</Button>
            </Popconfirm>
          ) : (
            <Button danger onClick={openDeleteDialog}>
              Видалити проведену операцію
            </Button>
          )}
        </Flex>

        {deleteDraft.error ? (
          <Alert
            type="error"
            showIcon
            title={publicErrorOf(deleteDraft.error, 'Не вдалося видалити чернетку операції')?.message
              ?? 'Не вдалося видалити чернетку операції'}
          />
        ) : null}

        {operation.state === 'POSTED' ? (
          <DeletePostedOperationModal
            open={isDeleteDialogOpen}
            confirming={deletePosted.isPending}
            consequences={deletionConsequences(operation)}
            failureMessage={publicErrorOf(deletePosted.error, 'Не вдалося видалити проведену операцію')?.message ?? null}
            onConfirm={() => runDeletion(confirmDeletePosted)}
            onCancel={closeDeleteDialog}
          />
        ) : null}
      </Space>
    </section>
  );
}
