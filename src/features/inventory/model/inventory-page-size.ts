import { useSyncExternalStore } from 'react';

/** Allowed page sizes for the live inventory list; the backend accepts at most 200 rows. */
export const inventoryPageSizes = [10, 20, 50, 100, 200];

const storageKey = 'table.pageSize:inventory.list';
const changeEvent = 'inventory-page-size-change';

function subscribe(onChange: () => void): () => void {
  window.addEventListener(changeEvent, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(changeEvent, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function readPageSize(): number {
  const stored = Number(window.localStorage.getItem(storageKey));
  return inventoryPageSizes.includes(stored) ? stored : 20;
}

/** Remembers the live inventory list's page size across navigation and application launches.
 * Invalid stored values fall back to 20. Changes notify every mounted subscriber. */
export function useInventoryPageSize() {
  const pageSize = useSyncExternalStore(subscribe, readPageSize);

  function setPageSize(next: number): void {
    if (!inventoryPageSizes.includes(next)) return;
    window.localStorage.setItem(storageKey, String(next));
    window.dispatchEvent(new Event(changeEvent));
  }

  return { pageSize, setPageSize };
}
