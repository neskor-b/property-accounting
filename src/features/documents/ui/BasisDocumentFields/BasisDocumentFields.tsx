import { Button, Form, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import type { OperationTypeBasisDocumentDto } from '../../../../shared/operation-types/contract';
import { useDocumentTypes } from '../../../document-types';
import { useDocumentLabel } from '../../api/document-api';
import type { BasisDocumentChoice } from '../../lib/basis-document-choice';
import { BasisDocumentSelect } from '../BasisDocumentSelect';
import styles from './BasisDocumentFields.module.css';

type BasisDocumentFieldsProps = {
  /** Prefix of the field ids, unique on the screen. */
  readonly idPrefix: string;
  /** The operation type whose basis list the user is sent to configure when it is empty. */
  readonly operationTypeId: string;
  /** The operation type's basis list, already in basis order. */
  readonly requirements: readonly OperationTypeBasisDocumentDto[];
  readonly value: BasisDocumentChoice;
  readonly onChange: (next: BasisDocumentChoice) => void;
  readonly onBlur: () => void;
  /** Errors keyed by document type id, as the form holds them under `basisDocuments`. */
  readonly errors: Readonly<Record<string, { readonly message?: string } | undefined>> | undefined;
};

/**
 * The «Документи-підстави» block of a form that posts an operation (§8.2.1, §8.3): a field per
 * entry of the operation type's basis list, in its order, required ones marked; after them a
 * read-only row for every chosen document whose type is no longer in the list, which can only be
 * removed. Writes its own `Form.Item`s, because one form value spans several labelled fields.
 */
export function BasisDocumentFields({
  idPrefix,
  operationTypeId,
  requirements,
  value,
  onChange,
  onBlur,
  errors,
}: BasisDocumentFieldsProps) {
  // Inactive types too: a historical basis may be of a type deactivated since.
  const documentTypes = useDocumentTypes(true).data ?? [];
  const nameOf = (documentTypeId: string) =>
    documentTypes.find((type) => type.id === documentTypeId)?.name ?? 'Тип документа';
  const listed = new Set(requirements.map((requirement) => requirement.documentTypeId));
  const historical = Object.entries(value)
    .filter(([documentTypeId, documentId]) => !listed.has(documentTypeId) && documentId !== '')
    .map(([documentTypeId, documentId]) => ({
      documentTypeId,
      documentId,
      name: nameOf(documentTypeId),
    }))
    .sort((left, right) => left.name.localeCompare(right.name, 'uk'));
  const headingId = `${idPrefix}-heading`;
  const fieldId = (documentTypeId: string) => `${idPrefix}-${documentTypeId}`;

  function choose(documentTypeId: string, documentId: string): void {
    onChange(
      Object.fromEntries([
        ...Object.entries(value).filter(([key]) => key !== documentTypeId),
        ...(documentId === '' ? [] : [[documentTypeId, documentId]]),
      ]),
    );
  }

  return (
    <div role="group" aria-labelledby={headingId} className={styles.block}>
      <Typography.Text strong id={headingId}>
        Документи-підстави
      </Typography.Text>
      {requirements.length === 0 ? (
        <Typography.Text type="secondary">
          Операції цього типу проводяться без документа-підстави.{' '}
          <Link to="/operation-types/$operationTypeId" params={{ operationTypeId }}>
            Налаштувати підстави
          </Link>
        </Typography.Text>
      ) : null}
      {requirements.map((requirement) => {
        const id = fieldId(requirement.documentTypeId);
        const error = errors?.[requirement.documentTypeId]?.message;
        return (
          <Form.Item
            key={requirement.documentTypeId}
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
              value={value[requirement.documentTypeId] ?? ''}
              onChange={(documentId) => choose(requirement.documentTypeId, documentId)}
              onBlur={onBlur}
            />
          </Form.Item>
        );
      })}
      {historical.map((basis) => (
        <HistoricalBasisRow
          key={basis.documentTypeId}
          id={fieldId(basis.documentTypeId)}
          name={basis.name}
          documentId={basis.documentId}
          error={errors?.[basis.documentTypeId]?.message}
          onRemove={() => choose(basis.documentTypeId, '')}
        />
      ))}
    </div>
  );
}

type HistoricalBasisRowProps = {
  readonly id: string;
  readonly name: string;
  readonly documentId: string;
  readonly error: string | undefined;
  readonly onRemove: () => void;
};

function HistoricalBasisRow({ id, name, documentId, error, onRemove }: HistoricalBasisRowProps) {
  const document = useDocumentLabel(documentId);
  return (
    <Form.Item
      label={name}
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
        <Button id={id} size="small" aria-label={`Прибрати «${name}»`} onClick={onRemove}>
          Прибрати
        </Button>
      </div>
    </Form.Item>
  );
}
