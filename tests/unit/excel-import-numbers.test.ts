import { describe, expect, it } from 'vitest';
import { parsePriceText, parseQuantityText } from '../../src/domain/excel-import/decimal-text';
import { cellText, foldName, identifierText } from '../../src/domain/excel-import/import-cell';

describe('cellText', () => {
  it('reads strings, numbers and dates as trimmed single-spaced text', () => {
    expect(cellText('  Шолом   бойовий ')).toBe('Шолом бойовий');
    expect(cellText(12345)).toBe('12345');
    expect(cellText(new Date('2026-03-05T00:00:00Z'))).toBe('2026-03-05');
  });

  it('reads empty, missing and boolean cells as empty text', () => {
    expect(cellText(null)).toBe('');
    expect(cellText(undefined)).toBe('');
    expect(cellText(true)).toBe('');
  });
});

describe('identifierText', () => {
  it('keeps the stored text of a number cell and the text of a text cell, trimmed only', () => {
    expect(identifierText({ value: 12345678901234567000, text: '12345678901234567890' })).toBe(
      '12345678901234567890',
    );
    expect(identifierText(125)).toBe('125');
    expect(identifierText(' 000125 ')).toBe('000125');
    expect(identifierText('A  1')).toBe('A  1');
    expect(identifierText(null)).toBe('');
  });

  it('reads a number cell by its value as ordinary text', () => {
    expect(cellText({ value: 1.1, text: '1.1000000000000001' })).toBe('1.1');
  });
});

describe('foldName', () => {
  it('ignores case and repeated spaces', () => {
    expect(foldName('  Шолом   БОЙОВИЙ ')).toBe('шолом бойовий');
  });
});

describe('parsePriceText', () => {
  it.each([
    ['1234,50', 123450],
    ['1 234,50', 123450],
    ['1 234.5', 123450],
    ['100', 10000],
    ['0', 0],
    ['12,500', 1250],
    ['0,05', 5],
  ])('reads %s as %i kopiykas', (text, minor) => {
    expect(parsePriceText(text)).toEqual({ ok: true, value: minor });
  });

  it('rejects more than two decimals instead of rounding', () => {
    expect(parsePriceText('12,345')).toEqual({ ok: false, error: 'DECIMALS' });
  });

  it.each(['abc', '-5', '1e+21', '1.234,50', '12,3,4'])('rejects %s as malformed', (text) => {
    expect(parsePriceText(text)).toEqual({ ok: false, error: 'FORMAT' });
  });

  it('reports an empty cell', () => {
    expect(parsePriceText('')).toEqual({ ok: false, error: 'EMPTY' });
    expect(parsePriceText('   ')).toEqual({ ok: false, error: 'EMPTY' });
  });
});

describe('parseQuantityText', () => {
  it('reads thousandths', () => {
    expect(parseQuantityText('2,5')).toEqual({ ok: true, value: 2500 });
    expect(parseQuantityText('1 000')).toEqual({ ok: true, value: 1_000_000 });
  });

  it('rejects a fourth decimal', () => {
    expect(parseQuantityText('0,0001')).toEqual({ ok: false, error: 'DECIMALS' });
  });

  it('rejects a value beyond the safe integer range', () => {
    expect(parseQuantityText('99999999999999999999')).toEqual({ ok: false, error: 'FORMAT' });
  });
});
