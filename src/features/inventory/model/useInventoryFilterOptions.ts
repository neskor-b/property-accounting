import { useMemo, useState } from 'react';
import { useDebouncedCallback } from '../../../renderer/lib/hooks';
import type { InventoryFilterOptionsDto } from '../../../shared/inventory/contract';
import {
  type InventoryFilterOptionsQueryRequest,
  useInventoryFilterOptionsQuery,
} from '../api/inventory-api';
import type { InventoryFilterSelection } from './inventory-filter-selection';
import { inventoryFilterRequestFields, type InventoryFilterValues } from './inventory-list-filters';
import { inventoryTurnoverRequestFrom } from './inventory-turnover-request';

/** The settled `selection` and `draft` a filter options request is built from: a copy kept 250 ms
 * behind the live values so a keystroke does not fire a count on its own. */
type SettledFilterInput = {
  readonly selection: InventoryFilterSelection;
  readonly draft: InventoryFilterValues;
};

const filterOptionsDebounceMilliseconds = 250;

function filterOptionsRequestFrom(input: SettledFilterInput): InventoryFilterOptionsQueryRequest {
  const { selection, draft } = input;
  if (selection.context.kind === 'TURNOVER') {
    return {
      kind: 'TURNOVER',
      request: inventoryTurnoverRequestFrom({
        query: selection.query,
        filters: draft,
        from: selection.context.from,
        to: selection.context.to,
      }),
    };
  }
  const request = { query: selection.query, ...inventoryFilterRequestFields(draft) };
  return selection.context.kind === 'AS_OF'
    ? { kind: 'AS_OF', request: { ...request, asOf: selection.context.asOf } }
    : { kind: 'CURRENT', request };
}

/**
 * Counts, for a filter panel's current draft, how many cards each value of its five
 * reference-backed fields would leave — under the screen's own selection rule named by
 * `selection.context` (current balances, as of a date, or a period's turnover).
 *
 * Settles `draft` and `selection` for 250 ms before requesting a count, so typing in the panel
 * does not fire one per keystroke. While `isOpen` is `false`, no request is made and `counts` is
 * `undefined`. `error` is the query's transport failure, if any — the caller decides how to show
 * it (a toast via `useQueryFailureNotice`, typically). `counts` keeps the previous result while a
 * request is pending so option groups do not flicker, but becomes `undefined` after a failure so
 * the caller falls back to the complete flat reference catalog instead of stale count groups.
 */
export function useInventoryFilterOptions(input: {
  readonly selection: InventoryFilterSelection;
  readonly draft: InventoryFilterValues;
  readonly isOpen: boolean;
}): { readonly counts: InventoryFilterOptionsDto | undefined; readonly error: unknown } {
  const { selection, draft, isOpen } = input;

  const [settled, setSettled] = useState<SettledFilterInput>({ selection, draft });
  useDebouncedCallback(() => setSettled({ selection, draft }), filterOptionsDebounceMilliseconds, [
    selection,
    draft,
  ]);

  const request = useMemo<InventoryFilterOptionsQueryRequest | null>(
    () => (isOpen ? filterOptionsRequestFrom(settled) : null),
    [isOpen, settled],
  );

  const { data, error } = useInventoryFilterOptionsQuery(request);
  return { counts: request !== null && error === null ? data : undefined, error };
}
