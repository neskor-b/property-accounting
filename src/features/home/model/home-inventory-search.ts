import type { HomeDistributionDimension } from '../../../shared/home/contract';
import type { InventorySearchRequest } from '../../../shared/inventory/contract';

/** One analytics row translated into its exact inventory-list dimension filter. */
export type HomeDimensionSelection = {
  readonly dimension: HomeDistributionDimension;
  readonly key: string;
  readonly referenceId: string | null;
};

/** Builds a fresh positive-balance inventory selection from one or two analytics dimensions. */
export function homeInventorySearch(
  selections: readonly HomeDimensionSelection[],
): InventorySearchRequest & { readonly page: 1 } {
  let search: InventorySearchRequest & { readonly page: 1 } = {
    query: '',
    state: 'ALL',
    positiveBalanceOnly: true,
    page: 1,
  };
  for (const selection of selections) {
    switch (selection.dimension) {
      case 'SOURCE':
        search = { ...search, sourceId: selection.referenceId };
        break;
      case 'CATEGORY':
        search = { ...search, categoryId: selection.referenceId };
        break;
      case 'BOOK':
        search = { ...search, bookId: selection.referenceId };
        break;
      case 'LOCATION':
        search = { ...search, locationId: selection.referenceId ?? undefined };
        break;
      case 'PERSON':
        search = { ...search, personId: selection.referenceId };
        break;
      case 'SERVICE':
        search = {
          ...search,
          balanceServiceState: selection.key === 'STORED' ? 'STORED' : 'IN_SERVICE',
        };
        break;
    }
  }
  return search;
}
