import { describe, expect, it } from 'vitest';
import {
  CardIndex,
  type MatchableCard,
  type StatementIdentity,
} from '../../src/domain/excel-import/statement-matching';

function card(
  id: string,
  nomenclatureNumber: string,
  inventoryNumber: string | null,
  overrides: Partial<MatchableCard> = {},
): MatchableCard {
  return {
    id,
    nomenclatureNumber,
    inventoryNumber,
    name: 'Шолом',
    unit: 'шт.',
    unitPriceMinor: 10000,
    isActive: true,
    origin: 'REGISTRY',
    firstRow: null,
    ...overrides,
  };
}

const identity = (fields: Partial<StatementIdentity>): StatementIdentity => ({
  nomenclatureNumber: '',
  inventoryNumber: '',
  name: '',
  unit: '',
  priceMinor: null,
  numberCellFields: [],
  ...fields,
});

const withInventory = card('c1', 'NOM-1', '000125');
const withoutInventory = card('c2', 'NOM-2', null, { name: 'Бронежилет' });
const archived = card('c3', 'NOM-3', 'ARCH-1', { isActive: false, name: 'Старе' });
const index = new CardIndex([withInventory, withoutInventory, archived]);

describe('CardIndex.match — inventory number', () => {
  it('finds a card by the inventory number alone', () => {
    expect(index.match(identity({ inventoryNumber: '000125' }))).toEqual({
      kind: 'FOUND',
      card: withInventory,
    });
  });

  it('compares the inventory number exactly: no leading zeros dropped, no case folded', () => {
    expect(index.match(identity({ inventoryNumber: '125' })).kind).toBe('NOT_FOUND');
    const lower = new CardIndex([card('c9', 'NOM-9', 'INV-A')]);
    expect(lower.match(identity({ inventoryNumber: 'inv-a' })).kind).toBe('NOT_FOUND');
  });

  it('keeps a long numeric inventory number as text', () => {
    const long = card('c8', 'NOM-8', '12345678901234567890');
    const longIndex = new CardIndex([long]);
    expect(longIndex.match(identity({ inventoryNumber: '12345678901234567890' }))).toEqual({
      kind: 'FOUND',
      card: long,
    });
    expect(longIndex.match(identity({ inventoryNumber: '12345678901234567000' })).kind).toBe(
      'NOT_FOUND',
    );
  });

  it('finds the card when both numbers name the same card', () => {
    expect(
      index.match(identity({ nomenclatureNumber: 'NOM-1', inventoryNumber: '000125' })),
    ).toEqual({ kind: 'FOUND', card: withInventory });
  });

  it('reports an identity conflict when the two numbers name different cards', () => {
    expect(
      index.match(identity({ nomenclatureNumber: 'NOM-2', inventoryNumber: '000125' })),
    ).toEqual({
      kind: 'IDENTITY_CONFLICT',
      nomenclatureNumber: 'NOM-2',
      inventoryNumber: '000125',
      candidates: [withoutInventory, withInventory],
    });
  });

  it('accepts an unknown inventory number as addable when the card has none', () => {
    expect(
      index.match(identity({ nomenclatureNumber: 'NOM-2', inventoryNumber: 'NEW-7' })),
    ).toEqual({ kind: 'FOUND', card: withoutInventory });
  });

  it('reports a conflict when the card already has a different inventory number', () => {
    expect(
      index.match(identity({ nomenclatureNumber: 'NOM-1', inventoryNumber: 'NEW-7' })),
    ).toEqual({
      kind: 'IDENTITY_CONFLICT',
      nomenclatureNumber: 'NOM-1',
      inventoryNumber: 'NEW-7',
      candidates: [withInventory],
    });
  });

  it('reports a conflict when the inventory number finds a card of another nomenclature number', () => {
    expect(
      index.match(identity({ nomenclatureNumber: 'NOM-NEW', inventoryNumber: '000125' })),
    ).toEqual({
      kind: 'IDENTITY_CONFLICT',
      nomenclatureNumber: 'NOM-NEW',
      inventoryNumber: '000125',
      candidates: [withInventory],
    });
  });

  it('reports an archived card found by the inventory number, never matches it', () => {
    expect(index.match(identity({ inventoryNumber: 'ARCH-1' }))).toEqual({
      kind: 'ARCHIVED',
      card: archived,
    });
  });

  it('never trades an unknown inventory number for a name match', () => {
    expect(index.match(identity({ inventoryNumber: 'UNKNOWN', name: 'Бронежилет' }))).toEqual({
      kind: 'NOT_FOUND',
      similar: [withoutInventory],
    });
  });

  it('falls back to the name only when the row has neither number', () => {
    expect(index.match(identity({ name: 'бронежилет' }))).toEqual({
      kind: 'FOUND',
      card: withoutInventory,
    });
  });

  it('flags a number cell that equals a card number up to leading zeros', () => {
    expect(
      index.match(identity({ inventoryNumber: '125', numberCellFields: ['INVENTORY_NUMBER'] })),
    ).toEqual({
      kind: 'NUMBER_CELL_LOOKALIKE',
      field: 'INVENTORY_NUMBER',
      fileNumber: '125',
      candidates: [withInventory],
    });
    const nomenclature = new CardIndex([card('c7', '00777', null)]);
    expect(
      nomenclature.match(
        identity({ nomenclatureNumber: '777', numberCellFields: ['NOMENCLATURE_NUMBER'] }),
      ),
    ).toMatchObject({ kind: 'NUMBER_CELL_LOOKALIKE', field: 'NOMENCLATURE_NUMBER' });
  });

  it('flags a lookalike of an archived card too', () => {
    const zeros = new CardIndex([card('c6', 'N-6', '0042', { isActive: false })]);
    expect(
      zeros.match(identity({ inventoryNumber: '42', numberCellFields: ['INVENTORY_NUMBER'] })).kind,
    ).toBe('NUMBER_CELL_LOOKALIKE');
  });

  it('keeps an ordinary number cell working: exact match, or unknown without a lookalike', () => {
    const plain = new CardIndex([card('c5', 'N-5', '10001')]);
    expect(
      plain.match(identity({ inventoryNumber: '10001', numberCellFields: ['INVENTORY_NUMBER'] }))
        .kind,
    ).toBe('FOUND');
    expect(
      plain.match(identity({ inventoryNumber: '10002', numberCellFields: ['INVENTORY_NUMBER'] }))
        .kind,
    ).toBe('NOT_FOUND');
  });

  it('never flags a text cell: leading zeros there are the user’s', () => {
    expect(index.match(identity({ inventoryNumber: '125' })).kind).toBe('NOT_FOUND');
  });

  it('accepts a nomenclature number for a card the file creates without one', () => {
    const fileIndex = new CardIndex([]);
    const created = card('file:0', '', 'INV-F', { origin: 'FILE', firstRow: 2 });
    fileIndex.add(created);
    expect(
      fileIndex.match(identity({ nomenclatureNumber: 'NOM-F', inventoryNumber: 'INV-F' })),
    ).toEqual({ kind: 'FOUND', card: created });
  });

  it('makes a card the file creates findable by its inventory number', () => {
    const fileIndex = new CardIndex([]);
    const created = card('file:0', 'NOM-F', 'INV-F', { origin: 'FILE', firstRow: 2 });
    fileIndex.add(created);
    expect(fileIndex.match(identity({ inventoryNumber: 'INV-F' }))).toEqual({
      kind: 'FOUND',
      card: created,
    });
  });
});
