import { Link } from '@tanstack/react-router';
import { Alert } from 'antd';
import { GuidanceAlert, LoadingState, Page } from '../../../../renderer/lib/components';
import type { MovementPrimitive } from '../../../../shared/operations/movement';
import { primitiveLabel } from '../../../../renderer/lib/primitive-label';
import { formatDate } from '../../../../renderer/lib/format-date';
import type { OperationFormValues } from '../../model/operation-form-schema';
import { operationPostRequest } from '../../model/operation-post-request';
import { useOperationCreatePrefill } from '../../model/useOperationCreatePrefill';
import { useOperationEditor } from '../../model/useOperationEditor';
import { useCommissionOffer } from '../../ui/CommissionOffer';
import { OperationForm } from '../../ui/OperationForm';

export function OperationCreatePage() {
  const prefill = useOperationCreatePrefill();
  const editor = useOperationEditor({
    operationId: null,
    inventoryIdAfterPosting: prefill.inventoryIdAfterPosting,
  });
  const offerCommission = useCommissionOffer();

  async function handleSaveDraft(
    values: OperationFormValues,
    primitive: MovementPrimitive,
  ): Promise<void> {
    await editor.saveDraft(operationPostRequest(values, primitive, 'DRAFT'));
  }

  async function handleSaveAndPost(
    values: OperationFormValues,
    primitive: MovementPrimitive,
  ): Promise<void> {
    offerCommission(await editor.saveAndPost(operationPostRequest(values, primitive, 'POSTED')));
  }

  return (
    <Page
      backTo="/operations"
      title="Створення операції"
      subtitle="Виберіть тип операції, дату, місце та майно. Чернетка не змінює облік."
    >
      {prefill.repeat.status === 'failed' ? (
        <Alert type="warning" showIcon title={prefill.repeat.message} />
      ) : null}
      {prefill.repeat.status === 'filled' ? (
        <Alert
          type="info"
          showIcon
          title="Форму заповнено з іншої операції"
          description={
            <>
              Тип, місця, особи, майно й примітку скопійовано з{' '}
              <Link
                to="/operations/$operationId"
                params={{ operationId: prefill.repeat.operationId }}
              >
                операції від {formatDate(prefill.repeat.operationDate)}
              </Link>
              . Дата — сьогоднішня, документи-підстави оберіть заново. Перевірте кількості: залишки
              могли змінитися.
            </>
          }
        />
      ) : null}
      {prefill.missingMechanism === null ? null : (
        <GuidanceAlert
          title={`Немає активного типу операції з механізмом «${primitiveLabel(prefill.missingMechanism)}»`}
          action={
            <Link to="/settings" search={{ tab: 'operation-types' }}>
              Налаштувати типи операцій
            </Link>
          }
        />
      )}
      {/* The form reads default values once, so it waits for the types when the type chooses the mechanism. */}
      {prefill.isResolvingType ? (
        <LoadingState description="Підготовка форми операції…" />
      ) : (
        <OperationForm
          key={prefill.formKey}
          mode="create"
          primitiveScope={prefill.primitiveScope}
          defaultValues={prefill.defaultValues}
          isSaving={editor.isSaving}
          onSaveDraft={handleSaveDraft}
          onSaveAndPost={handleSaveAndPost}
        />
      )}
    </Page>
  );
}
