import type { Result } from '../../domain/result';
import type { PageDto } from '../../shared/page';

import type {
  InventoryCardDto,
  InventoryFilterOptionsDto,
  InventoryFilterOptionsRequest,
  InventorySearchRequest,
  InventoryShareDto,
  InventorySummaryDto,
} from '../../shared/inventory/contract';
import type { InventoryReadFailure } from './failures';
import { normalizeInventoryFilters, normalizeInventorySearch } from './inventory-filters';
import type { InventoryReader } from './ports';

/** Screen reads of the inventory catalog; never writes. */
export class InventoryQueries {
  public constructor(private readonly reader: InventoryReader) {}

  /** The page bounds are clamped, a sheet without a book is ignored, the state defaults to `ACTIVE`. */
  public search(
    query: InventorySearchRequest,
  ): Promise<Result<PageDto<InventorySummaryDto>, InventoryReadFailure>> {
    return Promise.resolve(this.reader.search(normalizeInventorySearch(query)));
  }

  /** `null` in the value — there is no such card. */
  public getCard(id: string): Promise<Result<InventoryCardDto | null, InventoryReadFailure>> {
    return Promise.resolve(this.reader.getCard(id));
  }

  /** The current shares of the cards, grouped by nothing; a card without a positive balance has none. */
  public getShares(input: {
    readonly inventoryItemIds: readonly string[];
  }): Promise<Result<readonly InventoryShareDto[], InventoryReadFailure>> {
    return Promise.resolve(this.reader.getShares(input.inventoryItemIds));
  }

  /** How many cards each occurring option of the filter panel would leave, narrowed exactly as `search`. */
  public filterOptions(
    request: InventoryFilterOptionsRequest,
  ): Promise<Result<InventoryFilterOptionsDto, InventoryReadFailure>> {
    return Promise.resolve(this.reader.filterOptions(normalizeInventoryFilters(request)));
  }
}
