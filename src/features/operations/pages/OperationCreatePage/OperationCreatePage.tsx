import { Link } from '@tanstack/react-router';
import { GuidanceAlert, LoadingState, Page } from '../../../../renderer/lib/components';
import { primitiveLabel, useOperationTypes } from '../../../operation-types';
import type { OperationFormValues } from '../../model/operation-form-schema';
import { operationPostRequest } from '../../model/operation-post-request';
import { useOperationCreatePrefill } from '../../model/useOperationCreatePrefill';
import { useOperationEditor } from '../../model/useOperationEditor';
import { useCommissionOffer } from '../../ui/CommissionOffer';
import { OperationForm } from '../../ui/OperationForm';

export function OperationCreatePage() {
  const prefill = useOperationCreatePrefill();
  // Same cached query `OperationForm` itself calls for `useOperationTypes()` — one IPC round trip,
  // not two — needed here only to resolve the primitive `operationPostRequest` requires but that
  // `OperationForm`'s own callbacks do not expose back to the caller.
  const operationTypes = useOperationTypes();
  const editor = useOperationEditor({
    operationId: null,
    inventoryIdAfterPosting: prefill.inventoryIdAfterPosting,
  });
  const offerCommission = useCommissionOffer();

  function primitiveFor(values: OperationFormValues) {
    return (
      operationTypes.data?.find((type) => type.id === values.operationTypeId)?.primitive ?? null
    );
  }

  async function handleSaveDraft(values: OperationFormValues): Promise<void> {
    const primitive = primitiveFor(values);
    // Unreachable in practice: the form's own schema requires a non-empty `operationTypeId`
    // before `handleSubmit` calls this at all. Guarded because TypeScript cannot know that.
    if (primitive === null) throw new Error('Не вдалося визначити тип операції');
    await editor.saveDraft(operationPostRequest(values, primitive, 'DRAFT'));
  }

  async function handleSaveAndPost(values: OperationFormValues): Promise<void> {
    const primitive = primitiveFor(values);
    if (primitive === null) throw new Error('Не вдалося визначити тип операції');
    offerCommission(await editor.saveAndPost(operationPostRequest(values, primitive, 'POSTED')));
  }

  return (
    <Page
      backTo="/operations"
      title="Створення операції"
      subtitle="Виберіть тип операції, дату, місце та майно. Чернетка не змінює облік."
    >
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
      {/* Форма читає значення за замовчуванням один раз, тож чекає на типи, коли тип обирає механізм. */}
      {prefill.isResolvingType ? (
        <LoadingState description="Завантаження типів операцій…" />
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
