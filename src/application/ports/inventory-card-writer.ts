import type { InventoryDetailsInput } from '../../domain/inventory';
import type { ServiceMovement, ServiceStart } from '../../domain/inventory-service-term';

export type InventoryCardRecord = InventoryDetailsInput & { readonly categoryId: string | null };

/**
 * Every write of a card's own data — requisites, category and service start — takes the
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
  readServiceMovements(transaction: Transaction, id: string): readonly ServiceMovement[];
  readServiceStart(transaction: Transaction, id: string): ServiceStart | null;
  saveServiceStart(transaction: Transaction, input: { readonly id: string; readonly start: ServiceStart }): void;
  /** `false` — the card had no start, nothing was deleted. */
  deleteServiceStart(transaction: Transaction, id: string): boolean;
  /** `null` — there is no such card. */
  readInventoryNumber(transaction: Transaction, id: string): string | null;
}
