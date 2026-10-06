import type { InventoryDetailsInput } from '../../domain/inventory';

export type InventoryCardRecord = InventoryDetailsInput & { readonly categoryId: string | null };

/**
 * Every write of a card's own data — requisites and category — takes the
 * transaction its use case opened, so one business operation is one commit.
 */
export interface InventoryCardWriter<Transaction> {
  /** Active and archived cards alike: an inventory number is never reused. */
  inventoryNumberTaken(
    transaction: Transaction,
    input: { readonly inventoryNumber: string; readonly exceptId: string | null },
  ): boolean;
  insert(
    transaction: Transaction,
    input: { readonly id: string; readonly card: InventoryCardRecord; readonly timestamp: string },
  ): void;
  /** `false` — there is no such card, nothing was written. */
  update(
    transaction: Transaction,
    input: { readonly id: string; readonly card: InventoryCardRecord; readonly timestamp: string },
  ): boolean;
  /** `null` — there is no such card. */
  readInventoryNumber(transaction: Transaction, id: string): string | null;
}
