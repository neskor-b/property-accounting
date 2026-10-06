import type { InventoryCardDto } from '../../../shared/contracts';

type Share = InventoryCardDto['holderDistribution'][number];

/** Рядок таблиці розподілу — одна частка: тримач і запуск (спека часток §5.1). */
export type InventoryAllocationRow = Share & {
  readonly key: string;
};

export type InventoryAllocationPerson = {
  readonly key: string;
  readonly kind: 'person';
  readonly label: string;
  quantityMilli: number;
  inServiceMilli: number;
  storedShare: InventoryAllocationRow | null;
  serviceShares: InventoryAllocationRow[];
};

export type InventoryAllocationLocation = {
  readonly key: string;
  readonly label: string;
  quantityMilli: number;
  inServiceMilli: number;
  children: InventoryAllocationPerson[];
};

/** Механізм, яким можна діяти над часткою з картки. */
export type ShareAction = 'COMMISSION' | 'DECOMMISSION' | 'TRANSFER' | 'OUTGOING';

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

/** Групує лише для відображення: різні операції введення ніколи не зливаються. */
export function buildInventoryAllocationRows(
  shares: readonly Share[],
): InventoryAllocationLocation[] {
  const locations = new Map<string, InventoryAllocationLocation>();
  const people = new Map<string, InventoryAllocationPerson>();
  for (const share of [...shares].sort(compareShares)) {
    const locationKey = JSON.stringify(['location', share.locationId]);
    const personKey = JSON.stringify(['person', share.locationId, share.personId]);
    let location = locations.get(locationKey);
    if (!location) {
      location = {
        key: locationKey,
        label: share.locationName,
        quantityMilli: 0,
        inServiceMilli: 0,
        children: [],
      };
      locations.set(locationKey, location);
    }
    let person = people.get(personKey);
    if (!person) {
      person = {
        key: personKey,
        kind: 'person',
        label: share.personName ?? 'Без відповідальної особи',
        quantityMilli: 0,
        inServiceMilli: 0,
        storedShare: null,
        serviceShares: [],
      };
      people.set(personKey, person);
      location.children.push(person);
    }
    const row = {
      ...share,
      key: JSON.stringify(['share', share.locationId, share.personId, share.serviceOperationId]),
    };
    if (share.serviceOperationId === null) person.storedShare = row;
    else person.serviceShares.push(row);
    for (const group of [location, person]) {
      group.quantityMilli += share.quantityMilli;
      if (share.serviceOperationId !== null) group.inServiceMilli += share.quantityMilli;
    }
  }
  return [...locations.values()];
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

/** Person action leaves the exact share and quantity for the operator to choose. */
export function personActionSearch(input: {
  readonly inventoryItemId: string;
  readonly holder: Pick<Share, 'locationId' | 'personId'>;
  readonly action: ShareAction;
}) {
  return {
    primitive: input.action,
    locationId: input.holder.locationId,
    personId: input.holder.personId ?? undefined,
    inventoryItemId: input.inventoryItemId,
    chooseShare: true,
    returnToInventory: true,
  };
}
