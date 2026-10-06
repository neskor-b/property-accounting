import { getRouteApi, Link } from '@tanstack/react-router';
import { Alert, Empty, Spin } from 'antd';
import { Page } from '../../../../renderer/lib/components';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { operationFormValuesFromCard } from '../../model/operation-form-values';
import { type OperationFormValues } from '../../model/operation-form-schema';
import { operationPostRequest } from '../../model/operation-post-request';
import { useOperationEditor } from '../../model/useOperationEditor';
import { useOperationCardQuery } from '../../api/operation-api';
import { useCommissionOffer } from '../../ui/CommissionOffer';
import { OperationForm } from '../../ui/OperationForm';

const operationEditRoute = getRouteApi('/operations/$operationId/edit');

export function OperationEditPage() {
  const { operationId } = operationEditRoute.useParams();
  const card = useOperationCardQuery(operationId);
  const editor = useOperationEditor({ operationId });
  const offerCommission = useCommissionOffer();

  if (card.isLoading) {
    return (
      <Page
        backTo="/operations/$operationId" backParams={{ operationId }}
        title="Редагування операції"
        subtitle="Редагування існуючої операції, її полів, типу й руху"
      >
        <Spin description="Завантаження картки операції…" />
      </Page>
    );
  }
  if (card.isError) {
    return (
      <Page
        backTo="/operations/$operationId" backParams={{ operationId }}
        title="Редагування операції"
        subtitle="Редагування існуючої операції, її полів, типу й руху"
      >
        <Alert type="error" showIcon title="Не вдалося завантажити картку операції" />
      </Page>
    );
  }
  if (!card.data) {
    return (
      <Page
        backTo="/operations/$operationId" backParams={{ operationId }}
        title="Редагування операції"
        subtitle="Редагування існуючої операції, її полів, типу й руху"
      >
        <Empty description="Операцію не знайдено" />
      </Page>
    );
  }

  const operation = card.data;

  // Правило «змінити можна лише чернетку» живе поки що в рендерері (див. розділ
  // «Свідоме відхилення від специфікації» плану й запис у todo.md): бекенд усе ще
  // приймає `update` для проведеної операції, тому маршрут закриває екран, а не канал.
  if (operation.state === 'POSTED') {
    return (
      <Page
        backTo="/operations/$operationId" backParams={{ operationId }}
        title="Редагування операції"
        subtitle="Редагування існуючої операції, її полів, типу й руху"
      >
        <Alert
          type="info"
          showIcon
          title="Проведену операцію не редагують"
          description={
            <>
              Змінити можна лише чернетку. Помилково проведену операцію виправляють видаленням і
              створенням наново.{' '}
              <Link to="/operations/$operationId" params={{ operationId }}>
                Повернутись до картки операції
              </Link>
            </>
          }
        />
      </Page>
    );
  }

  async function handleSaveDraft(
    values: OperationFormValues,
    primitive: MovementPrimitive,
  ): Promise<void> {
    await editor.saveDraft(operationPostRequest(values, primitive, 'DRAFT'), operation);
  }

  async function handleSaveAndPost(
    values: OperationFormValues,
    primitive: MovementPrimitive,
  ): Promise<void> {
    offerCommission(
      await editor.saveAndPost(operationPostRequest(values, primitive, 'POSTED'), operation),
    );
  }

  return (
    <Page
      backTo="/operations/$operationId" backParams={{ operationId }}
      title="Редагування операції"
      subtitle="Редагування існуючої операції, її полів, типу й руху"
    >
      <OperationForm
        mode="edit"
        currentType={{ id: operation.operationTypeId, primitive: operation.primitive }}
        defaultValues={operationFormValuesFromCard(operation)}
        isSaving={editor.isSaving}
        onSaveDraft={handleSaveDraft}
        onSaveAndPost={handleSaveAndPost}
      />
    </Page>
  );
}
