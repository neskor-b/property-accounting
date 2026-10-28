import { Button, Typography, type RefSelectProps } from 'antd';
import { useState, type Ref } from 'react';
import type { DocumentDto } from '../../../../shared/documents/contract';
import { SearchSelect } from '../../../../renderer/lib/components';
import { useDocumentOptionSource } from '../../api/document-api';
import { DocumentCreateModal } from '../DocumentCreateModal';
import styles from './BasisDocumentSelect.module.css';

function basisDocumentLabel(document: DocumentDto): string {
  return `${document.documentTypeName} ${document.number ?? 'без номера'} від ${document.documentDate ?? 'без дати'}`;
}

type BasisDocumentSelectProps = {
  readonly id: string;
  readonly label: string;
  /** The one document type this field offers and creates. */
  readonly documentTypeId: string;
  /** False for a deactivated type: its existing documents stay selectable, new ones are not made. */
  readonly canCreate: boolean;
  readonly field: {
    readonly value: string;
    readonly onChange: (value: string) => void;
    readonly onBlur: () => void;
    readonly ref: Ref<RefSelectProps>;
  };
};

/**
 * The field of one basis document type: offers the documents of `documentTypeId` and, when
 * `canCreate`, creates one of that type in place and selects it. `value` uses `''` for none.
 */
export function BasisDocumentSelect({
  id,
  label,
  documentTypeId,
  canCreate,
  field,
}: BasisDocumentSelectProps) {
  const { value, onChange, onBlur, ref } = field;
  const documents = useDocumentOptionSource({
    selectedValue: value,
    documentTypeIds: [documentTypeId],
    toOption: (document) => ({ value: document.id, label: basisDocumentLabel(document) }),
  });
  const [isCreating, setIsCreating] = useState(false);

  function chooseCreated(document: DocumentDto): void {
    onChange(document.id);
    setIsCreating(false);
  }

  const createAction = canCreate ? (
    <div className={styles.createAction}>
      <Button type="link" size="small" onClick={() => setIsCreating(true)}>
        Створити документ
      </Button>
    </div>
  ) : (
    <Typography.Text type="secondary" className={styles.inactiveNotice}>
      Тип неактивний: нові документи цього типу не створюються
    </Typography.Text>
  );

  return (
    <>
      <SearchSelect
        ref={ref}
        id={id}
        label={label}
        placeholder="Не вказано"
        source={documents}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        emptyNotice={
          <>
            <Typography.Text type="secondary" className={styles.notice}>
              Документів цього типу ще немає
            </Typography.Text>
            {canCreate ? null : (
              <Typography.Text type="secondary">
                Тип неактивний: нові документи цього типу не створюються
              </Typography.Text>
            )}
          </>
        }
        popupAction={createAction}
      />
      {canCreate ? (
        <DocumentCreateModal
          open={isCreating}
          onClose={() => setIsCreating(false)}
          onCreated={chooseCreated}
          documentTypeId={documentTypeId}
        />
      ) : null}
    </>
  );
}
