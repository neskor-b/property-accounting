import type { InventoryCardDto } from '../../../shared/contracts';

type HolderDistribution = InventoryCardDto['holderDistribution'];
type Holder = HolderDistribution[number];

export type InventoryAllocationRow = Holder & {
  readonly key: string;
  readonly sharePercent: number;
  readonly assignedPersonCount: number;
  readonly hasUnassigned: boolean;
  readonly isLocationSummary: boolean;
  readonly children?: readonly InventoryAllocationRow[];
};

export function countAssignedPeople(holders: HolderDistribution): number {
  return new Set(
    holders.flatMap(({ personId }) => personId === null ? [] : [personId]),
  ).size;
}

function compareHolders(left: Holder, right: Holder): number {
  const locationOrder = left.locationName.localeCompare(right.locationName, 'uk-UA');
  if (locationOrder !== 0) return locationOrder;
  if (left.personName === null) return 1;
  if (right.personName === null) return -1;
  return left.personName.localeCompare(right.personName, 'uk-UA');
}

export function buildInventoryAllocationRows(
  holders: HolderDistribution,
  totalQuantityMilli: number,
): readonly InventoryAllocationRow[] {
  const groups = new Map<string, Holder[]>();
  for (const holder of [...holders].sort(compareHolders)) {
    const group = groups.get(holder.locationId) ?? [];
    group.push(holder);
    groups.set(holder.locationId, group);
  }

  return [...groups.values()].map((group) => {
    const locationQuantityMilli = group.reduce(
      (total, holder) => total + holder.quantityMilli,
      0,
    );
    const locationValueMinor = group.reduce(
      (total, holder) => total + holder.valueMinor,
      0,
    );
    const assignedPersonCount = new Set(
      group.flatMap(({ personId }) => personId === null ? [] : [personId]),
    ).size;
    const hasUnassigned = group.some(({ personId }) => personId === null);
    const holderRows = group.map((holder) => ({
      ...holder,
      key: `holder:${holder.locationId}:${holder.personId ?? 'unassigned'}`,
      sharePercent: totalQuantityMilli === 0
        ? 0
        : (holder.quantityMilli / totalQuantityMilli) * 100,
      assignedPersonCount: holder.personId === null ? 0 : 1,
      hasUnassigned: holder.personId === null,
      isLocationSummary: false,
    } satisfies InventoryAllocationRow));

    if (holderRows.length === 1) return holderRows[0];

    return {
      ...group[0],
      key: `location:${group[0].locationId}`,
      personId: null,
      personName: null,
      quantityMilli: locationQuantityMilli,
      valueMinor: locationValueMinor,
      sharePercent: totalQuantityMilli === 0
        ? 0
        : (locationQuantityMilli / totalQuantityMilli) * 100,
      assignedPersonCount,
      hasUnassigned,
      isLocationSummary: true,
      children: holderRows.map((row) => ({ ...row, locationName: '' })),
    } satisfies InventoryAllocationRow;
  });
}
