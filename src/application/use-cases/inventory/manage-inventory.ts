import { err, type Result } from '../../../domain/result';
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

function validateCreateInput(
  input: CreateInventoryInput,
): Result<void, InventoryError> {
  if (input.inventoryNumber.trim().length === 0) {
    return err({
      code: 'INVENTORY_NUMBER_REQUIRED',
      message: 'Інвентарний номер є обов’язковим',
    });
  }
  if (input.name.trim().length === 0) {
    return err({
      code: 'INVENTORY_NAME_REQUIRED',
      message: 'Найменування майна є обов’язковим',
    });
  }
  if (input.unit.trim().length === 0) {
    return err({
      code: 'INVENTORY_UNIT_REQUIRED',
      message: 'Одиниця виміру є обов’язковою',
    });
  }
  if (!Number.isSafeInteger(input.unitPriceMinor) || input.unitPriceMinor < 0) {
    return err({
      code: 'INVENTORY_PRICE_INVALID',
      message: 'Ціна має бути невід’ємним цілим безпечним числом',
    });
  }
  return { ok: true, value: undefined };
}

function validateUpdateInput(
  input: UpdateInventoryInput,
): Result<void, InventoryError> {
  if (input.name.trim().length === 0) {
    return err({
      code: 'INVENTORY_NAME_REQUIRED',
      message: 'Найменування майна є обов’язковим',
    });
  }
  return { ok: true, value: undefined };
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
    const validation = validateCreateInput(input);
    if (!validation.ok) {
      return Promise.resolve(validation);
    }
    return this.repository.create({
      ...input,
      inventoryNumber: input.inventoryNumber.trim(),
      name: input.name.trim(),
      unit: input.unit.trim(),
    });
  }

  public update(
    id: string,
    input: UpdateInventoryInput,
  ): Promise<Result<InventorySummaryDto, InventoryError>> {
    const validation = validateUpdateInput(input);
    if (!validation.ok) {
      return Promise.resolve(validation);
    }
    return this.repository.update(id, { ...input, name: input.name.trim() });
  }

  public archive(id: string): Promise<Result<void, InventoryError>> {
    return this.repository.archive(id);
  }
}
