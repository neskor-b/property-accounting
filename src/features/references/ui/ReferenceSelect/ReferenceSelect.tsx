import { Alert, Button, Divider, Input, Modal, Select, Typography } from 'antd';
import { useState } from 'react';
import type { ReferenceDto } from '../../../../shared/contracts';
import type { ReferenceKind } from '../../../../shared/schemas';
import { useCreateReference, useReferenceOptions } from '../../api/reference-api';
import { RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import styles from '../ReferenceSelect.module.css';

type ReferenceSelectProps = {
  readonly kind: ReferenceKind;
  readonly id: string;
  readonly label: string;
  readonly createLabel: string;
  readonly emptyMessage: string;
  // '' means "nothing chosen": the sentinel every form schema in this project already uses before
  // its single transform point turns it into null at the IPC boundary.
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
};

export function ReferenceSelect({
  kind,
  id,
  label,
  createLabel,
  emptyMessage,
  value,
  onChange,
  onBlur,
}: ReferenceSelectProps) {
  const catalog = useReferenceOptions(kind);
  const creation = useCreateReference(kind);
  const [isCreating, setIsCreating] = useState(false);
  const [enteredName, setEnteredName] = useState('');
  const [creationError, setCreationError] = useState<string | null>(null);
  // useCreateReference invalidates the shared cache with `refetchType: 'none'` (§8.7 in Task 2):
  // a still-mounted field is the one place that already knows the entry it just created, so it
  // merges that entry into its own list rather than waiting for a refetch that won't happen.
  // Not reset on `kind` changing — safe today because every call site passes a literal, unchanging
  // `kind`; a caller that ever varies `kind` at runtime needs `key={kind}` on this component
  // instead of trusting this state to self-clear.
  const [createdEntries, setCreatedEntries] = useState<readonly ReferenceDto[]>([]);

  const loadedEntries = catalog.data ?? [];
  const entries = [
    ...loadedEntries,
    ...createdEntries.filter((created) => !loadedEntries.some((entry) => entry.id === created.id)),
  ];
  const isEmptyCatalog = catalog.isSuccess && entries.length === 0;

  function openCreation(): void {
    setEnteredName('');
    setCreationError(null);
    setIsCreating(true);
  }

  async function submitCreation(): Promise<void> {
    setCreationError(null);
    try {
      const created = await creation.mutateAsync(enteredName);
      setCreatedEntries((current) => [...current, created]);
      onChange(created.id);
      setIsCreating(false);
    } catch (error) {
      // A refusal keeps the modal and the typed name (§9): the user fixes the name in place.
      setCreationError(
        error instanceof RendererError
          ? error.message
          : 'Не вдалося створити довідниковий запис',
      );
    }
  }

  const createAction = (
    <div className={styles.createAction}>
      <Button type="link" size="small" onClick={openCreation}>
        {createLabel}
      </Button>
    </div>
  );

  const emptyCatalogNotice = (
    <>
      <Typography.Text type="secondary">{emptyMessage}</Typography.Text>
      <Button type="link" size="small" onClick={openCreation}>
        {createLabel}
      </Button>
    </>
  );

  return (
    <>
      <Select
        id={id}
        aria-label={label}
        allowClear
        placeholder="Не вказано"
        loading={catalog.isLoading}
        // Ant Design merges a field's own `disabled` with an ancestor `Form`'s `disabled` context as
        // `customDisabled ?? disabled` — an explicit `false` here would win over a locking parent
        // form. `undefined` defers to that context once the catalog loads successfully, while a
        // failed catalog still forces the field off regardless of the form's own state.
        disabled={catalog.isError || undefined}
        showSearch={{
          optionFilterProp: 'label',
        }}
        // Ant Design's Select shows its placeholder only for a null/undefined value; a bound ''
        // renders as a real, empty-label selection instead. The form's own '' sentinel is
        // untouched — this mapping is local to the Select's props.
        value={value === '' ? null : value}
        onChange={(next: string | null) => onChange(next ?? '')}
        onBlur={onBlur}
        options={entries.map((entry) => ({
          value: entry.id,
          label: entry.name,
          disabled: !entry.isActive,
        }))}
        popupRender={(menu) =>
          isEmptyCatalog ? (
            // The always-visible block below already shows `emptyCatalogNotice` the moment the
            // field appears (§8.7) — repeating it here would put two identically-named create
            // buttons on screen at once while the dropdown is open.
            <div className={styles.emptyCatalog}>{createAction}</div>
          ) : (
            <>
              {menu}
              <Divider style={{ margin: '4px 0' }} />
              {createAction}
            </>
          )
        }
      />
      {/* §8.7: an empty catalog is visible the moment the field appears, not only once the
          dropdown is opened. */}
      {isEmptyCatalog ? emptyCatalogNotice : null}
      {catalog.isError ? (
        <Typography.Text type="danger">
          {catalog.error?.message ?? 'Не вдалося завантажити довідник'}
        </Typography.Text>
      ) : null}
      <Modal
        open={isCreating}
        title={createLabel}
        okText="Створити"
        cancelText="Скасувати"
        confirmLoading={creation.isPending}
        onOk={submitCreation}
        onCancel={() => setIsCreating(false)}
        destroyOnHidden
      >
        <label htmlFor={`${id}-new-name`}>Назва</label>
        <Input
          id={`${id}-new-name`}
          value={enteredName}
          onChange={(event) => setEnteredName(event.target.value)}
        />
        {creationError ? <Alert type="error" showIcon title={creationError} /> : null}
      </Modal>
    </>
  );
}
