import { describe, expect, it } from 'vitest';
import {
  allocateReportSheets,
  resolvePersonFullName,
  sheetSequence,
} from '../../tools/excel-migration/parse-report';
import { matchReportToPrices } from '../../tools/excel-migration/match-prices';

describe('sheetSequence', () => {
  it('іде парами: сторінка, потім її друга половина', () => {
    expect(sheetSequence(6, 75)).toEqual(['75', '75/2', '76', '76/2', '77', '77/2']);
  });
  it('непарна кількість закінчується цілою сторінкою', () => {
    expect(sheetSequence(3, 75)).toEqual(['75', '75/2', '76']);
  });
  it('вісімдесят шість позицій закінчуються на 117/2', () => {
    const sheets = sheetSequence(86, 75);
    expect(sheets).toHaveLength(86);
    expect(sheets.at(-1)).toBe('117/2');
  });
  it('пише другу половину через скісну, не в дужках', () => {
    expect(sheetSequence(2, 75)[1]).toBe('75/2');
  });
});

describe('allocateReportSheets', () => {
  const lines = [
    { name: 'OptiLube лубрикант 5 гр навчальний', quantity: 20, person: 'Бачурний Є.Ю' },
    { name: 'RESCUE SHEET, silver or gold insulating foil 210 cm x 160 cm', quantity: 100, person: 'Бачурний Є.Ю' },
    { name: 'TAPE, ADHESIVE, fabric, 2 to 2.5 cm x min. 9m, roll', quantity: 300, person: 'Бачурний Є.Ю' },
    { name: 'Капнограф Capno Cube', quantity: 1, person: 'Бачурний Є.Ю' },
    { name: 'Рюкзак військовий медичний', quantity: 5, person: 'Бачурний Є.Ю' },
  ];
  it('три вже рознесені позиції дістають свої аркуші', () => {
    const allocated = allocateReportSheets(lines);
    expect(allocated[0]).toMatchObject({ sheet: '69', alreadyPlaced: true });
    expect(allocated[1]).toMatchObject({ sheet: '70/2', alreadyPlaced: true });
    expect(allocated[2]).toMatchObject({ sheet: '71', alreadyPlaced: true });
  });
  it('решта починається з 75 і винятки місця в послідовності не займають', () => {
    const allocated = allocateReportSheets(lines);
    expect(allocated[3]).toMatchObject({ sheet: '75', alreadyPlaced: false });
    expect(allocated[4]).toMatchObject({ sheet: '75/2', alreadyPlaced: false });
  });
});

describe('resolvePersonFullName', () => {
  const candidates = [
    'Бачурний Євген Юрійович',
    'Біленко Анатолій Федорович',
    'Шматок Ілля Олександрович',
  ];
  it('знаходить повне імʼя за прізвищем', () => {
    expect(resolvePersonFullName('Бачурний Є.Ю', candidates)).toBe('Бачурний Євген Юрійович');
  });
  it('розбіжність по батькові не заважає, коли прізвище єдине', () => {
    expect(resolvePersonFullName('Шматок І.М.', candidates)).toBe('Шматок Ілля Олександрович');
  });
  it('невідоме прізвище — помилка, а не мовчазний пропуск', () => {
    expect(() => resolvePersonFullName('Невідомий І.І.', candidates)).toThrow(/Невідомий/);
  });
});

describe('matchReportToPrices', () => {
  const prices = [
    { person: 'Бачурний Євген Юрійович', name: 'Капнограф Capno Cube', unit: 'шт.', priceMinor: 5000000, quantity: 1 },
    { person: 'Бачурний Євген Юрійович', name: 'Рюкзак військовий медичний', unit: 'шт.', priceMinor: 330000, quantity: 2 },
    { person: 'Бачурний Євген Юрійович', name: 'Рюкзак військовий медичний', unit: 'шт.', priceMinor: 330000, quantity: 3 },
  ];
  it('точний збіг за назвою й кількістю', () => {
    const { priced, unmatched } = matchReportToPrices([{ name: 'Капнограф Capno Cube', quantity: 1, person: 'Бачурний Євген Юрійович' }], prices);
    expect(unmatched).toHaveLength(0);
    expect(priced[0].priceMinor).toBe(5000000);
    expect(priced[0].unit).toBe('шт.');
  });
  it('позиція, розбита у відомості на дві партії однієї ціни, знаходиться за назвою', () => {
    const { priced, unmatched } = matchReportToPrices([{ name: 'Рюкзак військовий медичний', quantity: 5, person: 'Бачурний Євген Юрійович' }], prices);
    expect(unmatched).toHaveLength(0);
    expect(priced[0].priceMinor).toBe(330000);
  });
  it('те, чого немає у відомості, повертається окремим переліком', () => {
    const { priced, unmatched } = matchReportToPrices([{ name: 'Невідомий засіб', quantity: 1, person: 'Бачурний Євген Юрійович' }], prices);
    expect(priced).toHaveLength(0);
    expect(unmatched).toHaveLength(1);
  });
});
