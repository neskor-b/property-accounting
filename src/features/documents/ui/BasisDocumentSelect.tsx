import { Select, Typography } from 'antd';
import type { DocumentDto } from '../../../shared/contracts';
import { useDocumentSearchQuery } from '../api/document-api';
import styles from './BasisDocumentSelect.module.css';

// One page is enough to choose from: the field is for picking a paper that was registered days
// ago, not for browsing the archive. A user who cannot find it here has the documents screen.
const basisDocumentPageSize = 50;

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
  id, label, allowedDocumentTypeIds, value, onChange, onBlur, disabled,
}: BasisDocumentSelectProps) {
  const documents = useDocumentSearchQuery({
    query: '',
    documentTypeIds: [...allowedDocumentTypeIds],
    limit: basisDocumentPageSize,
    offset: 0,
  });
  const items = documents.data?.items ?? [];
  const hasNoAllowedTypes = allowedDocumentTypeIds.length === 0;
  const isEmptyList = documents.isSuccess && items.length === 0;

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
      />
      {/* §8.7: the obstacle is visible the moment the field appears. Creating the document without
          leaving the form arrives with roadmap item 5, which adds the first document creation path;
          it belongs here, in the feature that owns documents. */}
      {hasNoAllowedTypes ? (
        <Typography.Text type="secondary" className={styles.notice}>
          Для цього типу операції не налаштовано допустимих типів документів
        </Typography.Text>
      ) : null}
      {!hasNoAllowedTypes && isEmptyList ? (
        <Typography.Text type="secondary" className={styles.notice}>
          Документів цього типу ще немає
        </Typography.Text>
      ) : null}
      {documents.isError ? (
        <Typography.Text type="danger" className={styles.notice}>
          {documents.error?.message ?? 'Не вдалося завантажити документи'}
        </Typography.Text>
      ) : null}
    </>
  );
}
