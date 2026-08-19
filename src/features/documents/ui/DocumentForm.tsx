import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Form, Input, Select, Space, Typography } from 'antd';
import { useEffect, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { DocumentDto } from '../../../shared/contracts';
import { useDocumentTypes } from '../../document-types';
import { ReferenceSelect } from '../../references';
import { DocumentsRendererError } from '../api/document-api';
import {
  buildDocumentFormSchema,
  documentFormDefaults,
  type DocumentFormInput,
  type DocumentFormValues,
} from '../model/document-form-schema';
import { documentSaveFailureField } from '../model/document-save-failure';

type SaveFailure = { readonly code: string; readonly message: string };

type DocumentFormProps = {
  readonly document: DocumentDto;
  readonly saveDocumentDetails: (values: DocumentFormValues) => Promise<void>;
  readonly saveFailure: SaveFailure | null;
  readonly isSaving: boolean;
};

export function DocumentForm({ document, saveDocumentDetails, saveFailure, isSaving }: DocumentFormProps) {
  const failedField = saveFailure ? documentSaveFailureField(saveFailure.code) : null;
  const documentTypes = useDocumentTypes();
  const documentType = documentTypes.data?.find((type) => type.id === document.documentTypeId) ?? null;
  // Rebuilt on every render on purpose: React Hook Form reads the resolver at validation time, so
  // its identity is never a dependency, and §7 forbids memoisation without one of its two reasons.
  const schema = documentType ? buildDocumentFormSchema(documentType) : null;

  const {
    control,
    formState: { errors, isDirty },
    handleSubmit,
    reset,
  } = useForm<DocumentFormInput, undefined, DocumentFormValues>({
    resolver: schema ? zodResolver(schema) : undefined,
    defaultValues: documentFormDefaults(document, document.documentTypeId),
  });
  const loadedDocumentUpdatedAt = useRef(document.updatedAt);
  const resetAfterSuccessfulSave = useRef(false);

  // A sanctioned §8 effect, the same shape `InventoryForm` uses: the saved document is an
  // authoritative value that arrives later and the form must follow it, while a dirty form is left
  // alone unless the user's own save produced the new version.
  useEffect(() => {
    const receivedAuthoritativeDocument = loadedDocumentUpdatedAt.current !== document.updatedAt;
    if (receivedAuthoritativeDocument && (resetAfterSuccessfulSave.current || !isDirty)) {
      reset(documentFormDefaults(document, document.documentTypeId));
      resetAfterSuccessfulSave.current = false;
      loadedDocumentUpdatedAt.current = document.updatedAt;
    }
  }, [document, isDirty, reset]);

  async function submitDocumentDetails(values: DocumentFormValues): Promise<void> {
    resetAfterSuccessfulSave.current = true;
    try {
      await saveDocumentDetails(values);
    } catch (error) {
      resetAfterSuccessfulSave.current = false;
      if (!(error instanceof DocumentsRendererError)) {
        return;
      }
    }
  }

  return documentTypes.isError ? (
    <Alert
      type="error"
      showIcon
      title={documentTypes.error?.message ?? 'Не вдалося завантажити типи документів'}
    />
  ) : !documentType ? (
    <Typography.Text type="secondary">Завантаження типу документа…</Typography.Text>
  ) : (
    // `submitDocumentDetails` reads/writes `resetAfterSuccessfulSave.current` in an event
    // handler, not during render — the same pattern `InventoryForm` uses successfully. Verified
    // empirically (temporary bisection, not committed): this specific component trips
    // `react-hooks/refs` as a false positive only when it has no `watch()` call anywhere;
    // `InventoryForm` happens to call `watch()` for its own dirty-state warning and never hits
    // this, but nothing here needs a derived watched value. Reported to keep in mind if this
    // project ever adopts the React Compiler transform, not just the ESLint rule.
    // eslint-disable-next-line react-hooks/refs
    <Form layout="vertical" onFinish={handleSubmit(submitDocumentDetails)}>
      <Form.Item label="Тип документа" htmlFor="document-type-id">
        <Controller
          control={control}
          name="documentTypeId"
          render={({ field }) => (
            <Select
              id="document-type-id"
              aria-label="Тип документа"
              disabled
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              options={(documentTypes.data ?? []).map((type) => ({ value: type.id, label: type.name }))}
            />
          )}
        />
      </Form.Item>
      <Form.Item
        label="Номер документа"
        htmlFor="document-number"
        validateStatus={errors.number || failedField === 'number' ? 'error' : ''}
        help={errors.number?.message ?? (failedField === 'number' ? saveFailure?.message : undefined)}
      >
        <Controller control={control} name="number" render={({ field }) => <Input id="document-number" {...field} />} />
      </Form.Item>
      <Form.Item
        label="Дата документа"
        htmlFor="document-date"
        validateStatus={errors.documentDate || failedField === 'documentDate' ? 'error' : ''}
        help={errors.documentDate?.message ?? (failedField === 'documentDate' ? saveFailure?.message : undefined)}
      >
        <Controller control={control} name="documentDate" render={({ field }) => <Input id="document-date" placeholder="РРРР-ММ-ДД" {...field} />} />
      </Form.Item>
      <Form.Item
        label="Журнал реєстрації"
        htmlFor="document-register-id"
        validateStatus={errors.registerId || failedField === 'registerId' ? 'error' : ''}
        help={errors.registerId?.message ?? (failedField === 'registerId' ? saveFailure?.message : undefined)}
      >
        <Controller
          control={control}
          name="registerId"
          render={({ field }) => (
            <ReferenceSelect
              kind="DOCUMENT_REGISTER"
              id="document-register-id"
              label="Журнал реєстрації"
              createLabel="Створити журнал реєстрації"
              emptyMessage="Журналів реєстрації ще немає"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </Form.Item>
      <Form.Item
        label="Номер запису в журналі"
        htmlFor="document-register-entry-number"
        validateStatus={errors.registerEntryNumber || failedField === 'registerEntryNumber' ? 'error' : ''}
        help={errors.registerEntryNumber?.message ?? (failedField === 'registerEntryNumber' ? saveFailure?.message : undefined)}
      >
        <Controller
          control={control}
          name="registerEntryNumber"
          render={({ field }) => <Input id="document-register-entry-number" {...field} />}
        />
      </Form.Item>
      <Form.Item
        label="Дата реєстрації"
        htmlFor="document-registered-on"
        validateStatus={errors.registeredOn || failedField === 'registeredOn' ? 'error' : ''}
        help={errors.registeredOn?.message ?? (failedField === 'registeredOn' ? saveFailure?.message : undefined)}
      >
        <Controller control={control} name="registeredOn" render={({ field }) => <Input id="document-registered-on" placeholder="РРРР-ММ-ДД" {...field} />} />
      </Form.Item>
      <Form.Item label="Примітка" htmlFor="document-note">
        <Controller control={control} name="note" render={({ field }) => <Input.TextArea id="document-note" rows={3} {...field} />} />
      </Form.Item>
      {saveFailure && failedField === null ? (
        <Alert className="document-form-error" type="error" showIcon title={saveFailure.message} />
      ) : null}
      <Space className="document-form-actions">
        <Button htmlType="submit" type="primary" loading={isSaving}>Зберегти зміни</Button>
      </Space>
    </Form>
  );
}
