import { useHolderInventoryLoader } from '../../inventory';
import { useAvailableBalancesLoader } from '../api/operation-api';
import type { OperationLineInput } from './operation-form-schema';
import { quantityText } from './operation-form-values';

type Holder = { readonly locationId: string; readonly personId: string | null };

/**
 * «Додати всі частки на зберіганні» (спека часток §5.2): кожна частка тримача без запуску —
 * рядок на всю її кількість. Уже наявні рядки лишаються як є, порожні заготовки рядків
 * зникають, а номер, який уже є в операції, не додається вдруге. Дія належить лише введенню.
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
    /** У тримача більше карток, ніж одна сторінка пошуку: решту не перевірено. */
    readonly isTruncated: boolean;
  }> {
    const holderInventory = await loadHolderInventory(holder);
    const inventoryItemIds = holderInventory.items.map((inventory) => inventory.id);
    const shares =
      inventoryItemIds.length === 0
        ? []
        : await loadAvailableBalances({ inventoryItemIds, ...holder });

    const keptLines = currentLines.filter((line) => line.inventoryItemId !== '');
    // Введення бере лише частку на зберіганні, тож номер, що вже є в операції, — уже ця частка.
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
