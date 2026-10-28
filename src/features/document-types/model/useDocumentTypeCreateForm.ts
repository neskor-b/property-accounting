import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { DocumentTypeDto } from '../../../shared/document-types/contract';
import { useSaveFailure } from '../../../renderer/lib/notifications';
import { useCreateDocumentType } from '../api/document-type-api';
import {
  documentTypeCardFailureField,
  documentTypeCardSchema,
  documentTypeCreateDefaults,
  documentTypeCreateRequest,
  type DocumentTypeCardValues,
} from './document-type-card-form';

/**
 * Owner of a new document type's form, the same sections as the type card. `save` validates and
 * creates the type with its route in one command, then hands it to `onCreated`; a refusal lands on
 * its section and keeps the entered values.
 */
export function useDocumentTypeCreateForm(
  onCreated: (documentType: DocumentTypeDto) => void | Promise<void>,
) {
  const creation = useCreateDocumentType();
  const form = useForm<DocumentTypeCardValues>({
    resolver: zodResolver(documentTypeCardSchema),
    defaultValues: documentTypeCreateDefaults,
  });
  const saveFailure = useSaveFailure({
    setError: form.setError,
    message: 'Не вдалося створити тип документа',
  });

  async function submit(values: DocumentTypeCardValues): Promise<void> {
    try {
      const created = await creation.mutateAsync(documentTypeCreateRequest(values));
      await onCreated(created);
    } catch (error) {
      saveFailure(error, (failure) => documentTypeCardFailureField(failure.code));
    }
  }

  return {
    form,
    isSaving: creation.isPending,
    save: () => void form.handleSubmit(submit)(),
  };
}
