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
  readonly ordinal?: number;
  readonly children?: AllocationTreeRow[];
};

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
        ? person.serviceShares.map((share, index) => ({
            key: share.key,
            kind: 'service',
            label: share.servedSince ?? '',
            locationName: location.label,
            personName: person.label,
            storedMilli: null,
            serviceMilli: share.quantityMilli,
            share,
            ordinal: index + 1,
          }))
        : undefined,
    })),
  }));
}
