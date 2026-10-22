import type { InventoryShareDto } from '../../../shared/inventory/contract';

/**
 * Names one share of a card for a field that picks a share anywhere in the catalog: the card, the
 * holder and the service start together. Operation lines have their own `item:date` keys, valid
 * only under the holder of the operation.
 */
export type InventoryShareChoice = {
  readonly inventoryItemId: string;
  readonly locationId: string;
  readonly personId: string | null;
  readonly servedSince: string | null;
};

export function inventoryShareChoiceOf(share: InventoryShareDto): InventoryShareChoice {
  return {
    inventoryItemId: share.inventoryItemId,
    locationId: share.locationId,
    personId: share.personId,
    servedSince: share.servedSince,
  };
}

/** A JSON tuple, so no value of a part can collide with a delimiter. */
export function inventoryShareChoiceKey(choice: InventoryShareChoice): string {
  return JSON.stringify([
    choice.inventoryItemId,
    choice.locationId,
    choice.personId,
    choice.servedSince,
  ]);
}

const isNullableText = (part: unknown): part is string | null =>
  part === null || typeof part === 'string';

/** `null` for a text that is not a key this module produced, including the empty text. */
export function parseInventoryShareChoiceKey(key: string): InventoryShareChoice | null {
  let parts: unknown;
  try {
    parts = JSON.parse(key);
  } catch {
    return null;
  }
  if (!Array.isArray(parts) || parts.length !== 4) return null;
  const [inventoryItemId, locationId, personId, servedSince] = parts as unknown[];
  if (typeof inventoryItemId !== 'string' || typeof locationId !== 'string') return null;
  if (!isNullableText(personId) || !isNullableText(servedSince)) return null;
  return { inventoryItemId, locationId, personId, servedSince };
}

export function isSameInventoryShare(
  left: InventoryShareChoice,
  right: InventoryShareChoice,
): boolean {
  return inventoryShareChoiceKey(left) === inventoryShareChoiceKey(right);
}
