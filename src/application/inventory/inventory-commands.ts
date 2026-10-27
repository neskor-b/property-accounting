import { isEnrichable } from '../../domain/excel-import/card-enrichment';
import { enrichableFields, type EnrichableField } from '../../domain/excel-import/import-problems';
import { validateInventoryDetails } from '../../domain/inventory/inventory';
import { err, ok, type Result } from '../../domain/result';
import type {
  InventoryCreateRequest,
  InventorySummaryDto,
  InventoryUpdateRequest,
} from '../../shared/inventory/contract';
import type { TransactionRunner } from '../transaction-runner';
import { storageFailure } from '../storage-failure';
import type { InventoryFailure } from './failures';
import type {
  CardReferenceKind,
  InventoryCardEnrichment,
  InventoryCardRecord,
  InventoryCardWriter,
  InventoryDocumentWriter,
  InventoryReader,
  StoredInventoryCard,
} from './ports';

type SelectableReference = {
  readonly kind: CardReferenceKind;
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

const inventorySource: SelectableReference = {
  kind: 'INVENTORY_SOURCE',
  notFoundMessage: 'Джерело надходження не знайдено',
  inactiveMessage: 'Джерело надходження деактивовано',
};

const enrichmentNotApplicable: InventoryFailure = {
  code: 'INVENTORY_ENRICHMENT_NOT_APPLICABLE',
  message: 'Картку змінено або архівовано: реквізит, який треба доповнити, уже не порожній',
};

/** The value an enrichment gives each card field; `null` leaves the field as it is. */
const enrichedValue: Readonly<
  Record<EnrichableField, (enrichment: InventoryCardEnrichment) => string | null>
> = {
  INVENTORY_NUMBER: (enrichment) => enrichment.inventoryNumber,
  BOOK: (enrichment) => enrichment.bookId,
  SHEET: (enrichment) => enrichment.sheet,
  CATEGORY: (enrichment) => enrichment.categoryId,
  SOURCE: (enrichment) => enrichment.sourceId,
};

function cardNotFound(id: string): InventoryFailure {
  return {
    code: 'CATALOG_RECORD_NOT_FOUND',
    message: 'Картку майна не знайдено',
    recordType: 'INVENTORY_ITEM',
    recordId: id,
  };
}

/**
 * Tier 1 write paths of the catalog. Every command is one transaction, and every check runs before
 * the first write: a returned failure does not roll the transaction back.
 */
export class InventoryCommands<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly cards: InventoryCardWriter<Transaction>,
    private readonly documents: Pick<
      InventoryDocumentWriter<Transaction>,
      'documentExists' | 'attach'
    >,
    private readonly reader: Pick<InventoryReader, 'search'>,
    private readonly system: { readonly createId: () => string; readonly now: () => string },
  ) {}

  /**
   * The card is saved with an optional attached document in the same transaction, so a failure
   * between the two writes never leaves a card without the document it was created for. Returns
   * the stored summary.
   */
  public async create(
    request: InventoryCreateRequest,
  ): Promise<Result<InventorySummaryDto, InventoryFailure>> {
    const id = this.system.createId();
    const written = await this.transactions.run<void, InventoryFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => this.createInTransaction(transaction, { id, request }),
    });
    return written.ok ? this.readSummary(id) : written;
  }

  /**
   * `create` inside a transaction the caller owns, for a business operation that creates several
   * cards at once. Every check runs before the first write; a returned failure does not roll the
   * transaction back, so the caller rolls it back when the operation spans more than this card.
   */
  public createInTransaction(
    transaction: Transaction,
    input: { readonly id: string; readonly request: InventoryCreateRequest },
  ): Result<void, InventoryFailure> {
    const { id, request } = input;
    const validation = validateInventoryDetails(request);
    if (!validation.ok) return validation;
    const card: InventoryCardRecord = {
      ...validation.value,
      categoryId: request.categoryId,
      sourceId: request.sourceId,
    };
    const selectable = this.checkSelectable(transaction, { card, stored: null });
    if (!selectable.ok) return selectable;
    if (
      this.cards.nomenclatureNumberTaken(transaction, {
        nomenclatureNumber: card.nomenclatureNumber,
        exceptId: null,
      })
    ) {
      return err({
        code: 'ACTIVE_NOMENCLATURE_NUMBER_EXISTS',
        message: 'Активна картка з таким номенклатурним номером уже існує',
      });
    }
    const inventoryNumber = this.checkInventoryNumber(transaction, {
      inventoryNumber: card.inventoryNumber,
      exceptId: null,
    });
    if (!inventoryNumber.ok) return inventoryNumber;
    const documentId = request.attachedDocumentId;
    if (documentId !== null && !this.documents.documentExists(transaction, { id: documentId })) {
      return err({ code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' });
    }
    this.cards.insert(transaction, { id, card, timestamp: this.system.now() });
    if (documentId !== null) {
      this.documents.attach(transaction, { inventoryItemId: id, documentId });
    }
    return ok(undefined);
  }

  /**
   * Fills empty optional attributes of an active card inside a transaction the caller owns, for an
   * import that the user already reviewed. Every check runs again before the write: the card is
   * active, each attribute it fills is still empty, a newly named record exists and is active, and
   * the inventory number is free among active and archived cards. A returned failure does not
   * roll the transaction back; the caller does.
   */
  public enrichInTransaction(
    transaction: Transaction,
    enrichment: InventoryCardEnrichment,
  ): Result<void, InventoryFailure> {
    const stored = this.cards.findCard(transaction, { id: enrichment.cardId });
    if (stored === null) return err(cardNotFound(enrichment.cardId));
    const filled = enrichableFields.filter((field) => enrichedValue[field](enrichment) !== null);
    if (filled.some((field) => !isEnrichable(stored, field))) return err(enrichmentNotApplicable);
    const selectable = this.checkSelectable(transaction, { card: enrichment, stored: null });
    if (!selectable.ok) return selectable;
    const inventoryNumber = this.checkInventoryNumber(transaction, {
      inventoryNumber: enrichment.inventoryNumber,
      exceptId: enrichment.cardId,
    });
    if (!inventoryNumber.ok) return inventoryNumber;
    this.cards.enrich(transaction, { enrichment, timestamp: this.system.now() });
    return ok(undefined);
  }

  public async update(
    input: InventoryUpdateRequest,
  ): Promise<Result<InventorySummaryDto, InventoryFailure>> {
    const { id } = input;
    const written = await this.transactions.run<void, InventoryFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const validation = validateInventoryDetails(input.request);
        if (!validation.ok) return validation;
        const stored = this.cards.findCard(transaction, { id });
        if (stored === null) return err(cardNotFound(id));
        const card: InventoryCardRecord = {
          ...validation.value,
          categoryId: input.request.categoryId,
          sourceId: input.request.sourceId,
        };
        const selectable = this.checkSelectable(transaction, { card, stored });
        if (!selectable.ok) return selectable;
        if (
          this.cards.nomenclatureNumberTaken(transaction, {
            nomenclatureNumber: card.nomenclatureNumber,
            exceptId: id,
          })
        ) {
          return err({
            code: 'ACTIVE_NOMENCLATURE_NUMBER_EXISTS',
            message: 'Активна картка з таким номенклатурним номером уже існує',
          });
        }
        const inventoryNumber = this.checkInventoryNumber(transaction, {
          inventoryNumber: card.inventoryNumber,
          exceptId: id,
        });
        if (!inventoryNumber.ok) return inventoryNumber;
        if (!this.cards.update(transaction, { id, card, timestamp: this.system.now() })) {
          return err(cardNotFound(id));
        }
        return ok(undefined);
      },
    });
    return written.ok ? this.readSummary(id) : written;
  }

  /** A card is archived only at a zero balance: the property must be written off first. */
  public archive(input: { readonly id: string }): Promise<Result<void, InventoryFailure>> {
    return this.transactions.run<void, InventoryFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const stored = this.cards.findCard(transaction, input);
        if (stored === null) return err(cardNotFound(input.id));
        if (stored.totalQuantityMilli !== 0) {
          return err({
            code: 'INVENTORY_ARCHIVE_NONZERO_BALANCE',
            message:
              'Картку неможливо архівувати: залишок ненульовий. Спочатку спишіть майно до нульового залишку.',
          });
        }
        if (!this.cards.archive(transaction, { id: input.id, timestamp: this.system.now() })) {
          return err(cardNotFound(input.id));
        }
        return ok(undefined);
      },
    });
  }

  private checkInventoryNumber(
    transaction: Transaction,
    input: { readonly inventoryNumber: string | null; readonly exceptId: string | null },
  ): Result<void, InventoryFailure> {
    const { inventoryNumber, exceptId } = input;
    if (inventoryNumber === null) return ok(undefined);
    if (this.cards.inventoryNumberTaken(transaction, { inventoryNumber, exceptId })) {
      return err({
        code: 'INVENTORY_NUMBER_EXISTS',
        message: 'Картка з таким інвентарним номером уже існує',
      });
    }
    return ok(undefined);
  }

  private async readSummary(id: string): Promise<Result<InventorySummaryDto, InventoryFailure>> {
    const page = this.reader.search({
      query: '',
      ids: [id],
      state: 'ALL',
      limit: 1,
      offset: 0,
    });
    if (!page.ok) return page;
    const summary = page.value.items[0];
    return summary ? ok(summary) : err(storageFailure);
  }

  /**
   * A reference already stored on the card is never revalidated: decision 4 keeps a deactivated
   * book on a card that already had it, so editing an unrelated field never fails because someone
   * deactivated the book later. The same holds for the category and the source. Only a newly chosen value —
   * different from what is already stored — is checked for existence and activity.
   */
  private checkSelectable(
    transaction: Transaction,
    input: {
      readonly card: {
        readonly bookId: string | null;
        readonly categoryId: string | null;
        readonly sourceId: string | null;
      };
      readonly stored: StoredInventoryCard | null;
    },
  ): Result<void, InventoryFailure> {
    const book = this.checkReference(transaction, {
      reference: accountingBook,
      id: input.card.bookId,
      storedId: input.stored?.bookId ?? null,
    });
    if (!book.ok) return book;
    const category = this.checkReference(transaction, {
      reference: inventoryCategory,
      id: input.card.categoryId,
      storedId: input.stored?.categoryId ?? null,
    });
    if (!category.ok) return category;
    return this.checkReference(transaction, {
      reference: inventorySource,
      id: input.card.sourceId,
      storedId: input.stored?.sourceId ?? null,
    });
  }

  private checkReference(
    transaction: Transaction,
    input: { reference: SelectableReference; id: string | null; storedId: string | null },
  ): Result<void, InventoryFailure> {
    const { reference, id } = input;
    if (id === null || id === input.storedId) return ok(undefined);
    const found = this.cards.findReference(transaction, { kind: reference.kind, id });
    if (found === null) {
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
