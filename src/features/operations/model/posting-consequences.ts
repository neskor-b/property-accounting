import type { AvailableBalanceDto } from '../../../shared/contracts';
import type { MovementPrimitive } from '../../../shared/schemas';
import { changesServiceState, hasDestinationFields, takesFromSource } from './mechanism-sides';

export type PostingConsequence = {
  readonly key: string;
  readonly lineIndex: number;
  readonly inventoryItemId: string;
  readonly label: string;
  readonly holder: 'SOURCE' | 'DESTINATION';
  readonly availableMilli: number;
  readonly requestedMilli: number;
  readonly afterMilli: number;
  readonly isNegative: boolean;
};

/** One operation line as the preview reads it. */
export type PostingLine = {
  readonly lineIndex: number;
  readonly inventoryItemId: string;
  /** The launch of the source share as it goes in the request (`lineLaunch`). */
  readonly launch: string | null;
  readonly label: string;
  readonly quantityMilli: number;
};

/** Availability is keyed by a share, a (number, launch) pair, not by the number alone. */
function shareQuantity(
  balances: readonly AvailableBalanceDto[],
  inventoryItemId: string,
  launch: string | null,
): number {
  return (
    balances.find(
      (balance) =>
        balance.inventoryItemId === inventoryItemId && balance.serviceOperationId === launch,
    )?.quantityMilli ?? 0
  );
}

/**
 * «After» is computed in integers: the share's current balance minus the quantity at the source, plus the quantity
 * at the recipient. This is the only case that occurs: the edit route refuses a posted
 * operation before the form renders (`/operations/$operationId/edit`), and a draft never affected
 * balances (§6.2), so creating and editing a draft are computed the same way.
 *
 * A state mechanism shows both shares of the same holder. A new commissioning starts
 * from zero; a return adds the quantity to the existing share in storage.
 *
 * This is quick feedback, not a rule: the authoritative refusal comes from the backend.
 */
export function postingConsequences(input: {
  readonly primitive: MovementPrimitive;
  readonly lines: readonly PostingLine[];
  readonly sourceBalances: readonly AvailableBalanceDto[];
  readonly destinationBalances: readonly AvailableBalanceDto[];
}): readonly PostingConsequence[] {
  const { primitive, lines, sourceBalances, destinationBalances } = input;
  const includeSource = takesFromSource(primitive);
  const includeDestination = hasDestinationFields(primitive) || changesServiceState(primitive);

  return lines.flatMap((line) => {
    const consequences: PostingConsequence[] = [];
    const shareKey = `${line.lineIndex}:${line.inventoryItemId}:${line.launch ?? ''}`;

    if (includeSource) {
      const availableMilli = shareQuantity(sourceBalances, line.inventoryItemId, line.launch);
      const afterMilli = availableMilli - line.quantityMilli;
      consequences.push({
        key: `${shareKey}:source`,
        lineIndex: line.lineIndex,
        inventoryItemId: line.inventoryItemId,
        label: line.label,
        holder: 'SOURCE',
        availableMilli,
        requestedMilli: line.quantityMilli,
        afterMilli,
        isNegative: afterMilli < 0,
      });
    }

    if (includeDestination) {
      // A movement carries the launch over; an intake puts into storage.
      const destinationLaunch = primitive === 'TRANSFER' ? line.launch : null;
      const availableMilli =
        primitive === 'COMMISSION'
          ? 0
          : shareQuantity(
              primitive === 'DECOMMISSION' ? sourceBalances : destinationBalances,
              line.inventoryItemId,
              destinationLaunch,
            );
      const afterMilli = availableMilli + line.quantityMilli;
      consequences.push({
        key: `${shareKey}:destination`,
        lineIndex: line.lineIndex,
        inventoryItemId: line.inventoryItemId,
        label: line.label,
        holder: 'DESTINATION',
        availableMilli,
        requestedMilli: line.quantityMilli,
        afterMilli,
        isNegative: afterMilli < 0,
      });
    }

    return consequences;
  });
}
