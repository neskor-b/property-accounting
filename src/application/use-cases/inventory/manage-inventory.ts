import type { Result } from '../../../domain/result';
import { err, ok } from '../../../domain/result';
import { validateInventoryDetails } from '../../../domain/inventory';
import type {
  CreateInventoryInput,
  InventoryCardDto,
  InventoryExportRow,
  InventoryFilters,
  InventoryRepository,
  InventoryError,
  InventorySearch,
  InventorySummaryDto,
  Page,
  ReferenceQuery,
  UpdateInventoryInput,
} from '../../ports/catalog-repositories';

const DEFAULT_PAGE_LIMIT = 50;
const MAXIMUM_PAGE_LIMIT = 200;
const ACCOUNTING_BOOK_KIND = 'ACCOUNTING_BOOK';

function normalizeSearch(query: InventorySearch): InventorySearch {
  const requestedLimit = Number.isFinite(query.limit)
    ? query.limit ?? DEFAULT_PAGE_LIMIT
    : DEFAULT_PAGE_LIMIT;
  const requestedOffset = Number.isFinite(query.offset) ? query.offset ?? 0 : 0;
  // Decision 36: a sheet only means something within a chosen book, so a sheet
  // filter without a book — or a blank sheet — is not a filter at all.
  const trimmedSheet = query.sheet?.trim();
  const sheet = query.bookId && trimmedSheet ? trimmedSheet : undefined;
  return {
    ...query,
    query: query.query.trim(),
    limit: Math.min(Math.max(Math.trunc(requestedLimit), 1), MAXIMUM_PAGE_LIMIT),
    offset: Math.max(Math.trunc(requestedOffset), 0),
    state: query.state ?? 'ACTIVE',
    sheet,
    ...(query.ids === undefined ? {} : { ids: [...new Set(query.ids)] }),
  };
}

function inventoryCardNotFound(id: string): InventoryError {
  return {
    code: 'CATALOG_RECORD_NOT_FOUND',
    message: 'Картку майна не знайдено',
    recordType: 'INVENTORY_ITEM',
    recordId: id,
  };
}

function inventoryArchiveNonzeroBalance(): InventoryError {
  return {
    code: 'INVENTORY_ARCHIVE_NONZERO_BALANCE',
    message: 'Картку неможливо архівувати: залишок ненульовий. Спочатку спишіть майно до нульового залишку.',
  };
}

export class ManageInventory {
  public constructor(
    private readonly repository: InventoryRepository,
    private readonly references: ReferenceQuery,
  ) {}

  public search(query: InventorySearch): Promise<Page<InventorySummaryDto>> {
    return this.repository.search(normalizeSearch(query));
  }

  public getCard(id: string): Promise<InventoryCardDto | null> {
    return this.repository.getCard(id);
  }

  /** Same filter normalization `search` applies (decision 36's sheet-needs-a-book rule, the
   * trimmed query, the default state) — an export must never disagree with the screen about what
   * a filter means. */
  public listForExport(filters: InventoryFilters): Promise<readonly InventoryExportRow[]> {
    const normalized = normalizeSearch(filters);
    return this.repository.listForExport({
      query: normalized.query,
      bookId: normalized.bookId,
      categoryId: normalized.categoryId,
      sheet: normalized.sheet,
      locationId: normalized.locationId,
      personId: normalized.personId,
      state: normalized.state,
    });
  }

  public async create(
    input: CreateInventoryInput,
  ): Promise<Result<InventorySummaryDto, InventoryError>> {
    const validation = validateInventoryDetails(input);
    if (!validation.ok) {
      return validation;
    }
    const bookSelectable = await this.assertBookSelectable(validation.value.bookId, null);
    if (!bookSelectable.ok) {
      return bookSelectable;
    }
    return this.repository.create(validation.value);
  }

  public async update(
    id: string,
    input: UpdateInventoryInput,
  ): Promise<Result<InventorySummaryDto, InventoryError>> {
    const validation = validateInventoryDetails(input);
    if (!validation.ok) {
      return validation;
    }
    const current = await this.repository.getCard(id);
    if (!current) {
      return err(inventoryCardNotFound(id));
    }
    const bookSelectable = await this.assertBookSelectable(
      validation.value.bookId,
      current.bookId,
    );
    if (!bookSelectable.ok) {
      return bookSelectable;
    }
    return this.repository.update(id, validation.value);
  }

  public async archive(id: string): Promise<Result<void, InventoryError>> {
    const current = await this.repository.getCard(id);
    if (!current) {
      return err(inventoryCardNotFound(id));
    }
    if (current.totalQuantityMilli !== 0) {
      return err(inventoryArchiveNonzeroBalance());
    }
    return this.repository.archive(id);
  }

  /**
   * A book already stored on the card is never revalidated by this check: decision 4
   * keeps a deactivated book on a card that already had it, so editing an unrelated
   * field never fails because someone deactivated the book later. Only a newly chosen
   * book — different from what is already stored — is checked for existence and
   * activity.
   */
  private async assertBookSelectable(
    bookId: string | null,
    storedBookId: string | null,
  ): Promise<Result<void, InventoryError>> {
    if (bookId === null || bookId === storedBookId) {
      return ok(undefined);
    }
    const book = await this.references.get(ACCOUNTING_BOOK_KIND, bookId);
    if (!book) {
      return err({
        code: 'CATALOG_RECORD_NOT_FOUND',
        message: 'Книгу обліку не знайдено',
        recordType: ACCOUNTING_BOOK_KIND,
        recordId: bookId,
      });
    }
    if (!book.isActive) {
      return err({
        code: 'REFERENCE_INACTIVE',
        message: 'Книгу обліку деактивовано',
        referenceType: ACCOUNTING_BOOK_KIND,
        referenceId: bookId,
      });
    }
    return ok(undefined);
  }
}
