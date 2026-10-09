import type { Result } from '../../domain/result';
import type { PageDto } from '../../shared/contracts';

import type {
  InventoryCardDto,
  InventorySearchRequest,
  InventorySummaryDto,
} from '../../shared/inventory/contract';
import type { InventoryReadFailure } from './failures';
import { normalizeInventorySearch } from './inventory-filters';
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
}
