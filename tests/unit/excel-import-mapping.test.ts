import { describe, expect, it } from 'vitest';
import {
  emptyMapping,
  isHolderLevel,
  missingMappings,
  suggestMapping,
  type FieldSource,
} from '../../src/domain/excel-import/import-fields';
import { readStatementRows } from '../../src/domain/excel-import/statement-rows';

const column = (index: number): FieldSource => ({ kind: 'COLUMN', column: index });

describe('missingMappings', () => {
  it('asks a reconciliation for a quantity and an identity', () => {
    expect(missingMappings(emptyMapping, 'RECONCILE')).toEqual(['QUANTITY', 'IDENTITY']);
  });

  it('accepts a name instead of an nomenclature number', () => {
    const mapping = { ...emptyMapping, QUANTITY: column(2), NAME: column(1) };
    expect(missingMappings(mapping, 'RECONCILE')).toEqual([]);
  });

  it('accepts an inventory number alone as the identity of a reconciliation', () => {
    const mapping = { ...emptyMapping, QUANTITY: column(2), INVENTORY_NUMBER: column(0) };
    expect(missingMappings(mapping, 'RECONCILE')).toEqual([]);
  });

  it('asks an import for name, unit, price, quantity and a location', () => {
    expect(missingMappings(emptyMapping, 'IMPORT')).toEqual([
      'QUANTITY',
      'NAME',
      'UNIT',
      'PRICE',
      'LOCATION',
    ]);
  });

  it('accepts one location for the whole file', () => {
    const mapping = {
      ...emptyMapping,
      NAME: column(0),
      UNIT: column(1),
      PRICE: column(2),
      QUANTITY: column(3),
      LOCATION: { kind: 'FIXED', value: 'Склад' } as const,
    };
    expect(missingMappings(mapping, 'IMPORT')).toEqual([]);
  });
});

describe('isHolderLevel', () => {
  it('is true only when place or person comes from a column', () => {
    expect(isHolderLevel(emptyMapping)).toBe(false);
    expect(isHolderLevel({ ...emptyMapping, LOCATION: { kind: 'FIXED', value: 'Склад' } })).toBe(
      false,
    );
    expect(isHolderLevel({ ...emptyMapping, PERSON: column(4) })).toBe(true);
  });
});

describe('suggestMapping', () => {
  it('recognizes a source column', () => {
    for (const heading of ['Джерело надходження', 'Джерело', 'source']) {
      expect(suggestMapping(['Найменування', heading]).SOURCE).toEqual({
        kind: 'COLUMN',
        column: 1,
      });
    }
  });

  it('maps columns by their headings, ignoring case and punctuation', () => {
    const mapping = suggestMapping([
      '№ п/п',
      'Інв. №',
      'Найменування майна',
      'Од. виміру',
      'Ціна, грн',
      'Кількість',
      'МВО',
    ]);
    expect(mapping).toMatchObject({
      NOMENCLATURE_NUMBER: { kind: 'NONE' },
      INVENTORY_NUMBER: { kind: 'COLUMN', column: 1 },
      NAME: { kind: 'COLUMN', column: 2 },
      UNIT: { kind: 'COLUMN', column: 3 },
      PRICE: { kind: 'COLUMN', column: 4 },
      QUANTITY: { kind: 'COLUMN', column: 5 },
      PERSON: { kind: 'COLUMN', column: 6 },
      LOCATION: { kind: 'NONE' },
    });
  });

  it('maps inventory headings to the inventory number, never to the nomenclature number', () => {
    for (const heading of ['Інвентарний номер', 'Інв. №']) {
      const mapping = suggestMapping(['Найменування', heading]);
      expect(mapping.INVENTORY_NUMBER).toEqual({ kind: 'COLUMN', column: 1 });
      expect(mapping.NOMENCLATURE_NUMBER).toEqual({ kind: 'NONE' });
    }
  });

  it('maps nomenclature headings to the nomenclature number only', () => {
    for (const heading of ['Номенклатурний номер', 'Номенкл. №']) {
      const mapping = suggestMapping(['Найменування', heading]);
      expect(mapping.NOMENCLATURE_NUMBER).toEqual({ kind: 'COLUMN', column: 1 });
      expect(mapping.INVENTORY_NUMBER).toEqual({ kind: 'NONE' });
    }
  });

  it('maps both numbers of one file to their own columns', () => {
    const mapping = suggestMapping(['Інв. №', 'Номенкл. №', 'Найменування']);
    expect(mapping.INVENTORY_NUMBER).toEqual({ kind: 'COLUMN', column: 0 });
    expect(mapping.NOMENCLATURE_NUMBER).toEqual({ kind: 'COLUMN', column: 1 });
  });

  it('gives a repeated heading to one field only', () => {
    const mapping = suggestMapping(['Ціна', 'Ціна']);
    expect(mapping.PRICE).toEqual({ kind: 'COLUMN', column: 0 });
  });
});

describe('readStatementRows', () => {
  const mapping = {
    ...emptyMapping,
    NAME: column(0),
    PRICE: column(1),
    QUANTITY: column(2),
    LOCATION: { kind: 'FIXED', value: 'Склад' } as const,
  };

  it('reads mapped, fixed and missing cells and drops blank rows', () => {
    const rows = readStatementRows({
      rows: [
        { row: 2, cells: ['Шолом', '1 234,50', 3] },
        { row: 3, cells: ['', null, null] },
        { row: 4, cells: ['Шолом'] },
      ],
      mapping,
      overrides: [],
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      row: 2,
      priceMinor: 123450,
      quantityMilli: 3000,
      values: { NAME: 'Шолом', LOCATION: 'Склад' },
      issues: [],
    });
    expect(rows[1]).toMatchObject({ row: 4, priceMinor: null, quantityMilli: null, issues: [] });
  });

  it('reads the inventory number column as text, or as empty when it is not mapped', () => {
    const withInventory = { ...mapping, INVENTORY_NUMBER: column(3) };
    const rows = readStatementRows({
      rows: [
        { row: 2, cells: ['Шолом', 100, 1, '000125'] },
        { row: 3, cells: ['Шолом', 100, 1, ' 12345678901234567890 '] },
      ],
      mapping: withInventory,
      overrides: [],
    });
    expect(rows.map((row) => row.values.INVENTORY_NUMBER)).toEqual([
      '000125',
      '12345678901234567890',
    ]);
    const unmapped = readStatementRows({
      rows: [{ row: 2, cells: ['Шолом', 100, 1, '000125'] }],
      mapping,
      overrides: [],
    });
    expect(unmapped[0]?.values.INVENTORY_NUMBER).toBe('');
  });

  it('remembers which identifiers came from a number cell, never an override', () => {
    const numbered = { ...mapping, NOMENCLATURE_NUMBER: column(3), INVENTORY_NUMBER: column(4) };
    const rows = readStatementRows({
      rows: [
        { row: 2, cells: ['Шолом', 100, 1, 125, '000125'] },
        { row: 3, cells: ['Шолом', 100, 1, 'N-1', 10001] },
      ],
      mapping: numbered,
      overrides: [{ row: 3, field: 'INVENTORY_NUMBER', value: '010001' }],
    });
    expect(rows[0]).toMatchObject({
      values: { NOMENCLATURE_NUMBER: '125', INVENTORY_NUMBER: '000125' },
      numberCellFields: ['NOMENCLATURE_NUMBER'],
    });
    expect(rows[1]).toMatchObject({
      values: { NOMENCLATURE_NUMBER: 'N-1', INVENTORY_NUMBER: '010001' },
      numberCellFields: [],
    });
  });

  it('trims an identifier without touching its inner characters', () => {
    const numbered = { ...mapping, INVENTORY_NUMBER: column(3) };
    const rows = readStatementRows({
      rows: [{ row: 2, cells: ['Шолом', 100, 1, '  INV  0012 '] }],
      mapping: numbered,
      overrides: [],
    });
    expect(rows[0]?.values.INVENTORY_NUMBER).toBe('INV  0012');
  });

  it('lets an override replace a cell', () => {
    const rows = readStatementRows({
      rows: [{ row: 4, cells: ['Шолом'] }],
      mapping,
      overrides: [{ row: 4, field: 'QUANTITY', value: '7' }],
    });
    expect(rows[0]).toMatchObject({ quantityMilli: 7000 });
  });

  it('records numbers that do not fit instead of rounding them', () => {
    const rows = readStatementRows({
      rows: [{ row: 2, cells: ['X', '12,345', '1e3'] }],
      mapping,
      overrides: [],
    });
    expect(rows[0]?.issues).toEqual([
      { field: 'PRICE', text: '12,345', reason: 'DECIMALS' },
      { field: 'QUANTITY', text: '1e3', reason: 'FORMAT' },
    ]);
    expect(rows[0]).toMatchObject({ priceMinor: null, quantityMilli: null });
  });
});
