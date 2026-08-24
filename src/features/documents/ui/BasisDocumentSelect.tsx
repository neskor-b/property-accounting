import { Alert, Button, Divider, Modal, Select, Typography } from 'antd';
import { useState } from 'react';
import type { DocumentDto, DocumentSaveDto, PublicError } from '../../../shared/contracts';
import type { DocumentCreateRequest } from '../../../shared/schemas';
import { DocumentsRendererError, useDocumentCreateMutation, useDocumentSearchQuery } from '../api/document-api';
import { DocumentCreateForm } from './DocumentCreateForm';
import styles from './BasisDocumentSelect.module.css';

// One page is enough to choose from: the field is for picking a paper that was registered days
// ago, not for browsing the archive. A user who cannot find it here has the documents screen.
const basisDocumentPageSize = 50;

function basisDocumentLabel(document: DocumentDto): string {
  return `${document.documentTypeName} ${document.number ?? 'без номера'} від ${document.documentDate ?? 'без дати'}`;
}

function publicErrorOf(error: Error | null): PublicError | null {
  if (!error) {
    return null;
  }
  return error instanceof DocumentsRendererError
    ? error.publicError
    : { code: 'INTERNAL_ERROR', message: 'Не вдалося створити документ' };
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
  id, label, allowedDocumentTypeIds, value, onChange, onBlur, disabled,
}: BasisDocumentSelectProps) {
  const documents = useDocumentSearchQuery({
    query: '',
    documentTypeIds: [...allowedDocumentTypeIds],
    limit: basisDocumentPageSize,
    offset: 0,
  });
  const creation = useDocumentCreateMutation();
  const [isCreating, setIsCreating] = useState(false);
  // `useDocumentCreateMutation` invalidates the documents list cache on success, but the list is
  // paged and ordered by `document_date DESC, created_at DESC` (Task 1) — that ordering does not
  // guarantee a document created just now lands on this field's first page of 50. The field that
  // just created it is the one place that already knows it, so it merges that document into its
  // own list rather than waiting on a refetch that might not surface it. Mirrors `createdEntries`
  // in `ReferenceSelect`, but unlike it this component's `allowedDocumentTypeIds` genuinely varies
  // at runtime (the inventory wizard passes the currently selected operation type's own allowed
  // list) — so a document created under a previous operation type is filtered out here rather than
  // staying selectable once that type no longer allows it.
  const [createdEntries, setCreatedEntries] = useState<readonly DocumentDto[]>([]);

  const loadedEntries = documents.data?.items ?? [];
  const items = [
    ...loadedEntries,
    ...createdEntries.filter((created) =>
      allowedDocumentTypeIds.includes(created.documentTypeId) &&
      !loadedEntries.some((entry) => entry.id === created.id)),
  ];
  const hasNoAllowedTypes = allowedDocumentTypeIds.length === 0;
  const isEmptyList = documents.isSuccess && items.length === 0;

  // The mutation's own data/error are read directly, never mirrored into state (`docs/rules/renderer.md`
  // §1) — the same structure `useDocumentCreation` uses for the full-page creation screen.
  const saved: DocumentSaveDto | null = creation.data ?? null;
  const saveFailure = publicErrorOf(creation.error);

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
    setCreatedEntries((current) =>
      current.some((entry) => entry.id === document.id) ? current : [...current, document]);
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
  const createAction = hasNoAllowedTypes || disabled ? null : (
    <div className={styles.createAction}>
      <Button type="link" size="small" onClick={openCreation}>
        Створити документ
      </Button>
    </div>
  );

  return (
    <>
      <Select
        id={id}
        aria-label={label}
        allowClear
        showSearch
        optionFilterProp="label"
        placeholder="Не вказано"
        loading={documents.isLoading}
        disabled={disabled || documents.isError || hasNoAllowedTypes}
        // Ant Design's Select shows its placeholder only for a null/undefined value; the form's
        // own '' sentinel is untouched — this mapping is local to the Select's props.
        value={value === '' ? null : value}
        onChange={(next: string | null) => onChange(next ?? '')}
        onBlur={onBlur}
        options={items.map((document) => ({ value: document.id, label: basisDocumentLabel(document) }))}
        popupRender={(menu) =>
          hasNoAllowedTypes ? (
            menu
          ) : isEmptyList ? (
            // The always-visible block below already shows the "no documents yet" sentence and the
            // create action the moment the field appears (§8.7) — repeating the sentence here would
            // put two of it on screen at once while the dropdown is open.
            <div className={styles.emptyList}>{createAction}</div>
          ) : (
            <>
              {menu}
              <Divider style={{ margin: '4px 0' }} />
              {createAction}
            </>
          )
        }
      />
      {/* §8.7: the obstacle is visible the moment the field appears. */}
      {hasNoAllowedTypes ? (
        <Typography.Text type="secondary" className={styles.notice}>
          Для цього типу операції не налаштовано допустимих типів документів
        </Typography.Text>
      ) : null}
      {!hasNoAllowedTypes && isEmptyList ? (
        <>
          <Typography.Text type="secondary" className={styles.notice}>
            Документів цього типу ще немає
          </Typography.Text>
          {createAction}
        </>
      ) : null}
      {documents.isError ? (
        <Typography.Text type="danger" className={styles.notice}>
          {documents.error?.message ?? 'Не вдалося завантажити документи'}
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
          savedNotice={saved && saved.warnings.length > 0 ? (
            <>
              {saved.warnings.map((warning) => (
                <Alert key={warning.code} type="warning" showIcon title={warning.message} />
              ))}
              <Button type="link" onClick={() => chooseCreated(saved.document)}>
                Обрати цей документ
              </Button>
            </>
          ) : undefined}
        />
      </Modal>
    </>
  );
}
