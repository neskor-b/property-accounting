import { describe, expect, it } from 'vitest';
import { emptyMapping, type FieldSource } from '../../src/domain/excel-import/import-fields';
import { reconcileStatement } from '../../src/domain/excel-import/reconcile-statement';
import type {
  RegistryCard,
  StatementCatalog,
} from '../../src/domain/excel-import/statement-matching';
import { readStatementRows } from '../../src/domain/excel-import/statement-rows';
import type { ImportCell } from '../../src/domain/excel-import/import-cell';

const column = (index: number): FieldSource => ({ kind: 'COLUMN', column: index });

function card(
  id: string,
  nomenclatureNumber: string,
  name: string,
  overrides: Partial<RegistryCard> = {},
): RegistryCard {
  return {
    id,
    nomenclatureNumber,
    inventoryNumber: null,
    name,
    unit: 'шт.',
    unitPriceMinor: 10000,
    isActive: true,
    origin: 'REGISTRY',
    firstRow: null,
    sheet: null,
    bookId: null,
    categoryId: null,
    sourceId: null,
    ...overrides,
  };
}

const catalog: StatementCatalog = {
  cards: [
    card('c1', 'INV-1', 'Шолом'),
    card('c2', 'INV-2', 'Бронежилет'),
    card('c3', 'INV-3', 'Аптечка'),
    card('c4', 'INV-4', 'Аптечка', { unitPriceMinor: 20000 }),
  ],
  holders: [
    {
      cardId: 'c1',
      locationId: 'l1',
      personId: 'p1',
      quantityMilli: 120000,
      storageQuantityMilli: 120000,
    },
    {
      cardId: 'c2',
      locationId: 'l1',
      personId: null,
      quantityMilli: 5000,
      storageQuantityMilli: 5000,
    },
    {
      cardId: 'c3',
      locationId: 'l1',
      personId: null,
      quantityMilli: 1000,
      storageQuantityMilli: 1000,
    },
  ],
  references: {
    LOCATION: [
      { id: 'l1', name: 'Склад', isActive: true },
      { id: 'l2', name: 'Підрозділ А', isActive: true },
    ],
    PERSON: [{ id: 'p1', name: 'Іваненко', isActive: true }],
    BOOK: [],
    CATEGORY: [],
    SOURCE: [],
  },
};

const cardMapping = {
  ...emptyMapping,
  NOMENCLATURE_NUMBER: column(0),
  NAME: column(1),
  QUANTITY: column(2),
};

function run(
  lines: ImportCell[][],
  mapping = cardMapping,
  statementCatalog: StatementCatalog = catalog,
) {
  const rows = readStatementRows({
    rows: lines.map((cells, position) => ({ row: position + 2, cells })),
    mapping,
    overrides: [],
  });
  return reconcileStatement({ rows, mapping, catalog: statementCatalog });
}

describe('reconcileStatement', () => {
  it('reports 125 in the file against 120 in the registry', () => {
    const result = run([['INV-1', 'Шолом', 125]]);
    expect(result.lines[0]).toMatchObject({
      status: 'FILE_MORE',
      nomenclatureNumber: 'INV-1',
      fileQuantityMilli: 125000,
      systemQuantityMilli: 120000,
      differenceMilli: 5000,
    });
    expect(result.totals).toEqual([
      {
        unit: 'шт.',
        fileQuantityMilli: 125000,
        systemQuantityMilli: 120000,
        differenceMilli: 5000,
      },
    ]);
    expect(result.counts.fileMore).toBe(1);
  });

  it('lists registry cards with a positive balance that the file never mentions', () => {
    const result = run([['INV-1', 'Шолом', 125]]);
    expect(result.registryOnly.map((entry) => entry.nomenclatureNumber)).toEqual([
      'INV-2',
      'INV-3',
    ]);
  });

  it('tells a match from a registry surplus', () => {
    const result = run([
      ['INV-1', 'Шолом', 120],
      ['INV-2', 'Бронежилет', 3],
    ]);
    expect(result.lines.map((line) => line.status)).toEqual(['MATCH', 'SYSTEM_MORE']);
    expect(result.lines.map((line) => line.differenceMilli)).toEqual([0, -2000]);
  });

  it('flags a number that exists only in the file and hints a card of the same name', () => {
    const result = run([['INV-9', 'Шолом', 2]]);
    expect(result.lines[0]).toMatchObject({
      status: 'ONLY_IN_FILE',
      systemQuantityMilli: 0,
      similar: ['INV-1'],
    });
    expect(result.counts.onlyInFile).toBe(1);
  });

  it('sums repeated rows of one card and reports the repeat', () => {
    const result = run([
      ['INV-1', 'Шолом', 100],
      ['INV-1', 'Шолом', 25],
    ]);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatchObject({ fileQuantityMilli: 125000, rows: [2, 3] });
    expect(result.duplicates).toEqual([{ label: 'INV-1', rows: [2, 3] }]);
    expect(result.counts.duplicatedInFile).toBe(1);
  });

  it('highlights a name that differs from the card with the same number', () => {
    const result = run([['INV-1', 'Каска', 120]]);
    expect(result.lines[0]).toMatchObject({ status: 'MATCH', nameDiffers: true });
  });

  it('recognises a row without a number by its name and reports ambiguity', () => {
    const mapping = { ...emptyMapping, NAME: column(0), QUANTITY: column(1) };
    const result = run(
      [
        ['шолом', 120],
        ['Аптечка', 1],
      ],
      mapping,
    );
    expect(result.lines[0]).toMatchObject({ status: 'MATCH', nomenclatureNumber: 'INV-1' });
    expect(result.lines[1]).toMatchObject({
      status: 'AMBIGUOUS',
      candidates: ['INV-3', 'INV-4'],
    });
    expect(result.registryOnly.map((entry) => entry.nomenclatureNumber)).toEqual(['INV-2']);
  });

  it('names rows it cannot read', () => {
    const result = run([
      ['INV-1', 'Шолом', null],
      ['INV-1', 'Шолом', 'abc'],
      ['', '', 5],
    ]);
    expect(result.unreadable.map((entry) => entry.reason)).toEqual([
      'MISSING_QUANTITY',
      'INVALID_QUANTITY',
      'MISSING_IDENTITY',
    ]);
    expect(result.lines).toEqual([]);
  });

  it('refuses to count an archived card', () => {
    const archived = {
      ...catalog,
      cards: [...catalog.cards, card('c5', 'INV-5', 'Старе', { isActive: false })],
    };
    const result = run([['INV-5', 'Старе', 1]], cardMapping, archived);
    expect(result.lines[0]).toMatchObject({ status: 'ARCHIVED', nomenclatureNumber: 'INV-5' });
    expect(result.counts.archived).toBe(1);
  });

  describe('by inventory number', () => {
    const inventoryCatalog: StatementCatalog = {
      ...catalog,
      cards: [
        card('c1', 'INV-1', 'Шолом', { inventoryNumber: '000125' }),
        card('c2', 'INV-2', 'Бронежилет', { inventoryNumber: 'B-2' }),
      ],
    };
    const inventoryMapping = {
      ...emptyMapping,
      INVENTORY_NUMBER: column(0),
      NAME: column(1),
      QUANTITY: column(2),
    };
    const bothMapping = { ...inventoryMapping, NOMENCLATURE_NUMBER: column(3) };

    it('reconciles a file that names cards by the inventory number alone', () => {
      const result = run([['000125', 'Шолом', 120]], inventoryMapping, inventoryCatalog);
      expect(result.lines[0]).toMatchObject({
        status: 'MATCH',
        nomenclatureNumber: 'INV-1',
        inventoryNumber: '000125',
      });
    });

    it('lists a row whose numbers name different cards as a conflict, never counted', () => {
      const result = run([['B-2', 'Шолом', 7, 'INV-1']], bothMapping, inventoryCatalog);
      expect(result.lines[0]).toMatchObject({
        status: 'IDENTITY_CONFLICT',
        nomenclatureNumber: 'INV-1',
        inventoryNumber: 'B-2',
        candidates: ['INV-1', 'INV-2'],
        systemQuantityMilli: 0,
      });
      expect(result.counts.conflicts).toBe(1);
      expect(result.totals).toEqual([]);
      expect(result.registryOnly).toEqual([]);
    });

    it('reports a number cell that lost leading zeros instead of counting it', () => {
      const result = run([[125, 'Шолом', 1]], inventoryMapping, inventoryCatalog);
      expect(result.lines[0]).toMatchObject({
        status: 'NUMBER_CELL_LOOKALIKE',
        inventoryNumber: '125',
        candidates: ['INV-1'],
        systemQuantityMilli: 0,
      });
      expect(result.counts.numberCellLookalikes).toBe(1);
      expect(result.totals).toEqual([]);
    });

    it('labels an unknown inventory number as only in the file', () => {
      const result = run([['X-9', 'Шолом', 1]], inventoryMapping, inventoryCatalog);
      expect(result.lines[0]).toMatchObject({
        status: 'ONLY_IN_FILE',
        nomenclatureNumber: '',
        inventoryNumber: 'X-9',
        similar: ['INV-1'],
      });
    });
  });

  describe('per holder', () => {
    const holderMapping = {
      ...cardMapping,
      LOCATION: column(3),
      PERSON: column(4),
    };

    it('compares the quantity of the named holder', () => {
      const result = run([['INV-1', 'Шолом', 100, 'Склад', 'Іваненко']], holderMapping);
      expect(result.lines).toHaveLength(1);
      expect(result.lines[0]).toMatchObject({
        status: 'SYSTEM_MORE',
        holder: { location: 'Склад', person: 'Іваненко' },
        systemQuantityMilli: 120000,
        differenceMilli: -20000,
      });
    });

    it('adds a registry holder the file does not list as a surplus line', () => {
      const result = run([['INV-1', 'Шолом', 5, 'Підрозділ А', '']], holderMapping);
      expect(result.lines.map((line) => line.status)).toEqual(['FILE_MORE', 'SYSTEM_MORE']);
      expect(result.lines[1]).toMatchObject({
        holder: { location: 'Склад', person: 'Іваненко' },
        fileQuantityMilli: 0,
        systemQuantityMilli: 120000,
      });
    });

    it('treats a place the registry does not know as only in the file', () => {
      const result = run([['INV-1', 'Шолом', 1, 'Невідомий', '']], holderMapping);
      expect(result.lines.map((line) => line.status)).toEqual(['ONLY_IN_FILE', 'SYSTEM_MORE']);
    });
  });
});
