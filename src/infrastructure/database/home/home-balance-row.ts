import type { HomeDistributionDimension } from '../../../shared/home/contract';

/** One positive balance share in the stable order used for value allocation. */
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

/** One dimension value, with missing references distinguished from identifier-free categories. */
export type HomeBalanceDimensionValue = {
  readonly key: string;
  readonly referenceId: string | null;
  readonly name: string;
  readonly isMissing: boolean;
};

function referenceDimensionValue(
  referenceId: string | null,
  name: string | null,
  missingName: string,
): HomeBalanceDimensionValue {
  return {
    key: referenceId ?? 'MISSING',
    referenceId,
    name: name ?? missingName,
    isMissing: referenceId === null,
  };
}

/** Maps a positive balance share to the stable key and label of one analytics dimension. */
export function homeBalanceDimensionValue(
  row: HomeBalanceRow,
  dimension: HomeDistributionDimension,
): HomeBalanceDimensionValue {
  switch (dimension) {
    case 'SOURCE':
      return referenceDimensionValue(row.sourceId, row.sourceName, 'Не зазначено');
    case 'CATEGORY':
      return referenceDimensionValue(row.categoryId, row.categoryName, 'Не зазначено');
    case 'BOOK':
      return referenceDimensionValue(row.bookId, row.bookName, 'Не зазначено');
    case 'LOCATION':
      return {
        key: row.locationId,
        referenceId: row.locationId,
        name: row.locationName,
        isMissing: false,
      };
    case 'PERSON':
      return referenceDimensionValue(row.personId, row.personName, 'Не закріплено');
    case 'SERVICE': {
      const key = row.servedSince === null ? 'STORED' : 'IN_SERVICE';
      return {
        key,
        referenceId: null,
        name: key === 'STORED' ? 'На зберіганні' : 'В експлуатації',
        isMissing: false,
      };
    }
  }
}
