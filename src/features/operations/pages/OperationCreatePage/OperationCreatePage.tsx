import { useState } from 'react';
import { getRouteApi } from '@tanstack/react-router';
import { Page } from '../../../../renderer/lib/components';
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
    await editor.saveAndPost(operationPostRequest(values, primitive, 'POSTED'));
  }

  return (
    <Page
      backTo="/operations"
      title="Створення операції"
      subtitle="Створення нової операції, вибір типу, руху та запису в журнал"
    >
      <OperationForm
        mode="create"
        defaultValues={defaultValues}
        isSaving={editor.isSaving}
        onSaveDraft={handleSaveDraft}
        onSaveAndPost={handleSaveAndPost}
      />
    </Page>
  );
}
