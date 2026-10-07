import type {
  InventoryAllocationLocation,
  InventoryAllocationPerson,
  InventoryAllocationRow,
} from './buildInventoryAllocationRows';

export type AllocationTreeRow = {
  readonly key: string;
  readonly kind: 'location' | 'person' | 'service';
  readonly label: string;
  readonly locationName: string;
  readonly personName?: string;
  readonly storedMilli: number | null;
  readonly serviceMilli: number;
  readonly person?: InventoryAllocationPerson;
  readonly share?: InventoryAllocationRow;
  readonly children?: AllocationTreeRow[];
};

/** Builds display branches from date-keyed shares without reconstructing journal operations. */
export function buildAllocationTree(
  locations: readonly InventoryAllocationLocation[],
): AllocationTreeRow[] {
  return locations.map((location) => ({
    key: location.key,
    kind: 'location',
    label: location.label,
    locationName: location.label,
    storedMilli: location.quantityMilli - location.inServiceMilli,
    serviceMilli: location.inServiceMilli,
    children: location.children.map((person) => ({
      key: person.key,
      kind: 'person',
      label: person.label,
      locationName: location.label,
      personName: person.label,
      storedMilli: person.quantityMilli - person.inServiceMilli,
      serviceMilli: person.inServiceMilli,
      person,
      children: person.serviceShares.length
        ? person.serviceShares.map((share) => ({
            key: share.key,
            kind: 'service',
            label: share.servedSince ?? '',
            locationName: location.label,
            personName: person.label,
            storedMilli: null,
            serviceMilli: share.quantityMilli,
            share,
          }))
        : undefined,
    })),
  }));
}

/** Rows the table renders: every location, plus the children of each expanded branch. */
export function visibleRowCount(
  rows: readonly AllocationTreeRow[],
  expandedKeys: readonly string[],
): number {
  return rows.reduce(
    (count, location) =>
      count +
      1 +
      (expandedKeys.includes(location.key)
        ? (location.children ?? []).reduce(
            (sum, person) =>
              sum + 1 + (expandedKeys.includes(person.key) ? (person.children?.length ?? 0) : 0),
            0,
          )
        : 0),
    0,
  );
}

/** People of a location row who are named, leaving out the share held without a person. */
export function responsibleCount(location: AllocationTreeRow): number {
  return (
    location.children?.filter(
      (child) => (child.person?.storedShare ?? child.person?.serviceShares[0])?.personId != null,
    ).length ?? 0
  );
}

/** Keys expanded when the table opens: the user's choice once made (`stored`), otherwise the only
 * location of a card that stands in one place. */
export function initialExpandedKeys(
  locations: readonly InventoryAllocationLocation[],
  stored: readonly string[] | null,
): readonly string[] {
  if (stored !== null) return stored;
  return locations.length === 1 ? [locations[0].key] : [];
}
