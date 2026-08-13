import type { Result } from '../../../domain/result';
import { validateInventoryDetails } from '../../../domain/inventory';
import type {
  CreateInventoryInput,
  InventoryCardDto,
  InventoryRepository,
  InventoryError,
  InventorySearch,
  InventorySummaryDto,
  Page,
  UpdateInventoryInput,
} from '../../ports/catalog-repositories';

const DEFAULT_PAGE_LIMIT = 50;
const MAXIMUM_PAGE_LIMIT = 200;

function normalizeSearch(query: InventorySearch): InventorySearch {
  const requestedLimit = Number.isFinite(query.limit)
    ? query.limit ?? DEFAULT_PAGE_LIMIT
    : DEFAULT_PAGE_LIMIT;
  const requestedOffset = Number.isFinite(query.offset) ? query.offset ?? 0 : 0;
  return {
    query: query.query.trim(),
    limit: Math.min(Math.max(Math.trunc(requestedLimit), 1), MAXIMUM_PAGE_LIMIT),
    offset: Math.max(Math.trunc(requestedOffset), 0),
    includeArchived: query.includeArchived ?? false,
  };
}

export class ManageInventory {
  public constructor(private readonly repository: InventoryRepository) {}

  public search(query: InventorySearch): Promise<Page<InventorySummaryDto>> {
    return this.repository.search(normalizeSearch(query));
  }

  public getCard(id: string): Promise<InventoryCardDto | null> {
    return this.repository.getCard(id);
  }

  public create(
    input: CreateInventoryInput,
  ): Promise<Result<InventorySummaryDto, InventoryError>> {
    const validation = validateInventoryDetails(input);
    if (!validation.ok) {
      return Promise.resolve(validation);
    }
    return this.repository.create(validation.value);
  }

  public update(
    id: string,
    input: UpdateInventoryInput,
  ): Promise<Result<InventorySummaryDto, InventoryError>> {
    const validation = validateInventoryDetails(input);
    if (!validation.ok) {
      return Promise.resolve(validation);
    }
    return this.repository.update(id, validation.value);
  }

  public archive(id: string): Promise<Result<void, InventoryError>> {
    return this.repository.archive(id);
  }
}
