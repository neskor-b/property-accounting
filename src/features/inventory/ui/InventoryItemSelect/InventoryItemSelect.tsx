import { Select, Typography } from 'antd';
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { InventorySummaryDto } from '../../../../shared/contracts';
import { useInventorySearchQuery } from '../../api/inventory-api';
import { useDebouncedCallback } from '../../../../renderer/lib/hooks';
import styles from './InventoryItemSelect.module.css';

// A user typing a search string expects results for what they finished typing, not one request
// per keystroke against the backend's partial-match search (§7.4).
const inventorySearchDebounceMilliseconds = 300;

// One page is enough for a search-as-you-type field: a query narrow enough to matter returns far
// fewer than this, and a user who needs more has the inventory screen itself.
const inventorySearchPageSize = 50;

function inventoryItemLabel(item: InventorySummaryDto): string {
  return `${item.inventoryNumber} — ${item.name}`;
}

type InventoryItemSelectProps = {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  // The label of the currently chosen card, supplied by the caller (e.g. the operation card being
  // edited). The chosen card may not be on the loaded page of search results — a typed query that
  // no longer matches it, or simply a card outside the first 50 unsearched rows — and without this
  // the field would render an existing selection as blank.
  readonly fallbackLabel: string | null;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
  readonly disabled: boolean;
};

export function InventoryItemSelect({
  id,
  label,
  value,
  fallbackLabel,
  onChange,
  onBlur,
  disabled,
}: InventoryItemSelectProps) {
  const [rawQuery, setRawQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  useDebouncedCallback(
    () => setDebouncedQuery(rawQuery),
    inventorySearchDebounceMilliseconds,
    [rawQuery],
  );

  // §7.4: an archived card is not offered when creating or editing an operation.
  const items = useInventorySearchQuery({
    query: debouncedQuery,
    state: 'ACTIVE',
    limit: inventorySearchPageSize,
    offset: 0,
  });

  const loadedEntries = items.data?.items ?? [];
  // Ties the "no cards at all" notice to the unsearched page rather than to "no matches for this
  // query" — a query that happens to match nothing is not the same fact as an empty catalog.
  const isEmptyCatalog = items.isSuccess && debouncedQuery === '' && loadedEntries.length === 0;
  const isSelectedEntryLoaded = value === '' || loadedEntries.some((entry) => entry.id === value);

  const options = [
    ...loadedEntries.map((entry) => ({ value: entry.id, label: inventoryItemLabel(entry) })),
    ...(isSelectedEntryLoaded ? [] : [{ value, label: fallbackLabel ?? value }]),
  ];

  return (
    <>
      <Select
        id={id}
        aria-label={label}
        allowClear
        showSearch
        // The backend already does the partial-match search (§7.4); Ant Design's own client-side
        // filtering would additionally hide server results whose label text does not literally
        // contain what was typed (e.g. a match on inventory number when the query matches the name).
        filterOption={false}
        placeholder="Не вказано"
        loading={items.isLoading}
        disabled={disabled || items.isError}
        // Ant Design's Select shows its placeholder only for a null/undefined value; the form's
        // own '' sentinel is untouched — this mapping is local to the Select's props.
        value={value === '' ? null : value}
        onChange={(next: string | null) => onChange(next ?? '')}
        onSearch={setRawQuery}
        onBlur={onBlur}
        options={options}
      />
      {isEmptyCatalog ? (
        <Typography.Text type="secondary" className={styles.notice}>
          Карток майна ще немає. <Link to="/inventory/new">Створити першу картку</Link>
        </Typography.Text>
      ) : null}
      {items.isError ? (
        <Typography.Text type="danger" className={styles.notice}>
          {items.error?.message ?? 'Не вдалося завантажити майно'}
        </Typography.Text>
      ) : null}
    </>
  );
}
