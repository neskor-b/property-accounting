import type { AvailableBalanceDto } from '../../../shared/operations/contract';
import type { MovementPrimitive } from '../../../shared/operations/movement';
import { useMatchingInventoryLoader } from '../../inventory';
import { useAvailableBalancesLoader } from '../api/operation-api';
import type { OperationLineInput } from './operation-form-schema';
import { quantityText } from './operation-form-values';
import { lineShareDate, shareValue, sortedEligibleShares } from './share-key';

// The IPC limit on identifiers per available-balances request (`operationAvailableBalancesRequestSchema`).
const AVAILABLE_BALANCES_ID_LIMIT = 200;

type Holder = { readonly locationId: string; readonly personId: string | null };

/** The lines after the action, and how many of them it added. */
export type HolderShareLines = {
  readonly lines: OperationLineInput[];
  readonly addedCount: number;
  /** The holder has shares this mechanism can take at all, whether or not they were already in the operation. */
  readonly hasEligibleShares: boolean;
};

/**
 * «Додати все майно…» (spec §8.3): every share of the holder that the mechanism can take becomes a
 * line for its whole quantity — all shares for a transfer or an outgoing, shares in storage for
 * commissioning, shares in service for a return. Reads every active card of the holder, however
 * many there are. Lines already in the form stay as they are, empty line stubs disappear, and a
 * share already in the operation is not added again. Returns the new lines; the caller writes them.
 */
export function useHolderShareLines() {
  const loadMatchingInventory = useMatchingInventoryLoader();
  const loadAvailableBalances = useAvailableBalancesLoader();

  return async function withHolderShareLines(parameters: {
    readonly primitive: MovementPrimitive;
    readonly holder: Holder;
    readonly currentLines: readonly OperationLineInput[];
  }): Promise<HolderShareLines> {
    const { primitive, holder, currentLines } = parameters;
    const cards = await loadMatchingInventory({
      query: '',
      state: 'ACTIVE',
      locationId: holder.locationId,
      personId: holder.personId,
    });
    const inventoryItemIds = cards.map((card) => card.id);
    const shares: AvailableBalanceDto[] = [];
    for (let start = 0; start < inventoryItemIds.length; start += AVAILABLE_BALANCES_ID_LIMIT) {
      const chunk = inventoryItemIds.slice(start, start + AVAILABLE_BALANCES_ID_LIMIT);
      shares.push(...(await loadAvailableBalances({ inventoryItemIds: chunk, ...holder })));
    }

    const keptLines = currentLines.filter((line) => line.inventoryItemId !== '');
    const presentShares = new Set(
      keptLines.map((line) =>
        shareValue(line.inventoryItemId, lineShareDate(primitive, line.servedSince)),
      ),
    );
    // Cards in the search order, and within a card storage first, then service dates from the oldest.
    const sharesByItem = groupByItem(shares);
    const eligible = inventoryItemIds.flatMap((inventoryItemId) =>
      sortedEligibleShares(primitive, sharesByItem.get(inventoryItemId) ?? []),
    );
    const addedLines = eligible
      .filter(
        (share) =>
          !presentShares.has(
            shareValue(share.inventoryItemId, lineShareDate(primitive, share.servedSince ?? '')),
          ),
      )
      .map((share) => ({
        inventoryItemId: share.inventoryItemId,
        servedSince: share.servedSince ?? '',
        quantity: quantityText(share.quantityMilli),
      }));
    return {
      lines: [...keptLines, ...addedLines],
      addedCount: addedLines.length,
      hasEligibleShares: eligible.length > 0,
    };
  };
}

function groupByItem(
  shares: readonly AvailableBalanceDto[],
): ReadonlyMap<string, readonly AvailableBalanceDto[]> {
  const groups = new Map<string, AvailableBalanceDto[]>();
  for (const share of shares) {
    const group = groups.get(share.inventoryItemId);
    if (group === undefined) groups.set(share.inventoryItemId, [share]);
    else group.push(share);
  }
  return groups;
}
