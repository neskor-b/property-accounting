import type { AvailableBalanceDto } from '../../../shared/contracts';
import type { MovementPrimitive } from '../../../shared/schemas';

// How the wizard reads a mechanism (share spec §3, §5.2): which holder fields it draws, which share
// the line takes and which shares suit it. This is quick form feedback; the authoritative refusals
// (`HOLDER_MISMATCH`, `SHARE_NOT_IN_STORAGE`, `SHARE_NOT_IN_SERVICE`) come from the backend.

/** Commissioning and returning change the share state at one holder without moving property. */
export function changesServiceState(primitive: MovementPrimitive | null): boolean {
  return primitive === 'COMMISSION' || primitive === 'DECOMMISSION';
}

/**
 * The form's source fields: where property leaves from, or the holder of a state mechanism. The holder lives in the source
 * fields because the line takes its quantity from the holder's shares.
 */
export function takesFromSource(primitive: MovementPrimitive | null): boolean {
  return primitive === 'TRANSFER' || primitive === 'OUTGOING' || changesServiceState(primitive);
}

/** Separate recipient fields; a state mechanism writes to the recipient of the same holder. */
export function hasDestinationFields(primitive: MovementPrimitive | null): boolean {
  return primitive === 'INCOMING' || primitive === 'TRANSFER';
}

/**
 * The launch of the share the line takes. An intake has no source, and commissioning takes only a share in
 * storage, so the field value is not read for them, even if left over from another type.
 */
export function lineLaunch(
  primitive: MovementPrimitive | null,
  serviceOperationId: string,
): string | null {
  if (primitive === 'INCOMING' || primitive === 'COMMISSION' || serviceOperationId === '') {
    return null;
  }
  return serviceOperationId;
}

/** Commissioning takes only shares in storage, returning only those in service, movement any. */
export function eligibleShares(
  primitive: MovementPrimitive | null,
  shares: readonly AvailableBalanceDto[],
): readonly AvailableBalanceDto[] {
  if (primitive === 'COMMISSION') {
    return shares.filter((share) => share.serviceOperationId === null);
  }
  if (primitive === 'DECOMMISSION') {
    return shares.filter((share) => share.serviceOperationId !== null);
  }
  return shares;
}

/** UI-only unselected state, distinct from the empty string representing storage. */
export const UNSELECTED_SHARE = '__unselected_share__';
