import { afterEach, describe, expect, it } from 'vitest';
import type { InventoryCreateRequest } from '../../src/shared/inventory/contract';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { createInventory, inventoryCard, searchInventory } from '../support/create-inventory';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  seedConfiguration(context.sqlite);
  return { sqlite: context.sqlite, inventory: createInventory(context.sqlite) };
}

let sequence = 0;
const create = (overrides: Partial<InventoryCreateRequest> = {}): InventoryCreateRequest => {
  sequence += 1;
  return {
    nomenclatureNumber: `NOM-${sequence}`,
    inventoryNumber: null,
    name: 'Шафа',
    unit: 'шт.',
    unitPriceMinor: 5000,
    bookId: null,
    sheet: null,
    categoryId: null,
    sourceId: null,
    attachedDocumentId: null,
    ...overrides,
  };
};

const detailsOf = (request: InventoryCreateRequest, inventoryNumber: string | null) => ({
  nomenclatureNumber: request.nomenclatureNumber,
  inventoryNumber,
  name: request.name,
  unit: request.unit,
  unitPriceMinor: request.unitPriceMinor,
  bookId: null,
  sheet: null,
  categoryId: null,
  sourceId: null,
});

describe('inventory number — optional unique requisite', () => {
  it('allows any number of cards without an inventory number', async () => {
    const { inventory } = fixture();
    for (let index = 0; index < 3; index += 1) {
      expect(await inventory.commands.create(create())).toMatchObject({
        ok: true,
        value: { inventoryNumber: null },
      });
    }
  });

  it('stores the number exactly as text, keeping leading zeros', async () => {
    const { inventory } = fixture();
    const created = await inventory.commands.create(create({ inventoryNumber: '000125' }));
    expect(created).toMatchObject({ ok: true, value: { inventoryNumber: '000125' } });
    const id = created.ok ? created.value.id : '';
    expect((await inventoryCard(inventory, id))?.inventoryNumber).toBe('000125');
  });

  it('trims the number and treats a blank one as absent', async () => {
    const { inventory } = fixture();
    expect(await inventory.commands.create(create({ inventoryNumber: '  A-7  ' }))).toMatchObject({
      ok: true,
      value: { inventoryNumber: 'A-7' },
    });
    expect(await inventory.commands.create(create({ inventoryNumber: '   ' }))).toMatchObject({
      ok: true,
      value: { inventoryNumber: null },
    });
  });

  it('refuses a number held by an active card', async () => {
    const { inventory, sqlite } = fixture();
    await inventory.commands.create(create({ inventoryNumber: '77' }));
    expect(await inventory.commands.create(create({ inventoryNumber: ' 77 ' }))).toMatchObject({
      ok: false,
      error: { code: 'INVENTORY_NUMBER_EXISTS' },
    });
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM inventory_items').get()).toEqual({ n: 1 });
  });

  it('refuses a number held by an archived card', async () => {
    const { inventory } = fixture();
    const first = await inventory.commands.create(create({ inventoryNumber: '88' }));
    expect(await inventory.commands.archive({ id: first.ok ? first.value.id : '' })).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await inventory.commands.create(create({ inventoryNumber: '88' }))).toMatchObject({
      ok: false,
      error: { code: 'INVENTORY_NUMBER_EXISTS' },
    });
  });

  it('lets a card keep its own number on edit and drop it', async () => {
    const { inventory } = fixture();
    const request = create({ inventoryNumber: '99' });
    const created = await inventory.commands.create(request);
    const id = created.ok ? created.value.id : '';
    expect(
      await inventory.commands.update({ id, request: detailsOf(request, '99') }),
    ).toMatchObject({ ok: true, value: { inventoryNumber: '99' } });
    expect(
      await inventory.commands.update({ id, request: detailsOf(request, null) }),
    ).toMatchObject({ ok: true, value: { inventoryNumber: null } });
  });

  it('refuses an edit onto another card number and changes nothing', async () => {
    const { inventory } = fixture();
    await inventory.commands.create(create({ inventoryNumber: '1' }));
    const request = create({ inventoryNumber: '2', name: 'Стіл' });
    const created = await inventory.commands.create(request);
    const id = created.ok ? created.value.id : '';
    const before = await inventoryCard(inventory, id);

    const refused = await inventory.commands.update({
      id,
      request: { ...detailsOf(request, '1'), name: 'Змінена назва' },
    });

    expect(refused).toMatchObject({ ok: false, error: { code: 'INVENTORY_NUMBER_EXISTS' } });
    expect(await inventoryCard(inventory, id)).toEqual(before);
  });

  it('finds a card by its inventory number', async () => {
    const { inventory } = fixture();
    await inventory.commands.create(create({ inventoryNumber: '000125' }));
    await inventory.commands.create(create());
    const page = await searchInventory(inventory, { query: '0001', limit: 50 });
    expect(page.items.map((card) => card.inventoryNumber)).toEqual(['000125']);
  });

  describe('search', () => {
    const numbersOf = (page: { items: readonly { nomenclatureNumber: string }[] }) =>
      page.items.map((card) => card.nomenclatureNumber).sort();

    it('matches fragments of the inventory number, nomenclature number and name', async () => {
      const { inventory } = fixture();
      await inventory.commands.create(
        create({ nomenclatureNumber: 'N-A', inventoryNumber: 'INV-900', name: 'Стіл' }),
      );
      await inventory.commands.create(
        create({ nomenclatureNumber: 'N-900', inventoryNumber: null, name: 'Лампа' }),
      );
      await inventory.commands.create(
        create({ nomenclatureNumber: 'N-C', inventoryNumber: 'X1', name: 'Шафа 900' }),
      );
      await inventory.commands.create(
        create({ nomenclatureNumber: 'N-D', inventoryNumber: 'X2', name: 'Крісло' }),
      );
      expect(numbersOf(await searchInventory(inventory, { query: '900', limit: 50 }))).toEqual([
        'N-900',
        'N-A',
        'N-C',
      ]);
      expect(numbersOf(await searchInventory(inventory, { query: 'inv-9', limit: 50 }))).toEqual([
        'N-A',
      ]);
    });

    it('counts and pages matches by inventory number', async () => {
      const { inventory } = fixture();
      for (let index = 0; index < 5; index += 1) {
        await inventory.commands.create(create({ inventoryNumber: `P-${index}` }));
      }
      await inventory.commands.create(create({ inventoryNumber: 'Q-1' }));
      const first = await searchInventory(inventory, { query: 'P-', limit: 2 });
      const second = await searchInventory(inventory, { query: 'P-', limit: 2, offset: 2 });
      const last = await searchInventory(inventory, { query: 'P-', limit: 2, offset: 4 });
      expect(first.total).toBe(5);
      expect([first.items.length, second.items.length, last.items.length]).toEqual([2, 2, 1]);
      const seen = [...first.items, ...second.items, ...last.items].map((card) => card.id);
      expect(new Set(seen).size).toBe(5);
    });

    it('follows the archive state filter and combines with other conditions', async () => {
      const { inventory } = fixture();
      const active = await inventory.commands.create(create({ inventoryNumber: 'Z-1' }));
      const archived = await inventory.commands.create(create({ inventoryNumber: 'Z-2' }));
      await inventory.commands.create(create({ inventoryNumber: 'Y-3' }));
      await inventory.commands.archive({ id: archived.ok ? archived.value.id : '' });
      const activeId = active.ok ? active.value.id : '';
      const archivedId = archived.ok ? archived.value.id : '';

      const idsOf = (page: { items: readonly { id: string }[] }) => page.items.map((c) => c.id);
      expect(idsOf(await searchInventory(inventory, { query: 'Z-', limit: 50 }))).toEqual([
        activeId,
      ]);
      expect(
        idsOf(await searchInventory(inventory, { query: 'Z-', state: 'ARCHIVED', limit: 50 })),
      ).toEqual([archivedId]);
      expect(
        idsOf(await searchInventory(inventory, { query: 'Z-', state: 'ALL', limit: 50 })).sort(),
      ).toEqual([activeId, archivedId].sort());
      expect(
        idsOf(
          await searchInventory(inventory, {
            query: 'Z-',
            state: 'ALL',
            ids: [archivedId],
            limit: 50,
          }),
        ),
      ).toEqual([archivedId]);
    });
  });
});
