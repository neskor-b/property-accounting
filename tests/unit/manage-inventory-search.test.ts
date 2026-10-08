import { describe, expect, it } from 'vitest';
import { ManageInventory } from '../../src/application/use-cases/inventory/manage-inventory';
import type {
  InventoryCardDto,
  InventoryError,
  InventoryRepository,
  InventorySearch,
  InventorySummaryDto,
  Page,
} from '../../src/application/ports/catalog-repositories';
import type { ReferenceQuery } from '../../src/application/references/reference-query';
import type { InventoryCardWriter } from '../../src/application/ports/inventory-card-writer';
import type { InventoryDocumentRepository } from '../../src/application/ports/inventory-document-repository';
import type { TransactionRunner } from '../../src/application/ports/transaction-runner';
import type { Result } from '../../src/domain/result';

/**
 * Captures whatever `ManageInventory.search` passes downstream, so the tests below
 * observe `normalizeInventorySearch`'s output without touching SQLite or the renderer.
 */
function createRecordingRepository(): InventoryRepository & {
  lastSearch: InventorySearch | null;
} {
  return {
    lastSearch: null,
    async search(query: InventorySearch): Promise<Page<InventorySummaryDto>> {
      this.lastSearch = query;
      return { items: [], total: 0, limit: query.limit ?? 50, offset: query.offset ?? 0 };
    },
    async getCard(): Promise<InventoryCardDto | null> {
      return null;
    },
    async listForExport() {
      throw new Error('not used by these tests');
    },
    async archive(): Promise<Result<void, InventoryError>> {
      throw new Error('not used by these tests');
    },
  };
}

const unusedTransactions: TransactionRunner<never> = {
  async run() {
    throw new Error('not used by these tests');
  },
};

const unusedWriter = {} as InventoryCardWriter<never>;

const unusedDocumentLinks = {} as InventoryDocumentRepository<never>;

const unusedClock = {
  createId: () => 'unused',
  now: () => '2026-01-01T00:00:00.000Z',
};

function createReferences(): ReferenceQuery {
  return {
    async get() {
      return null;
    },
  };
}

describe('ManageInventory.search — normalizeInventorySearch', () => {
  it('defaults the state filter to ACTIVE when omitted', async () => {
    const repository = createRecordingRepository();
    const service = new ManageInventory(
      unusedTransactions,
      unusedWriter,
      repository,
      createReferences(),
      unusedClock,
      unusedDocumentLinks,
    );

    await service.search({ query: '' });

    expect(repository.lastSearch?.state).toBe('ACTIVE');
  });

  it('passes an explicit ARCHIVED state through unchanged', async () => {
    const repository = createRecordingRepository();
    const service = new ManageInventory(
      unusedTransactions,
      unusedWriter,
      repository,
      createReferences(),
      unusedClock,
      unusedDocumentLinks,
    );

    await service.search({ query: '', state: 'ARCHIVED' });

    expect(repository.lastSearch?.state).toBe('ARCHIVED');
  });

  it('passes an explicit ALL state through unchanged', async () => {
    const repository = createRecordingRepository();
    const service = new ManageInventory(
      unusedTransactions,
      unusedWriter,
      repository,
      createReferences(),
      unusedClock,
      unusedDocumentLinks,
    );

    await service.search({ query: '', state: 'ALL' });

    expect(repository.lastSearch?.state).toBe('ALL');
  });

  it('drops a sheet filter to undefined when no book is selected', async () => {
    const repository = createRecordingRepository();
    const service = new ManageInventory(
      unusedTransactions,
      unusedWriter,
      repository,
      createReferences(),
      unusedClock,
      unusedDocumentLinks,
    );

    await service.search({ query: '', sheet: '12' });

    expect(repository.lastSearch?.sheet).toBeUndefined();
  });

  it('drops a blank sheet filter to undefined even when a book is selected', async () => {
    const repository = createRecordingRepository();
    const service = new ManageInventory(
      unusedTransactions,
      unusedWriter,
      repository,
      createReferences(),
      unusedClock,
      unusedDocumentLinks,
    );

    await service.search({ query: '', bookId: 'book-1', sheet: '   ' });

    expect(repository.lastSearch?.sheet).toBeUndefined();
  });

  it('keeps a non-blank sheet filter when a book is selected', async () => {
    const repository = createRecordingRepository();
    const service = new ManageInventory(
      unusedTransactions,
      unusedWriter,
      repository,
      createReferences(),
      unusedClock,
      unusedDocumentLinks,
    );

    await service.search({ query: '', bookId: 'book-1', sheet: '12' });

    expect(repository.lastSearch?.sheet).toBe('12');
  });

  it('deduplicates the identifier filter', async () => {
    const repository = createRecordingRepository();
    const service = new ManageInventory(
      unusedTransactions,
      unusedWriter,
      repository,
      createReferences(),
      unusedClock,
      unusedDocumentLinks,
    );

    await service.search({ query: '', ids: ['inventory-a', 'inventory-a', 'inventory-b'] });

    expect(repository.lastSearch?.ids).toEqual(['inventory-a', 'inventory-b']);
  });

  it('keeps an empty identifier filter empty: it means "nothing qualifies", not "no filter"', async () => {
    const repository = createRecordingRepository();
    const service = new ManageInventory(
      unusedTransactions,
      unusedWriter,
      repository,
      createReferences(),
      unusedClock,
      unusedDocumentLinks,
    );

    await service.search({ query: '', ids: [] });

    expect(repository.lastSearch?.ids).toEqual([]);
  });

  it('leaves the identifier filter undefined when the caller omits it', async () => {
    const repository = createRecordingRepository();
    const service = new ManageInventory(
      unusedTransactions,
      unusedWriter,
      repository,
      createReferences(),
      unusedClock,
      unusedDocumentLinks,
    );

    await service.search({ query: '' });

    expect(repository.lastSearch?.ids).toBeUndefined();
  });
});
