import { describe, expect, it } from 'vitest';
import {
  labelQrFieldTitles,
  labelQrFields,
  labelsChannels,
} from '../../src/shared/labels/contract';

const id = '0b8a6a3e-6c43-4f59-9d2a-5b8a1f4d7e11';
const other = '1c9b7b4f-7d54-4a6a-8e3b-6c9b2a5e8f22';

function parse(request: unknown) {
  return labelsChannels.generate.request.safeParse(request);
}

const valid = {
  cards: [{ inventoryItemId: id, copies: 1 }],
  fields: ['NOMENCLATURE_NUMBER', 'NAME'],
  layout: 'STANDARD',
};

describe('labels generate request', () => {
  it('accepts a request with cards and QR fields', () => {
    expect(parse(valid).success).toBe(true);
  });

  it('accepts the receipt source as a QR field', () => {
    expect(parse({ ...valid, fields: ['SOURCE'] }).success).toBe(true);
  });

  it('accepts the inventory number as a QR field next to the nomenclature number', () => {
    expect(parse({ ...valid, fields: ['NOMENCLATURE_NUMBER', 'INVENTORY_NUMBER'] }).success).toBe(
      true,
    );
    expect(labelQrFieldTitles.INVENTORY_NUMBER).toBe('Інвентарний номер');
    expect(labelQrFields.indexOf('INVENTORY_NUMBER')).toBe(
      labelQrFields.indexOf('NOMENCLATURE_NUMBER') + 1,
    );
  });

  it('rejects unknown keys at every level', () => {
    expect(parse({ ...valid, extra: 1 }).success).toBe(false);
    expect(parse({ ...valid, cards: [{ inventoryItemId: id, copies: 1, extra: 1 }] }).success).toBe(
      false,
    );
    expect(parse({ ...valid, grid: '3x8' }).success).toBe(false);
    expect(parse({ ...valid, code: { kind: 'QR' } }).success).toBe(false);
  });

  it('bounds copies to 1..100 integers', () => {
    for (const copies of [0, 101, 1.5, -1]) {
      expect(parse({ ...valid, cards: [{ inventoryItemId: id, copies }] }).success).toBe(false);
    }
    expect(parse({ ...valid, cards: [{ inventoryItemId: id, copies: 100 }] }).success).toBe(true);
  });

  it('requires at least one card, at most 500, and no repeated card', () => {
    expect(parse({ ...valid, cards: [] }).success).toBe(false);
    expect(
      parse({
        ...valid,
        cards: [
          { inventoryItemId: id, copies: 1 },
          { inventoryItemId: id, copies: 2 },
        ],
      }).success,
    ).toBe(false);
    expect(
      parse({
        ...valid,
        cards: [
          { inventoryItemId: id, copies: 1 },
          { inventoryItemId: other, copies: 2 },
        ],
      }).success,
    ).toBe(true);
  });

  it('requires a non-empty, duplicate-free QR field list of known fields', () => {
    expect(parse({ ...valid, fields: [] }).success).toBe(false);
    expect(parse({ ...valid, fields: ['NAME', 'NAME'] }).success).toBe(false);
    expect(parse({ ...valid, fields: ['PHONE'] }).success).toBe(false);
  });

  it('accepts only known layouts and no start cell', () => {
    expect(parse({ ...valid, layout: 'HUGE' }).success).toBe(false);
    for (const layout of ['SMALL', 'STANDARD', 'LARGE']) {
      expect(parse({ ...valid, layout }).success).toBe(true);
    }
    expect(parse({ ...valid, startCell: 1 }).success).toBe(false);
  });

  it('titles every QR field', () => {
    for (const field of labelQrFields) {
      expect(labelQrFieldTitles[field]).not.toBe('');
    }
  });
});
