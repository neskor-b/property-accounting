import type { InventoryTurnoverRequest } from '../../../shared/inventory/contract';
import type { InventoryFilterValues } from './inventory-list-filters';

/** Sparse request from the typed filters and the period: an unset filter is omitted, and so is
 * the default state `ACTIVE`, as the list's requests do. */
export function inventoryTurnoverRequestFrom(input: {
  readonly query: string;
  readonly filters: InventoryFilterValues;
  readonly from: string;
  readonly to: string;
}): InventoryTurnoverRequest {
  const { query, filters, from, to } = input;
  return {
    query,
    ...(filters.bookId ? { bookId: filters.bookId } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.sourceId ? { sourceId: filters.sourceId } : {}),
    ...(filters.sheet ? { sheet: filters.sheet } : {}),
    ...(filters.locationId ? { locationId: filters.locationId } : {}),
    ...(filters.personId ? { personId: filters.personId } : {}),
    ...(filters.documentId ? { documentId: filters.documentId } : {}),
    ...(filters.state !== 'ACTIVE' ? { state: filters.state } : {}),
    from,
    to,
  };
}
