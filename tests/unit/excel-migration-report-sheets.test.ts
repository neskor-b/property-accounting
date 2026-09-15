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
  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, 1.5])('відхиляє некоректну кількість %s', (count) => {
    expect(() => sheetSequence(count, 75)).toThrow(/кількість/i);
  });
  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, 75.5])('відхиляє некоректну першу сторінку %s', (page) => {
    expect(() => sheetSequence(1, page)).toThrow(/сторінк/i);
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
  it('порівнює точний токен прізвища без урахування регістру', () => {
    expect(resolvePersonFullName('бачурний Є.Ю.', candidates)).toBe('Бачурний Євген Юрійович');
  });
  it('не приймає префікс прізвища за повний збіг', () => {
    expect(() => resolvePersonFullName('Бачур Є.Ю.', candidates)).toThrow(/Бачур/);
  });
  it('відхиляє порожній запис рапорту', () => {
    expect(() => resolvePersonFullName('   ', candidates)).toThrow(/порожн/i);
  });
  it('відхиляє неоднозначне точне прізвище', () => {
    expect(() => resolvePersonFullName('Бачурний Є.Ю.', [...candidates, 'бачурний Інший'])).toThrow(/2 збіг/);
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
  it('зіставляє десятковий агрегат 0,1 + 0,2 з 0,3 без похибки', () => {
    const person = 'Особа';
    const name = 'Набір';
    const lines = [
      { name, quantity: 0.1, person },
      { name, quantity: 0.2, person },
    ];
    const decimalPrices = [
      { person, name, unit: 'к-т', priceMinor: 10000, quantity: 0.3 },
    ];

    const result = matchReportToPrices(lines, decimalPrices);

    expect(result.unmatched).toEqual([]);
    expect(result.priced).toHaveLength(2);
  });
  it('те, чого немає у відомості, повертається окремим переліком', () => {
    const { priced, unmatched } = matchReportToPrices([{ name: 'Невідомий засіб', quantity: 1, person: 'Бачурний Євген Юрійович' }], prices);
    expect(priced).toHaveLength(0);
    expect(unmatched).toHaveLength(1);
  });
  it('нормалізує лише пробіли та розділові знаки в назві', () => {
    const { priced, unmatched } = matchReportToPrices(
      [{ name: '  Капнограф   Capno Cube ', quantity: 1, person: '  БАЧУРНИЙ   ЄВГЕН ЮРІЙОВИЧ ' }],
      prices,
    );
    expect(unmatched).toHaveLength(0);
    expect(priced[0].priceMinor).toBe(5000000);
  });
  it('не зіставляє префікс назви з довшою позицією', () => {
    const { priced, unmatched } = matchReportToPrices(
      [{ name: 'Рюкзак', quantity: 5, person: 'Бачурний Євген Юрійович' }], prices,
    );
    expect(priced).toHaveLength(0);
    expect(unmatched).toHaveLength(1);
  });
  it('не зіставляє порожню або пробільну назву', () => {
    const { priced, unmatched } = matchReportToPrices(
      [{ name: '   ', quantity: 1, person: 'Бачурний Євген Юрійович' }], prices,
    );
    expect(priced).toHaveLength(0);
    expect(unmatched).toHaveLength(1);
  });
  it('за розбіжності сумарної кількості лишає без ціни всю групу', () => {
    const lines = [
      { name: 'Рюкзак військовий медичний', quantity: 2, person: 'Бачурний Євген Юрійович' },
      { name: 'Рюкзак військовий медичний', quantity: 4, person: 'Бачурний Євген Юрійович' },
    ];
    const { priced, unmatched } = matchReportToPrices(
      lines,
      prices,
    );
    expect(priced).toHaveLength(0);
    expect(unmatched).toEqual(lines);
  });
  it('не обирає першу з партій з різними цінами', () => {
    const mixed = [
      { ...prices[1], priceMinor: 330000 },
      { ...prices[2], priceMinor: 330001 },
    ];
    const { priced, unmatched } = matchReportToPrices(
      [{ name: 'Рюкзак військовий медичний', quantity: 5, person: 'Бачурний Євген Юрійович' }], mixed,
    );
    expect(priced).toHaveLength(0);
    expect(unmatched).toHaveLength(1);
  });
  it('не обирає першу з партій з різними одиницями', () => {
    const mixed = [
      { ...prices[1], unit: 'шт.' },
      { ...prices[2], unit: 'компл.' },
    ];
    const { priced, unmatched } = matchReportToPrices(
      [{ name: 'Рюкзак військовий медичний', quantity: 5, person: 'Бачурний Євген Юрійович' }], mixed,
    );
    expect(priced).toHaveLength(0);
    expect(unmatched).toHaveLength(1);
  });
  it('відхиляє неоднозначні дублікати точного збігу з різною ціною', () => {
    const duplicates = [
      { ...prices[0], priceMinor: 5000000 },
      { ...prices[0], priceMinor: 5000001 },
    ];
    const { priced, unmatched } = matchReportToPrices(
      [{ name: 'Капнограф Capno Cube', quantity: 1, person: 'Бачурний Євген Юрійович' }], duplicates,
    );
    expect(priced).toHaveLength(0);
    expect(unmatched).toHaveLength(1);
  });
  it('обирає однаковий результат для тотожних цін незалежно від їх порядку', () => {
    const duplicates = [
      { ...prices[1], name: 'Рюкзак   військовий медичний' },
      { ...prices[2], name: 'Рюкзак військовий медичний' },
    ];
    const line = [{ name: 'Рюкзак військовий медичний', quantity: 5, person: 'Бачурний Євген Юрійович' }];
    expect(matchReportToPrices(line, duplicates).priced).toEqual(matchReportToPrices(line, [...duplicates].reverse()).priced);
  });

  it('зіставляє три однакові рядки з повним мультинабором двох цін', () => {
    const name = 'Тренажер зупинки критичної кровотечі стегна HEMORRHAGE CONTROL LEG TRAINER';
    const person = 'Бачурний Євген Юрійович';
    const lines = [
      { name, quantity: 1, person },
      { name, quantity: 1, person },
      { name, quantity: 1, person },
    ];
    const mixedPrices = [
      { person, name, unit: 'шт.', priceMinor: 9225546, quantity: 1 },
      { person, name, unit: 'шт.', priceMinor: 9137240, quantity: 1 },
      { person, name, unit: 'шт.', priceMinor: 9137240, quantity: 1 },
    ];

    const result = matchReportToPrices(lines, mixedPrices);

    expect(result.unmatched).toEqual([]);
    expect(result.priced.map((line) => ({ unit: line.unit, priceMinor: line.priceMinor }))).toEqual([
      { unit: 'шт.', priceMinor: 9137240 },
      { unit: 'шт.', priceMinor: 9137240 },
      { unit: 'шт.', priceMinor: 9225546 },
    ]);
    expect(matchReportToPrices(lines, [...mixedPrices].reverse())).toEqual(result);
  });

  it('зіставляє десятковий мультинабір змішаних цін один до одного', () => {
    const person = 'Особа';
    const name = 'Медичний набір';
    const lines = [
      { name, quantity: 0.1, person },
      { name, quantity: 0.2, person },
    ];
    const decimalPrices = [
      { person, name, unit: 'шт.', priceMinor: 20000, quantity: 0.2 },
      { person, name, unit: 'шт.', priceMinor: 10000, quantity: 0.1 },
    ];

    const result = matchReportToPrices(lines, decimalPrices);

    expect(result.unmatched).toEqual([]);
    expect(result.priced.map(({ priceMinor }) => priceMinor)).toEqual([10000, 20000]);
  });

  it.each([
    { caseName: 'зайва точність', quantity: 1.0001 },
    { caseName: 'небезпечний діапазон', quantity: Number.MAX_SAFE_INTEGER },
  ])('голосно відхиляє некоректну кількість: $caseName', ({ quantity }) => {
    const person = 'Особа';
    const name = 'Набір';

    expect(() => matchReportToPrices(
      [{ name, quantity, person }],
      [{ person, name, unit: 'шт.', priceMinor: 10000, quantity }],
    )).toThrow();
  });

  it('не повторює кандидата, коли рядків змішаних цін не вистачає для повної групи', () => {
    const name = 'Тренажер';
    const person = 'Бачурний Євген Юрійович';
    const lines = [
      { name, quantity: 1, person },
      { name, quantity: 1, person },
      { name, quantity: 1, person },
    ];
    const insufficient = [
      { person, name, unit: 'шт.', priceMinor: 100000, quantity: 1 },
      { person, name, unit: 'шт.', priceMinor: 200000, quantity: 2 },
    ];

    expect(matchReportToPrices(lines, insufficient)).toEqual({ priced: [], unmatched: lines });
  });

  it('не зіставляє змішані ціни без повної взаємно-однозначної відповідності кількостей', () => {
    const name = 'Набір';
    const person = 'Бачурний Євген Юрійович';
    const lines = [
      { name, quantity: 1, person },
      { name, quantity: 1, person },
      { name, quantity: 4, person },
    ];
    const pricesWithoutBijection = [
      { person, name, unit: 'шт.', priceMinor: 100000, quantity: 1 },
      { person, name, unit: 'шт.', priceMinor: 200000, quantity: 2 },
      { person, name, unit: 'шт.', priceMinor: 300000, quantity: 3 },
    ];

    expect(matchReportToPrices(lines, pricesWithoutBijection)).toEqual({ priced: [], unmatched: lines });
  });

  it('зберігає порядок рапорту між розірваними групами', () => {
    const person = 'Бачурний Євген Юрійович';
    const lines = [
      { name: 'Набір для ноги', quantity: 1, person },
      { name: 'Капнограф Capno Cube', quantity: 1, person },
      { name: 'Набір   для ноги', quantity: 1, person },
    ];
    const sourcePrices = [
      { person, name: 'Набір для ноги', unit: 'шт.', priceMinor: 200000, quantity: 1 },
      prices[0],
      { person, name: 'Набір для ноги', unit: 'шт.', priceMinor: 100000, quantity: 1 },
    ];

    const result = matchReportToPrices(lines, sourcePrices);

    expect(result.unmatched).toEqual([]);
    expect(result.priced.map((line) => line.name)).toEqual([
      'Набір для ноги',
      'Капнограф Capno Cube',
      'Набір   для ноги',
    ]);
    expect(result.priced.map((line) => line.priceMinor)).toEqual([100000, 5000000, 200000]);
  });
});
