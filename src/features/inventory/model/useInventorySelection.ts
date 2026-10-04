import { useState } from 'react';
import { inventoryFiltersFromParams, inventoryListFilterRequestFrom } from './inventory-list-filters';
import type { InventorySearchParams } from './inventory-search-params';

type InventorySelection = {
  // The search text and filters the selection was made under; `page` and `holderScope` are left
  // out, because turning a page or switching the shown balance keeps the same set of cards.
  readonly scopeKey: string;
  readonly ids: readonly string[];
  readonly allMatching: boolean;
};

function emptySelection(scopeKey: string): InventorySelection {
  return { scopeKey, ids: [], allMatching: false };
}

/**
 * Rows ticked in the inventory list (design §3.5) — ephemeral UI state, not route state. It lives
 * only within the current search and filters: once either changes, the selection is dropped.
 */
export function useInventorySelection(params: InventorySearchParams) {
  const scopeKey = JSON.stringify(
    inventoryListFilterRequestFrom(params.query, inventoryFiltersFromParams(params)),
  );
  const [selection, setSelection] = useState(() => emptySelection(scopeKey));

  // Resetting state when an input changes, during render rather than in an effect (react.dev, "You
  // might not need an effect"): an effect would render the stale selection once first, and merely
  // ignoring a stale selection would bring it back if the user returned to the previous filters.
  if (selection.scopeKey !== scopeKey) {
    setSelection(emptySelection(scopeKey));
  }
  const current = selection.scopeKey === scopeKey ? selection : emptySelection(scopeKey);

  return {
    selectedIds: current.ids,
    allMatching: current.allMatching,
    select(ids: readonly string[]): void {
      setSelection({ scopeKey, ids, allMatching: false });
    },
    selectAllMatching(): void {
      setSelection({ ...current, allMatching: true });
    },
    clear(): void {
      setSelection(emptySelection(scopeKey));
    },
  };
}
