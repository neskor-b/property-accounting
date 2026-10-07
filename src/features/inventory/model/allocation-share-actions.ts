import type { AllocationTreeRow } from './buildAllocationTree';
import type { InventoryAllocationRow, ShareAction } from './buildInventoryAllocationRows';

/** One entry of a row's «Операції» menu: the action, its label and the share it acts on. */
export type ShareActionEntry = {
  readonly action: ShareAction;
  readonly label: string;
  readonly share: InventoryAllocationRow;
};

const actionOrder: readonly {
  readonly action: ShareAction;
  readonly label: string;
  readonly accepts: (share: InventoryAllocationRow) => boolean;
}[] = [
  { action: 'TRANSFER', label: 'Перемістити…', accepts: () => true },
  { action: 'OUTGOING', label: 'Вибуття…', accepts: () => true },
  {
    action: 'COMMISSION',
    label: 'Ввести в експлуатацію…',
    accepts: (share) => share.serviceOperationId === null,
  },
  {
    action: 'DECOMMISSION',
    label: 'Повернути на зберігання…',
    accepts: (share) => share.serviceOperationId !== null,
  },
];

function sharesOf(row: AllocationTreeRow): readonly InventoryAllocationRow[] {
  if (row.kind === 'location') return [];
  if (row.kind === 'service') return row.share ? [row.share] : [];
  return [row.person?.storedShare, ...(row.person?.serviceShares ?? [])].filter(
    (share): share is InventoryAllocationRow => share != null,
  );
}

/** Entries of a row's «Операції» menu: the first eligible share per action, ordered TRANSFER, OUTGOING, COMMISSION, DECOMMISSION; empty for a location row. */
export function shareActionsFor(row: AllocationTreeRow): readonly ShareActionEntry[] {
  const shares = sharesOf(row);
  return actionOrder.flatMap(({ action, label, accepts }) => {
    const share = shares.find(accepts);
    return share ? [{ action, label, share }] : [];
  });
}
