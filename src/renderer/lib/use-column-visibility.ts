import { useSyncExternalStore } from 'react';
import type { ColumnsType } from 'antd/es/table';
import type { TableColumns } from './table-columns';

/**
 * Which columns of one table the user has hidden, remembered between launches in `localStorage`
 * under the table's id. The picker and the table both call this hook with the same table and stay in step
 * without a prop between them. Only hidden keys are stored, so a column added later shows up.
 */

const STORAGE_PREFIX = 'table.hiddenColumns:';
const CHANGE_EVENT = 'table-hidden-columns-change';

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

function parseHiddenKeys(stored: string | null): ReadonlySet<string> {
  if (stored === null) {
    return new Set();
  }
  try {
    const parsed: unknown = JSON.parse(stored);
    return new Set(Array.isArray(parsed) ? parsed.filter((key) => typeof key === 'string') : []);
  } catch {
    return new Set();
  }
}

export function useColumnVisibility({ tableId }: TableColumns) {
  const storageKey = STORAGE_PREFIX + tableId;
  const stored = useSyncExternalStore(subscribe, () => window.localStorage.getItem(storageKey));
  const hiddenKeys = parseHiddenKeys(stored);

  function store(next: ReadonlySet<string>): void {
    if (next.size === 0) {
      window.localStorage.removeItem(storageKey);
    } else {
      window.localStorage.setItem(storageKey, JSON.stringify([...next]));
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  function setColumnShown(columnKey: string, shown: boolean): void {
    const next = new Set(hiddenKeys);
    if (shown) {
      next.delete(columnKey);
    } else {
      next.add(columnKey);
    }
    store(next);
  }

  function showAllColumns(): void {
    store(new Set());
  }

  return { hiddenKeys, setColumnShown, showAllColumns };
}

/**
 * `columns` without the ones in `hiddenKeys`. Every column needs a `key`. If the choice would
 * leave nothing, all columns are returned: an empty table is never a valid choice.
 */
function withoutHiddenColumns<TRecord>(
  columns: ColumnsType<TRecord>,
  hiddenKeys: ReadonlySet<string>,
): ColumnsType<TRecord> {
  const visible = columns.filter(
    (column) => column.key === undefined || !hiddenKeys.has(String(column.key)),
  );
  return visible.length > 0 ? visible : columns;
}

/** `columns` without the ones the user hid for `table`; see `withoutHiddenColumns`. */
export function useVisibleColumns<TRecord>(
  table: TableColumns,
  columns: ColumnsType<TRecord>,
): ColumnsType<TRecord> {
  return withoutHiddenColumns(columns, useColumnVisibility(table).hiddenKeys);
}
