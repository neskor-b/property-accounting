import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { inventoryChannels } from '../../src/shared/inventory/contract';
import { createInventory } from '../support/create-inventory';
import { operationClock } from '../support/operation-clock';
import { createOperationCommands, createOperationFixture } from '../support/operation-fixture';
import { seedConfiguration } from '../support/seed-configuration';

const today = '2026-10-22';
const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

type Holder = { readonly locationId: string; readonly personId: string | null };
const storage: Holder = { locationId: 'loc-1', personId: null };

function setup() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  seedConfiguration(sqlite);
  sqlite.exec(`
    INSERT INTO operation_types (id, name, primitive, basis_document_required)
      VALUES ('commissioning', 'Введення в експлуатацію', 'COMMISSION', 0);
    INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад'), ('loc-2', 'Підрозділ А');
    INSERT INTO responsible_people (id, name) VALUES ('person-a', 'Іваненко'), ('person-b', 'Петренко');
    INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
      VALUES ('card-1', 'N-1', 'Стіл', 'шт.', 1000), ('card-2', 'N-2', 'Лампа', 'шт.', 500);
  `);
  const inventory = createInventory(sqlite, {
    createId: randomUUID,
    now: () => new Date().toISOString(),
    today: () => today,
  });
  const operations = createOperationCommands(createOperationFixture(sqlite), operationClock);

  async function post(input: {
    readonly typeId: string;
    readonly date: string;
    readonly cardId: string;
    readonly holder: Holder;
    readonly quantityMilli: number;
  }) {
    const isIncoming = input.typeId === 'opening';
    const result = await operations.post({
      operationTypeId: input.typeId,
      state: 'POSTED',
      operationDate: input.date,
      note: null,
      documentId: null,
      source: isIncoming ? null : input.holder,
      destination: input.holder,
      lines: [
        { inventoryItemId: input.cardId, quantityMilli: input.quantityMilli, servedSince: null },
      ],
    });
    if (!result.ok) throw new Error(`post: ${result.error.code}`);
  }

  /** Receives the quantity into storage, then commissions it on `servedSince` when there is one. */
  async function receive(
    cardId: string,
    holder: Holder,
    input: { readonly servedSince: string | null; readonly quantityMilli: number },
  ) {
    await post({ typeId: 'opening', date: '2026-01-10', cardId, holder, ...input });
    if (input.servedSince !== null) {
      await post({ typeId: 'commissioning', date: input.servedSince, cardId, holder, ...input });
    }
  }

  async function shares(inventoryItemIds: readonly string[]) {
    const result = await inventory.queries.getShares({ inventoryItemIds });
    if (!result.ok) throw new Error(result.error.code);
    return result.value;
  }
  return { sqlite, inventory, receive, shares };
}

describe('InventoryQueries.getShares', () => {
  it('keeps holders with the same date as separate shares with their own place and person', async () => {
    const { receive, shares } = setup();
    await receive(
      'card-1',
      { locationId: 'loc-1', personId: 'person-a' },
      { servedSince: '2025-03-01', quantityMilli: 2000 },
    );
    await receive(
      'card-1',
      { locationId: 'loc-2', personId: 'person-b' },
      { servedSince: '2025-03-01', quantityMilli: 3000 },
    );

    const result = await shares(['card-1']);

    expect(
      result.map((share) => [share.locationName, share.personName, share.quantityMilli]),
    ).toEqual([
      ['Підрозділ А', 'Петренко', 3000],
      ['Склад', 'Іваненко', 2000],
    ]);
    expect(result.every((share) => share.inventoryItemId === 'card-1')).toBe(true);
    expect(result.every((share) => share.servedSince === '2025-03-01')).toBe(true);
  });

  it('reads storage, several dates and a missing person without inventing a name', async () => {
    const { receive, shares } = setup();
    await receive('card-1', storage, { servedSince: null, quantityMilli: 1000 });
    await receive('card-1', storage, { servedSince: '2024-07-17', quantityMilli: 1000 });
    await receive('card-1', storage, { servedSince: '2026-10-01', quantityMilli: 1000 });

    const result = await shares(['card-1']);

    expect(result.map((share) => share.servedSince).sort()).toEqual([
      '2024-07-17',
      '2026-10-01',
      null,
    ]);
    expect(result.every((share) => share.personId === null && share.personName === null)).toBe(
      true,
    );
    expect(result.find((share) => share.servedSince === null)?.serviceText).toBe('на зберіганні');
  });

  it('reads many cards at once and leaves unknown ids without shares', async () => {
    const { receive, shares } = setup();
    await receive('card-1', storage, { servedSince: null, quantityMilli: 1000 });
    await receive(
      'card-2',
      { locationId: 'loc-2', personId: 'person-a' },
      { servedSince: '2025-03-01', quantityMilli: 4000 },
    );

    const result = await shares(['card-1', 'card-2', 'missing']);

    expect(result.map((share) => share.inventoryItemId).sort()).toEqual(['card-1', 'card-2']);
  });

  it('omits shares with a zero balance', async () => {
    const { sqlite, receive, shares } = setup();
    await receive('card-1', storage, { servedSince: null, quantityMilli: 1000 });
    sqlite.prepare('UPDATE balances SET quantity_milli = 0').run();

    expect(await shares(['card-1'])).toEqual([]);
  });

  it('reads without loading any card or its history', async () => {
    const { inventory, receive, shares } = setup();
    await receive('card-1', storage, { servedSince: null, quantityMilli: 1000 });
    const getCard = vi.spyOn(inventory.reader, 'getCard');

    await shares(['card-1', 'card-2']);

    expect(getCard).not.toHaveBeenCalled();
  });
});

describe('inventory.getShares request schema', () => {
  const schema = inventoryChannels.getShares.request;

  it.each([
    [{ inventoryItemIds: ['a'] }],
    [{ inventoryItemIds: Array.from({ length: 200 }, (_, index) => `id-${index}`) }],
  ])('accepts %j', (request) => {
    expect(schema.safeParse(request).success).toBe(true);
  });

  it.each([
    [{ inventoryItemIds: [] }],
    [{ inventoryItemIds: [''] }],
    [{ inventoryItemIds: ['a', 'a'] }],
    [{ inventoryItemIds: Array.from({ length: 201 }, (_, index) => `id-${index}`) }],
    [{ inventoryItemIds: ['a'], extra: true }],
    [{}],
  ])('rejects %j', (request) => {
    expect(schema.safeParse(request).success).toBe(false);
  });
});
