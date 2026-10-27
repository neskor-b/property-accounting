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
});
