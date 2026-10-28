import { Button, Form, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import {
  useController,
  type FieldPath,
  type FieldPathByValue,
  type FieldPathValue,
  type FieldValues,
} from 'react-hook-form';
import { compareBasisDocuments } from '../../../../shared/operation-types/basis-document-order';
import type {
  OperationTypeBasisDocumentDto,
  OperationTypeBasisDocumentGroupDto,
} from '../../../../shared/operation-types/contract';
import { useDocumentTypes } from '../../../document-types';
import { useDocumentLabel } from '../../api/document-api';
import type { BasisDocumentChoice } from '../../lib/basis-document-choice';
import { BasisDocumentSelect } from '../BasisDocumentSelect';
import { AlternativeBasisRow } from './AlternativeBasisRow';
import styles from './BasisDocumentFields.module.css';

type BasisDocumentFieldsProps<Input extends FieldValues> = {
  /** Omit the inner heading when the surrounding card already names this group. */
  readonly heading?: boolean;
  /** Prefix of the field ids, unique on the screen. */
  readonly idPrefix: string;
  readonly operationTypeId: string;
  /** The operation type's basis list, already in basis order. */
  readonly requirements: readonly OperationTypeBasisDocumentDto[];
  readonly groups: readonly OperationTypeBasisDocumentGroupDto[];
  /** The choice object in the surrounding FormProvider. */
  readonly name: FieldPathByValue<Input, BasisDocumentChoice>;
};

/**
 * A registered RHF field per configured basis type, with required marks and focusable refs.
 * Historical choices follow the configured list and can only be removed. Reads the surrounding
 * FormProvider; each name must point to a BasisDocumentChoice object in that form's values.
 */
export function BasisDocumentFields<Input extends FieldValues>({
  heading = true,
  idPrefix,
  operationTypeId,
  requirements,
  groups,
  name,
}: BasisDocumentFieldsProps<Input>) {
  const { field, fieldState } = useController<Input>({ name });
  // The name is constrained to choice objects, while RHF resolves a generic path as a wider union.
  const value = field.value as BasisDocumentChoice;
  const documentTypes = useDocumentTypes(true).data ?? [];
  const nameOf = (documentTypeId: string) =>
    documentTypes.find((type) => type.id === documentTypeId)?.name ?? 'Тип документа';
  const listed = new Set([
    ...requirements.map((requirement) => requirement.documentTypeId),
    ...groups.flatMap((group) => group.documentTypes.map((type) => type.documentTypeId)),
  ]);
  const historical = Object.entries(value)
    .filter(
      ([documentTypeId, documentId]) =>
        !listed.has(documentTypeId) && typeof documentId === 'string' && documentId !== '',
    )
    .map(([documentTypeId, documentId]) => ({
      documentTypeId,
      documentId,
      documentTypeName: nameOf(documentTypeId),
      required: null,
    }))
    .sort(compareBasisDocuments);
  const configured = [
    ...requirements.map((requirement) => ({
      ...requirement,
      kind: 'single' as const,
      requirement,
    })),
    ...groups.map((group) => ({
      kind: 'group' as const,
      group,
      documentTypeId: group.id,
      documentTypeName: group.name,
      required: true,
    })),
  ].sort(compareBasisDocuments);
  const headingId = `${idPrefix}-heading`;
  const fieldId = (documentTypeId: string) => `${idPrefix}-${documentTypeId}`;
  const fieldName = (documentTypeId: string) => `${name}.${documentTypeId}` as FieldPath<Input>;

  function remove(documentTypeId: string): void {
    field.onChange(
      Object.fromEntries(Object.entries(value).filter(([key]) => key !== documentTypeId)),
    );
  }

  return (
    <div
      role="group"
      aria-labelledby={heading ? headingId : undefined}
      aria-label={heading ? undefined : 'Документи-підстави'}
      className={styles.block}
    >
      {heading ? (
        <Typography.Text strong id={headingId}>
          Документи-підстави
        </Typography.Text>
      ) : null}
      {requirements.length === 0 && groups.length === 0 ? (
        <Typography.Text type="secondary">
          Операції цього типу проводяться без документа-підстави.{' '}
          <Link to="/operation-types/$operationTypeId" params={{ operationTypeId }}>
            Налаштувати підстави
          </Link>
        </Typography.Text>
      ) : null}
      {fieldState.error?.message ? (
        <Typography.Text type="danger">{fieldState.error.message}</Typography.Text>
      ) : null}
      {configured.map((requirement) =>
        requirement.kind === 'group' ? (
          <AlternativeBasisRow<Input>
            key={requirement.group.id}
            id={fieldId(requirement.group.id)}
            choicePath={name}
            group={requirement.group}
          />
        ) : (
          <ListedBasisRow<Input>
            key={requirement.documentTypeId}
            id={fieldId(requirement.documentTypeId)}
            name={fieldName(requirement.documentTypeId)}
            requirement={requirement.requirement}
          />
        ),
      )}
      {historical.map((basis) => (
        <HistoricalBasisRow<Input>
          key={basis.documentTypeId}
          id={fieldId(basis.documentTypeId)}
          name={fieldName(basis.documentTypeId)}
          label={basis.documentTypeName}
          documentId={basis.documentId}
          onRemove={() => remove(basis.documentTypeId)}
        />
      ))}
    </div>
  );
}

function ListedBasisRow<Input extends FieldValues>({
  id,
  name,
  requirement,
}: {
  readonly id: string;
  readonly name: FieldPath<Input>;
  readonly requirement: OperationTypeBasisDocumentDto;
}) {
  const { field, fieldState } = useController<Input>({
    name,
    // A newly registered, untouched choice is empty rather than an undefined record value.
    defaultValue: '' as FieldPathValue<Input, FieldPath<Input>>,
  });
  const error = fieldState.error?.message;
  return (
    <Form.Item
      label={requirement.documentTypeName}
      htmlFor={id}
      required={requirement.required}
      validateStatus={error ? 'error' : ''}
      help={error}
      style={{ marginBottom: 0 }}
    >
      <BasisDocumentSelect
        id={id}
        label={requirement.documentTypeName}
        documentTypeId={requirement.documentTypeId}
        canCreate={requirement.documentTypeIsActive}
        field={{ ...field, value: typeof field.value === 'string' ? field.value : '' }}
      />
    </Form.Item>
  );
}

function HistoricalBasisRow<Input extends FieldValues>({
  id,
  name,
  label,
  documentId,
  onRemove,
}: {
  readonly id: string;
  readonly name: FieldPath<Input>;
  readonly label: string;
  readonly documentId: string;
  readonly onRemove: () => void;
}) {
  const {
    field: { ref, onBlur },
    fieldState,
  } = useController<Input>({ name });
  const document = useDocumentLabel(documentId);
  const error = fieldState.error?.message;
  return (
    <Form.Item
      label={label}
      htmlFor={id}
      validateStatus={error ? 'error' : ''}
      help={error}
      style={{ marginBottom: 0 }}
    >
      <div className={styles.historical}>
        <div className={styles.historicalText}>
          <Typography.Text>
            {document.isMissing ? 'Документ не знайдено' : (document.label ?? '…')}
          </Typography.Text>
          <Typography.Text type="secondary" className={styles.note}>
            Цього типу вже немає в переліку підстав типу операції
          </Typography.Text>
        </div>
        <Button
          ref={ref}
          id={id}
          size="small"
          aria-label={`Прибрати «${label}»`}
          onClick={onRemove}
          onBlur={onBlur}
        >
          Прибрати
        </Button>
      </div>
    </Form.Item>
  );
}
