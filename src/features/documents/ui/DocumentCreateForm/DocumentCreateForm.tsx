import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Alert, Button, Col, Form, Row, Select, Spin, Tag, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import type { DocumentCreateRequest } from '../../../../shared/documents/contract';
import { FormActions, formFieldFor } from '../../../../renderer/lib/components';
import { generateAccountingNumber } from '../../../../renderer/lib/generate-accounting-number';
import { useDocumentTypeStatuses, useDocumentTypes } from '../../../document-types';
import {
  buildDocumentCreateSchema,
  documentCreateDefaults,
  documentCreateValuesToRequest,
  type DocumentCreateFormInput,
  type DocumentCreateFormValues,
} from '../../model/document-create-schema';
import { documentCreateSaveFailureField } from '../../model/document-save-failure';
import { effectiveStatusId, selectableStatuses } from '../../model/document-status-route';
import { DocumentRequisiteFields } from '../DocumentRequisiteFields';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';

const Field = formFieldFor<DocumentCreateFormInput>();

type DocumentCreateFormProps = {
  // The one type the document takes, chosen in advance — a basis field creates a document of its
  // own type. undefined means "every active type".
  readonly documentTypeId?: string;
  // An ISO date the caller already knows; the user can still change it.
  readonly initialDocumentDate?: string;
  readonly submitLabel: string;
  readonly isSaving: boolean;
  readonly saveDocument: (request: DocumentCreateRequest) => Promise<void>;
};

export function DocumentCreateForm({
  documentTypeId: fixedDocumentTypeId,
  initialDocumentDate,
  submitLabel,
  isSaving,
  saveDocument,
}: DocumentCreateFormProps) {
  const { notification } = AntdApp.useApp();
  const documentTypes = useDocumentTypes();
  const availableTypes = (documentTypes.data ?? []).filter(
    (type) => fixedDocumentTypeId === undefined || type.id === fixedDocumentTypeId,
  );

  const form = useForm<DocumentCreateFormInput, undefined, DocumentCreateFormValues>({
    // The chosen type decides which requisites are required, so the schema is rebuilt on every
    // validation from the values being validated.
    resolver: (values, context, options) =>
      zodResolver(
        buildDocumentCreateSchema(
          availableTypes.find((type) => type.id === values.documentTypeId) ?? null,
        ),
      )(values, context, options),
    defaultValues: {
      ...documentCreateDefaults(initialDocumentDate),
      documentTypeId: fixedDocumentTypeId ?? '',
    },
  });
  const { control, handleSubmit, setError, setValue } = form;

  const documentTypeId = useWatch({ control, name: 'documentTypeId' });
  const chosenType = availableTypes.find((type) => type.id === documentTypeId) ?? null;
  const chosenStatusId = useWatch({ control, name: 'statusId' });
  const statuses = useDocumentTypeStatuses(documentTypeId === '' ? null : documentTypeId);
  const statusOptions = selectableStatuses(statuses.data ?? []);
  // Derived during render, never mirrored into state: the route decides the default, the form
  // stores only the user's own choice (renderer rules §1). This is also what makes changing the
  // document type correct with no effect: a status that belonged to the previous route simply
  // stops being selectable, and the next render falls back to the new route's own default.
  const statusId = effectiveStatusId(chosenStatusId, statuses.data ?? []);
  // An obstacle visible before the save (§8.7): a route the repository would refuse outright is
  // explained the moment its emptiness is known, not after a failed submit.
  const routeHasNoActiveStatus =
    documentTypeId !== '' && statuses.data !== undefined && statusOptions.length === 0;

  async function submitDocument(values: DocumentCreateFormValues): Promise<void> {
    try {
      await saveDocument(documentCreateValuesToRequest(values, statusId));
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося створити документ');
      const failedField = failure ? documentCreateSaveFailureField(failure.code) : null;
      if (failure && failedField) {
        setError(failedField, { type: 'server', message: failure.message }, { shouldFocus: true });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося створити документ'));
    }
  }

  if (documentTypes.isError) {
    return (
      <Alert
        type="error"
        showIcon
        title={documentTypes.error?.message ?? 'Не вдалося завантажити типи документів'}
      />
    );
  }

  if (documentTypes.isLoading) {
    return <Spin size="small" />;
  }

  if (availableTypes.length === 0) {
    // A document type is not created from here. See architecture.md,
    // «Глухий кут конфігурації веде на вкладку, а не в модалку».
    return (
      <Alert
        type="info"
        showIcon
        title={
          'Типів документів ще немає. Тип задає обовʼязкові реквізити документа та маршрут ' +
          'його статусів, тому заводиться на екрані налаштувань.'
        }
        action={
          <Link to="/settings" search={{ tab: 'document-types' }}>
            Налаштувати типи документів
          </Link>
        }
      />
    );
  }

  const typeFields = (
    <Row gutter={16}>
      <Col span={14}>
        <Field name="documentTypeId" id="document-type-id" label="Тип документа" required>
          {(field) => (
            <Select
              id="document-type-id"
              aria-label="Тип документа"
              placeholder="Оберіть тип"
              disabled={fixedDocumentTypeId !== undefined}
              showSearch={{ optionFilterProp: 'label' }}
              value={field.value === '' ? null : field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              options={availableTypes.map((type) => ({ value: type.id, label: type.name }))}
            />
          )}
        </Field>
      </Col>
      <Col span={10}>
        {documentTypeId === '' ? null : statuses.isLoading ? (
          <Spin size="small" />
        ) : statuses.isError ? (
          <Alert
            type="error"
            showIcon
            title={statuses.error?.message ?? 'Не вдалося завантажити статуси типу документа'}
          />
        ) : (
          <Field name="statusId" id="document-status-id" label="Статус документа">
            {(field) =>
              routeHasNoActiveStatus ? (
                <Typography.Text type="secondary">
                  Для цього типу не налаштовано жодного активного статусу
                </Typography.Text>
              ) : (
                <Select
                  id="document-status-id"
                  aria-label="Статус документа"
                  value={statusId}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  options={statusOptions.map((status) => ({
                    value: status.statusId,
                    label: (
                      <span>
                        {status.statusName}
                        {status.isFinal ? (
                          <Tag aria-label="Завершальний статус">Завершальний</Tag>
                        ) : null}
                      </span>
                    ),
                  }))}
                />
              )
            }
          </Field>
        )}
      </Col>
    </Row>
  );

  return (
    <FormProvider {...form}>
      <Form layout="vertical" onFinish={handleSubmit(submitDocument)}>
        <DocumentRequisiteFields
          requirements={chosenType}
          typeFields={typeFields}
          onGenerateDocumentNumber={() =>
            setValue('number', generateAccountingNumber('DOCUMENT'), {
              shouldDirty: true,
              shouldValidate: true,
            })
          }
        />
        <FormActions>
          <Button
            htmlType="submit"
            type="primary"
            loading={isSaving}
            disabled={routeHasNoActiveStatus}
          >
            {submitLabel}
          </Button>
        </FormActions>
      </Form>
    </FormProvider>
  );
}
