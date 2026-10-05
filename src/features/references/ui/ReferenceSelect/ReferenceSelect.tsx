import { Button, Divider, Select, Typography, type SelectProps } from 'antd';
import { useState, type ReactElement } from 'react';
import type { ReferenceKind } from '../../../../shared/schemas';
import { useCreateReference, useReferenceOptions } from '../../api/reference-api';
import { ReferenceNameModal } from '../ReferenceNameModal';
import styles from './ReferenceSelect.module.css';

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
  // Два перелічені блоки замість одного, коли хоч один активний запис належить `ids`; інакше —
  // один перелік без груп. Лише порядок і підписи: вибір не обмежується.
  readonly preferred?: { readonly ids: ReadonlySet<string>; readonly label: string; readonly othersLabel: string };
  // Лише ці записи (плюс поточне значення, щоб воно не зникло з поля); дія створення прихована.
  readonly allowedIds?: ReadonlySet<string>;
  readonly disabled?: boolean;
  readonly placeholder?: string;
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
  preferred,
  allowedIds,
  disabled,
  placeholder,
}: ReferenceSelectProps) {
  const catalog = useReferenceOptions(kind);
  const creation = useCreateReference(kind);
  const [isCreating, setIsCreating] = useState(false);
  // ReferenceNameModal keeps rendering (only its `open` prop toggles) so a refusal's typed value
  // survives while it is on screen — `destroyOnHidden` alone cannot reset state that lives above
  // the subtree it destroys. Bumping this on every open forces a fresh mount, so a new session
  // starts from a blank field rather than the previous attempt's typed name.
  const [creationSession, setCreationSession] = useState(0);
  // Група «інших» записів (`preferred`) за замовчуванням згорнута: показати всіх — окрема дія, а пошук
  // розгортає її сам, щоб не ховати збігів. Обидва стани живуть лише поки відкритий випадний список.
  const [isOthersExpanded, setIsOthersExpanded] = useState(false);
  const [searchText, setSearchText] = useState('');

  // useCreateReference invalidates normally now, so a mounted field sees the new entry through the
  // same refetch as every other consumer of this kind (§8.7) — no local mirror to keep in sync.
  const entries = catalog.data ?? [];
  const isEmptyCatalog = catalog.isSuccess && entries.length === 0 && allowedIds === undefined;
  const visibleOptions = entries
    .filter((entry) => allowedIds === undefined || allowedIds.has(entry.id) || entry.id === value)
    .map((entry) => ({ value: entry.id, label: entry.name, disabled: !entry.isActive }));
  const preferredOptions = preferred ? visibleOptions.filter((option) => !option.disabled && preferred.ids.has(option.value)) : [];
  const otherOptions = visibleOptions.filter((option) => !preferredOptions.includes(option));
  const isGrouped = preferred !== undefined && preferredOptions.length > 0;
  // Вибраний запис із «інших» лишає групу розгорнутою: інакше поле показало б сирий ідентифікатор.
  const isOthersShown = isOthersExpanded || searchText.trim() !== '' || otherOptions.some((option) => option.value === value);
  const options: SelectProps['options'] = isGrouped
    ? [
        { label: preferred.label, options: preferredOptions },
        ...(isOthersShown ? [{ label: preferred.othersLabel, options: otherOptions }] : []),
      ]
    : visibleOptions;
  const collapsedOthersCount = isGrouped && !isOthersShown ? otherOptions.length : 0;

  function handleOpenChange(open: boolean): void {
    if (!open) {
      setIsOthersExpanded(false);
      setSearchText('');
    }
  }

  function openCreation(): void {
    setCreationSession((session) => session + 1);
    setIsCreating(true);
  }

  async function submitCreation(name: string): Promise<void> {
    const created = await creation.mutateAsync(name);
    // The just-created entry is selected straight from the mutation's result, independent of the
    // refetch race (§8.7): the field does not wait for the invalidated query to resolve.
    onChange(created.id);
    setIsCreating(false);
  }

  // Звужений перелік (`allowedIds`) не пропонує створення: запис, якого в наборі немає, нічого б не дав.
  function renderPopup(menu: ReactElement): ReactElement {
    if (allowedIds !== undefined) return menu;
    if (isEmptyCatalog) {
      // The always-visible block below already shows `emptyCatalogNotice` the moment the
      // field appears (§8.7) — repeating it here would put two identically-named create
      // buttons on screen at once while the dropdown is open.
      return <div className={styles.emptyCatalog}>{createAction}</div>;
    }
    return (
      <>
        {menu}
        {collapsedOthersCount > 0 && preferred ? (
          <div className={styles.createAction}>
            <Button type="link" size="small" onClick={() => setIsOthersExpanded(true)}>
              {`Показати: ${preferred.othersLabel} (${collapsedOthersCount})`}
            </Button>
          </div>
        ) : null}
        <Divider style={{ margin: '4px 0' }} />
        {createAction}
      </>
    );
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
        placeholder={placeholder ?? 'Не вказано'}
        loading={catalog.isLoading}
        // Ant Design merges a field's own `disabled` with an ancestor `Form`'s `disabled` context as
        // `customDisabled ?? disabled` — an explicit `false` here would win over a locking parent
        // form. `undefined` defers to that context once the catalog loads successfully, while a
        // failed catalog still forces the field off regardless of the form's own state.
        disabled={catalog.isError || disabled || undefined}
        showSearch={{
          optionFilterProp: 'label',
          onSearch: setSearchText,
        }}
        onOpenChange={handleOpenChange}
        // Ant Design's Select shows its placeholder only for a null/undefined value; a bound ''
        // renders as a real, empty-label selection instead. The form's own '' sentinel is
        // untouched — this mapping is local to the Select's props.
        value={value === '' ? null : value}
        onChange={(next: string | null) => onChange(next ?? '')}
        onBlur={onBlur}
        options={options}
        popupRender={renderPopup}
      />
      {/* §8.7: an empty catalog is visible the moment the field appears, not only once the
          dropdown is opened. */}
      {isEmptyCatalog ? emptyCatalogNotice : null}
      {catalog.isError ? (
        <Typography.Text type="danger">
          {catalog.error?.message ?? 'Не вдалося завантажити довідник'}
        </Typography.Text>
      ) : null}
      <ReferenceNameModal
        key={creationSession}
        open={isCreating}
        title={createLabel}
        okText="Створити"
        confirmLoading={creation.isPending}
        onSubmit={submitCreation}
        onCancel={() => setIsCreating(false)}
      />
    </>
  );
}
