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
  UpdateInventoryInput,
} from '../../ports/catalog-repositories';
import type { ReferenceQuery } from '../../references/reference-query';
import type { ReferenceKind } from '../../../shared/references/contract';
import type { InventoryCardRecord, InventoryCardWriter } from '../../ports/inventory-card-writer';
import type { InventoryDocumentRepository } from '../../ports/inventory-document-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';
import { inventoryCardNotFound, inventoryStorageFailure } from './inventory-failures';
import { normalizeInventoryFilters, normalizeInventorySearch } from './inventory-filters';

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

export type InventoryClock = {
  readonly createId: () => string;
  readonly now: () => string;
};

function inventoryArchiveNonzeroBalance(): InventoryError {
  return {
    code: 'INVENTORY_ARCHIVE_NONZERO_BALANCE',
    message:
      'Картку неможливо архівувати: залишок ненульовий. Спочатку спишіть майно до нульового залишку.',
  };
}

function inventoryNumberTaken(): InventoryError {
  return {
    code: 'ACTIVE_INVENTORY_NUMBER_EXISTS',
    message: 'Активна картка з таким інвентарним номером уже існує',
  };
}

function attachedDocumentNotFound(): InventoryError {
  return { code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' };
}

export class ManageInventory<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly writer: InventoryCardWriter<Transaction>,
    private readonly repository: InventoryRepository,
    private readonly references: ReferenceQuery,
    private readonly clock: InventoryClock,
    private readonly documentLinks: InventoryDocumentRepository<Transaction>,
  ) {}

  public search(query: InventorySearch): Promise<Page<InventorySummaryDto>> {
    return this.repository.search(normalizeInventorySearch(query));
  }

  public getCard(id: string): Promise<InventoryCardDto | null> {
    return this.repository.getCard(id);
  }

  /** Same filter normalization `search` applies (decision 36's sheet-needs-a-book rule, the
   * trimmed query, the default state) — an export must never disagree with the screen about what
   * a filter means. */
  public listForExport(filters: InventoryFilters): Promise<readonly InventoryExportRow[]> {
    return this.repository.listForExport(normalizeInventoryFilters(filters));
  }

  public async create(
    input: CreateInventoryInput,
  ): Promise<Result<InventorySummaryDto, InventoryError>> {
    const validation = validateInventoryDetails(input);
    if (!validation.ok) {
      return validation;
    }
    const selectable = await this.assertSelectable({ card: input, stored: null });
    if (!selectable.ok) {
      return selectable;
    }
    const id = this.clock.createId();
    const card: InventoryCardRecord = { ...validation.value, categoryId: input.categoryId };
    const written = await this.transactions.run<void, InventoryError>({
      persistenceFailure: inventoryStorageFailure,
      work: (transaction) => {
        if (
          this.writer.inventoryNumberTaken(transaction, {
            inventoryNumber: card.inventoryNumber,
            exceptId: null,
          })
        ) {
          return err(inventoryNumberTaken());
        }
        const documentId = input.attachedDocumentId;
        if (documentId !== null && !this.documentLinks.documentExists(transaction, documentId)) {
          return err(attachedDocumentNotFound());
        }
        this.writer.insert(transaction, { id, card, timestamp: this.clock.now() });
        if (documentId !== null) {
          this.documentLinks.attach(transaction, { inventoryItemId: id, documentId });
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
      persistenceFailure: inventoryStorageFailure,
      work: (transaction) => {
        if (
          this.writer.inventoryNumberTaken(transaction, {
            inventoryNumber: card.inventoryNumber,
            exceptId: id,
          })
        ) {
          return err(inventoryNumberTaken());
        }
        if (!this.writer.update(transaction, { id, card, timestamp: this.clock.now() })) {
          return err(inventoryCardNotFound(id));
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

  private async readSummary(id: string): Promise<Result<InventorySummaryDto, InventoryError>> {
    const page = await this.repository.search({
      query: '',
      ids: [id],
      state: 'ALL',
      limit: 1,
      offset: 0,
    });
    const summary = page.items[0];
    return summary ? ok(summary) : err(inventoryStorageFailure);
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
    const book = await this.assertReferenceSelectable(
      accountingBook,
      input.card.bookId,
      input.stored?.bookId ?? null,
    );
    if (!book.ok) {
      return book;
    }
    return this.assertReferenceSelectable(
      inventoryCategory,
      input.card.categoryId,
      input.stored?.categoryId ?? null,
    );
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
