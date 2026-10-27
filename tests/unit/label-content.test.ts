import { describe, expect, it } from 'vitest';
import { buildLabelSpec, maxQrPayloadBytes } from '../../src/application/labels/label-content';
import type { InventorySummaryDto } from '../../src/shared/inventory/contract';
import type { LabelQrField } from '../../src/shared/labels/contract';

function card(overrides: Partial<InventorySummaryDto> = {}): InventorySummaryDto {
  return {
    id: 'card-1',
    nomenclatureNumber: 'INV-001',
    inventoryNumber: null,
    name: 'Стілець',
    unit: 'шт.',
    unitPriceMinor: 123450,
    bookId: 'book-1',
    bookName: 'Книга 1',
    categoryId: 'cat-1',
    categoryName: 'Меблі',
    sourceId: null,
    sourceName: null,
    sheet: '12',
    isActive: true,
    serviceState: { kind: 'STORED' },
    serviceStateText: 'на зберіганні',
    totalQuantityMilli: 1000,
    totalValueMinor: 123450,
    holderQuantityMilli: null,
    holderValueMinor: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function payloadOf(overrides: Partial<InventorySummaryDto>, fields: readonly LabelQrField[]) {
  const result = buildLabelSpec(card(overrides), fields);
  if (!result.ok) throw new Error(result.error.code);
  return result.value.payload;
}

describe('QR label content', () => {
  it('writes one «Назва: значення» line per chosen field', () => {
    expect(payloadOf({}, ['NOMENCLATURE_NUMBER', 'NAME'])).toBe(
      'Номенклатурний номер: INV-001\nНайменування: Стілець',
    );
  });

  it('orders lines canonically whatever order the fields were chosen in', () => {
    expect(payloadOf({}, ['NAME', 'NOMENCLATURE_NUMBER'])).toBe(
      'Номенклатурний номер: INV-001\nНайменування: Стілець',
    );
  });

  it('writes the inventory number as its own line after the nomenclature number', () => {
    expect(
      payloadOf({ inventoryNumber: '00123' }, ['NAME', 'INVENTORY_NUMBER', 'NOMENCLATURE_NUMBER']),
    ).toBe('Номенклатурний номер: INV-001\nІнвентарний номер: 00123\nНайменування: Стілець');
  });

  it('skips an empty inventory number in the QR content', () => {
    expect(payloadOf({ inventoryNumber: null }, ['INVENTORY_NUMBER', 'NAME'])).toBe(
      'Найменування: Стілець',
    );
  });

  it('formats the price from kopiykas without floats', () => {
    expect(payloadOf({ unitPriceMinor: 123450 }, ['PRICE'])).toBe('Ціна: 1 234,50 грн');
    expect(payloadOf({ unitPriceMinor: 5 }, ['PRICE'])).toBe('Ціна: 0,05 грн');
    expect(payloadOf({ unitPriceMinor: 0 }, ['PRICE'])).toBe('Ціна: 0,00 грн');
    expect(payloadOf({ unitPriceMinor: 100000000 }, ['PRICE'])).toBe('Ціна: 1 000 000,00 грн');
  });

  it('includes the receipt source only when selected and filled', () => {
    expect(payloadOf({ sourceName: 'Благодійна допомога' }, ['SOURCE'])).toBe(
      'Джерело надходження: Благодійна допомога',
    );
    expect(payloadOf({ sourceName: 'Благодійна допомога' }, ['NAME'])).toBe(
      'Найменування: Стілець',
    );
    expect(payloadOf({ sourceName: null }, ['NAME', 'SOURCE'])).toBe('Найменування: Стілець');
    expect(payloadOf({ sourceName: '' }, ['NAME', 'SOURCE'])).toBe('Найменування: Стілець');
  });

  it('skips empty optional fields', () => {
    const payload = payloadOf(
      {
        bookId: null,
        bookName: null,
        sheet: null,
        categoryId: null,
        categoryName: null,
        sourceId: null,
        sourceName: null,
        serviceState: { kind: 'NONE' },
        serviceStateText: '—',
      },
      ['NAME', 'BOOK', 'SHEET', 'CATEGORY', 'SERVICE_STATE'],
    );
    expect(payload).toBe('Найменування: Стілець');
  });

  it('includes every field when present', () => {
    expect(
      payloadOf({}, [
        'NOMENCLATURE_NUMBER',
        'NAME',
        'UNIT',
        'PRICE',
        'BOOK',
        'SHEET',
        'CATEGORY',
        'SERVICE_STATE',
      ]),
    ).toBe(
      [
        'Номенклатурний номер: INV-001',
        'Найменування: Стілець',
        'Одиниця виміру: шт.',
        'Ціна: 1 234,50 грн',
        'Книга обліку: Книга 1',
        'Аркуш: 12',
        'Категорія: Меблі',
        'Експлуатація: на зберіганні',
      ].join('\n'),
    );
  });

  it('keeps the caption independent of the chosen fields', () => {
    const result = buildLabelSpec(card(), ['UNIT']);
    expect(result.ok && result.value.captionNumber).toBe('INV-001');
    expect(result.ok && result.value.captionName).toBe('Стілець');
  });

  it('accepts a payload of exactly the limit and refuses one byte more, naming the card', () => {
    const prefixBytes = new TextEncoder().encode('Найменування: ').length;
    const atLimit = card({ name: 'a'.repeat(maxQrPayloadBytes - prefixBytes) });
    expect(buildLabelSpec(atLimit, ['NAME']).ok).toBe(true);
    const over = buildLabelSpec(card({ name: 'a'.repeat(maxQrPayloadBytes - prefixBytes + 1) }), [
      'NAME',
    ]);
    expect(over.ok).toBe(false);
    if (!over.ok) {
      expect(over.error.code).toBe('LABEL_QR_TOO_LONG');
      expect(over.error.message).toContain('INV-001');
    }
  });

  it('counts UTF-8 bytes, not characters', () => {
    const result = buildLabelSpec(card({ name: 'я'.repeat(600) }), ['NAME']);
    expect(result.ok).toBe(false);
  });
});
