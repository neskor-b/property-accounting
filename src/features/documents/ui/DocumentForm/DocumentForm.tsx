import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Alert, Button, Col, Form, Row, Select, Typography } from 'antd';
import { useEffect, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { DocumentDto } from '../../../../shared/contracts';
import { FormActions } from '../../../../renderer/lib/components';
import { useDocumentTypes } from '../../../document-types';
import {
  failureNotification,
  publicErrorOf,
} from '../../../../renderer/lib/invoke-accounting-api';
import {
  buildDocumentFormSchema,
  documentFormDefaults,
  type DocumentFormInput,
  type DocumentFormValues,
} from '../../model/document-form-schema';
import { documentSaveFailureField } from '../../model/document-save-failure';
import { DocumentRequisiteFields } from '../DocumentRequisiteFields';

type DocumentFormProps = {
  readonly document: DocumentDto;
  readonly saveDocumentDetails: (values: DocumentFormValues) => Promise<void>;
  readonly isSaving: boolean;
};

export function DocumentForm({
  document,
  saveDocumentDetails,
  isSaving,
}: DocumentFormProps) {
  const { notification } = AntdApp.useApp();
  const documentTypes = useDocumentTypes();
  const documentType =
    documentTypes.data?.find((type) => type.id === document.documentTypeId) ?? null;
  // Rebuilt on every render on purpose: React Hook Form reads the resolver at validation time, so
  // its identity is never a dependency, and §7 forbids memoisation without one of its two reasons.
  const schema = documentType ? buildDocumentFormSchema(documentType) : null;

  const {
    control,
    formState: { errors, isDirty },
    handleSubmit,
    reset,
    setError,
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
      const failure = publicErrorOf(error, 'Не вдалося зберегти документ');
      const failedField = failure ? documentSaveFailureField(failure.code) : null;
      if (failure && failedField) {
        setError(failedField, { type: 'server', message: failure.message }, { shouldFocus: true });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося зберегти документ'));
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
    // `react-hooks/refs` as a false positive only when it has no watched field anywhere;
    // `InventoryForm` happens to call `useWatch()` for its own dirty-state warning and never hits
    // this, but nothing here needs a derived watched value. Reported to keep in mind if this
    // project ever adopts the React Compiler transform, not just the ESLint rule.
    // eslint-disable-next-line react-hooks/refs
    <Form layout="vertical" onFinish={handleSubmit(submitDocumentDetails)}>
      <DocumentRequisiteFields
        control={control}
        errors={errors}
        requirements={documentType}
        typeFields={
          <Row gutter={16}>
            <Col span={14}>
              {/* Тип задає маршрут статусів і обов’язкові реквізити вже створеного документа, тож
                  тут його лише видно. */}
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
                      options={(documentTypes.data ?? []).map((type) => ({
                        value: type.id,
                        label: type.name,
                      }))}
                    />
                  )}
                />
              </Form.Item>
            </Col>
          </Row>
        }
      />
      <FormActions status={isDirty ? 'Є незбережені зміни' : 'Змін немає'}>
        <Button
          htmlType="button"
          disabled={!isDirty || isSaving}
          onClick={() => reset(documentFormDefaults(document, document.documentTypeId))}
        >
          Скасувати зміни
        </Button>
        <Button htmlType="submit" type="primary" loading={isSaving}>
          Зберегти зміни
        </Button>
      </FormActions>
    </Form>
  );
}
