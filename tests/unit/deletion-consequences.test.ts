import { describe, expect, it } from 'vitest';
import type { OperationCardDto } from '../../src/shared/contracts';
import { deletionConsequences, holderLabel } from '../../src/features/operations/model/deletion-consequences';

function card(overrides: Partial<OperationCardDto> = {}): OperationCardDto {
  return {
    id: 'operation-1',
    operationTypeId: 'initial-balance',
    operationTypeName: 'Початковий залишок',
    primitive: 'INCOMING',
    state: 'POSTED',
    operationDate: '2026-08-10',
    note: null,
    documentId: null,
    documentNumber: null,
    documentTypeName: null,
    sourceLocationName: null,
    sourcePersonName: null,
    destinationLocationName: 'Основний склад',
    destinationPersonName: 'Іваненко І. І.',
    lines: [
      {
        inventoryItemId: 'item-1',
        inventoryNumber: '10-000-001',
        inventoryName: 'Ноутбук',
        unit: 'шт',
        quantityMilli: 5_000,
        sourceBalanceMilli: null,
        destinationBalanceMilli: 12_000,
      },
    ],
    editedAt: null,
    createdAt: '2026-08-10T09:00:00.000Z',
    updatedAt: '2026-08-10T09:00:00.000Z',
    ...overrides,
  };
}

describe('holderLabel', () => {
  it('без особи показує саме місце', () => {
    expect(holderLabel('Основний склад', null)).toBe('Основний склад');
  });

  it('з особою показує обох', () => {
    expect(holderLabel('Основний склад', 'Іваненко І. І.')).toBe('Основний склад (Іваненко І. І.)');
  });

  it('відсутнє місце — прочерк, не порожнє', () => {
    expect(holderLabel(null, null)).toBe('—');
  });
});

describe('deletionConsequences', () => {
  it('чернетка не має наслідків для залишків', () => {
    expect(deletionConsequences(card({ state: 'DRAFT' }))).toEqual([]);
  });

  it('НАДХОДЖЕННЯ: видалення знімає кількість з отримувача', () => {
    const [consequence] = deletionConsequences(card());
    expect(consequence).toMatchObject({
      holder: 'DESTINATION',
      holderName: 'Основний склад (Іваненко І. І.)',
      currentMilli: 12_000,
      afterMilli: 7_000,
    });
  });

  it('ВИБУТТЯ: видалення повертає кількість джерелу', () => {
    const consequences = deletionConsequences(card({
      primitive: 'OUTGOING',
      sourceLocationName: 'Основний склад',
      sourcePersonName: null,
      destinationLocationName: null,
      destinationPersonName: null,
      lines: [{
        inventoryItemId: 'item-1', inventoryNumber: '10-000-001', inventoryName: 'Ноутбук',
        unit: 'шт', quantityMilli: 2_000, sourceBalanceMilli: 3_000, destinationBalanceMilli: null,
      }],
    }));
    expect(consequences).toEqual([expect.objectContaining({
      holder: 'SOURCE', holderName: 'Основний склад', currentMilli: 3_000, afterMilli: 5_000,
    })]);
  });

  it('ПЕРЕМІЩЕННЯ: два наслідки на рядок — джерелу повертається, отримувача зменшує', () => {
    const consequences = deletionConsequences(card({
      primitive: 'TRANSFER',
      sourceLocationName: 'Склад А',
      sourcePersonName: null,
      destinationLocationName: 'Склад Б',
      destinationPersonName: 'Петренко П. П.',
      lines: [{
        inventoryItemId: 'item-1', inventoryNumber: '10-000-001', inventoryName: 'Ноутбук',
        unit: 'шт', quantityMilli: 1_000, sourceBalanceMilli: 4_000, destinationBalanceMilli: 6_000,
      }],
    }));
    expect(consequences).toEqual([
      expect.objectContaining({ holder: 'SOURCE', holderName: 'Склад А', currentMilli: 4_000, afterMilli: 5_000 }),
      expect.objectContaining({ holder: 'DESTINATION', holderName: 'Склад Б (Петренко П. П.)', currentMilli: 6_000, afterMilli: 5_000 }),
    ]);
  });

  it('багаторядкова операція дає наслідок на кожен рядок', () => {
    const consequences = deletionConsequences(card({
      lines: [
        { inventoryItemId: 'item-1', inventoryNumber: '10-000-001', inventoryName: 'Ноутбук', unit: 'шт', quantityMilli: 1_000, sourceBalanceMilli: null, destinationBalanceMilli: 4_000 },
        { inventoryItemId: 'item-2', inventoryNumber: '10-000-002', inventoryName: 'Кабель', unit: 'м', quantityMilli: 2_500, sourceBalanceMilli: null, destinationBalanceMilli: 10_000 },
      ],
    }));
    expect(consequences.map((consequence) => consequence.afterMilli)).toEqual([3_000, 7_500]);
    expect(new Set(consequences.map((consequence) => consequence.key)).size).toBe(2);
  });

  it('від\'ємний результат не ховається: його показують, і бекенд відмовить', () => {
    const [consequence] = deletionConsequences(card({
      lines: [{
        inventoryItemId: 'item-1', inventoryNumber: '10-000-001', inventoryName: 'Ноутбук',
        unit: 'шт', quantityMilli: 5_000, sourceBalanceMilli: null, destinationBalanceMilli: 2_000,
      }],
    }));
    expect(consequence.afterMilli).toBe(-3_000);
  });
});
