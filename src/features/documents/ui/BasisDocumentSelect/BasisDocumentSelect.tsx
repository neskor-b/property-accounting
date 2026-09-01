import { Alert, Button, Modal, Typography } from 'antd';
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { DocumentDto, DocumentSaveDto } from '../../../../shared/contracts';
import type { DocumentCreateRequest } from '../../../../shared/schemas';
import { SearchSelect } from '../../../../renderer/lib/components';
import { useDocumentCreateMutation, useDocumentOptionSource } from '../../api/document-api';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { DocumentCreateForm } from '../DocumentCreateForm';
import styles from './BasisDocumentSelect.module.css';

function basisDocumentLabel(document: DocumentDto): string {
  return `${document.documentTypeName} ${document.number ?? 'без номера'} від ${document.documentDate ?? 'без дати'}`;
}

type BasisDocumentSelectProps = {
  readonly id: string;
  readonly label: string;
  // Empty means the operation type allows no basis type at all — which is why the query still
  // runs: `documentTypeIds: []` returns nothing by contract (Task 1), and the message below says
  // why rather than showing an unexplained empty list.
  readonly allowedDocumentTypeIds: readonly string[];
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
  readonly disabled: boolean;
};

export function BasisDocumentSelect({
  id,
  label,
  allowedDocumentTypeIds,
  value,
  onChange,
  onBlur,
  disabled,
}: BasisDocumentSelectProps) {
  const documents = useDocumentOptionSource({
    selectedValue: value,
    documentTypeIds: allowedDocumentTypeIds,
    toOption: (document) => ({ value: document.id, label: basisDocumentLabel(document) }),
  });
  const creation = useDocumentCreateMutation();
  const [isCreating, setIsCreating] = useState(false);
  const hasNoAllowedTypes = allowedDocumentTypeIds.length === 0;

  // The mutation's own data/error are read directly, never mirrored into state (`docs/rules/renderer.md`
  // §1) — the same structure `useDocumentCreation` uses for the full-page creation screen.
  const saved: DocumentSaveDto | null = creation.data ?? null;
  const saveFailure = publicErrorOf(creation.error, 'Не вдалося створити документ');

  function openCreation(): void {
    // A locked field must stay locked even if some other trigger ever reaches this handler
    // (belt-and-suspenders alongside gating `createAction` itself below): `disabled` exists so a
    // parent can freeze the whole control, and this modal creates and selects a document — the one
    // effect `disabled` exists to prevent.
    if (disabled) {
      return;
    }
    creation.reset();
    setIsCreating(true);
  }

  function chooseCreated(document: DocumentDto): void {
    onChange(document.id);
    setIsCreating(false);
  }

  async function saveDocument(request: DocumentCreateRequest): Promise<void> {
    try {
      const result = saved ?? (await creation.mutateAsync(request));
      // §9: a possible duplicate is reported after saving and offers no cancellation, so it must
      // stay visible until the user acts on it — the document is chosen only once they do.
      if (result.warnings.length === 0) {
        chooseCreated(result.document);
      }
    } catch {
      // The refusal already lives in the mutation state, and `DocumentCreateForm` reads it from
      // `saveFailure` (§9).
      return;
    }
  }

  // Gated on `disabled` too: this is a brand-new interactive affordance a parent's lock must be
  // able to reach, not just the pre-existing `Select` below.
  const createAction =
    hasNoAllowedTypes || disabled ? null : (
      <div className={styles.createAction}>
        <Button type="link" size="small" onClick={openCreation}>
          Створити документ
        </Button>
      </div>
    );

  return (
    <>
      <SearchSelect
        id={id}
        label={label}
        placeholder="Не вказано"
        source={documents}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        disabled={disabled || hasNoAllowedTypes}
        emptyNotice={
          <>
            <Typography.Text type="secondary" className={styles.notice}>
              Документів цього типу ще немає
            </Typography.Text>
            {createAction}
          </>
        }
        popupAction={createAction}
      />
      {hasNoAllowedTypes ? (
        <Typography.Text type="secondary" className={styles.notice}>
          Для цього типу операції не налаштовано допустимих типів документів.{' '}
          <Link to="/settings" search={{ tab: 'operation-types' }}>
            Налаштувати допустимі підстави
          </Link>
        </Typography.Text>
      ) : null}
      {/* A React portal (Ant Design renders `Modal` outside this component's own DOM position), so
          `DocumentCreateForm`'s own `<form>` never nests inside the form that hosts this field
          (e.g. the inventory wizard) even though this field is itself typically used inside one. */}
      <Modal
        open={isCreating}
        title="Створити документ"
        footer={null}
        onCancel={() => setIsCreating(false)}
        destroyOnHidden
      >
        <DocumentCreateForm
          allowedDocumentTypeIds={allowedDocumentTypeIds}
          submitLabel="Створити документ"
          saveFailure={saveFailure}
          isSaving={creation.isPending}
          saveDocument={saveDocument}
          savedNotice={
            saved && saved.warnings.length > 0 ? (
              <>
                {saved.warnings.map((warning) => (
                  <Alert key={warning.code} type="warning" showIcon title={warning.message} />
                ))}
                <Button type="link" onClick={() => chooseCreated(saved.document)}>
                  Обрати цей документ
                </Button>
              </>
            ) : undefined
          }
        />
      </Modal>
    </>
  );
}
