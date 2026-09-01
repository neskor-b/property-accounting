import { useState } from 'react';
import { getRouteApi } from '@tanstack/react-router';
import { PageTitle } from '../../../../renderer/lib/components';
import { useOperationTypes } from '../../../operation-types';
import { emptyOperationForm, type OperationFormValues } from '../../model/operation-form-schema';
import { operationPostRequest } from '../../model/operation-post-request';
import { useOperationEditor } from '../../model/useOperationEditor';
import { OperationForm } from '../../ui/OperationForm';

const operationCreateRoute = getRouteApi('/operations/new');

/**
 * The local calendar date, not the UTC one: `toISOString` in Kyiv names yesterday for three hours
 * every night. `sv-SE` is the locale whose short date format already is `YYYY-MM-DD`.
 */
function todayIsoDate(): string {
  return new Intl.DateTimeFormat('sv-SE').format(new Date());
}

export function OperationCreatePage() {
  // Read once per mount, same reasoning as `InventoryCreateForm`: a form that quietly changed its
  // own date at midnight would be a second owner of the value the user is looking at.
  const { operationTypeId } = operationCreateRoute.useSearch();
  const [defaultValues] = useState(() => emptyOperationForm(todayIsoDate(), operationTypeId ?? ''));
  // Same cached query `OperationForm` itself calls for `useOperationTypes()` — one IPC round trip,
  // not two — needed here only to resolve the primitive `operationPostRequest` requires but that
  // `OperationForm`'s own callbacks do not expose back to the caller.
  const operationTypes = useOperationTypes();
  const editor = useOperationEditor({ operationId: null });

  function primitiveFor(values: OperationFormValues) {
    return operationTypes.data?.find((type) => type.id === values.operationTypeId)?.primitive ?? null;
  }

  function handleSaveDraft(values: OperationFormValues): void {
    const primitive = primitiveFor(values);
    // Unreachable in practice: the form's own schema requires a non-empty `operationTypeId`
    // before `handleSubmit` calls this at all. Guarded because TypeScript cannot know that.
    if (primitive === null) return;
    void editor.saveDraft(operationPostRequest(values, primitive, 'DRAFT'));
  }

  function handleSaveAndPost(values: OperationFormValues): void {
    const primitive = primitiveFor(values);
    if (primitive === null) return;
    void editor.saveAndPost(operationPostRequest(values, primitive, 'POSTED'));
  }

  return (
    <section aria-labelledby="operation-create-title">
      <PageTitle id="operation-create-title" fallbackTo="/operations">
        Створення операції
      </PageTitle>
      <OperationForm
        mode="create"
        defaultValues={defaultValues}
        failure={editor.failure}
        isSaving={editor.isSaving}
        onSaveDraft={handleSaveDraft}
        onSaveAndPost={handleSaveAndPost}
      />
    </section>
  );
}
