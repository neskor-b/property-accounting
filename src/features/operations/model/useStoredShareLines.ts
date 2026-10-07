import { useHolderInventoryLoader } from '../../inventory';
import { useAvailableBalancesLoader } from '../api/operation-api';
import type { OperationLineInput } from './operation-form-schema';
import { quantityText } from './operation-form-values';

type Holder = { readonly locationId: string; readonly personId: string | null };

/**
 * «Додати всі частки на зберіганні» (share spec §5.2): every share of the holder without a launch is
 * a line for its whole quantity. Already present lines stay as they are, empty line stubs
 * disappear, and a number that is already in the operation is not added a second time. The action belongs to commissioning only.
 */
export function useStoredShareLines() {
  const loadHolderInventory = useHolderInventoryLoader();
  const loadAvailableBalances = useAvailableBalancesLoader();

  return async function withStoredShareLines(
    holder: Holder,
    currentLines: readonly OperationLineInput[],
  ): Promise<{
    readonly lines: OperationLineInput[];
    readonly addedCount: number;
    /** The holder has more cards than one search page: the rest is not checked. */
    readonly isTruncated: boolean;
  }> {
    const holderInventory = await loadHolderInventory(holder);
    const inventoryItemIds = holderInventory.items.map((inventory) => inventory.id);
    const shares =
      inventoryItemIds.length === 0
        ? []
        : await loadAvailableBalances({ inventoryItemIds, ...holder });

    const keptLines = currentLines.filter((line) => line.inventoryItemId !== '');
    // Commissioning takes only a share in storage, so a number already in the operation is already that share.
    const presentItems = new Set(keptLines.map((line) => line.inventoryItemId));
    const addedLines = shares
      .filter(
        (share) => share.serviceOperationId === null && !presentItems.has(share.inventoryItemId),
      )
      .map((share) => ({
        inventoryItemId: share.inventoryItemId,
        serviceOperationId: '',
        quantity: quantityText(share.quantityMilli),
      }));
    return {
      lines: [...keptLines, ...addedLines],
      addedCount: addedLines.length,
      isTruncated: holderInventory.total > holderInventory.items.length,
    };
  };
}
