import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Alert, Button, Col, Form, Row, Select, Spin, Tag, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { DocumentCreateRequest } from '../../../../shared/schemas';
import { FormActions } from '../../../../renderer/lib/components';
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
import {
  failureNotification,
  publicErrorOf,
} from '../../../../renderer/lib/invoke-accounting-api';

type DocumentCreateFormProps = {
  // undefined means "every active type"; a narrowed list is what the basis-document modal passes
  // (Task 9), where only the operation type's allowed types may be created.
  readonly allowedDocumentTypeIds?: readonly string[];
  // An ISO date the caller already knows; the user can still change it.
  readonly initialDocumentDate?: string;
  readonly submitLabel: string;
  readonly isSaving: boolean;
  readonly saveDocument: (request: DocumentCreateRequest) => Promise<void>;
};

export function DocumentCreateForm({
  allowedDocumentTypeIds,
  initialDocumentDate,
  submitLabel,
  isSaving,
  saveDocument,
}: DocumentCreateFormProps) {
  const { notification } = AntdApp.useApp();
  const documentTypes = useDocumentTypes();
  const availableTypes = (documentTypes.data ?? []).filter(
    (type) => allowedDocumentTypeIds === undefined || allowedDocumentTypeIds.includes(type.id),
  );

  const {
    control,
    formState: { errors },
    handleSubmit,
    setError,
    setValue,
  } = useForm<DocumentCreateFormInput, undefined, DocumentCreateFormValues>({
    // The schema depends on a field of the form it validates (the type decides which requisites are
    // required, §5.2). Reading the type out of the values being validated is what keeps that from
    // becoming a circular declaration — and the resolver is read at validation time, so rebuilding
    // it every render costs nothing and needs no memoisation (`docs/rules/renderer.md` §7).
    resolver: (values, context, options) =>
      zodResolver(
        buildDocumentCreateSchema(
          availableTypes.find((type) => type.id === values.documentTypeId) ?? null,
        ),
      )(values, context, options),
    defaultValues: documentCreateDefaults(initialDocumentDate),
  });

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
    // Форма непридатна цілком, а не одним полем, тому це стан екрана (§6c).
    // Тип документа не заводиться модалкою звідси: він володіє обовʼязковими
    // реквізитами, ознакою руху й маршрутом статусів, тому має власну картку
    // налаштувань (рішення 74, поширене рішенням 103 на третє місце).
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
        <Form.Item
          label="Тип документа"
          htmlFor="document-type-id"
          required
          validateStatus={errors.documentTypeId ? 'error' : ''}
          help={errors.documentTypeId?.message}
        >
          <Controller
            control={control}
            name="documentTypeId"
            render={({ field }) => (
              <Select
                id="document-type-id"
                aria-label="Тип документа"
                placeholder="Оберіть тип"
                showSearch={{ optionFilterProp: 'label' }}
                value={field.value === '' ? null : field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                options={availableTypes.map((type) => ({ value: type.id, label: type.name }))}
              />
            )}
          />
        </Form.Item>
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
          <Form.Item
            label="Статус документа"
            htmlFor="document-status-id"
            validateStatus={errors.statusId ? 'error' : ''}
            help={errors.statusId?.message}
          >
            {routeHasNoActiveStatus ? (
              <Typography.Text type="secondary">
                Для цього типу не налаштовано жодного активного статусу
              </Typography.Text>
            ) : (
              <Controller
                control={control}
                name="statusId"
                render={({ field }) => (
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
                )}
              />
            )}
          </Form.Item>
        )}
      </Col>
    </Row>
  );

  return (
    <Form layout="vertical" onFinish={handleSubmit(submitDocument)}>
      <DocumentRequisiteFields
        control={control}
        errors={errors}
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
  );
}
