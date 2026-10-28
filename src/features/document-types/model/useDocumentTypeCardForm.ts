import { useBlocker } from '@tanstack/react-router';
import { App as AntdApp } from 'antd';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type {
  DocumentTypeDto,
  DocumentTypeStatusDto,
} from '../../../shared/document-types/contract';
import { useSaveFailure } from '../../../renderer/lib/notifications';
import { useFollowSavedRecord } from '../../../renderer/lib/use-follow-saved-record';
import { useUpdateDocumentType } from '../api/document-type-api';
import {
  documentTypeCardFailureField,
  documentTypeCardSchema,
  documentTypeCardValues,
  documentTypeUpdateRequest,
  type DocumentTypeCardValues,
} from './document-type-card-form';

/**
 * Owner of the document type card's one form: name, basis flag, required fields and status route,
 * saved by one command. `save` validates and saves, a refusal lands on its section and keeps the
 * edits; `discard` returns to the stored record. Leaving the screen with unsaved changes asks first.
 */
export function useDocumentTypeCardForm(
  documentType: DocumentTypeDto,
  statuses: readonly DocumentTypeStatusDto[],
) {
  const { modal } = AntdApp.useApp();
  const update = useUpdateDocumentType();
  const defaults = documentTypeCardValues(documentType, statuses);
  const form = useForm<DocumentTypeCardValues>({
    resolver: zodResolver(documentTypeCardSchema),
    defaultValues: defaults,
  });
  const { isDirty } = form.formState;
  const followSave = useFollowSavedRecord({
    // A finality-only change does not touch the type's own timestamp, so the route joins the version.
    version: `${documentType.updatedAt}|${statuses
      .map((step) => `${step.statusId}:${step.sortOrder}:${step.isFinal ? 1 : 0}`)
      .join(',')}`,
    defaults,
    isDirty,
    reset: form.reset,
  });
  const saveFailure = useSaveFailure({
    setError: form.setError,
    message: 'Не вдалося зберегти тип документа',
  });

  useBlocker({
    disabled: !isDirty,
    // A native unload prompt would silently keep an Electron window from closing.
    enableBeforeUnload: false,
    shouldBlockFn: () =>
      new Promise<boolean>((resolve) => {
        modal.confirm({
          title: 'Зміни типу документа не збережено. Вийти без збереження?',
          okText: 'Вийти',
          cancelText: 'Залишитися',
          okButtonProps: { danger: true },
          onOk: () => resolve(false),
          onCancel: () => resolve(true),
        });
      }),
  });

  async function submit(values: DocumentTypeCardValues): Promise<void> {
    try {
      await followSave(async () => {
        await update.mutateAsync(documentTypeUpdateRequest(documentType.id, values));
      });
    } catch (error) {
      saveFailure(error, (failure) => documentTypeCardFailureField(failure.code));
    }
  }

  return {
    form,
    isDirty,
    isSaving: update.isPending,
    save: () => void form.handleSubmit(submit)(),
    discard: () => form.reset(),
  };
}
