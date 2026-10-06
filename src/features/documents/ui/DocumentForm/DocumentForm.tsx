import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Col, Form, Row, Select, Typography } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import type { DocumentDto } from '../../../../shared/contracts';
import { FormActions } from '../../../../renderer/lib/components';
import { useDocumentTypes } from '../../../document-types';
import { useSaveFailure } from '../../../../renderer/lib/notifications';
import { useFollowSavedRecord } from '../../../../renderer/lib/use-follow-saved-record';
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
  const followSave = useFollowSavedRecord({
    version: document.updatedAt,
    defaults: documentFormDefaults(document, document.documentTypeId),
    isDirty,
    reset,
  });
  const applySaveFailure = useSaveFailure({ setError, message: 'Не вдалося зберегти документ' });

  async function submitDocumentDetails(values: DocumentFormValues): Promise<void> {
    try {
      await followSave(() => saveDocumentDetails(values));
    } catch (error) {
      applySaveFailure(error, documentSaveFailureField);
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
