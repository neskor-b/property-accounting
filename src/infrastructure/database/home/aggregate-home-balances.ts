import { allocateLineValue } from '../../../domain/inventory/inventory';
import type {
  HomeOverviewDto,
  HomeDistributionDimension,
  HomeDistributionRowDto,
} from '../../../shared/home/contract';
import { CatalogValueOverflowError } from '../read-or-storage-failure';

/** One positive share, ordered exactly like the inventory reader's allocation input. */
export type HomeBalanceRow = {
  readonly inventoryItemId: string;
  readonly unitPriceMinor: number;
  readonly locationId: string;
  readonly locationName: string;
  readonly personId: string | null;
  readonly personName: string | null;
  readonly servedSince: string | null;
  readonly quantityMilli: number;
  readonly sourceId: string | null;
  readonly sourceName: string | null;
  readonly categoryId: string | null;
  readonly categoryName: string | null;
  readonly bookId: string | null;
  readonly bookName: string | null;
};

type Group = {
  row: HomeDistributionRowDto;
  positions: Set<string>;
};

function addGroupShare(
  groups: Map<string, Group>,
  share: {
    readonly key: string;
    readonly referenceId: string | null;
    readonly name: string;
    readonly valueMinor: number;
    readonly inventoryItemId: string;
  },
): void {
  const group = groups.get(share.key) ?? {
    row: {
      key: share.key,
      referenceId: share.referenceId,
      name: share.name,
      valueMinor: 0,
      positionCount: 0,
    },
    positions: new Set<string>(),
  };
  group.positions.add(share.inventoryItemId);
  group.row = {
    ...group.row,
    valueMinor: group.row.valueMinor + share.valueMinor,
    positionCount: group.positions.size,
  };
  groups.set(share.key, group);
}

/** Allocates each card's full value once, then folds shares into six reconciled dimensions. */
export function aggregateHomeBalances(
  rows: readonly HomeBalanceRow[],
): Pick<HomeOverviewDto, 'summary' | 'distributions'> {
  const byInventory = new Map<string, HomeBalanceRow[]>();
  const locations = new Set<string>();
  const people = new Set<string>();
  for (const row of rows) {
    const shares = byInventory.get(row.inventoryItemId) ?? [];
    shares.push(row);
    byInventory.set(row.inventoryItemId, shares);
    locations.add(row.locationId);
    if (row.personId !== null) people.add(row.personId);
  }
  const dimensions: Record<HomeDistributionDimension, Map<string, Group>> = {
    SOURCE: new Map(),
    CATEGORY: new Map(),
    BOOK: new Map(),
    LOCATION: new Map(),
    PERSON: new Map(),
    SERVICE: new Map(),
  };
  const peopleByLocation = new Map<string, Map<string, Group>>();
  let total = 0n;
  for (const shares of byInventory.values()) {
    const allocated = allocateLineValue({
      unitPriceMinor: shares[0].unitPriceMinor,
      holders: shares,
    });
    if (!allocated.ok) throw new CatalogValueOverflowError();
    shares.forEach((share, index) => {
      const valueMinor = allocated.value[index].valueMinor;
      total += BigInt(valueMinor);
      if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new CatalogValueOverflowError();
      const service = share.servedSince === null ? 'STORED' : 'IN_SERVICE';
      const references: Record<HomeDistributionDimension, readonly [string | null, string]> = {
        SOURCE: [share.sourceId, share.sourceName ?? 'Не зазначено'],
        CATEGORY: [share.categoryId, share.categoryName ?? 'Не зазначено'],
        BOOK: [share.bookId, share.bookName ?? 'Не зазначено'],
        LOCATION: [share.locationId, share.locationName],
        PERSON: [share.personId, share.personName ?? 'Не закріплено'],
        SERVICE: [null, service === 'STORED' ? 'На зберіганні' : 'В експлуатації'],
      };
      for (const dimension of Object.keys(dimensions) as HomeDistributionDimension[]) {
        const [referenceId, name] = references[dimension];
        const key = dimension === 'SERVICE' ? service : (referenceId ?? 'MISSING');
        addGroupShare(dimensions[dimension], {
          key,
          referenceId,
          name,
          valueMinor,
          inventoryItemId: share.inventoryItemId,
        });
      }
      const locationPeople = peopleByLocation.get(share.locationId) ?? new Map<string, Group>();
      addGroupShare(locationPeople, {
        key: share.personId ?? 'MISSING',
        referenceId: share.personId,
        name: share.personName ?? 'Не закріплено',
        valueMinor,
        inventoryItemId: share.inventoryItemId,
      });
      peopleByLocation.set(share.locationId, locationPeople);
    });
  }
  return {
    summary: {
      positionCount: byInventory.size,
      totalValueMinor: Number(total),
      locationCount: locations.size,
      responsiblePersonCount: people.size,
    },
    distributions: (Object.keys(dimensions) as HomeDistributionDimension[]).map((dimension) => ({
      dimension,
      groups: [...dimensions[dimension].values()].map(({ row }) =>
        dimension === 'LOCATION'
          ? {
              ...row,
              children: [...(peopleByLocation.get(row.key)?.values() ?? [])].map(
                ({ row: person }) => person,
              ),
            }
          : row,
      ),
    })),
  };
}
