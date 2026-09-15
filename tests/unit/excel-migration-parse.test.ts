import { describe, expect, it } from 'vitest';
import {
  normalizePerson,
  normalizeUnit,
  parseBookAndSheet,
  parseWorkbookRows,
  toMilli,
  toMinor,
} from '../../tools/excel-migration/parse-workbook';

describe('parseBookAndSheet', () => {
  it('розбирає книгу й аркуш', () => {
    expect(parseBookAndSheet('№ 5 (арк. 25/2)')).toEqual({ bookName: '№ 5', sheet: '25/2' });
  });
  it('прощає зайві пробіли всередині дужок', () => {
    expect(parseBookAndSheet('№ 4 ( арк. 36/2)')).toEqual({ bookName: '№ 4', sheet: '36/2' });
  });
  it('прощає незакриту дужку', () => {
    expect(parseBookAndSheet('№ 4 (арк. 48')).toEqual({ bookName: '№ 4', sheet: '48' });
  });
  it('порожній аркуш дає null, книга лишається', () => {
    expect(parseBookAndSheet('№ 5 (арк. )')).toEqual({ bookName: '№ 5', sheet: null });
    expect(parseBookAndSheet('№ 5 (арк. /)')).toEqual({ bookName: '№ 5', sheet: null });
  });
  it('порожня комірка дає дві порожнини', () => {
    expect(parseBookAndSheet(null)).toEqual({ bookName: null, sheet: null });
  });
});

describe('normalizeUnit', () => {
  it('зводить різнописи комплекта', () => {
    for (const raw of ['к-т', 'к-кт', 'к-т.', 'к-кт.', 'ком']) expect(normalizeUnit(raw)).toBe('к-т');
  });
  it('зводить штуку й квадратний метр', () => {
    expect(normalizeUnit('шт')).toBe('шт.');
    expect(normalizeUnit('шт.')).toBe('шт.');
    expect(normalizeUnit('м.кв')).toBe('м²');
    expect(normalizeUnit('м2')).toBe('м²');
  });
  it('незнайоме написання лишає як є, обрізавши краї', () => expect(normalizeUnit('  бухта ')).toBe('бухта'));
});

describe('normalizePerson', () => {
  it('виправляє відому одруківку', () => {
    expect(normalizePerson('Задушинський сереІгор Євгенович')).toBe('Задушинський Ігор Євгенович');
  });
  it('літерал «?» означає відсутню особу', () => expect(normalizePerson('?')).toBeNull());
});

describe('toMinor / toMilli', () => {
  it('переводить гривні в копійки без похибки', () => {
    expect(toMinor(62.44)).toBe(6244);
    expect(toMinor(1075.62)).toBe(107562);
    expect(toMinor(7903064)).toBe(790306400);
  });
  it('переводить кількість у тисячні', () => {
    expect(toMilli(300)).toBe(300000);
    expect(toMilli(0.5)).toBe(500);
  });

  it('точно конвертує допустимі десяткові значення', () => {
    expect(toMinor(0.01)).toBe(1);
    expect(toMinor(123456789.99)).toBe(12345678999);
    expect(toMilli(0.001)).toBe(1);
    expect(toMilli(123456.789)).toBe(123456789);
  });

  it('відхиляє зайву десяткову точність', () => {
    expect(() => toMinor(1.001)).toThrow(/at most 2 decimal places/i);
    expect(() => toMilli(1.0001)).toThrow(/at most 3 decimal places/i);
  });

  it('відхиляє нечислові та небезпечні значення', () => {
    expect(() => toMinor(Number.NaN)).toThrow(/finite/i);
    expect(() => toMilli(Number.POSITIVE_INFINITY)).toThrow(/finite/i);
    expect(() => toMinor(Number.MAX_SAFE_INTEGER)).toThrow(/safe integer/i);
  });
});

describe('parseWorkbookRows', () => {
  const sheet = [
    ['1НБ', null, null, null, null, null, null, null, null, '1НБ'],
    ['№', 'ПІП', 'Н/н', 'Найменування', '№ книги', 'Од.виміру', 'Ціна, грн.', 'Кількість', 'Сума,грн.'],
    [1, 'Багряк Юрій Миколяйович', 1014046021, 'Тренажер № 1', '№ 5 (арк. 25)', 'к-т', 122850.98, 1, 122850.98],
    [null, null, null, null, null, null, null, null, 122850.98], [],
    ['СКЛАД', null, null, null, null, null, null, null, null, 'СКЛАД'],
    ['№', 'ПІП', 'Н/н', 'Найменування', '№ книги', 'Од.виміру', 'Ціна, грн.', 'Кількість', 'Сума,грн.'],
    [1, '?', null, 'Відбійник', '№ 5 (арк. 73)', 'шт', 3500, 4, 14000],
  ];
  it('розбирає дві секції й пропускає підсумкові рядки', () => {
    const parsed = parseWorkbookRows(sheet);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({ row: 3, section: '1НБ', person: 'Багряк Юрій Миколяйович', inventoryNumber: '1014046021', inventoryNumberWasNumeric: true, name: 'Тренажер № 1', bookName: '№ 5', sheet: '25', unit: 'к-т', priceMinor: 12285098, quantityMilli: 1000 });
  });
  it('порожня особа й порожній номер не ламають розбір', () => {
    const parsed = parseWorkbookRows(sheet);
    expect(parsed[1].section).toBe('СКЛАД');
    expect(parsed[1].person).toBeNull();
    expect(parsed[1].inventoryNumber).toBe('');
  });
  it('порожня кількість дає null, а не нуль і не помилку', () => {
    const withBlank = [
      ['X', null, null, null, null, null, null, null, null, 'X'],
      ['№', 'ПІП', 'Н/н', 'Найменування', '№ книги', 'Од.виміру', 'Ціна, грн.', 'Кількість', 'Сума,грн.'],
      [1, 'Хтось', 111, 'Комплект', '№ 3 (арк. 107)', 'шт.', 2900, ' ', '#VALUE!'],
    ];
    expect(parseWorkbookRows(withBlank)[0].quantityMilli).toBeNull();
  });
  it('зберігає числове походження номера незалежно від його текстового вигляду', () => {
    const numericCell = [['X', null, null, null, null, null, null, null, null, 'X'], ['№', 'ПІП', 'Н/н', 'Найменування', '№ книги', 'Од.виміру', 'Ціна, грн.', 'Кількість', 'Сума,грн.'], [1, 'Хтось', 1116062100358390, 'Числовий номер', '№ 3 (арк. 1)', 'шт.', 1, 1, 1]];
    const textCell = [['X', null, null, null, null, null, null, null, null, 'X'], ['№', 'ПІП', 'Н/н', 'Найменування', '№ книги', 'Од.виміру', 'Ціна, грн.', 'Кількість', 'Сума,грн.'], [1, 'Хтось', '1116062100358390', 'Текстовий номер', '№ 3 (арк. 1)', 'шт.', 1, 1, 1]];
    expect(parseWorkbookRows(numericCell)[0].inventoryNumberWasNumeric).toBe(true);
    expect(parseWorkbookRows(textCell)[0].inventoryNumberWasNumeric).toBe(false);
  });
});
