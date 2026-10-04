import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CancelInventoryService } from '../../src/application/use-cases/inventory/cancel-inventory-service';
import { StartInventoryService } from '../../src/application/use-cases/inventory/start-inventory-service';
import { PostOperation } from '../../src/application/use-cases/operations/post-operation';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteInventoryRepository } from '../../src/infrastructure/database/sqlite-catalog-repositories';
import { SqliteDocumentTypeRepository } from '../../src/infrastructure/database/sqlite-document-type-repository';
import { SqliteInventoryCardWriter } from '../../src/infrastructure/database/sqlite-inventory-card-writer';
import { SqliteOperationRepository } from '../../src/infrastructure/database/sqlite-operation-repository';
import { SqliteOperationTypeRepository } from '../../src/infrastructure/database/sqlite-operation-type-repository';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { seedConfiguration } from '../support/seed-configuration';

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
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-service-start-'));
  directories.add(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  contexts.push(context);
  const sqlite = context.sqlite;
  seedConfiguration(sqlite);
  sqlite.exec(`
    INSERT INTO operation_types (id, name, primitive, basis_document_required)
      VALUES ('free-outgoing', 'Вибуття без підстави', 'OUTGOING', 0);
    INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад');
    INSERT INTO inventory_categories (id, name) VALUES ('cat-1', 'Меблі'), ('cat-2', 'Техніка');
  `);
  const clock = { createId: randomUUID, now: () => new Date().toISOString(), today: () => today };
  const repository = new SqliteInventoryRepository(sqlite, clock);
  const transactions = new SqliteTransactionRunner(sqlite);
  const writer = new SqliteInventoryCardWriter();
  const start = new StartInventoryService(transactions, writer, repository, clock);
  const cancel = new CancelInventoryService(transactions, writer, clock);
  const operations = new PostOperation(
    new SqliteOperationRepository(sqlite),
    new SqliteOperationTypeRepository(sqlite),
    new SqliteDocumentTypeRepository(sqlite),
  );
  let sequence = 0;
  function addCard(categoryId: string | null = null): string {
    sequence += 1;
    const id = `card-${sequence}`;
    sqlite
      .prepare(`INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor) VALUES (?, ?, 'Стіл', 'шт.', 1000)`)
      .run(id, `N-${sequence}`);
    if (categoryId) {
      sqlite.prepare('INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES (?, ?)').run(id, categoryId);
    }
    return id;
  }
  async function post(cardId: string, input: { readonly typeId: 'opening' | 'free-outgoing'; readonly date: string }): Promise<void> {
    const holder = { locationId: 'loc-1', personId: null };
    const isIncoming = input.typeId === 'opening';
    const result = await operations.execute({
      operationTypeId: input.typeId,
      state: 'POSTED',
      operationDate: input.date,
      note: null,
      documentId: null,
      source: isIncoming ? null : holder,
      destination: isIncoming ? holder : null,
      lines: [{ inventoryItemId: cardId, quantityMilli: 1000 }],
    });
    if (!result.ok) {
      throw new Error(`post: ${result.error.code}`);
    }
  }
  function storedStarts(): readonly { readonly id: string; readonly periodStart: string; readonly servedSince: string }[] {
    return sqlite
      .prepare(
        `SELECT inventory_item_id AS id, period_start_date AS periodStart, served_since_date AS servedSince
         FROM inventory_item_service_starts ORDER BY inventory_item_id`,
      )
      .all() as { id: string; periodStart: string; servedSince: string }[];
  }
  async function stateOf(id: string) {
    return (await repository.getCard(id))?.serviceState;
  }
  return { repository, start, cancel, addCard, post, storedStarts, stateOf };
}

describe('starting inventory service', () => {
  it('starts stored cards and skips the rest with reasons', async () => {
    const { start, addCard, post, storedStarts } = setup();
    const stored = addCard();
    await post(stored, { typeId: 'opening', date: '2026-01-01' });
    const inService = addCard();
    await post(inService, { typeId: 'opening', date: '2026-02-01' });
    expect(await start.execute({ target: { kind: 'IDS', ids: [inService] }, servedSince: '2026-02-01' })).toMatchObject({ ok: true });
    const empty = addCard();

    const result = await start.execute({ target: { kind: 'IDS', ids: [stored, inService, empty] }, servedSince: '2026-03-01' });

    expect(result).toEqual({
      ok: true,
      value: {
        startedIds: [stored],
        skipped: [
          { inventoryItemId: inService, inventoryNumber: 'N-2', reason: 'ALREADY_IN_SERVICE' },
          { inventoryItemId: empty, inventoryNumber: 'N-3', reason: 'ZERO_BALANCE' },
        ],
      },
    });
    expect(storedStarts()).toEqual([
      { id: stored, periodStart: '2026-01-01', servedSince: '2026-03-01' },
      { id: inService, periodStart: '2026-02-01', servedSince: '2026-02-01' },
    ]);
  });

  it('skips a card withdrawn from service as having zero balance', async () => {
    const { start, addCard, post } = setup();
    const withdrawn = addCard();
    await post(withdrawn, { typeId: 'opening', date: '2026-01-01' });
    await start.execute({ target: { kind: 'IDS', ids: [withdrawn] }, servedSince: '2026-01-01' });
    await post(withdrawn, { typeId: 'free-outgoing', date: '2026-05-01' });

    expect(await start.execute({ target: { kind: 'IDS', ids: [withdrawn] }, servedSince: today })).toEqual({
      ok: true,
      value: { startedIds: [], skipped: [{ inventoryItemId: withdrawn, inventoryNumber: 'N-1', reason: 'ZERO_BALANCE' }] },
    });
  });

  it('starts exactly the filtered selection', async () => {
    const { repository, start, addCard, post, storedStarts } = setup();
    const furniture = [addCard('cat-1'), addCard('cat-1')];
    const equipment = addCard('cat-2');
    for (const id of [...furniture, equipment]) {
      await post(id, { typeId: 'opening', date: '2026-01-01' });
    }
    const filters = { query: '', categoryId: 'cat-1' };
    const page = await repository.search({ ...filters, limit: 200, offset: 0 });

    const result = await start.execute({ target: { kind: 'FILTER', filters }, servedSince: '2026-06-01' });

    expect(page.items.map((summary) => summary.id)).toEqual(furniture);
    expect(result).toEqual({ ok: true, value: { startedIds: furniture, skipped: [] } });
    expect(storedStarts().map((stored) => stored.id)).toEqual(furniture);
  });

  it('starts exactly the filtered selection under a service state filter', async () => {
    const { repository, start, addCard, post, storedStarts } = setup();
    const ids = [addCard('cat-1'), addCard('cat-1'), addCard('cat-1')];
    for (const id of ids) {
      await post(id, { typeId: 'opening', date: '2026-01-01' });
    }
    await start.execute({ target: { kind: 'IDS', ids: [ids[1]] }, servedSince: '2026-02-01' });
    const filters = { query: '', categoryId: 'cat-1', serviceState: 'STORED' } as const;
    const page = await repository.search({ ...filters, limit: 200, offset: 0 });

    const result = await start.execute({ target: { kind: 'FILTER', filters }, servedSince: '2026-06-01' });

    expect(page.items.map((summary) => summary.id)).toEqual([ids[0], ids[2]]);
    expect(result).toEqual({ ok: true, value: { startedIds: [ids[0], ids[2]], skipped: [] } });
    expect(storedStarts().map((stored) => stored.id)).toEqual(ids);
  });

  it('refuses a future date', async () => {
    const { start, addCard, post, storedStarts } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2026-01-01' });

    expect(await start.execute({ target: { kind: 'IDS', ids: [id] }, servedSince: '2026-10-05' })).toEqual({
      ok: false,
      error: {
        code: 'INVENTORY_SERVICE_DATE_INVALID',
        message: 'Дата початку експлуатації має бути коректною і не пізніше сьогодні',
      },
    });
    expect(storedStarts()).toEqual([]);
  });

  it('accepts a date before the period start', async () => {
    const { start, addCard, post, stateOf } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2026-01-01' });

    await start.execute({ target: { kind: 'IDS', ids: [id] }, servedSince: '2025-06-01' });

    expect(await stateOf(id)).toMatchObject({ kind: 'IN_SERVICE', since: '2025-06-01' });
  });

  it('refuses an unknown id without starting any card', async () => {
    const { start, addCard, post, storedStarts } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2026-01-01' });

    expect(await start.execute({ target: { kind: 'IDS', ids: [id, 'missing'] }, servedSince: today })).toEqual({
      ok: false,
      error: {
        code: 'CATALOG_RECORD_NOT_FOUND',
        message: 'Картку майна не знайдено',
        recordType: 'INVENTORY_ITEM',
        recordId: 'missing',
      },
    });
    expect(storedStarts()).toEqual([]);
  });

  it('returns to storage after write-off and a new receipt', async () => {
    const { start, addCard, post, stateOf, storedStarts } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2026-01-01' });
    await start.execute({ target: { kind: 'IDS', ids: [id] }, servedSince: '2026-01-01' });
    await post(id, { typeId: 'free-outgoing', date: '2026-03-01' });
    await post(id, { typeId: 'opening', date: '2026-04-01' });

    expect(await stateOf(id)).toEqual({ kind: 'STORED' });

    expect(await start.execute({ target: { kind: 'IDS', ids: [id] }, servedSince: '2026-05-01' })).toEqual({
      ok: true,
      value: { startedIds: [id], skipped: [] },
    });
    expect(storedStarts()).toEqual([{ id, periodStart: '2026-04-01', servedSince: '2026-05-01' }]);
    expect(await stateOf(id)).toMatchObject({ kind: 'IN_SERVICE', since: '2026-05-01' });
  });
});

describe('cancelling inventory service', () => {
  it('cancels a start', async () => {
    const { start, cancel, addCard, post, stateOf, storedStarts } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2026-01-01' });
    await start.execute({ target: { kind: 'IDS', ids: [id] }, servedSince: '2026-02-01' });

    expect(await cancel.execute(id)).toEqual({ ok: true, value: undefined });

    expect(storedStarts()).toEqual([]);
    expect(await stateOf(id)).toEqual({ kind: 'STORED' });
  });

  it('cancels a start of a card withdrawn from service', async () => {
    const { start, cancel, addCard, post, stateOf } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2026-01-01' });
    await start.execute({ target: { kind: 'IDS', ids: [id] }, servedSince: '2026-02-01' });
    await post(id, { typeId: 'free-outgoing', date: '2026-03-01' });

    expect(await cancel.execute(id)).toEqual({ ok: true, value: undefined });
    expect(await stateOf(id)).toEqual({ kind: 'NONE' });
  });

  it('refuses to cancel without a start', async () => {
    const { cancel, addCard, post } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2026-01-01' });

    expect(await cancel.execute(id)).toEqual({
      ok: false,
      error: { code: 'INVENTORY_SERVICE_NOT_STARTED', message: 'Експлуатацію цієї картки не розпочато' },
    });
  });

  it('refuses to cancel a start of an earlier period and keeps it', async () => {
    const { start, cancel, addCard, post, storedStarts } = setup();
    const id = addCard();
    await post(id, { typeId: 'opening', date: '2026-01-01' });
    await start.execute({ target: { kind: 'IDS', ids: [id] }, servedSince: '2026-01-01' });
    await post(id, { typeId: 'free-outgoing', date: '2026-03-01' });
    await post(id, { typeId: 'opening', date: '2026-04-01' });

    expect(await cancel.execute(id)).toMatchObject({ ok: false, error: { code: 'INVENTORY_SERVICE_NOT_STARTED' } });
    expect(storedStarts()).toHaveLength(1);
  });

  it('refuses to cancel an unknown card', async () => {
    const { cancel } = setup();

    expect(await cancel.execute('missing')).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'INVENTORY_ITEM', recordId: 'missing' },
    });
  });
});
