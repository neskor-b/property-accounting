import {
  createInventory,
  inventoryCard,
  inventoryExportRows,
  searchInventory,
  type TestInventory,
} from '../support/create-inventory';
import { createOperationCommands, createOperationFixture } from '../support/operation-fixture';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  InventoryCreateRequest as CreateInventoryInput,
  InventoryUpdateRequest,
} from '../../src/shared/inventory/contract';
import { formatServicePeriod } from '../../src/domain/inventory/inventory-service-term';
import type { OperationDraft } from '../../src/domain/operations/operations';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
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

function setup(cardDay = today) {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-term-'));
  directories.add(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  contexts.push(context);
  const sqlite = context.sqlite;
  seedConfiguration(sqlite);
  sqlite.exec(`
    INSERT INTO operation_types (id, name, primitive, basis_document_required)
      VALUES ('free-outgoing', 'Вибуття без підстави', 'OUTGOING', 0),
             ('commissioning', 'Введення в експлуатацію', 'COMMISSION', 0),
             ('decommissioning', 'Повернення на зберігання', 'DECOMMISSION', 0),
             ('free-transfer', 'Передача без підстави', 'TRANSFER', 0);
    INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад'), ('loc-2', 'Підрозділ А');
    INSERT INTO responsible_people (id, name) VALUES ('person-petro', 'Петро');
  `);
  const repository = createInventory(sqlite, {
    createId: randomUUID,
    now: () => new Date().toISOString(),
    today: () => cardDay,
  });
  const operations = createOperationCommands(createOperationFixture(sqlite), operationClock);
  let sequence = 0;
  function addCard(name = 'Стіл'): string {
    sequence += 1;
    const id = `card-${sequence}`;
    sqlite
      .prepare(
        `INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor) VALUES (?, ?, ?, 'шт.', 1000)`,
      )
      .run(id, `N-${sequence}`, name);
    return id;
  }
  type Holder = { readonly locationId: string; readonly personId: string | null };
  const storage: Holder = { locationId: 'loc-1', personId: null };
  const petro: Holder = { locationId: 'loc-2', personId: 'person-petro' };

  async function post(
    cardId: string,
    input: {
      readonly typeId: string;
      readonly date: string;
      readonly state?: OperationDraft['state'];
      readonly quantityMilli?: number;
      readonly holder?: Holder;
      readonly destination?: Holder;
      readonly servedSince?: string | null;
    },
  ): Promise<string> {
    const holder = input.holder ?? storage;
    const isIncoming = input.typeId === 'opening';
    const isOutgoing = input.typeId === 'free-outgoing';
    const result = await operations.post({
      operationTypeId: input.typeId,
      state: input.state ?? 'POSTED',
      operationDate: input.date,
      note: null,
      documentId: null,
      source: isIncoming ? null : holder,
      destination: isOutgoing ? null : (input.destination ?? holder),
      lines: [
        {
          inventoryItemId: cardId,
          quantityMilli: input.quantityMilli ?? 1000,
          servedSince: input.servedSince ?? null,
        },
      ],
    });
    if (!result.ok) {
      throw new Error(`post: ${result.error.code}`);
    }
    return result.value.id;
  }
  return { sqlite, repository, addCard, post, storage, petro };
}

async function summaryOf(repository: TestInventory, id: string) {
  const page = await searchInventory(repository, {
    query: '',
    ids: [id],
    state: 'ALL',
    limit: 1,
    offset: 0,
  });
  return page.items[0];
}

const stockQuantity = 25_000;

/** The worked example of the spec: 25 on hand, 10 launched on 27.09 and 10 more on 01.10. */
async function launchTwenty(base: ReturnType<typeof setup>, cardId: string) {
  await base.post(cardId, {
    typeId: 'opening',
    date: '2026-09-01',
    quantityMilli: stockQuantity,
    holder: base.petro,
  });
  const first = await base.post(cardId, {
    typeId: 'commissioning',
    date: '2026-09-27',
    quantityMilli: 10_000,
    holder: base.petro,
  });
  const second = await base.post(cardId, {
    typeId: 'commissioning',
    date: '2026-10-01',
    quantityMilli: 10_000,
    holder: base.petro,
  });
  return { first, second };
}

describe('service state reads', () => {
  it('shows no state for a card without balance', async () => {
    const { repository, addCard } = setup();
    const id = addCard();

    expect(await summaryOf(repository, id)).toMatchObject({
      serviceState: { kind: 'NONE' },
      serviceStateText: '—',
    });
  });

  it('a received card is stored', async () => {
    const { repository, addCard, post } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2025-06-01' });

    expect(await summaryOf(repository, id)).toMatchObject({
      serviceState: { kind: 'STORED' },
      serviceStateText: 'на зберіганні',
    });
    expect(await inventoryCard(repository, id)).toMatchObject({
      serviceState: { kind: 'STORED' },
      serviceStateText: 'на зберіганні',
    });
  });

  it('summarizes service from shares', async () => {
    const base = setup();
    const id = base.addCard();
    await launchTwenty(base, id);

    const expected = {
      serviceState: {
        kind: 'PARTIAL',
        inServiceMilli: 20_000,
        totalMilli: 25_000,
        since: '2026-09-27',
        term: { years: 0, months: 0, days: 7 },
      },
      serviceStateText: 'в експлуатації: 20 з 25 · найдовше: 7 днів',
    };
    expect(await summaryOf(base.repository, id)).toMatchObject(expected);
    expect(await inventoryCard(base.repository, id)).toMatchObject(expected);
  });

  it('a card whose every share is launched is in service from the oldest launch', async () => {
    const base = setup();
    const id = base.addCard();
    await base.post(id, { typeId: 'opening', date: '2026-09-01', quantityMilli: 2000 });
    await base.post(id, { typeId: 'commissioning', date: '2026-09-27', quantityMilli: 2000 });

    expect(await summaryOf(base.repository, id)).toMatchObject({
      serviceState: { kind: 'IN_SERVICE', since: '2026-09-27' },
      serviceStateText: 'в експлуатації · найдовше: 7 днів',
    });
  });

  it('a share returned to storage leaves the state as stored', async () => {
    const base = setup();
    const id = base.addCard();
    await base.post(id, { typeId: 'opening', date: '2026-09-01' });
    await base.post(id, { typeId: 'commissioning', date: '2026-09-27' });
    await base.post(id, {
      typeId: 'decommissioning',
      date: '2026-09-30',
      servedSince: '2026-09-27',
    });

    expect(await summaryOf(base.repository, id)).toMatchObject({
      serviceState: { kind: 'STORED' },
    });
  });

  it('a written-off launched share disappears from the state', async () => {
    const base = setup();
    const id = base.addCard();
    await base.post(id, { typeId: 'opening', date: '2026-09-01' });
    await base.post(id, { typeId: 'commissioning', date: '2026-09-27' });
    await base.post(id, { typeId: 'free-outgoing', date: '2026-09-30', servedSince: '2026-09-27' });

    expect(await summaryOf(base.repository, id)).toMatchObject({
      serviceState: { kind: 'NONE' },
      serviceStateText: '—',
    });
  });

  it('ignores draft operations', async () => {
    const { repository, addCard, post } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2025-06-01', state: 'DRAFT' });

    expect(await summaryOf(repository, id)).toMatchObject({ serviceState: { kind: 'NONE' } });
  });
});

describe('card distribution by share', () => {
  it('distributes the card by share', async () => {
    const base = setup();
    const id = base.addCard();
    await launchTwenty(base, id);

    const card = await inventoryCard(base.repository, id);

    expect(card?.holderDistribution).toEqual([
      {
        locationId: 'loc-2',
        locationName: 'Підрозділ А',
        personId: 'person-petro',
        personName: 'Петро',
        servedSince: null,
        serviceText: 'на зберіганні',
        servicePeriodText: null,
        quantityMilli: 5000,
        valueMinor: 5000,
      },
      {
        locationId: 'loc-2',
        locationName: 'Підрозділ А',
        personId: 'person-petro',
        personName: 'Петро',
        servedSince: '2026-09-27',
        serviceText: 'в експлуатації з 27.09.2026 · 7 днів',
        servicePeriodText: '7 днів',
        quantityMilli: 10_000,
        valueMinor: 10_000,
      },
      {
        locationId: 'loc-2',
        locationName: 'Підрозділ А',
        personId: 'person-petro',
        personName: 'Петро',
        servedSince: '2026-10-01',
        serviceText: 'в експлуатації з 01.10.2026 · 3 дні',
        servicePeriodText: '3 дні',
        quantityMilli: 10_000,
        valueMinor: 10_000,
      },
    ]);
  });

  it('card share carries its service period text', async () => {
    const base = setup('2026-10-06');
    const id = base.addCard();
    await base.post(id, { typeId: 'opening', date: '2026-01-01', quantityMilli: 2000 });
    await base.post(id, { typeId: 'commissioning', date: '2026-01-06', quantityMilli: 1000 });

    const card = await inventoryCard(base.repository, id);

    expect(
      card?.holderDistribution.map((share) => [share.servedSince, share.servicePeriodText]),
    ).toEqual([
      [null, null],
      ['2026-01-06', formatServicePeriod('2026-01-06', '2026-10-06')],
    ]);
  });

  it('lists each share of an export row with its own text', async () => {
    const base = setup();
    const id = base.addCard();
    await launchTwenty(base, id);

    const [row] = await inventoryExportRows(base.repository, { query: '' });

    expect(row?.holders.map((holder) => [holder.servedSince, holder.serviceText])).toEqual([
      [null, 'на зберіганні'],
      ['2026-09-27', 'в експлуатації з 27.09.2026 · 7 днів'],
      ['2026-10-01', 'в експлуатації з 01.10.2026 · 3 дні'],
    ]);
    expect(row?.serviceStateText).toBe('в експлуатації: 20 з 25 · найдовше: 7 днів');
  });

  it('dates the history lines by the launch of each side', async () => {
    const base = setup();
    const id = base.addCard();
    const received = await base.post(id, {
      typeId: 'opening',
      date: '2026-09-01',
      quantityMilli: 4000,
    });
    const commissioned = await base.post(id, {
      typeId: 'commissioning',
      date: '2026-09-27',
      quantityMilli: 3000,
    });
    const moved = await base.post(id, {
      typeId: 'free-transfer',
      date: '2026-10-01',
      quantityMilli: 1000,
      servedSince: '2026-09-27',
      destination: base.petro,
    });

    const card = await inventoryCard(base.repository, id);
    const byId = new Map(card?.operationHistory.map((entry) => [entry.id, entry]));

    expect(byId.get(received)).toMatchObject({
      sourceServedSince: null,
      destinationServedSince: null,
    });
    expect(byId.get(commissioned)).toMatchObject({
      sourceServedSince: null,
      destinationServedSince: '2026-09-27',
    });
    expect(byId.get(moved)).toMatchObject({
      quantityMilli: 1000,
      sourceServedSince: '2026-09-27',
      destinationServedSince: '2026-09-27',
    });
  });
});

describe('service state filter', () => {
  async function seedStates(base: ReturnType<typeof setup>) {
    const none = base.addCard();
    const stored = base.addCard();
    await base.post(stored, { typeId: 'opening', date: '2026-01-01' });
    const partial = base.addCard();
    await base.post(partial, { typeId: 'opening', date: '2026-01-01', quantityMilli: 2000 });
    await base.post(partial, { typeId: 'commissioning', date: '2026-02-01', quantityMilli: 1000 });
    const inService = base.addCard();
    await base.post(inService, { typeId: 'opening', date: '2026-01-01' });
    await base.post(inService, { typeId: 'commissioning', date: '2026-02-01' });
    return { none, stored, partial, inService };
  }

  it('filters partially launched cards', async () => {
    const base = setup();
    const cards = await seedStates(base);

    for (const [serviceState, id] of [
      ['STORED', cards.stored],
      ['PARTIAL', cards.partial],
      ['IN_SERVICE', cards.inService],
    ] as const) {
      const page = await searchInventory(base.repository, {
        query: '',
        serviceState,
        limit: 50,
        offset: 0,
      });
      const exported = await inventoryExportRows(base.repository, { query: '', serviceState });

      expect(page.items.map((summary) => summary.id)).toEqual([id]);
      expect(page.total).toBe(1);
      expect(exported.map((row) => row.id)).toEqual([id]);
    }
  });

  it('paginates after the service state filter', async () => {
    const base = setup();
    const ids = [base.addCard(), base.addCard(), base.addCard(), base.addCard(), base.addCard()];
    for (const id of ids) {
      await base.post(id, { typeId: 'opening', date: '2026-01-01' });
    }
    for (const id of ids.filter((_, index) => index === 0 || index === 2)) {
      await base.post(id, { typeId: 'commissioning', date: '2026-01-02' });
    }

    const first = await searchInventory(base.repository, {
      query: '',
      serviceState: 'STORED',
      limit: 2,
      offset: 0,
    });
    const second = await searchInventory(base.repository, {
      query: '',
      serviceState: 'STORED',
      limit: 2,
      offset: 2,
    });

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

    const page = await searchInventory(repository, {
      query: 'стілець',
      serviceState: 'STORED',
      limit: 50,
      offset: 0,
    });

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

    const all = await searchInventory(repository, {
      query: '',
      state: 'ALL',
      limit: 50,
      offset: 0,
    });
    expect(all.items.find((item) => item.id === categorized)).toMatchObject({
      categoryId: 'cat-1',
      categoryName: 'Меблі',
    });
    expect(all.items.find((item) => item.id === plain)).toMatchObject({
      categoryId: null,
      categoryName: null,
    });

    const filtered = await searchInventory(repository, {
      query: '',
      categoryId: 'cat-1',
      state: 'ALL',
      limit: 50,
      offset: 0,
    });
    expect(filtered.items.map((item) => item.id)).toEqual([categorized]);

    const exported = await inventoryExportRows(repository, {
      query: '',
      categoryId: 'cat-1',
      state: 'ALL',
    });
    expect(exported.map((item) => item.id)).toEqual([categorized]);
  });
});

describe('source filter', () => {
  it('filters by source and combines it with the category', async () => {
    const { sqlite, repository, addCard } = setup();
    const both = addCard('Шафа');
    const sourceOnly = addCard('Стілець');
    const neither = addCard('Лампа');
    sqlite.exec(`
      INSERT INTO inventory_categories (id, name) VALUES ('cat-1', 'Меблі');
      INSERT INTO inventory_sources (id, name) VALUES ('src-1', 'Гуманітарна допомога');
      INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES ('${both}', 'cat-1');
      INSERT INTO inventory_item_sources (inventory_item_id, source_id)
        VALUES ('${both}', 'src-1'), ('${sourceOnly}', 'src-1');
    `);
    const page = { query: '', state: 'ALL', limit: 50, offset: 0 } as const;

    const bySource = await searchInventory(repository, { ...page, sourceId: 'src-1' });
    const byBoth = await searchInventory(repository, {
      ...page,
      sourceId: 'src-1',
      categoryId: 'cat-1',
    });
    const exported = await inventoryExportRows(repository, {
      query: '',
      sourceId: 'src-1',
      state: 'ALL',
    });

    expect(bySource.items.map((item) => item.id).sort()).toEqual([both, sourceOnly].sort());
    expect(bySource.items.map((item) => item.id)).not.toContain(neither);
    expect(byBoth.items.map((item) => item.id)).toEqual([both]);
    expect(exported.map((item) => item.id).sort()).toEqual([both, sourceOnly].sort());
  });
});

function createWriteServices() {
  const base = setup();
  const inventory = base.repository;
  base.sqlite.exec(`
    INSERT INTO inventory_categories (id, name) VALUES ('cat-1', 'Меблі'), ('cat-2', 'Техніка');
    INSERT INTO inventory_categories (id, name, is_active) VALUES ('cat-off', 'Застаріла', 0);
    INSERT INTO inventory_sources (id, name) VALUES ('src-1', 'Гуманітарна допомога');
    INSERT INTO inventory_sources (id, name, is_active) VALUES ('src-off', 'Закрите', 0);
  `);
  return { ...base, inventory };
}

const details = {
  nomenclatureNumber: 'INV-1',
  inventoryNumber: null,
  name: 'Шафа',
  unit: 'шт.',
  unitPriceMinor: 5000,
  bookId: null,
  sheet: null,
};
const create = (overrides: Partial<CreateInventoryInput> = {}): CreateInventoryInput => ({
  ...details,
  categoryId: null,
  sourceId: null,
  attachedDocumentId: null,
  ...overrides,
});
const update = (
  overrides: Partial<InventoryUpdateRequest['request']> = {},
): InventoryUpdateRequest['request'] => ({
  ...details,
  categoryId: null,
  sourceId: null,
  ...overrides,
});

function cardCount(sqlite: BetterSqlite3.Database): number {
  return (
    sqlite.prepare('SELECT COUNT(*) AS total FROM inventory_items').get() as { total: number }
  ).total;
}

describe('card writes with category', () => {
  it('creates a card with a category in one transaction', async () => {
    const { inventory } = createWriteServices();

    const created = await inventory.commands.create(create({ categoryId: 'cat-1' }));

    expect(created).toMatchObject({
      ok: true,
      value: { categoryId: 'cat-1', categoryName: 'Меблі' },
    });
  });

  it('refuses an unknown category', async () => {
    const { inventory, sqlite } = createWriteServices();

    const created = await inventory.commands.create(create({ categoryId: 'missing' }));

    expect(created).toMatchObject({
      ok: false,
      error: {
        code: 'CATALOG_RECORD_NOT_FOUND',
        recordType: 'INVENTORY_CATEGORY',
        recordId: 'missing',
      },
    });
    expect(cardCount(sqlite)).toBe(0);
  });

  it('refuses a deactivated category newly chosen', async () => {
    const { inventory } = createWriteServices();

    expect(await inventory.commands.create(create({ categoryId: 'cat-off' }))).toMatchObject({
      ok: false,
      error: { code: 'REFERENCE_INACTIVE', referenceType: 'INVENTORY_CATEGORY' },
    });
  });

  it('keeps a deactivated category already stored on the card', async () => {
    const { inventory, sqlite } = createWriteServices();
    const created = await inventory.commands.create(create({ categoryId: 'cat-1' }));
    if (!created.ok) throw new Error('fixture');
    sqlite.exec("UPDATE inventory_categories SET is_active = 0 WHERE id = 'cat-1'");

    const renamed = await inventory.commands.update({
      id: created.value.id,
      request: update({ categoryId: 'cat-1', name: 'Шафа нова' }),
    });

    expect(renamed).toMatchObject({ ok: true, value: { name: 'Шафа нова', categoryId: 'cat-1' } });
  });

  it('removes the category when the card is saved without one', async () => {
    const { inventory } = createWriteServices();
    const created = await inventory.commands.create(create({ categoryId: 'cat-1' }));
    if (!created.ok) throw new Error('fixture');

    expect(
      await inventory.commands.update({ id: created.value.id, request: update() }),
    ).toMatchObject({
      ok: true,
      value: { categoryId: null, categoryName: null },
    });
  });

  it('refuses a taken nomenclature number, archived cards included', async () => {
    const { inventory, sqlite } = createWriteServices();
    const first = await inventory.commands.create(create());
    if (!first.ok) throw new Error('fixture');
    sqlite.prepare('UPDATE inventory_items SET is_active = 0 WHERE id = ?').run(first.value.id);

    expect(await inventory.commands.create(create())).toMatchObject({
      ok: false,
      error: { code: 'ACTIVE_NOMENCLATURE_NUMBER_EXISTS' },
    });
    expect(cardCount(sqlite)).toBe(1);
  });
});

describe('card writes with source', () => {
  it('creates a card with a source', async () => {
    const { inventory } = createWriteServices();

    const created = await inventory.commands.create(create({ sourceId: 'src-1' }));

    expect(created).toMatchObject({
      ok: true,
      value: { sourceId: 'src-1', sourceName: 'Гуманітарна допомога' },
    });
  });

  it('refuses an unknown source', async () => {
    const { inventory, sqlite } = createWriteServices();

    const created = await inventory.commands.create(create({ sourceId: 'missing' }));

    expect(created).toMatchObject({
      ok: false,
      error: {
        code: 'CATALOG_RECORD_NOT_FOUND',
        recordType: 'INVENTORY_SOURCE',
        recordId: 'missing',
      },
    });
    expect(cardCount(sqlite)).toBe(0);
  });

  it('refuses a deactivated source newly chosen', async () => {
    const { inventory } = createWriteServices();

    expect(await inventory.commands.create(create({ sourceId: 'src-off' }))).toMatchObject({
      ok: false,
      error: { code: 'REFERENCE_INACTIVE', referenceType: 'INVENTORY_SOURCE' },
    });
  });

  it('keeps a deactivated source already stored on the card', async () => {
    const { inventory, sqlite } = createWriteServices();
    const created = await inventory.commands.create(create({ sourceId: 'src-1' }));
    if (!created.ok) throw new Error('fixture');
    sqlite.exec("UPDATE inventory_sources SET is_active = 0 WHERE id = 'src-1'");

    const renamed = await inventory.commands.update({
      id: created.value.id,
      request: update({ sourceId: 'src-1', name: 'Шафа нова' }),
    });

    expect(renamed).toMatchObject({ ok: true, value: { name: 'Шафа нова', sourceId: 'src-1' } });
  });

  it('removes the source when the card is saved without one', async () => {
    const { inventory } = createWriteServices();
    const created = await inventory.commands.create(create({ sourceId: 'src-1' }));
    if (!created.ok) throw new Error('fixture');

    expect(
      await inventory.commands.update({ id: created.value.id, request: update() }),
    ).toMatchObject({ ok: true, value: { sourceId: null, sourceName: null } });
  });

  it('reads no source for a card without one', async () => {
    const { repository, addCard } = createWriteServices();
    const plain = addCard('Стілець');

    const all = await searchInventory(repository, {
      query: '',
      state: 'ALL',
      limit: 50,
      offset: 0,
    });

    expect(all.items.find((item) => item.id === plain)).toMatchObject({
      sourceId: null,
      sourceName: null,
    });
  });
});
