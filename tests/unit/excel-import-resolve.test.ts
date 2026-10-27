import { describe, expect, it } from 'vitest';
import type { ImportCell } from '../../src/domain/excel-import/import-cell';
import {
  emptyMapping,
  type ColumnMapping,
  type FieldSource,
} from '../../src/domain/excel-import/import-fields';
import type {
  ExistingCardPolicy,
  ImportDecisions,
} from '../../src/domain/excel-import/import-problems';
import { resolveImport } from '../../src/domain/excel-import/resolve-import';
import type {
  RegistryCard,
  StatementCatalog,
} from '../../src/domain/excel-import/statement-matching';
import type { ValueOverride } from '../../src/domain/excel-import/statement-rows';

const column = (index: number): FieldSource => ({ kind: 'COLUMN', column: index });

const mapping: ColumnMapping = {
  ...emptyMapping,
  NOMENCLATURE_NUMBER: column(0),
  NAME: column(1),
  UNIT: column(2),
  PRICE: column(3),
  QUANTITY: column(4),
  LOCATION: column(5),
  PERSON: column(6),
};

function registryCard(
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

const baseCatalog: StatementCatalog = {
  cards: [],
  holders: [],
  references: {
    LOCATION: [{ id: 'loc-1', name: 'Склад', isActive: true }],
    PERSON: [{ id: 'p-1', name: 'Іваненко', isActive: true }],
    BOOK: [],
    CATEGORY: [],
    SOURCE: [],
  },
};

const noDecisions: ImportDecisions = { rows: [], references: [], enrichments: [] };

type Options = {
  mapping?: ColumnMapping;
  catalog?: StatementCatalog;
  decisions?: ImportDecisions;
  overrides?: ValueOverride[];
  policy?: ExistingCardPolicy;
};

function resolve(lines: ImportCell[][], options: Options = {}) {
  return resolveImport({
    rows: lines.map((cells, position) => ({ row: position + 2, cells })),
    mapping: options.mapping ?? mapping,
    catalog: options.catalog ?? baseCatalog,
    decisions: options.decisions ?? noDecisions,
    overrides: options.overrides ?? [],
    existingCardPolicy: options.policy ?? 'SKIP',
  });
}

/** A valid row: number, name «Шолом», unit, price 100,00, quantity, place «Склад», no person. */
const row = (number: string, quantity: ImportCell = 1, price: ImportCell = 100): ImportCell[] => [
  number,
  'Шолом',
  'шт.',
  price,
  quantity,
  'Склад',
  '',
];

const catalogWith = (cards: RegistryCard[], holders: StatementCatalog['holders'] = []) => ({
  ...baseCatalog,
  cards,
  holders,
});

describe('resolveImport — new cards', () => {
  it('plans one card and one receipt for a clean row', () => {
    const result = resolve([['INV-1', 'Шолом', 'шт.', '1 234,50', 3, 'Склад', 'Іваненко']]);
    expect(result.plan.newCards).toEqual([
      {
        nomenclatureNumber: 'INV-1',
        inventoryNumber: null,
        name: 'Шолом',
        unit: 'шт.',
        unitPriceMinor: 123450,
        sheet: null,
        book: null,
        category: null,
        source: null,
      },
    ]);
    expect(result.plan.receipts).toEqual([
      {
        location: { kind: 'EXISTING', id: 'loc-1' },
        person: { kind: 'EXISTING', id: 'p-1' },
        lines: [{ card: { kind: 'NEW', index: 0 }, quantityMilli: 3000 }],
      },
    ]);
    expect(result.totals).toMatchObject({
      rowsRead: 1,
      rowsImported: 1,
      rowsSkipped: 0,
      newCards: 1,
      receipts: 1,
    });
    expect(result.problems).toEqual([]);
  });

  it('sums repeated rows of the same card and holder', () => {
    const result = resolve([row('INV-1', 2), row('INV-1', 3)]);
    expect(result.plan.newCards).toHaveLength(1);
    expect(result.plan.receipts[0]?.lines).toEqual([
      { card: { kind: 'NEW', index: 0 }, quantityMilli: 5000 },
    ]);
    expect(result.totals.rowsMerged).toBe(1);
  });

  it('gathers cards of one place and person into one receipt', () => {
    const result = resolve([row('INV-1'), row('INV-2')]);
    expect(result.plan.receipts).toHaveLength(1);
    expect(result.plan.receipts[0]?.lines).toHaveLength(2);
  });

  it('creates one generated-number card for rows without a number that share a key', () => {
    const result = resolve([
      ['', 'Аптечка', 'шт.', 50, 1, 'Склад', ''],
      ['', 'аптечка', 'шт.', 50, 2, 'Склад', ''],
    ]);
    expect(result.plan.newCards).toHaveLength(1);
    expect(result.plan.newCards[0]?.nomenclatureNumber).toBeNull();
    expect(result.plan.receipts[0]?.lines[0]?.quantityMilli).toBe(3000);
    expect(result.totals.generatedNumbers).toBe(1);
  });
});

describe('resolveImport — conflicts inside the file', () => {
  it('reports the same number with another price and skips the row by default', () => {
    const result = resolve([row('INV-1', 1, 100), row('INV-1', 1, 200)]);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toMatchObject({
      kind: 'CONFLICTS_WITH_EARLIER_ROW',
      row: 3,
      earlierRow: 2,
      effective: { kind: 'SKIP' },
    });
    expect(result.plan.newCards).toHaveLength(1);
    expect(result.totals.rowsSkipped).toBe(1);
  });

  it('takes the first row’s details when the user says so', () => {
    const result = resolve([row('INV-1', 1, 100), row('INV-1', 4, 200)], {
      decisions: {
        enrichments: [],
        rows: [
          { row: 3, problem: 'CONFLICTS_WITH_EARLIER_ROW', action: { kind: 'USE_FIRST_ROW' } },
        ],
        references: [],
      },
    });
    expect(result.plan.receipts[0]?.lines[0]?.quantityMilli).toBe(5000);
    expect(result.totals.rowsSkipped).toBe(0);
    expect(result.rejectedDecisions.rows).toEqual([]);
  });

  it('warns about different numbers with the same name, unit and price and keeps both', () => {
    const result = resolve([row('INV-1', 2), row('INV-2', 3)]);
    expect(result.problems[0]).toMatchObject({
      kind: 'POSSIBLE_DUPLICATE',
      row: 3,
      candidates: ['INV-1'],
      effective: { kind: 'CREATE_NEW_CARD' },
    });
    expect(result.plan.newCards).toHaveLength(2);
    expect(result.totals.possibleDuplicates).toBe(1);
  });

  it('merges a possible duplicate when the user picks the other card', () => {
    const result = resolve([row('INV-1', 2), row('INV-2', 3)], {
      decisions: {
        enrichments: [],
        rows: [
          {
            row: 3,
            problem: 'POSSIBLE_DUPLICATE',
            action: { kind: 'USE_CARD', nomenclatureNumber: 'INV-1' },
          },
        ],
        references: [],
      },
    });
    expect(result.plan.newCards).toHaveLength(1);
    expect(result.plan.receipts[0]?.lines[0]?.quantityMilli).toBe(5000);
  });
});

describe('resolveImport — cards already in the registry', () => {
  const existing = registryCard('c1', 'INV-1', 'Шолом');

  it('skips them by default so a repeated import changes nothing', () => {
    const result = resolve([row('INV-1', 5)], { catalog: catalogWith([existing]) });
    expect(result.problems[0]).toMatchObject({
      kind: 'EXISTING_CARD',
      nomenclatureNumber: 'INV-1',
      fileQuantityMilli: 5000,
      registryQuantityMilli: 0,
      storageQuantityMilli: 0,
      setToFileDeltaMilli: 5000,
      setToFileBlocked: false,
      detailsDiffer: null,
      effective: { kind: 'SKIP' },
    });
    expect(result.plan.receipts).toEqual([]);
    expect(result.plan.writeOffs).toEqual([]);
    expect(result.plan.newCards).toEqual([]);
    expect(result.totals).toMatchObject({ rowsImported: 0, rowsSkipped: 1 });
  });

  const holder = (quantityMilli: number, storageQuantityMilli = quantityMilli) => ({
    cardId: 'c1',
    locationId: 'loc-1',
    personId: null,
    quantityMilli,
    storageQuantityMilli,
  });

  it('receives only the difference when the file has more, never the whole file quantity', () => {
    const result = resolve([row('INV-1', 20)], {
      catalog: catalogWith([existing], [holder(10000)]),
      policy: 'SET_TO_FILE',
    });
    expect(result.problems[0]).toMatchObject({
      fileQuantityMilli: 20000,
      registryQuantityMilli: 10000,
      setToFileDeltaMilli: 10000,
    });
    expect(result.plan.receipts[0]?.lines).toEqual([
      { card: { kind: 'EXISTING', id: 'c1' }, quantityMilli: 10000 },
    ]);
    expect(result.plan.writeOffs).toEqual([]);
    expect(result.totals.existingCardsIncreased).toBe(1);
  });

  it('writes the difference off storage when the file has less', () => {
    const result = resolve([row('INV-1', 3)], {
      catalog: catalogWith([existing], [holder(4000)]),
      policy: 'SET_TO_FILE',
    });
    expect(result.plan.receipts).toEqual([]);
    expect(result.plan.writeOffs).toEqual([
      {
        location: { kind: 'EXISTING', id: 'loc-1' },
        person: null,
        lines: [{ card: { kind: 'EXISTING', id: 'c1' }, quantityMilli: 1000 }],
      },
    ]);
    expect(result.totals).toMatchObject({ existingCardsDecreased: 1, writeOffs: 1 });
  });

  it('refuses a decrease that would reach into shares in service', () => {
    const result = resolve([row('INV-1', 1)], {
      catalog: catalogWith([existing], [holder(4000, 1000)]),
      policy: 'SET_TO_FILE',
    });
    expect(result.problems[0]).toMatchObject({
      setToFileDeltaMilli: -3000,
      storageQuantityMilli: 1000,
      setToFileBlocked: true,
    });
    expect(result.plan.writeOffs).toEqual([]);
    expect(result.totals.rowsSkipped).toBe(1);
  });

  it('changes nothing when the file and the registry agree', () => {
    const result = resolve([row('INV-1', 4)], {
      catalog: catalogWith([existing], [holder(4000)]),
      policy: 'SET_TO_FILE',
    });
    expect(result.problems[0]).toMatchObject({ setToFileDeltaMilli: 0 });
    expect(result.plan.receipts).toEqual([]);
    expect(result.plan.writeOffs).toEqual([]);
  });

  it('follows a per-row decision over the file policy', () => {
    const decisions: ImportDecisions = {
      rows: [{ row: 2, problem: 'EXISTING_CARD', action: { kind: 'SET_TO_FILE' } }],
      references: [],
      enrichments: [],
    };
    const result = resolve([row('INV-1', 10)], {
      catalog: catalogWith([existing], [holder(4000)]),
      decisions,
    });
    expect(result.plan.receipts[0]?.lines[0]?.quantityMilli).toBe(6000);
    expect(result.rejectedDecisions.rows).toEqual([]);
  });

  it('shows the details that differ from the card and never changes the card', () => {
    const result = resolve([row('INV-1', 1, 200)], {
      catalog: catalogWith([existing]),
      policy: 'SET_TO_FILE',
    });
    expect(result.problems[0]).toMatchObject({
      kind: 'EXISTING_CARD',
      detailsDiffer: {
        file: { name: 'Шолом', unit: 'шт.', unitPriceMinor: 20000 },
        registry: { name: 'Шолом', unit: 'шт.', unitPriceMinor: 10000 },
      },
    });
    expect(result.plan.newCards).toEqual([]);
  });

  it('sums repeated rows of one registry card and holder before comparing with the registry', () => {
    const result = resolve([row('INV-1', 2), row('INV-1', 3)], {
      catalog: catalogWith([existing]),
      policy: 'SET_TO_FILE',
    });
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toMatchObject({ rows: [2, 3], fileQuantityMilli: 5000 });
    expect(result.plan.receipts[0]?.lines[0]?.quantityMilli).toBe(5000);
  });

  it('refuses an archived card', () => {
    const archived = registryCard('c1', 'INV-1', 'Шолом', { isActive: false });
    const result = resolve([row('INV-1')], { catalog: catalogWith([archived]) });
    expect(result.problems[0]).toMatchObject({
      kind: 'ARCHIVED_CARD',
      effective: { kind: 'SKIP' },
    });
    expect(result.plan.receipts).toEqual([]);
  });

  it('reports a row without a number that fits several cards, then follows the user’s choice', () => {
    const cards = [
      registryCard('c1', 'INV-1', 'Аптечка', { unitPriceMinor: 5000 }),
      registryCard('c2', 'INV-2', 'Аптечка', { unitPriceMinor: 5000 }),
    ];
    const line: ImportCell[] = ['', 'Аптечка', 'шт.', 50, 1, 'Склад', ''];
    const skipped = resolve([line], { catalog: catalogWith(cards) });
    expect(skipped.problems[0]).toMatchObject({
      kind: 'AMBIGUOUS_CARD',
      candidates: ['INV-1', 'INV-2'],
      effective: { kind: 'SKIP' },
    });

    const chosen = resolve([line], {
      catalog: catalogWith(cards),
      decisions: {
        enrichments: [],
        rows: [
          {
            row: 2,
            problem: 'AMBIGUOUS_CARD',
            action: { kind: 'USE_CARD', nomenclatureNumber: 'INV-2' },
          },
          { row: 2, problem: 'EXISTING_CARD', action: { kind: 'SET_TO_FILE' } },
        ],
        references: [],
      },
    });
    expect(chosen.plan.receipts[0]?.lines).toEqual([
      { card: { kind: 'EXISTING', id: 'c2' }, quantityMilli: 1000 },
    ]);
  });
});

describe('resolveImport — values', () => {
  it('names the fields a row lacks and lets an override fill them', () => {
    const lines = [['INV-1', 'Шолом', 'шт.', 100, '', 'Склад', '']];
    const missing = resolve(lines);
    expect(missing.problems[0]).toMatchObject({
      kind: 'MISSING_VALUE',
      fields: ['QUANTITY'],
      effective: { kind: 'SKIP' },
    });
    const fixed = resolve(lines, { overrides: [{ row: 2, field: 'QUANTITY', value: '4' }] });
    expect(fixed.problems).toEqual([]);
    expect(fixed.plan.receipts[0]?.lines[0]?.quantityMilli).toBe(4000);
  });

  it('refuses a price that does not fit kopiykas and a quantity of zero', () => {
    const result = resolve([row('INV-1', 1, '12,345'), row('INV-2', 0)]);
    expect(result.problems[0]).toMatchObject({
      kind: 'INVALID_NUMBER',
      failures: [{ field: 'PRICE', text: '12,345', reason: 'DECIMALS' }],
    });
    expect(result.problems[1]).toMatchObject({
      kind: 'INVALID_NUMBER',
      failures: [{ field: 'QUANTITY', text: '0', reason: 'NOT_POSITIVE' }],
    });
    expect(result.totals.rowsSkipped).toBe(2);
  });

  it('ignores blank rows', () => {
    const result = resolve([row('INV-1'), ['', '', '', '', '', '', '']]);
    expect(result.totals.rowsRead).toBe(1);
  });
});

describe('resolveImport — places and people', () => {
  const unknownPlace: ImportCell[] = ['INV-1', 'Шолом', 'шт.', 100, 1, 'Новий склад', ''];

  it('plans to create an unknown place and reports it', () => {
    const result = resolve([unknownPlace]);
    expect(result.referenceProblems).toEqual([
      {
        field: 'LOCATION',
        name: 'Новий склад',
        foldedName: 'новий склад',
        rowCount: 1,
        effective: { kind: 'CREATE' },
      },
    ]);
    expect(result.plan.newReferences).toEqual([{ field: 'LOCATION', name: 'Новий склад' }]);
    expect(result.plan.receipts[0]?.location).toEqual({ kind: 'NEW', index: 0 });
  });

  it('skips the rows of a place the user chose to skip, creating nothing', () => {
    const result = resolve([unknownPlace], {
      decisions: {
        enrichments: [],
        rows: [],
        references: [{ field: 'LOCATION', name: 'новий склад', action: { kind: 'SKIP_ROWS' } }],
      },
    });
    expect(result.totals.rowsSkipped).toBe(1);
    expect(result.plan.newReferences).toEqual([]);
    expect(result.plan.receipts).toEqual([]);
  });

  it('uses the existing place the user names instead of creating one', () => {
    const result = resolve([unknownPlace], {
      decisions: {
        enrichments: [],
        rows: [],
        references: [
          { field: 'LOCATION', name: 'новий склад', action: { kind: 'USE_EXISTING', id: 'loc-1' } },
        ],
      },
    });
    expect(result.plan.newReferences).toEqual([]);
    expect(result.plan.receipts[0]?.location).toEqual({ kind: 'EXISTING', id: 'loc-1' });
  });

  it('creates nothing for a place only a skipped row used', () => {
    const result = resolve([['INV-1', 'Шолом', 'шт.', 100, '', 'Новий склад', '']]);
    expect(result.problems[0]?.kind).toBe('MISSING_VALUE');
    expect(result.plan.newReferences).toEqual([]);
  });
});

describe('resolveImport — decisions that no longer apply', () => {
  it('rejects a decision for a row or problem that does not exist', () => {
    const result = resolve([row('INV-1')], {
      decisions: {
        enrichments: [],
        rows: [
          { row: 99, problem: 'MISSING_VALUE', action: { kind: 'SKIP' } },
          { row: 2, problem: 'EXISTING_CARD', action: { kind: 'SET_TO_FILE' } },
        ],
        references: [{ field: 'PERSON', name: 'ніхто', action: { kind: 'CREATE' } }],
      },
    });
    expect(result.rejectedDecisions).toEqual({
      rows: [99, 2],
      references: [{ field: 'PERSON', name: 'ніхто' }],
      enrichments: [],
    });
  });

  it('rejects an action the problem does not offer', () => {
    const result = resolve([row('INV-1', 1, 100), row('INV-1', 1, 200)], {
      decisions: {
        enrichments: [],
        rows: [{ row: 3, problem: 'CONFLICTS_WITH_EARLIER_ROW', action: { kind: 'SET_TO_FILE' } }],
        references: [],
      },
    });
    expect(result.rejectedDecisions.rows).toEqual([3]);
    expect(result.problems[0]).toMatchObject({ effective: { kind: 'SKIP' } });
  });
});

describe('resolveImport — source', () => {
  const sourceMapping: ColumnMapping = { ...mapping, SOURCE: column(7) };
  const sourceRow = (number: string, source: string): ImportCell[] => [...row(number), source];

  it('plans a card with a known source', () => {
    const catalog = {
      ...baseCatalog,
      references: {
        ...baseCatalog.references,
        SOURCE: [{ id: 'src-1', name: 'Гуманітарна допомога', isActive: true }],
      },
    };

    const result = resolve([sourceRow('INV-1', 'Гуманітарна допомога')], {
      mapping: sourceMapping,
      catalog,
    });

    expect(result.plan.newCards[0]?.source).toEqual({ kind: 'EXISTING', id: 'src-1' });
    expect(result.problems).toEqual([]);
  });

  it('plans one unknown source for a fixed value', () => {
    const result = resolve([row('INV-1'), row('INV-2'), row('INV-3')], {
      mapping: { ...mapping, SOURCE: { kind: 'FIXED', value: 'Нове джерело' } },
    });

    expect(result.referenceProblems).toEqual([
      {
        field: 'SOURCE',
        name: 'Нове джерело',
        foldedName: 'нове джерело',
        rowCount: 3,
        effective: { kind: 'CREATE' },
      },
    ]);
    expect(result.plan.newReferences).toEqual([{ field: 'SOURCE', name: 'Нове джерело' }]);
    expect(result.plan.newCards.map((card) => card.source)).toEqual([
      { kind: 'NEW', index: 0 },
      { kind: 'NEW', index: 0 },
      { kind: 'NEW', index: 0 },
    ]);
  });
});

describe('resolveImport — inventory number', () => {
  const inventoryMapping: ColumnMapping = { ...mapping, INVENTORY_NUMBER: column(7) };
  const line = (nomenclature: string, inventory: string, quantity = 1): ImportCell[] => [
    ...row(nomenclature, quantity),
    inventory,
  ];
  const run = (
    lines: ImportCell[][],
    catalog: StatementCatalog = baseCatalog,
    decisions = noDecisions,
  ) => resolve(lines, { mapping: inventoryMapping, catalog, decisions });

  it('writes the file’s inventory number on a card it creates, as text', () => {
    const result = run([line('NOM-1', '000125')]);
    expect(result.plan.newCards[0]).toMatchObject({
      nomenclatureNumber: 'NOM-1',
      inventoryNumber: '000125',
    });
    expect(result.problems).toEqual([]);
  });

  it('creates a generated-number card for an unknown inventory number, never a name match', () => {
    const existing = registryCard('c1', 'NOM-1', 'Шолом');
    const result = run([line('', 'INV-9'), line('', 'INV-9', 2)], catalogWith([existing]));
    expect(result.plan.newCards).toHaveLength(1);
    expect(result.plan.newCards[0]).toMatchObject({
      nomenclatureNumber: null,
      inventoryNumber: 'INV-9',
    });
    expect(result.plan.receipts[0]?.lines).toEqual([
      { card: { kind: 'NEW', index: 0 }, quantityMilli: 3000 },
    ]);
  });

  it('finds a registry card by the inventory number alone', () => {
    const existing = registryCard('c1', 'NOM-1', 'Шолом', { inventoryNumber: 'INV-1' });
    const result = run([line('', 'INV-1', 5)], catalogWith([existing]));
    expect(result.problems[0]).toMatchObject({
      kind: 'EXISTING_CARD',
      nomenclatureNumber: 'NOM-1',
      fileQuantityMilli: 5000,
    });
    expect(result.plan.newCards).toEqual([]);
  });

  it('skips a row whose two numbers name different cards and reports both', () => {
    const cards = [
      registryCard('c1', 'NOM-1', 'Шолом'),
      registryCard('c2', 'NOM-2', 'Шолом', { inventoryNumber: 'INV-2' }),
    ];
    const result = run([line('NOM-1', 'INV-2')], catalogWith(cards));
    expect(result.problems).toEqual([
      {
        kind: 'IDENTITY_CONFLICT',
        row: 2,
        label: 'NOM-1',
        nomenclatureNumber: 'NOM-1',
        inventoryNumber: 'INV-2',
        candidates: ['NOM-1', 'NOM-2'],
        actions: ['SKIP'],
        effective: { kind: 'SKIP' },
      },
    ]);
    expect(result.plan.newCards).toEqual([]);
    expect(result.plan.receipts).toEqual([]);
    expect(result.totals.rowsSkipped).toBe(1);
  });

  it('reports a conflict when the card already has a different inventory number', () => {
    const existing = registryCard('c1', 'NOM-1', 'Шолом', { inventoryNumber: 'INV-1' });
    const result = run([line('NOM-1', 'INV-OTHER')], catalogWith([existing]));
    expect(result.problems[0]).toMatchObject({
      kind: 'IDENTITY_CONFLICT',
      candidates: ['NOM-1'],
    });
    expect(result.plan.receipts).toEqual([]);
  });

  it('matches the card when the inventory number is unknown and the card has none', () => {
    const existing = registryCard('c1', 'NOM-1', 'Шолом');
    const result = run([line('NOM-1', 'INV-NEW')], catalogWith([existing]));
    expect(result.problems[0]).toMatchObject({
      kind: 'EXISTING_CARD',
      nomenclatureNumber: 'NOM-1',
    });
  });

  it('refuses an inventory number held by an archived card before any write', () => {
    const archived = registryCard('c1', 'NOM-1', 'Шолом', {
      inventoryNumber: 'INV-A',
      isActive: false,
    });
    const alone = run([line('', 'INV-A')], catalogWith([archived]));
    expect(alone.problems[0]).toMatchObject({ kind: 'ARCHIVED_CARD', nomenclatureNumber: 'NOM-1' });
    expect(alone.plan.newCards).toEqual([]);
    const claimed = run([line('NOM-NEW', 'INV-A')], catalogWith([archived]));
    expect(claimed.problems[0]).toMatchObject({
      kind: 'IDENTITY_CONFLICT',
      candidates: ['NOM-1'],
    });
    expect(claimed.plan.newCards).toEqual([]);
  });

  it('refuses a second new card that claims an inventory number of the file', () => {
    const result = run([line('NOM-1', 'INV-1'), line('NOM-2', 'INV-1')]);
    expect(result.plan.newCards).toHaveLength(1);
    expect(result.problems[0]).toMatchObject({
      kind: 'IDENTITY_CONFLICT',
      row: 3,
      nomenclatureNumber: 'NOM-2',
      inventoryNumber: 'INV-1',
      candidates: ['NOM-1'],
    });
  });

  it('gives a card the file creates the inventory number of a later row of the same card', () => {
    const result = run([line('NOM-1', ''), line('NOM-1', 'INV-1'), line('', 'INV-1')]);
    expect(result.plan.newCards).toHaveLength(1);
    expect(result.plan.newCards[0]?.inventoryNumber).toBe('INV-1');
    expect(result.plan.receipts[0]?.lines[0]?.quantityMilli).toBe(3000);
    expect(result.problems).toEqual([]);
  });

  it('never offers to merge into a card whose inventory number differs from the file’s', () => {
    const existing = registryCard('c1', 'NOM-1', 'Шолом', { inventoryNumber: 'INV-1' });
    const result = run([line('NOM-2', 'INV-2')], catalogWith([existing]));
    expect(result.problems).toEqual([]);
    expect(result.plan.newCards[0]).toMatchObject({
      nomenclatureNumber: 'NOM-2',
      inventoryNumber: 'INV-2',
    });
  });

  it('gives the same card whichever of two rows comes first', () => {
    const forward = run([line('', 'INV-1', 1), line('NOM-1', 'INV-1', 2)]);
    const backward = run([line('NOM-1', 'INV-1', 2), line('', 'INV-1', 1)]);
    for (const result of [forward, backward]) {
      expect(result.problems).toEqual([]);
      expect(result.plan.newCards).toHaveLength(1);
      expect(result.plan.newCards[0]).toMatchObject({
        nomenclatureNumber: 'NOM-1',
        inventoryNumber: 'INV-1',
      });
      expect(result.plan.receipts[0]?.lines).toEqual([
        { card: { kind: 'NEW', index: 0 }, quantityMilli: 3000 },
      ]);
    }
  });

  it('stops a number cell that lost the leading zeros of a registry number', () => {
    const existing = registryCard('c1', 'NOM-1', 'Шолом', { inventoryNumber: '000125' });
    const lines: ImportCell[][] = [['', 'Шолом', 'шт.', 100, 1, 'Склад', '', 125]];
    const flagged = run(lines, catalogWith([existing]));
    expect(flagged.problems).toEqual([
      {
        kind: 'NUMBER_CELL_LOOKALIKE',
        row: 2,
        label: '125',
        field: 'INVENTORY_NUMBER',
        fileNumber: '125',
        lookalikes: ['000125'],
        actions: ['SKIP'],
        effective: { kind: 'SKIP' },
      },
    ]);
    expect(flagged.plan.newCards).toEqual([]);
    expect(flagged.plan.receipts).toEqual([]);

    const fixed = resolve(lines, {
      mapping: inventoryMapping,
      catalog: catalogWith([existing]),
      overrides: [{ row: 2, field: 'INVENTORY_NUMBER', value: '000125' }],
    });
    expect(fixed.problems[0]).toMatchObject({ kind: 'EXISTING_CARD', nomenclatureNumber: 'NOM-1' });
  });

  it('flags a nomenclature number cell that lost its leading zeros', () => {
    const existing = registryCard('c1', '00777', 'Шолом');
    const result = run([[777, 'Шолом', 'шт.', 100, 1, 'Склад', '', '']], catalogWith([existing]));
    expect(result.problems[0]).toMatchObject({
      kind: 'NUMBER_CELL_LOOKALIKE',
      field: 'NOMENCLATURE_NUMBER',
      lookalikes: ['00777'],
    });
    expect(result.plan.newCards).toEqual([]);
  });

  it('imports an ordinary numeric number without a problem', () => {
    const result = run([[10001, 'Шолом', 'шт.', 100, 1, 'Склад', '', 20002]]);
    expect(result.problems).toEqual([]);
    expect(result.plan.newCards[0]).toMatchObject({
      nomenclatureNumber: '10001',
      inventoryNumber: '20002',
    });
  });

  it('matches by name only rows that carry neither number', () => {
    const existing = registryCard('c1', 'NOM-1', 'Шолом');
    const result = run([line('', '')], catalogWith([existing]));
    expect(result.problems[0]).toMatchObject({
      kind: 'EXISTING_CARD',
      nomenclatureNumber: 'NOM-1',
    });
  });
});

describe('resolveImport — card enrichments', () => {
  const enrichMapping: ColumnMapping = {
    ...mapping,
    INVENTORY_NUMBER: column(7),
    BOOK: column(8),
    SHEET: column(9),
  };
  /** A row of `row(number)` with an inventory number, a book and a sheet. */
  const line = (
    number: string,
    values: { inventory?: string; book?: string; sheet?: string; quantity?: ImportCell } = {},
  ): ImportCell[] => [
    ...row(number, values.quantity ?? 1),
    values.inventory ?? '',
    values.book ?? '',
    values.sheet ?? '',
  ];
  const books = (cards: RegistryCard[]): StatementCatalog => ({
    ...catalogWith(cards),
    references: {
      ...baseCatalog.references,
      BOOK: [{ id: 'b-1', name: 'Книга 1', isActive: true }],
    },
  });
  const run = (lines: ImportCell[][], cards: RegistryCard[], options: Options = {}) =>
    resolve(lines, { mapping: enrichMapping, catalog: books(cards), ...options });
  const existing = registryCard('c1', 'NOM-1', 'Шолом');

  it('enriches empty fields of a card even when its quantity is kept', () => {
    const result = run(
      [line('NOM-1', { inventory: 'INV-1', book: 'книга 1', sheet: '4' })],
      [existing],
    );

    expect(result.problems).toMatchObject([{ kind: 'EXISTING_CARD', effective: { kind: 'SKIP' } }]);
    expect(result.enrichments).toMatchObject([
      {
        cardId: 'c1',
        nomenclatureNumber: 'NOM-1',
        changes: [
          { field: 'INVENTORY_NUMBER', to: 'INV-1', sourceRows: [2] },
          { field: 'BOOK', to: 'Книга 1', sourceRows: [2] },
          { field: 'SHEET', to: '4', sourceRows: [2] },
        ],
        effective: 'ADD',
      },
    ]);
    expect(result.plan.cardEnrichments).toEqual([
      {
        cardId: 'c1',
        inventoryNumber: 'INV-1',
        sheet: '4',
        book: { kind: 'EXISTING', id: 'b-1' },
        category: null,
        source: null,
      },
    ]);
    expect(result.plan.receipts).toEqual([]);
    expect(result.totals.cardsEnriched).toBe(1);
  });

  it('never enriches name, unit or price, and treats a zero price as filled', () => {
    const free = registryCard('c1', 'NOM-1', 'Шолом', { unitPriceMinor: 0 });
    const result = run([line('NOM-1')], [free]);

    expect(result.problems[0]).toMatchObject({ kind: 'EXISTING_CARD' });
    expect(result.enrichments).toEqual([]);
    expect(result.plan.cardEnrichments).toEqual([]);
  });

  it('ignores blank cells and repeated equal values of several holders', () => {
    const result = run(
      [
        line('NOM-1', { sheet: '4' }),
        [...line('NOM-1', { sheet: '' }).slice(0, 5), 'Склад', 'Іваненко', '', '', ''],
        line('NOM-1', { sheet: '4' }),
      ],
      [existing],
    );

    expect(result.enrichments).toHaveLength(1);
    expect(result.enrichments[0]).toMatchObject({
      changes: [{ field: 'SHEET', to: '4', sourceRows: [2, 4] }],
      conflicts: [],
    });
  });

  it('leaves out rows skipped for an error', () => {
    const result = run(
      [line('NOM-1', { sheet: '4', quantity: '' }), line('NOM-1', { sheet: '5', quantity: 'x' })],
      [existing],
    );

    expect(result.problems.map((problem) => problem.kind)).toEqual([
      'MISSING_VALUE',
      'INVALID_NUMBER',
    ]);
    expect(result.enrichments).toEqual([]);
  });

  it('leaves out rows of a place the user chose to skip', () => {
    const elsewhere = [...line('NOM-1', { sheet: '4' })];
    elsewhere[5] = 'Новий склад';
    const result = run([elsewhere], [existing], {
      decisions: {
        ...noDecisions,
        references: [{ field: 'LOCATION', name: 'новий склад', action: { kind: 'SKIP_ROWS' } }],
      },
    });

    expect(result.enrichments).toEqual([]);
  });

  it('keeps the row’s other problems when a conflicting package is skipped', () => {
    const result = run([line('NOM-1', { sheet: '4' }), line('NOM-1', { sheet: '5' })], [existing]);

    expect(result.problems.map((problem) => problem.kind)).toEqual(['EXISTING_CARD']);
    expect(result.enrichments[0]).toMatchObject({
      conflicts: [{ kind: 'DIFFERENT_VALUES', field: 'SHEET' }],
      effective: 'SKIP',
    });
    expect(result.plan.cardEnrichments).toEqual([]);
  });

  it('creates a book for an added package and none for a skipped one', () => {
    const lines = [line('NOM-1', { book: 'Нова книга' })];
    const added = run(lines, [existing]);
    expect(added.referenceProblems).toMatchObject([{ field: 'BOOK', name: 'Нова книга' }]);
    expect(added.plan.newReferences).toEqual([{ field: 'BOOK', name: 'Нова книга' }]);
    expect(added.plan.cardEnrichments[0]?.book).toEqual({ kind: 'NEW', index: 0 });

    const fingerprint = added.enrichments[0]?.fingerprint ?? '';
    const skipped = run(lines, [existing], {
      decisions: { ...noDecisions, enrichments: [{ cardId: 'c1', action: 'SKIP', fingerprint }] },
    });
    expect(skipped.plan.newReferences).toEqual([]);
    expect(skipped.plan.cardEnrichments).toEqual([]);
    expect(skipped.rejectedDecisions.enrichments).toEqual([]);
    expect(skipped.totals).toMatchObject({ cardsEnriched: 0, newReferences: 0 });
  });

  it('does not resolve the name of a field the card already has', () => {
    const filled = registryCard('c1', 'NOM-1', 'Шолом', { bookId: 'b-1' });
    const result = run([line('NOM-1', { book: 'Нова книга' })], [filled]);

    expect(result.referenceProblems).toEqual([]);
    expect(result.enrichments).toEqual([]);
  });

  it('refuses an inventory number that a new card of the same file takes', () => {
    const result = run(
      [line('NOM-1', { inventory: 'INV-9' }), line('NOM-NEW', { inventory: 'INV-9' })],
      [existing],
    );

    expect(result.plan.newCards).toMatchObject([{ inventoryNumber: 'INV-9' }]);
    expect(result.enrichments[0]).toMatchObject({
      conflicts: [
        { kind: 'INVENTORY_NUMBER_TAKEN', inventoryNumber: 'INV-9', holders: ['NOM-NEW'] },
      ],
      effective: 'SKIP',
    });
    expect(result.plan.cardEnrichments).toEqual([]);
  });

  it('refuses one inventory number for two registry cards', () => {
    const other = registryCard('c2', 'NOM-2', 'Каска');
    const result = run(
      [line('NOM-1', { inventory: 'INV-9' }), line('NOM-2', { inventory: 'INV-9' })],
      [existing, other],
    );

    expect(result.enrichments.map((proposal) => proposal.effective)).toEqual(['SKIP', 'SKIP']);
    expect(result.plan.cardEnrichments).toEqual([]);
  });

  it('gives a card chosen among duplicates the row’s inventory number', () => {
    const result = run([line('NOM-X', { inventory: 'INV-5' })], [existing], {
      decisions: {
        ...noDecisions,
        rows: [
          {
            row: 2,
            problem: 'POSSIBLE_DUPLICATE',
            action: { kind: 'USE_CARD', nomenclatureNumber: 'NOM-1' },
          },
        ],
      },
    });

    expect(result.plan.newCards).toEqual([]);
    expect(result.plan.cardEnrichments).toMatchObject([{ cardId: 'c1', inventoryNumber: 'INV-5' }]);
  });

  it('rejects a decision whose fingerprint no longer matches the file', () => {
    const result = run([line('NOM-1', { sheet: '4' })], [existing], {
      decisions: {
        ...noDecisions,
        enrichments: [{ cardId: 'c1', action: 'SKIP', fingerprint: '0000000000000000' }],
      },
    });

    expect(result.rejectedDecisions.enrichments).toEqual(['c1']);
  });
});
