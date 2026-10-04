import type { Result } from '../../../domain/result';
import { err, ok } from '../../../domain/result';
import { isValidCalendarDate } from '../../../domain/calendar-date';
import { validateInventoryDetails } from '../../../domain/inventory';
import {
  currentServicePeriod,
  servedSinceDate,
  serviceTermInvalid,
  validateServiceTermParts,
  type ServiceOverride,
} from '../../../domain/inventory-service-term';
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
  ReferenceKind,
  ReferenceQuery,
  UpdateInventoryInput,
} from '../../ports/catalog-repositories';
import type { InventoryCardRecord, InventoryCardWriter } from '../../ports/inventory-card-writer';
import type { TransactionRunner } from '../../ports/transaction-runner';

const DEFAULT_PAGE_LIMIT = 50;
const MAXIMUM_PAGE_LIMIT = 200;

type SelectableReference = {
  readonly kind: Extract<ReferenceKind, 'ACCOUNTING_BOOK' | 'INVENTORY_CATEGORY'>;
  readonly notFoundMessage: string;
  readonly inactiveMessage: string;
};

const accountingBook: SelectableReference = {
  kind: 'ACCOUNTING_BOOK',
  notFoundMessage: 'Книгу обліку не знайдено',
  inactiveMessage: 'Книгу обліку деактивовано',
};

const inventoryCategory: SelectableReference = {
  kind: 'INVENTORY_CATEGORY',
  notFoundMessage: 'Категорію майна не знайдено',
  inactiveMessage: 'Категорію майна деактивовано',
};

const storageFailure: InventoryError = {
  code: 'STORAGE_FAILURE',
  message: 'Не вдалося виконати операцію з даними',
};

export type InventoryClock = {
  readonly createId: () => string;
  readonly now: () => string;
  /** Local calendar date `YYYY-MM-DD`. */
  readonly today: () => string;
};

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

function inventoryNumberTaken(): InventoryError {
  return {
    code: 'ACTIVE_INVENTORY_NUMBER_EXISTS',
    message: 'Активна картка з таким інвентарним номером уже існує',
  };
}

function inventoryNotInService(): InventoryError {
  return {
    code: 'INVENTORY_NOT_IN_SERVICE',
    message: 'Майно не в експлуатації: строк можна змінити, лише коли залишок більший за нуль',
  };
}

export class ManageInventory<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly writer: InventoryCardWriter<Transaction>,
    private readonly repository: InventoryRepository,
    private readonly references: ReferenceQuery,
    private readonly clock: InventoryClock,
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
    const initialOverride = this.initialOverride(input.initialServiceTerm);
    if (!initialOverride.ok) {
      return initialOverride;
    }
    const selectable = await this.assertSelectable({ card: input, stored: null });
    if (!selectable.ok) {
      return selectable;
    }
    const id = this.clock.createId();
    const card: InventoryCardRecord = { ...validation.value, categoryId: input.categoryId };
    const written = await this.transactions.run<void, InventoryError>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (this.writer.inventoryNumberTaken(transaction, { inventoryNumber: card.inventoryNumber, exceptId: null })) {
          return err(inventoryNumberTaken());
        }
        this.writer.insert(transaction, { id, card, timestamp: this.clock.now() });
        if (initialOverride.value) {
          this.writer.saveServiceOverride(transaction, { id, override: initialOverride.value });
        }
        return ok(undefined);
      },
    });
    return written.ok ? this.readSummary(id) : written;
  }

  public async update(
    id: string,
    input: UpdateInventoryInput,
  ): Promise<Result<InventorySummaryDto, InventoryError>> {
    const validation = validateInventoryDetails(input);
    if (!validation.ok) {
      return validation;
    }
    const termChange = input.serviceTermChange;
    if (termChange.kind === 'SET') {
      const parts = validateServiceTermParts(termChange.parts);
      if (!parts.ok) {
        return parts;
      }
    }
    const current = await this.repository.getCard(id);
    if (!current) {
      return err(inventoryCardNotFound(id));
    }
    const selectable = await this.assertSelectable({
      card: input,
      stored: { bookId: current.bookId, categoryId: current.categoryId },
    });
    if (!selectable.ok) {
      return selectable;
    }
    const card: InventoryCardRecord = { ...validation.value, categoryId: input.categoryId };
    const written = await this.transactions.run<void, InventoryError>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (this.writer.inventoryNumberTaken(transaction, { inventoryNumber: card.inventoryNumber, exceptId: id })) {
          return err(inventoryNumberTaken());
        }
        // The term is checked against the journal before anything is written: a returned
        // failure still commits the transaction, so a refusal must precede the first write.
        const override = this.overrideFor(transaction, id, termChange);
        if (!override.ok) {
          return override;
        }
        if (!this.writer.update(transaction, { id, card, timestamp: this.clock.now() })) {
          return err(inventoryCardNotFound(id));
        }
        if (override.value !== 'KEEP') {
          this.writer.saveServiceOverride(transaction, { id, override: override.value });
        }
        return ok(undefined);
      },
    });
    return written.ok ? this.readSummary(id) : written;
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

  private initialOverride(
    initial: CreateInventoryInput['initialServiceTerm'],
  ): Result<ServiceOverride | null, InventoryError> {
    if (initial === null) {
      return ok(null);
    }
    const parts = validateServiceTermParts(initial.parts);
    if (!parts.ok) {
      return err(parts.error);
    }
    if (!isValidCalendarDate(initial.periodStart)) {
      return err(serviceTermInvalid);
    }
    return ok({
      periodStart: initial.periodStart,
      servedSince: servedSinceDate(this.clock.today(), parts.value),
    });
  }

  /** `'KEEP'` leaves the stored override alone; `null` removes it. */
  private overrideFor(
    transaction: Transaction,
    id: string,
    change: UpdateInventoryInput['serviceTermChange'],
  ): Result<ServiceOverride | null | 'KEEP', InventoryError> {
    if (change.kind === 'KEEP') {
      return ok('KEEP');
    }
    if (change.kind === 'RESET') {
      return ok(null);
    }
    const period = currentServicePeriod(this.writer.readServiceMovements(transaction, id));
    if (!period || period.end !== null) {
      return err(inventoryNotInService());
    }
    return ok({
      periodStart: period.start,
      servedSince: servedSinceDate(this.clock.today(), change.parts),
    });
  }

  private async readSummary(id: string): Promise<Result<InventorySummaryDto, InventoryError>> {
    const page = await this.repository.search({ query: '', ids: [id], state: 'ALL', limit: 1, offset: 0 });
    const summary = page.items[0];
    return summary ? ok(summary) : err(storageFailure);
  }

  /**
   * A reference already stored on the card is never revalidated by this check: decision 4
   * keeps a deactivated book on a card that already had it, so editing an unrelated
   * field never fails because someone deactivated the book later. The same holds for the
   * category. Only a newly chosen value — different from what is already stored — is checked
   * for existence and activity.
   */
  private async assertSelectable(input: {
    readonly card: { readonly bookId: string | null; readonly categoryId: string | null };
    readonly stored: { readonly bookId: string | null; readonly categoryId: string | null } | null;
  }): Promise<Result<void, InventoryError>> {
    const book = await this.assertReferenceSelectable(accountingBook, input.card.bookId, input.stored?.bookId ?? null);
    if (!book.ok) {
      return book;
    }
    return this.assertReferenceSelectable(inventoryCategory, input.card.categoryId, input.stored?.categoryId ?? null);
  }

  private async assertReferenceSelectable(
    reference: SelectableReference,
    id: string | null,
    storedId: string | null,
  ): Promise<Result<void, InventoryError>> {
    if (id === null || id === storedId) {
      return ok(undefined);
    }
    const found = await this.references.get(reference.kind, id);
    if (!found) {
      return err({
        code: 'CATALOG_RECORD_NOT_FOUND',
        message: reference.notFoundMessage,
        recordType: reference.kind,
        recordId: id,
      });
    }
    if (!found.isActive) {
      return err({
        code: 'REFERENCE_INACTIVE',
        message: reference.inactiveMessage,
        referenceType: reference.kind,
        referenceId: id,
      });
    }
    return ok(undefined);
  }
}
