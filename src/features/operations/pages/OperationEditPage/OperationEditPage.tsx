import { getRouteApi, Link } from '@tanstack/react-router';
import { Alert, Empty, Spin } from 'antd';
import { Page } from '../../../../renderer/lib/components';
import { useOperationTypes } from '../../../operation-types';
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
  // Same cached query `OperationForm` itself calls for `useOperationTypes()` — needed here only
  // to resolve the primitive `operationPostRequest` requires, same reasoning as `OperationCreatePage`.
  const operationTypes = useOperationTypes();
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

  function primitiveFor(values: OperationFormValues) {
    // `useOperationTypes()` here defaults to active types only, so an operation whose own type was
    // deactivated since it was posted would not resolve. Fall back to the card's own known
    // primitive when the form still has the operation's original, unchanged type selected — that
    // id is authoritative for this operation regardless of whether it is still active/loaded.
    return (
      operationTypes.data?.find((type) => type.id === values.operationTypeId)?.primitive ??
      (values.operationTypeId === operation.operationTypeId ? operation.primitive : null)
    );
  }

  async function handleSaveDraft(values: OperationFormValues): Promise<void> {
    const primitive = primitiveFor(values);
    // The fallback above covers the common case (operation's own type deactivated since posting),
    // but a genuinely different, no-longer-active type id the user picked before it was
    // deactivated mid-session could still resolve to `null` here. That residual case becomes a
    // generic save toast through OperationForm.
    if (primitive === null) throw new Error('Не вдалося визначити тип операції');
    await editor.saveDraft(operationPostRequest(values, primitive, 'DRAFT'), operation);
  }

  async function handleSaveAndPost(values: OperationFormValues): Promise<void> {
    const primitive = primitiveFor(values);
    if (primitive === null) throw new Error('Не вдалося визначити тип операції');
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
        defaultValues={operationFormValuesFromCard(operation)}
        isSaving={editor.isSaving}
        onSaveDraft={handleSaveDraft}
        onSaveAndPost={handleSaveAndPost}
      />
    </Page>
  );
}
