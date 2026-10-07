import type { AvailableBalanceDto } from '../../../shared/contracts';
import type { MovementPrimitive } from '../../../shared/schemas';
import type { HolderShareGroup } from '../api/operation-api';
import { eligibleShares, lineLaunch, UNSELECTED_SHARE } from './mechanism-sides';
import type { OperationLineInput } from './operation-form-schema';

/**
 * The identity of a share in an operation line: item id and launch (`''` is in storage).
 * The form schema rejects a repeated key; the line select marks it «уже в операції».
 */
export function shareValue(inventoryItemId: string, launch: string): string {
  return `${inventoryItemId}:${launch}`;
}

/** The inverse of `shareValue`; a value without a separator is an item in storage. */
export function parseShareValue(value: string): {
  readonly inventoryItemId: string;
  readonly serviceOperationId: string;
} {
  const separator = value.indexOf(':');
  return separator === -1
    ? { inventoryItemId: value, serviceOperationId: '' }
    : { inventoryItemId: value.slice(0, separator), serviceOperationId: value.slice(separator + 1) };
}

/**
 * The launch the line field shows. Unlike `lineLaunch`, a not-yet-chosen share stays
 * `UNSELECTED_SHARE` for every mechanism, so a prefilled line never looks chosen.
 */
export function lineShareLaunch(
  primitive: MovementPrimitive | null,
  serviceOperationId: string,
): string {
  return serviceOperationId === UNSELECTED_SHARE
    ? UNSELECTED_SHARE
    : (lineLaunch(primitive, serviceOperationId) ?? '');
}

/** Keys already chosen by the other non-empty lines (built with `lineShareLaunch`); the line at `exceptIndex` is excluded. */
export function takenShareValues(
  lines: readonly Pick<OperationLineInput, 'inventoryItemId' | 'serviceOperationId'>[],
  primitive: MovementPrimitive | null,
  exceptIndex: number,
): ReadonlySet<string> {
  return new Set(
    lines
      .filter((line, index) => index !== exceptIndex && line.inventoryItemId !== '')
      .map((line) =>
        shareValue(line.inventoryItemId, lineShareLaunch(primitive, line.serviceOperationId)),
      ),
  );
}

// Storage first, then launches from the oldest: the order in which the eye looks for them.
function byState(left: AvailableBalanceDto, right: AvailableBalanceDto): number {
  if (left.servedSince === right.servedSince) {
    return (left.serviceOperationId ?? '').localeCompare(right.serviceOperationId ?? '');
  }
  if (left.servedSince === null) return -1;
  if (right.servedSince === null) return 1;
  return left.servedSince.localeCompare(right.servedSince);
}

/** Eligible shares for the mechanism, storage first, then launches from the oldest. */
export function sortedEligibleShares(
  primitive: MovementPrimitive | null,
  shares: readonly AvailableBalanceDto[],
): readonly AvailableBalanceDto[] {
  return [...eligibleShares(primitive, shares)].sort(byState);
}

/**
 * Which holder cards the line field offers: those the mechanism can take something from. A card
 * with nothing to take (everything already in service, for commissioning) is left out, because
 * unavailable options would only get in the way of finding the right one. `key` names the rule
 * in the options cache key, because the offer differs by mechanism.
 */
export function holderShareOffer(primitive: MovementPrimitive | null): {
  readonly key: string;
  readonly includes: (group: HolderShareGroup) => boolean;
} {
  return {
    key: primitive ?? 'ANY',
    includes: (group) => eligibleShares(primitive, group.shares).length > 0,
  };
}
