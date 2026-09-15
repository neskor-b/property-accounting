import { describe, expect, it } from 'vitest';
import {
  assignGeneratedNumbers,
  isDamagedInventoryNumber,
  reconcileWorkbook,
} from '../../tools/excel-migration/reconcile';
import { renderMigrationReport } from '../../tools/excel-migration/report';
import type { WorkbookRow } from '../../tools/excel-migration/parse-workbook';

function row(overrides: Partial<WorkbookRow> & { row: number }): WorkbookRow {
  return {
    section: 'НБЦПП', person: 'Бачурний Євген Юрійович', inventoryNumber: '1014046021',
    name: 'Тренажер', bookName: '№ 5', sheet: '25', unit: 'шт.', priceMinor: 100000,
    quantityMilli: 1000, inventoryNumberWasNumeric: false, ...overrides,
  } as WorkbookRow;
}

describe('isDamagedInventoryNumber', () => {
  it('число понад межу точності — пошкоджене', () => {
    expect(isDamagedInventoryNumber('1.11606210035839e+19', true)).toBe(true);
    expect(isDamagedInventoryNumber('11160621003583900000', true)).toBe(true);
  });
  it('текст із пʼятьма нулями на хвості — пошкоджений', () => expect(isDamagedInventoryNumber('11160641706814400000', false)).toBe(true));
  it('довгий текстовий номер із живими цифрами — цілий', () => {
    expect(isDamagedInventoryNumber('11160641706814489238', false)).toBe(false);
    expect(isDamagedInventoryNumber('11160641706814492400', false)).toBe(false);
  });
  it('короткий номер — цілий', () => expect(isDamagedInventoryNumber('1014046021', true)).toBe(false));
});

describe('reconcileWorkbook', () => {
  it('однаковий номер у двох секціях дає одну картку й два розміщення', () => {
    const result = reconcileWorkbook([row({ row: 10, section: '1НБ' }), row({ row: 20, section: 'СКЛАД', person: null })]);
    expect(result.cards).toHaveLength(1); expect(result.cards[0].sourceRows).toEqual([10, 20]);
    expect(result.placements).toHaveLength(2); expect(result.placements.map((p) => p.cardKey)).toEqual([result.cards[0].key, result.cards[0].key]);
    expect(result.notes).toHaveLength(0);
  });
  it('різна ціна під одним номером розводиться в дві картки', () => {
    const result = reconcileWorkbook([row({ row: 904, priceMinor: 107560 }), row({ row: 905, priceMinor: 107562 })]);
    expect(result.cards).toHaveLength(2); expect(result.cards[0].inventoryNumber).toBe('1014046021'); expect(result.cards[1].inventoryNumber).toBeNull();
    expect(result.notes).toContainEqual(expect.objectContaining({ kind: 'CONFLICT', rows: [904, 905] }));
  });
  it('конфлікт лише за одиницею виміру називає її в аудиті', () => {
    const result = reconcileWorkbook([
      row({ row: 100, unit: 'шт.' }),
      row({ row: 101, unit: 'к-т' }),
    ]);

    expect(result.notes.filter(({ kind }) => kind === 'CONFLICT')).toEqual([
      expect.objectContaining({
        rows: [100, 101],
        detail: expect.stringMatching(/назва, одиниця виміру або ціна/),
      }),
    ]);
  });
  it('після конфлікту сумісний рядок приєднується до правильної групи', () => {
    const result = reconcileWorkbook([
      row({ row: 10, priceMinor: 100000 }),
      row({ row: 20, priceMinor: 200000 }),
      row({ row: 30, priceMinor: 200000 }),
    ]);
    expect(result.cards).toHaveLength(2);
    expect(result.cards.map((card) => card.sourceRows)).toEqual([[10], [20, 30]]);
    expect(result.placements.map((placement) => placement.cardKey)).toEqual([
      result.cards[0].key, result.cards[1].key, result.cards[1].key,
    ]);
    expect(result.notes.filter((note) => note.kind === 'CONFLICT')).toEqual([
      expect.objectContaining({ rows: [10, 20, 30] }),
    ]);
  });
  it('три варіанти під одним номером дають одну детерміновану нотатку', () => {
    const input = [
      row({ row: 30, priceMinor: 300000 }),
      row({ row: 10, priceMinor: 100000 }),
      row({ row: 20, priceMinor: 200000 }),
    ];

    const conflicts = reconcileWorkbook(input).notes.filter((note) => note.kind === 'CONFLICT');
    const reversedConflicts = reconcileWorkbook([...input].reverse()).notes.filter((note) => note.kind === 'CONFLICT');

    expect(conflicts).toEqual([
      expect.objectContaining({ rows: [10, 20, 30] }),
    ]);
    expect(reversedConflicts).toEqual(conflicts);
  });
  it('використовує прапорець числового походження для довгого номера', () => {
    const numeric = reconcileWorkbook([row({ row: 40, inventoryNumber: '1116062100358390', inventoryNumberWasNumeric: true })]);
    const text = reconcileWorkbook([row({ row: 41, inventoryNumber: '1116062100358390', inventoryNumberWasNumeric: false })]);
    expect(numeric.cards[0].inventoryNumber).toBeNull();
    expect(text.cards[0].inventoryNumber).toBe('1116062100358390');
  });
  it('пошкоджений номер знімається, а старе значення йде в позначку', () => {
    const result = reconcileWorkbook([row({ row: 498, inventoryNumber: '11160641706814400000', name: 'Тренажер БМП' }), row({ row: 648, inventoryNumber: '11160641706814400000', name: 'Затвор' })]);
    expect(result.cards).toHaveLength(2); expect(result.cards.every((card) => card.inventoryNumber === null)).toBe(true); expect(result.cards[0].tags).toEqual(['№ з Excel: 11160641706814400000']);
    expect(result.notes.filter((note) => note.kind === 'DAMAGED_NUMBER')).toHaveLength(2);
    expect(result.notes.filter((note) => note.kind === 'CONFLICT')).toEqual([
      expect.objectContaining({ rows: [498, 648] }),
    ]);
  });
  it('порожній номер і «?» дають окремі картки без номера', () => {
    const result = reconcileWorkbook([row({ row: 612, inventoryNumber: '' }), row({ row: 613, inventoryNumber: '?' })]);
    expect(result.cards).toHaveLength(2); expect(result.cards.every((card) => card.inventoryNumber === null)).toBe(true); expect(result.notes.filter((n) => n.kind === 'MISSING_NUMBER')).toHaveLength(2);
  });
  it('кілька номерів у комірці лишаються текстом і потрапляють у звіт', () => {
    const result = reconcileWorkbook([row({ row: 46, inventoryNumber: '1812023292, 1812023313' })]);
    expect(result.cards[0].inventoryNumber).toBe('1812023292, 1812023313'); expect(result.notes).toContainEqual(expect.objectContaining({ kind: 'MULTIPLE_NUMBERS', rows: [46] }));
  });
  it('рядок без кількості дає картку, розміщення без руху і запис у звіті', () => {
    const result = reconcileWorkbook([row({ row: 320, quantityMilli: null })]);
    expect(result.cards).toHaveLength(1); expect(result.placements[0].quantityMilli).toBeNull(); expect(result.notes).toContainEqual(expect.objectContaining({ kind: 'MISSING_QUANTITY', rows: [320] }));
  });
});

describe('assignGeneratedNumbers', () => {
  it('нумерує лише картки без номера, наскрізно й з вирівнюванням', () => {
    const assigned = assignGeneratedNumbers([
      { key: 'a', inventoryNumber: '1014046021', name: 'A', unit: 'шт.', priceMinor: 1, bookName: null, sheet: null, tags: [], sourceRows: [1] },
      { key: 'b', inventoryNumber: null, name: 'B', unit: 'шт.', priceMinor: 1, bookName: null, sheet: null, tags: [], sourceRows: [2] },
      { key: 'c', inventoryNumber: null, name: 'C', unit: 'шт.', priceMinor: 1, bookName: null, sheet: null, tags: [], sourceRows: [3] },
    ]);
    expect(assigned.map((card) => card.inventoryNumber)).toEqual(['1014046021', 'GEN-INV-0001', 'GEN-INV-0002']);
  });
});

describe('renderMigrationReport', () => {
  it('групує записи за видом і називає рядки джерела', () => {
    const markdown = renderMigrationReport({
      notes: [
        { kind: 'CONFLICT', rows: [904, 905], detail: 'номер 111306210034918: різна ціна' },
        { kind: 'MISSING_NUMBER', rows: [612], detail: '«OptiLube» — номера немає' },
      ],
      cards: [],
      unmatchedReportLines: [],
      totals: [{ section: 'НБЦПП', quantityMilli: 2000, valueMinor: 500000 }],
    });
    expect(markdown).toContain('## Конфлікти зведення');
    expect(markdown).toContain('р. 904, 905');
    expect(markdown).toContain('## Номери, яких немає');
    expect(markdown).toContain('НБЦПП');
  });

  it('порожній звіт прямо каже, що розбіжностей немає', () => {
    const markdown = renderMigrationReport({ notes: [], cards: [], unmatchedReportLines: [], totals: [] });
    expect(markdown).toContain('Розбіжностей не знайдено');
  });

  it('форматує цілі мінорні одиниці з копійками та великим значенням', () => {
    const markdown = renderMigrationReport({
      notes: [], cards: [], unmatchedReportLines: [],
      totals: [
        { section: 'Копійки', quantityMilli: 1, valueMinor: 12345 },
        { section: 'Велике', quantityMilli: 1, valueMinor: 9007199254740991 },
      ],
    });
    expect(markdown).toContain('123,45');
    expect(markdown).toContain('90 071 992 547 409,91');
  });

  it('екранує службові символи підрозділу і не створює нових рядків таблиці', () => {
    const markdown = renderMigrationReport({
      notes: [], cards: [], unmatchedReportLines: [],
      totals: [{ section: 'Сектор|А\\Б\nНовий рядок', quantityMilli: 1, valueMinor: 100 }],
    });
    expect(markdown).toContain('| Сектор\\|А\\\\Б Новий рядок |');
    expect(markdown).not.toContain('Б\nНовий');
  });

  it('детерміновано сортує групи, позиції та підсумки і не втрачає жоден вид розбіжності', () => {
    const notes = [
      { kind: 'MISSING_SHEET' as const, rows: [60], detail: 'шостий' },
      { kind: 'CONFLICT' as const, rows: [20, 21], detail: 'конфлікт' },
      { kind: 'MISSING_NUMBER' as const, rows: [30], detail: 'номер' },
      { kind: 'MISSING_QUANTITY' as const, rows: [50], detail: 'кількість' },
      { kind: 'DAMAGED_NUMBER' as const, rows: [10], detail: 'пошкоджений' },
      { kind: 'MULTIPLE_NUMBERS' as const, rows: [40], detail: 'кілька' },
      { kind: 'CONFLICT' as const, rows: [5], detail: 'ранній конфлікт' },
    ];
    const unmatchedReportLines = [
      { name: 'Яблуко', quantity: 2, person: 'Б' },
      { name: 'Ананас', quantity: 10, person: 'А' },
    ];
    const cards = [
      { key: 'x', inventoryNumber: 'GEN-INVOICE-1', name: 'X', unit: 'шт.', priceMinor: 1, bookName: null, sheet: null, tags: [], sourceRows: [1] },
      { key: 'y', inventoryNumber: 'GEN-INV-0001', name: 'Y', unit: 'шт.', priceMinor: 1, bookName: null, sheet: null, tags: [], sourceRows: [2] },
    ];
    const totals = [
      { section: 'Я', quantityMilli: 1, valueMinor: 1 },
      { section: 'А', quantityMilli: 2, valueMinor: 2 },
    ];
    const input = { notes, cards, unmatchedReportLines, totals };
    const permuted = { notes: [...notes].reverse(), cards, unmatchedReportLines: [...unmatchedReportLines].reverse(), totals: [...totals].reverse() };
    const markdown = renderMigrationReport(input);
    expect(markdown).toBe(renderMigrationReport(permuted));
    expect(markdown).toContain('- із них із номером GEN-INV: 1');
    for (const note of notes) expect(markdown).toContain(note.detail);
    expect(markdown).toContain('Позиції рапорту без ціни (2)');
    expect(markdown).toContain('Ананас');
    expect(markdown).toContain('Яблуко');
  });
});
