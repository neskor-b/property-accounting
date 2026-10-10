import type { AvailableBalanceDto } from '../../../shared/operations/contract';
import type { MovementPrimitive } from '../../../shared/operations/movement';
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
  /** The date of the source share as it goes in the request (`lineServiceDate`). */
  readonly servedSince: string | null;
  readonly label: string;
  readonly quantityMilli: number;
  /** Required for commissioning: the destination service date is the operation date. */
  readonly operationDate: string;
};

/** Availability is keyed by a share, a (number, date) pair, not by the number alone. */
function shareQuantity(
  balances: readonly AvailableBalanceDto[],
  inventoryItemId: string,
  servedSince: string | null,
): number {
  return (
    balances.find(
      (balance) =>
        balance.inventoryItemId === inventoryItemId && balance.servedSince === servedSince,
    )?.quantityMilli ?? 0
  );
}

/**
 * «After» is computed in integers: the share's current balance minus the quantity at the source, plus the quantity
 * at the recipient. This is the only case that occurs: the edit route refuses a posted
 * operation before the form renders (`/operations/$operationId/edit`), and a draft never affected
 * balances (§6.2), so creating and editing a draft are computed the same way.
 *
 * A state mechanism shows both shares of the same holder. Commissioning adds to the existing
 * share on the operation date; a return adds to the existing share in storage.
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
    const shareKey = `${line.lineIndex}:${line.inventoryItemId}:${line.servedSince ?? ''}`;

    if (includeSource) {
      const availableMilli = shareQuantity(sourceBalances, line.inventoryItemId, line.servedSince);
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
      // A movement carries the date over; an intake puts into storage.
      const destinationDate =
        primitive === 'COMMISSION'
          ? line.operationDate
          : primitive === 'TRANSFER'
            ? line.servedSince
            : null;
      const availableMilli = shareQuantity(
        changesServiceState(primitive) ? sourceBalances : destinationBalances,
        line.inventoryItemId,
        destinationDate,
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
