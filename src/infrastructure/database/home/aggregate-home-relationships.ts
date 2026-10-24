import { allocateLineValue } from '../../../domain/inventory/inventory';
import type {
  HomeDistributionDimension,
  HomeRelationshipChildDto,
  HomeRelationshipGroupDto,
  HomeRelationshipsDto,
} from '../../../shared/home/contract';
import { CatalogValueOverflowError } from '../read-or-storage-failure';
import {
  homeBalanceDimensionValue,
  type HomeBalanceDimensionValue,
  type HomeBalanceRow,
} from './home-balance-row';

type RelationshipValue = HomeBalanceDimensionValue & {
  valueMinor: bigint;
  readonly positions: Set<string>;
};

type RelationshipGroup = RelationshipValue & {
  readonly relatedKeys: Set<string>;
  readonly children: Map<string, RelationshipValue>;
};

function addValue(
  value: RelationshipValue,
  inventoryItemId: string,
  valueMinor: number,
): void {
  value.positions.add(inventoryItemId);
  value.valueMinor += BigInt(valueMinor);
}

function safeMinor(valueMinor: bigint): number {
  if (valueMinor > BigInt(Number.MAX_SAFE_INTEGER)) throw new CatalogValueOverflowError();
  return Number(valueMinor);
}

function relationshipChild(value: RelationshipValue): HomeRelationshipChildDto {
  return {
    key: value.key,
    referenceId: value.referenceId,
    name: value.name,
    isMissing: value.isMissing,
    positionCount: value.positions.size,
    valueMinor: safeMinor(value.valueMinor),
  };
}

function relationshipGroup(value: RelationshipGroup): HomeRelationshipGroupDto {
  return {
    key: value.key,
    referenceId: value.referenceId,
    name: value.name,
    isMissing: value.isMissing,
    relatedCount: value.relatedKeys.size,
    positionCount: value.positions.size,
    valueMinor: safeMinor(value.valueMinor),
    children: [...value.children.values()].map(relationshipChild),
  };
}

/** Allocates each card once and folds its positive shares into one exact dimension pair. */
export function aggregateHomeRelationships(
  rows: readonly HomeBalanceRow[],
  primaryDimension: HomeDistributionDimension,
  secondaryDimension: HomeDistributionDimension,
): HomeRelationshipsDto {
  const rowsByInventory = new Map<string, HomeBalanceRow[]>();
  for (const row of rows) {
    const inventoryRows = rowsByInventory.get(row.inventoryItemId) ?? [];
    inventoryRows.push(row);
    rowsByInventory.set(row.inventoryItemId, inventoryRows);
  }

  const groups = new Map<string, RelationshipGroup>();
  let totalValueMinor = 0n;
  for (const inventoryRows of rowsByInventory.values()) {
    const allocated = allocateLineValue({
      unitPriceMinor: inventoryRows[0].unitPriceMinor,
      holders: inventoryRows,
    });
    if (!allocated.ok) throw new CatalogValueOverflowError();

    inventoryRows.forEach((row, index) => {
      const shareValueMinor = allocated.value[index].valueMinor;
      totalValueMinor += BigInt(shareValueMinor);
      if (totalValueMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new CatalogValueOverflowError();
      }
      const primary = homeBalanceDimensionValue(row, primaryDimension);
      const secondary = homeBalanceDimensionValue(row, secondaryDimension);
      const group = groups.get(primary.key) ?? {
        ...primary,
        valueMinor: 0n,
        positions: new Set<string>(),
        relatedKeys: new Set<string>(),
        children: new Map<string, RelationshipValue>(),
      };
      const child = group.children.get(secondary.key) ?? {
        ...secondary,
        valueMinor: 0n,
        positions: new Set<string>(),
      };
      addValue(group, row.inventoryItemId, shareValueMinor);
      addValue(child, row.inventoryItemId, shareValueMinor);
      if (!secondary.isMissing) group.relatedKeys.add(secondary.key);
      group.children.set(secondary.key, child);
      groups.set(primary.key, group);
    });
  }

  return {
    primaryDimension,
    secondaryDimension,
    groups: [...groups.values()].map(relationshipGroup),
  };
}
