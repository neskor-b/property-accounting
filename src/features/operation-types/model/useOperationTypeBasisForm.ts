import { useBlocker } from '@tanstack/react-router';
import { App as AntdApp } from 'antd';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { OperationTypeDto } from '../../../shared/operation-types/contract';
import { useSaveFailure } from '../../../renderer/lib/notifications';
import { useFollowSavedRecord } from '../../../renderer/lib/use-follow-saved-record';
import { useSetBasisDocuments } from '../api/operation-type-api';
import { compareBasisRules } from '../lib/basis-document-order';
import { basisDocumentsFieldFor } from './basis-documents-failure';
import {
  operationTypeBasisDocumentsSchema,
  type OperationTypeBasisDocumentsValues,
} from './operation-type-create-schema';

/** The saved list in the editor's own order, so an untouched list is not dirty. */
function savedRules(operationType: OperationTypeDto): OperationTypeBasisDocumentsValues {
  const names = new Map(
    operationType.basisDocuments.map((rule) => [rule.documentTypeId, rule.documentTypeName]),
  );
  return {
    basisDocumentGroups: operationType.basisDocumentGroups.map(({ id, name, documentTypes }) => ({
      id,
      name,
      documentTypeIds: documentTypes.map((type) => type.documentTypeId),
    })),
    basisDocuments: operationType.basisDocuments
      .map(({ documentTypeId, required }) => ({ documentTypeId, required }))
      .sort((left, right) => compareBasisRules(left, right, (id) => names.get(id) ?? '')),
  };
}

/**
 * Owner of the operation type card's basis form. `save` writes both requirement sets in one
 * command (an inactive type saves nothing); `discard` returns to the saved list. Leaving the screen
 * with unsaved changes asks first.
 */
export function useOperationTypeBasisForm(operationType: OperationTypeDto) {
  const { modal } = AntdApp.useApp();
  const setBasisDocuments = useSetBasisDocuments();
  const defaults = savedRules(operationType);
  const form = useForm<OperationTypeBasisDocumentsValues>({
    resolver: zodResolver(operationTypeBasisDocumentsSchema),
    defaultValues: defaults,
  });
  const { isDirty } = form.formState;
  const followSave = useFollowSavedRecord({
    version: operationType.updatedAt,
    defaults,
    isDirty,
    reset: form.reset,
  });
  const saveFailure = useSaveFailure({
    setError: form.setError,
    message: 'Не вдалося зберегти перелік підстав',
  });

  useBlocker({
    disabled: !isDirty,
    // A native unload prompt would silently keep an Electron window from closing.
    enableBeforeUnload: false,
    shouldBlockFn: () =>
      new Promise<boolean>((resolve) => {
        modal.confirm({
          title: 'Зміни в документах-підставах не збережено. Вийти без збереження?',
          okText: 'Вийти',
          cancelText: 'Залишитися',
          okButtonProps: { danger: true },
          onOk: () => resolve(false),
          onCancel: () => resolve(true),
        });
      }),
  });

  async function submit(values: OperationTypeBasisDocumentsValues): Promise<void> {
    if (!operationType.isActive) return;
    try {
      await followSave(async () => {
        await setBasisDocuments.mutateAsync({
          operationTypeId: operationType.id,
          basisDocuments: values.basisDocuments,
          basisDocumentGroups: values.basisDocumentGroups,
        });
      });
    } catch (error) {
      saveFailure(error, (failure) => basisDocumentsFieldFor(failure.code));
    }
  }

  return {
    form,
    isDirty,
    isSaving: setBasisDocuments.isPending,
    save: () => void form.handleSubmit(submit)(),
    discard: () => form.reset(),
  };
}
