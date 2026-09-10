import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Form, Select, Space, Spin, Tag, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { PublicError } from '../../../../shared/contracts';
import type { DocumentCreateRequest } from '../../../../shared/schemas';
import { GuidanceAlert } from '../../../../renderer/lib/components';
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

type DocumentCreateFormProps = {
  // undefined means "every active type"; a narrowed list is what the basis-document modal passes
  // (Task 9), where only the operation type's allowed types may be created.
  readonly allowedDocumentTypeIds?: readonly string[];
  readonly submitLabel: string;
  // Present only after the document exists. It carries both meanings at once: the phase (the form
  // locks, the submit button goes away) and what to show instead — the caller's own notice.
  readonly savedNotice?: ReactNode;
  readonly saveFailure: PublicError | null;
  readonly isSaving: boolean;
  readonly saveDocument: (request: DocumentCreateRequest) => Promise<void>;
};

export function DocumentCreateForm({
  allowedDocumentTypeIds,
  submitLabel,
  savedNotice,
  saveFailure,
  isSaving,
  saveDocument,
}: DocumentCreateFormProps) {
  const documentTypes = useDocumentTypes();
  const availableTypes = (documentTypes.data ?? []).filter(
    (type) => allowedDocumentTypeIds === undefined || allowedDocumentTypeIds.includes(type.id),
  );

  const {
    control,
    formState: { errors },
    handleSubmit,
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
    defaultValues: documentCreateDefaults(),
  });

  const documentTypeId = useWatch({ control, name: 'documentTypeId' });
  const chosenStatusId = useWatch({ control, name: 'statusId' });
  const statuses = useDocumentTypeStatuses(documentTypeId === '' ? null : documentTypeId);
  const statusOptions = selectableStatuses(statuses.data ?? []);
  // Derived during render, never mirrored into state: the route decides the default, the form
  // stores only the user's own choice (renderer rules §1). This is also what makes changing the
  // document type correct with no effect: a status that belonged to the previous route simply
  // stops being selectable, and the next render falls back to the new route's own default.
  const statusId = effectiveStatusId(chosenStatusId, statuses.data ?? []);
  const failedField = saveFailure ? documentCreateSaveFailureField(saveFailure.code) : null;
  // An obstacle visible before the save (§8.7): a route the repository would refuse outright is
  // explained the moment its emptiness is known, not after a failed submit.
  const routeHasNoActiveStatus =
    documentTypeId !== '' && statuses.data !== undefined && statusOptions.length === 0;

  async function submitDocument(values: DocumentCreateFormValues): Promise<void> {
    await saveDocument(documentCreateValuesToRequest(values, statusId));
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
      <GuidanceAlert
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

  return (
    <>
      {/* Ant Design's `Form` propagates `disabled` to every field it lays out, including the
          requisites this component composes from `DocumentRequisiteFields` — so locking the saved
          phase needs no per-field prop threaded through that component. */}
      <Form
        layout="vertical"
        disabled={Boolean(savedNotice)}
        onFinish={handleSubmit(submitDocument)}
      >
        <Form.Item
          label="Тип документа"
          htmlFor="document-type-id"
          validateStatus={errors.documentTypeId || failedField === 'documentTypeId' ? 'error' : ''}
          help={
            errors.documentTypeId?.message ??
            (failedField === 'documentTypeId' ? saveFailure?.message : undefined)
          }
        >
          <Controller
            control={control}
            name="documentTypeId"
            render={({ field }) => (
              <Select
                id="document-type-id"
                aria-label="Тип документа"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                options={availableTypes.map((type) => ({ value: type.id, label: type.name }))}
              />
            )}
          />
        </Form.Item>

        {documentTypeId === '' ? null : statuses.isLoading ? (
          <Spin size="small" />
        ) : statuses.isError ? (
          <Alert
            type="error"
            showIcon
            title={statuses.error?.message ?? 'Не вдалося завантажити статуси типу документа'}
          />
        ) : routeHasNoActiveStatus ? (
          <Typography.Text type="secondary">
            Для цього типу не налаштовано жодного активного статусу
          </Typography.Text>
        ) : (
          <Form.Item
            label="Статус документа"
            htmlFor="document-status-id"
            validateStatus={failedField === 'statusId' ? 'error' : ''}
            help={failedField === 'statusId' ? saveFailure?.message : undefined}
          >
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
          </Form.Item>
        )}

        <DocumentRequisiteFields
          control={control}
          errors={errors}
          failedField={failedField}
          saveFailure={saveFailure}
        />

        {saveFailure && failedField === null ? (
          <Alert type="error" showIcon title={saveFailure.message} />
        ) : null}

        {savedNotice ? null : (
          <Space>
            <Button
              htmlType="submit"
              type="primary"
              loading={isSaving}
              disabled={routeHasNoActiveStatus}
            >
              {submitLabel}
            </Button>
          </Space>
        )}
      </Form>
      {savedNotice ?? null}
    </>
  );
}
