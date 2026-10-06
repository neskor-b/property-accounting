import type { InventoryCardDto } from '../../../shared/contracts';
import { formatQuantityNumber } from '../../../renderer/lib/utils';

type Share = InventoryCardDto['holderDistribution'][number];

/** Рядок таблиці розподілу — одна частка: тримач і запуск (спека часток §5.1). */
export type InventoryAllocationRow = Share & {
  readonly key: string;
};

export type InventoryAllocation = {
  readonly rows: readonly InventoryAllocationRow[];
  /** Зведення над таблицею: «в експлуатації 20 з 25». */
  readonly serviceSummary: string;
};

/** Механізм, яким можна діяти над часткою з картки. */
export type ShareAction = 'TRANSFER' | 'COMMISSION' | 'DECOMMISSION' | 'OUTGOING';

// Тримач за місцем і особою (без особи — останнім); у тримача запуски від найдавнішого,
// частка на зберіганні — після них. ISO-дати порівнюються як рядки.
function compareShares(left: Share, right: Share): number {
  const locationOrder = left.locationName.localeCompare(right.locationName, 'uk-UA');
  if (locationOrder !== 0) return locationOrder;
  if (left.personId !== right.personId) {
    if (left.personName === null) return 1;
    if (right.personName === null) return -1;
    const personOrder = left.personName.localeCompare(right.personName, 'uk-UA');
    if (personOrder !== 0) return personOrder;
  }
  if (left.servedSince === null) return right.servedSince === null ? 0 : 1;
  if (right.servedSince === null) return -1;
  if (left.servedSince !== right.servedSince) return left.servedSince < right.servedSince ? -1 : 1;
  return (left.serviceOperationId ?? '').localeCompare(right.serviceOperationId ?? '');
}

export function buildInventoryAllocationRows(shares: readonly Share[]): InventoryAllocation {
  let totalMilli = 0;
  let inServiceMilli = 0;
  for (const share of shares) {
    totalMilli += share.quantityMilli;
    if (share.serviceOperationId !== null) {
      inServiceMilli += share.quantityMilli;
    }
  }
  return {
    rows: [...shares].sort(compareShares).map((share) => ({
      ...share,
      key: `${share.locationId}:${share.personId ?? ''}:${share.serviceOperationId ?? ''}`,
    })),
    serviceSummary: `в експлуатації ${formatQuantityNumber(inServiceMilli)} з ${formatQuantityNumber(totalMilli)}`,
  };
}

/** Лише можливі дії: частку на зберіганні вводять в експлуатацію, частку в експлуатації повертають. */
export function shareActions(share: Share): readonly ShareAction[] {
  return ['TRANSFER', share.serviceOperationId === null ? 'COMMISSION' : 'DECOMMISSION', 'OUTGOING'];
}

/** Передзаповнення майстра операції для дії над усією часткою; після проведення — назад на картку. */
export function shareActionSearch(input: {
  readonly inventoryItemId: string;
  readonly share: Share;
  readonly action: ShareAction;
}) {
  const { inventoryItemId, share, action } = input;
  return {
    primitive: action,
    locationId: share.locationId,
    personId: share.personId ?? undefined,
    inventoryItemId,
    serviceOperationId: share.serviceOperationId ?? undefined,
    quantityMilli: share.quantityMilli,
    returnToInventory: true,
  };
}
