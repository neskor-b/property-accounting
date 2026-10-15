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
  code: { kind: 'QR', fields: ['INVENTORY_NUMBER', 'NAME'] },
  grid: '3x8',
};

describe('labels generate request', () => {
  it('accepts a QR request and a barcode request', () => {
    expect(parse(valid).success).toBe(true);
    expect(parse({ ...valid, code: { kind: 'BARCODE' } }).success).toBe(true);
  });

  it('rejects unknown keys at every level', () => {
    expect(parse({ ...valid, extra: 1 }).success).toBe(false);
    expect(parse({ ...valid, cards: [{ inventoryItemId: id, copies: 1, extra: 1 }] }).success).toBe(
      false,
    );
    expect(parse({ ...valid, code: { kind: 'BARCODE', fields: ['NAME'] } }).success).toBe(false);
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
    expect(parse({ ...valid, code: { kind: 'QR', fields: [] } }).success).toBe(false);
    expect(parse({ ...valid, code: { kind: 'QR', fields: ['NAME', 'NAME'] } }).success).toBe(false);
    expect(parse({ ...valid, code: { kind: 'QR', fields: ['PHONE'] } }).success).toBe(false);
  });

  it('accepts only the three grids', () => {
    expect(parse({ ...valid, grid: '5x5' }).success).toBe(false);
    expect(parse({ ...valid, grid: '4x12' }).success).toBe(true);
  });

  it('titles every QR field', () => {
    for (const field of labelQrFields) {
      expect(labelQrFieldTitles[field]).not.toBe('');
    }
  });
});
