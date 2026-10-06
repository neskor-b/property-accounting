import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import type { CreateInventoryInput, UpdateInventoryInput } from '../../src/application/ports/catalog-repositories';
import { ManageInventory } from '../../src/application/use-cases/inventory/manage-inventory';
import { PostOperation } from '../../src/application/use-cases/operations/post-operation';
import type { OperationDraft } from '../../src/domain/operations';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteInventoryRepository, SqliteReferenceRepository } from '../../src/infrastructure/database/sqlite-catalog-repositories';
import { SqliteInventoryCardWriter } from '../../src/infrastructure/database/sqlite-inventory-card-writer';
import { SqliteInventoryDocumentRepository } from '../../src/infrastructure/database/sqlite-inventory-document-repository';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { SqliteDocumentTypeRepository } from '../../src/infrastructure/database/sqlite-document-type-repository';
import { SqliteOperationRepository } from '../../src/infrastructure/database/sqlite-operation-repository';
import { SqliteOperationTypeRepository } from '../../src/infrastructure/database/sqlite-operation-type-repository';
import { seedConfiguration } from '../support/seed-configuration';
import { operationClock } from '../support/operation-clock';

const today = '2026-10-04';
const contexts: DatabaseContext[] = [];
const directories = new Set<string>();

afterEach(() => {
  while (contexts.length > 0) {
    contexts.pop()?.close();
  }
  for (const directory of directories) {
    rmSync(directory, { recursive: true, force: true });
  }
  directories.clear();
});

function setup() {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-term-'));
  directories.add(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  contexts.push(context);
  const sqlite = context.sqlite;
  seedConfiguration(sqlite);
  sqlite.exec(`
    INSERT INTO operation_types (id, name, primitive, basis_document_required)
      VALUES ('free-outgoing', 'Вибуття без підстави', 'OUTGOING', 0);
    INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад');
  `);
  const repository = new SqliteInventoryRepository(sqlite, {
    createId: randomUUID,
    now: () => new Date().toISOString(),
    today: () => today,
  });
  const operations = new PostOperation(
    new SqliteOperationRepository(sqlite),
    new SqliteOperationTypeRepository(sqlite),
    new SqliteDocumentTypeRepository(sqlite),
    operationClock,
  );
  let sequence = 0;
  function addCard(name = 'Стіл'): string {
    sequence += 1;
    const id = `card-${sequence}`;
    sqlite
      .prepare(`INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor) VALUES (?, ?, ?, 'шт.', 1000)`)
      .run(id, `N-${sequence}`, name);
    return id;
  }
  async function post(
    cardId: string,
    input: { readonly typeId: string; readonly date: string; readonly state?: OperationDraft['state'] },
  ): Promise<void> {
    const holder = { locationId: 'loc-1', personId: null };
    const isIncoming = input.typeId === 'opening';
    const result = await operations.execute({
      operationTypeId: input.typeId,
      state: input.state ?? 'POSTED',
      operationDate: input.date,
      note: null,
      documentId: null,
      source: isIncoming ? null : holder,
      destination: isIncoming ? holder : null,
      lines: [{ inventoryItemId: cardId, quantityMilli: 1000, serviceOperationId: null }],
    });
    if (!result.ok) {
      throw new Error(`post: ${result.error.code}`);
    }
  }
  return { sqlite, repository, addCard, post };
}

async function summaryOf(repository: SqliteInventoryRepository, id: string) {
  const page = await repository.search({ query: '', ids: [id], state: 'ALL', limit: 1, offset: 0 });
  return page.items[0];
}

function startService(
  sqlite: BetterSqlite3.Database,
  input: { readonly id: string; readonly periodStart: string; readonly servedSince: string },
): void {
  sqlite
    .prepare('INSERT INTO inventory_item_service_starts (inventory_item_id, period_start_date, served_since_date) VALUES (?, ?, ?)')
    .run(input.id, input.periodStart, input.servedSince);
}

describe('service state reads', () => {
  it('shows no state for a card without balance', async () => {
    const { repository, addCard } = setup();
    const id = addCard();

    expect(await summaryOf(repository, id)).toMatchObject({ serviceState: { kind: 'NONE' }, serviceStateText: '—' });
  });

  it('a received card is stored', async () => {
    const { repository, addCard, post } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2025-06-01' });

    expect(await summaryOf(repository, id)).toMatchObject({ serviceState: { kind: 'STORED' }, serviceStateText: 'на зберіганні' });
    expect(await repository.getCard(id)).toMatchObject({ serviceState: { kind: 'STORED' }, serviceStateText: 'на зберіганні' });
  });

  it('a started card counts from servedSince', async () => {
    const { sqlite, repository, addCard, post } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2026-01-01' });
    startService(sqlite, { id, periodStart: '2026-01-01', servedSince: '2025-06-01' });

    expect(await repository.getCard(id)).toMatchObject({
      serviceStateText: '1 рік 4 місяці 3 дні',
      serviceState: { kind: 'IN_SERVICE', term: { years: 1, months: 4, days: 3 }, since: '2025-06-01' },
    });
  });

  it('freezes on full write-off as withdrawn', async () => {
    const { sqlite, repository, addCard, post } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2024-01-01' });
    startService(sqlite, { id, periodStart: '2024-01-01', servedSince: '2024-01-01' });
    await post(id, { typeId: 'free-outgoing', date: '2025-01-01' });

    expect(await summaryOf(repository, id)).toMatchObject({
      serviceStateText: '1 рік, знято 01.01.2025',
      serviceState: { kind: 'WITHDRAWN', since: '2024-01-01', withdrawnOn: '2025-01-01' },
    });
  });

  it('returns to storage after a new receipt', async () => {
    const { sqlite, repository, addCard, post } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2024-01-01' });
    startService(sqlite, { id, periodStart: '2024-01-01', servedSince: '2024-01-01' });
    await post(id, { typeId: 'free-outgoing', date: '2025-01-01' });
    await post(id, { typeId: 'opening', date: '2025-06-01' });

    expect(await summaryOf(repository, id)).toMatchObject({ serviceState: { kind: 'STORED' }, serviceStateText: 'на зберіганні' });
  });

  it('ignores draft operations', async () => {
    const { repository, addCard, post } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2025-06-01', state: 'DRAFT' });

    expect(await summaryOf(repository, id)).toMatchObject({ serviceState: { kind: 'NONE' } });
  });
});

describe('service state filter', () => {
  it('filters by service state', async () => {
    const { sqlite, repository, addCard, post } = setup();
    addCard();
    const stored = addCard();
    await post(stored, { typeId: 'opening', date: '2026-01-01' });
    const inService = addCard();
    await post(inService, { typeId: 'opening', date: '2026-01-01' });
    startService(sqlite, { id: inService, periodStart: '2026-01-01', servedSince: '2026-02-01' });
    const withdrawn = addCard();
    await post(withdrawn, { typeId: 'opening', date: '2026-01-01' });
    startService(sqlite, { id: withdrawn, periodStart: '2026-01-01', servedSince: '2026-01-01' });
    await post(withdrawn, { typeId: 'free-outgoing', date: '2026-03-01' });

    for (const [serviceState, id] of [['STORED', stored], ['IN_SERVICE', inService], ['WITHDRAWN', withdrawn]] as const) {
      const page = await repository.search({ query: '', serviceState, limit: 50, offset: 0 });
      const exported = await repository.listForExport({ query: '', serviceState });

      expect(page.items.map((summary) => summary.id)).toEqual([id]);
      expect(page.total).toBe(1);
      expect(exported.map((row) => row.id)).toEqual([id]);
    }
  });

  it('paginates after the service state filter', async () => {
    const { sqlite, repository, addCard, post } = setup();
    const ids = [addCard(), addCard(), addCard(), addCard(), addCard()];
    for (const id of ids) {
      await post(id, { typeId: 'opening', date: '2026-01-01' });
    }
    for (const id of [ids[0], ids[2]]) {
      startService(sqlite, { id, periodStart: '2026-01-01', servedSince: '2026-01-01' });
    }

    const first = await repository.search({ query: '', serviceState: 'STORED', limit: 2, offset: 0 });
    const second = await repository.search({ query: '', serviceState: 'STORED', limit: 2, offset: 2 });

    expect(first).toMatchObject({ total: 3, limit: 2, offset: 0 });
    expect(first.items.map((summary) => summary.id)).toEqual([ids[1], ids[3]]);
    expect(second).toMatchObject({ total: 3, limit: 2, offset: 2 });
    expect(second.items.map((summary) => summary.id)).toEqual([ids[4]]);
  });

  it('combines the service state filter with the other filters', async () => {
    const { repository, addCard, post } = setup();
    const chair = addCard('Стілець');
    await post(chair, { typeId: 'opening', date: '2026-01-01' });
    const table = addCard('Стіл');
    await post(table, { typeId: 'opening', date: '2026-01-01' });

    const page = await repository.search({ query: 'стілець', serviceState: 'STORED', limit: 50, offset: 0 });

    expect(page.items.map((summary) => summary.id)).toEqual([chair]);
    expect(page.total).toBe(1);
  });
});

describe('category reads', () => {
  it('reads the category name and filters by category', async () => {
    const { sqlite, repository, addCard } = setup();
    const categorized = addCard('Шафа');
    const plain = addCard('Стілець');
    sqlite.exec(`
      INSERT INTO inventory_categories (id, name) VALUES ('cat-1', 'Меблі');
      INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES ('${categorized}', 'cat-1');
    `);

    const all = await repository.search({ query: '', state: 'ALL', limit: 50, offset: 0 });
    expect(all.items.find((item) => item.id === categorized)).toMatchObject({ categoryId: 'cat-1', categoryName: 'Меблі' });
    expect(all.items.find((item) => item.id === plain)).toMatchObject({ categoryId: null, categoryName: null });

    const filtered = await repository.search({ query: '', categoryId: 'cat-1', state: 'ALL', limit: 50, offset: 0 });
    expect(filtered.items.map((item) => item.id)).toEqual([categorized]);

    const exported = await repository.listForExport({ query: '', categoryId: 'cat-1', state: 'ALL' });
    expect(exported.map((item) => item.id)).toEqual([categorized]);
  });
});

function createWriteServices() {
  const base = setup();
  const system = { createId: randomUUID, now: () => new Date().toISOString(), today: () => today };
  const inventory = new ManageInventory(
    new SqliteTransactionRunner(base.sqlite),
    new SqliteInventoryCardWriter(),
    base.repository,
    new SqliteReferenceRepository(base.sqlite),
    system,
    new SqliteInventoryDocumentRepository(),
  );
  base.sqlite.exec(`
    INSERT INTO inventory_categories (id, name) VALUES ('cat-1', 'Меблі'), ('cat-2', 'Техніка');
    INSERT INTO inventory_categories (id, name, is_active) VALUES ('cat-off', 'Застаріла', 0);
  `);
  return { ...base, inventory };
}

const details = {
  inventoryNumber: 'INV-1',
  name: 'Шафа',
  unit: 'шт.',
  unitPriceMinor: 5000,
  bookId: null,
  sheet: null,
};
const create = (overrides: Partial<CreateInventoryInput> = {}): CreateInventoryInput => ({
  ...details,
  categoryId: null,
  attachedDocumentId: null,
  ...overrides,
});
const update = (overrides: Partial<UpdateInventoryInput> = {}): UpdateInventoryInput => ({
  ...details,
  categoryId: null,
  serviceTermChange: { kind: 'KEEP' },
  ...overrides,
});

function cardCount(sqlite: BetterSqlite3.Database): number {
  return (sqlite.prepare('SELECT COUNT(*) AS total FROM inventory_items').get() as { total: number }).total;
}

describe('card writes with category and term', () => {
  it('creates a card with a category in one transaction', async () => {
    const { inventory } = createWriteServices();

    const created = await inventory.create(create({ categoryId: 'cat-1' }));

    expect(created).toMatchObject({ ok: true, value: { categoryId: 'cat-1', categoryName: 'Меблі' } });
  });

  it('refuses an unknown category', async () => {
    const { inventory, sqlite } = createWriteServices();

    const created = await inventory.create(create({ categoryId: 'missing' }));

    expect(created).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'INVENTORY_CATEGORY', recordId: 'missing' },
    });
    expect(cardCount(sqlite)).toBe(0);
  });

  it('refuses a deactivated category newly chosen', async () => {
    const { inventory } = createWriteServices();

    expect(await inventory.create(create({ categoryId: 'cat-off' }))).toMatchObject({
      ok: false,
      error: { code: 'REFERENCE_INACTIVE', referenceType: 'INVENTORY_CATEGORY' },
    });
  });

  it('keeps a deactivated category already stored on the card', async () => {
    const { inventory, sqlite } = createWriteServices();
    const created = await inventory.create(create({ categoryId: 'cat-1' }));
    if (!created.ok) throw new Error('fixture');
    sqlite.exec("UPDATE inventory_categories SET is_active = 0 WHERE id = 'cat-1'");

    const renamed = await inventory.update(created.value.id, update({ categoryId: 'cat-1', name: 'Шафа нова' }));

    expect(renamed).toMatchObject({ ok: true, value: { name: 'Шафа нова', categoryId: 'cat-1' } });
  });

  it('removes the category when the card is saved without one', async () => {
    const { inventory } = createWriteServices();
    const created = await inventory.create(create({ categoryId: 'cat-1' }));
    if (!created.ok) throw new Error('fixture');

    expect(await inventory.update(created.value.id, update())).toMatchObject({
      ok: true,
      value: { categoryId: null, categoryName: null },
    });
  });

  it('refuses a taken inventory number, archived cards included', async () => {
    const { inventory, sqlite } = createWriteServices();
    const first = await inventory.create(create());
    if (!first.ok) throw new Error('fixture');
    sqlite.prepare('UPDATE inventory_items SET is_active = 0 WHERE id = ?').run(first.value.id);

    expect(await inventory.create(create())).toMatchObject({
      ok: false,
      error: { code: 'ACTIVE_INVENTORY_NUMBER_EXISTS' },
    });
    expect(cardCount(sqlite)).toBe(1);
  });

  it('creates a card without a start', async () => {
    const { inventory, repository, sqlite, post } = createWriteServices();
    const created = await inventory.create(create());
    if (!created.ok) throw new Error('fixture');
    await post(created.value.id, { typeId: 'opening', date: '2026-10-01' });

    expect(await summaryOf(repository, created.value.id)).toMatchObject({ serviceState: { kind: 'STORED' } });
    expect(sqlite.prepare('SELECT COUNT(*) AS total FROM inventory_item_service_starts').get()).toEqual({ total: 0 });
  });

  it('sets the term while in service and keeps the period start', async () => {
    const { inventory, repository, sqlite, post } = createWriteServices();
    const created = await inventory.create(create());
    if (!created.ok) throw new Error('fixture');
    await post(created.value.id, { typeId: 'opening', date: '2026-01-01' });
    startService(sqlite, { id: created.value.id, periodStart: '2026-01-01', servedSince: '2026-01-01' });

    const changed = await inventory.update(
      created.value.id,
      update({ serviceTermChange: { kind: 'SET', parts: { years: 1, months: 2, days: 3 } } }),
    );

    expect(changed).toMatchObject({ ok: true, value: { serviceStateText: '1 рік 2 місяці 3 дні' } });
    expect(await summaryOf(repository, created.value.id)).toMatchObject({
      serviceState: { kind: 'IN_SERVICE', since: '2025-08-01' },
    });
    expect(
      sqlite.prepare('SELECT period_start_date, served_since_date FROM inventory_item_service_starts').all(),
    ).toEqual([{ period_start_date: '2026-01-01', served_since_date: '2025-08-01' }]);
  });

  it('sets the term only in service', async () => {
    const { inventory, repository, sqlite, post } = createWriteServices();
    const created = await inventory.create(create());
    if (!created.ok) throw new Error('fixture');
    await post(created.value.id, { typeId: 'opening', date: '2026-01-01' });

    const refused = await inventory.update(
      created.value.id,
      update({ name: 'Інша назва', serviceTermChange: { kind: 'SET', parts: { years: 1, months: 0, days: 0 } } }),
    );

    expect(refused).toMatchObject({
      ok: false,
      error: { code: 'INVENTORY_NOT_IN_SERVICE', message: 'Строк можна змінити, лише коли майно в експлуатації' },
    });
    expect((await summaryOf(repository, created.value.id))?.name).toBe('Шафа');
    expect(sqlite.prepare('SELECT COUNT(*) AS total FROM inventory_item_service_starts').get()).toEqual({ total: 0 });
  });

  it('refuses a term at zero balance and saves nothing else', async () => {
    const { inventory, repository } = createWriteServices();
    const created = await inventory.create(create());
    if (!created.ok) throw new Error('fixture');

    const refused = await inventory.update(
      created.value.id,
      update({ name: 'Інша назва', serviceTermChange: { kind: 'SET', parts: { years: 1, months: 0, days: 0 } } }),
    );

    expect(refused).toMatchObject({ ok: false, error: { code: 'INVENTORY_NOT_IN_SERVICE' } });
    expect((await summaryOf(repository, created.value.id))?.name).toBe('Шафа');
  });

  it('keeps the start on KEEP', async () => {
    const { inventory, repository, sqlite, post } = createWriteServices();
    const created = await inventory.create(create());
    if (!created.ok) throw new Error('fixture');
    await post(created.value.id, { typeId: 'opening', date: '2026-01-01' });
    startService(sqlite, { id: created.value.id, periodStart: '2026-01-01', servedSince: '2025-10-04' });

    await inventory.update(created.value.id, update({ name: 'Нова' }));

    expect(await summaryOf(repository, created.value.id)).toMatchObject({
      name: 'Нова',
      serviceState: { kind: 'IN_SERVICE', since: '2025-10-04' },
    });
  });

  it('refuses parts out of range', async () => {
    const { inventory, sqlite, post } = createWriteServices();
    const created = await inventory.create(create());
    if (!created.ok) throw new Error('fixture');
    await post(created.value.id, { typeId: 'opening', date: '2026-01-01' });
    startService(sqlite, { id: created.value.id, periodStart: '2026-01-01', servedSince: '2026-01-01' });

    expect(
      await inventory.update(
        created.value.id,
        update({ serviceTermChange: { kind: 'SET', parts: { years: 0, months: 12, days: 0 } } }),
      ),
    ).toMatchObject({ ok: false, error: { code: 'INVENTORY_SERVICE_TERM_INVALID' } });
  });

  it('returns to storage once the receipt date moves the period start', async () => {
    const { inventory, repository, sqlite, post } = createWriteServices();
    const created = await inventory.create(create());
    if (!created.ok) throw new Error('fixture');
    await post(created.value.id, { typeId: 'opening', date: '2026-01-01' });
    startService(sqlite, { id: created.value.id, periodStart: '2026-01-01', servedSince: '2026-01-01' });

    const operationId = (sqlite.prepare('SELECT id FROM operations').get() as { id: string }).id;
    const operations = new PostOperation(
      new SqliteOperationRepository(sqlite),
      new SqliteOperationTypeRepository(sqlite),
      new SqliteDocumentTypeRepository(sqlite),
      operationClock,
    );
    const holder = { locationId: 'loc-1', personId: null };
    const edited = await operations.update(operationId, {
      operationTypeId: 'opening',
      state: 'POSTED',
      operationDate: '2026-02-01',
      note: null,
      documentId: null,
      source: null,
      destination: holder,
      lines: [{ inventoryItemId: created.value.id, quantityMilli: 1000, serviceOperationId: null }],
    });
    expect(edited.ok).toBe(true);

    expect(await summaryOf(repository, created.value.id)).toMatchObject({ serviceState: { kind: 'STORED' } });
  });
});
