import { allocateLineValue } from '../../../domain/inventory/inventory';
import type {
  HomeOverviewDto,
  HomeDistributionDimension,
  HomeDistributionRowDto,
} from '../../../shared/home/contract';
import { CatalogValueOverflowError } from '../read-or-storage-failure';
import {
  homeBalanceDimensionValue,
  type HomeBalanceRow,
} from './home-balance-row';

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
      for (const dimension of Object.keys(dimensions) as HomeDistributionDimension[]) {
        const value = homeBalanceDimensionValue(share, dimension);
        addGroupShare(dimensions[dimension], {
          key: value.key,
          referenceId: value.referenceId,
          name: value.name,
          valueMinor,
          inventoryItemId: share.inventoryItemId,
        });
      }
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
      groups: [...dimensions[dimension].values()].map(({ row }) => row),
    })),
  };
}
