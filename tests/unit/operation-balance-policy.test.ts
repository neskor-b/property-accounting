import { describe, expect, it } from 'vitest';
import {
  affectedBalanceKeys,
  applyBalanceStages,
  replayPostedOperations,
} from '../../src/application/use-cases/operations/operation-balance-policy';
import type { OperationDto } from '../../src/application/ports/operation-repository';
import { calculateDeltas } from '../../src/domain/accounting';
import type { BalanceDelta } from '../../src/domain/inventory';

const holder = { locationId: 'warehouse', personId: 'person-a' };

function delta(
  servedSince: string | null,
  quantityDeltaMilli: number,
): BalanceDelta {
  return {
    inventoryItemId: 'inventory-a',
    holder,
    servedSince,
    quantityDeltaMilli,
  };
}

describe('operation balance policy', () => {
  it('keeps shares with different launches apart', () => {
    const applied = applyBalanceStages(
      [],
      [[delta('2026-09-29', 2000), delta(null, 1000), delta('2026-09-28', 3000)]],
    );

    expect(applied).toEqual({
      ok: true,
      value: [
        {
          inventoryItemId: 'inventory-a',
          holder,
          servedSince: null,
          quantityMilli: 1000,
        },
        {
          inventoryItemId: 'inventory-a',
          holder,
          servedSince: '2026-09-28',
          quantityMilli: 3000,
        },
        {
          inventoryItemId: 'inventory-a',
          holder,
          servedSince: '2026-09-29',
          quantityMilli: 2000,
        },
      ],
    });
    expect(
      affectedBalanceKeys([[delta('2026-09-28', 1), delta(null, 1)]]),
    ).toEqual([
      { inventoryItemId: 'inventory-a', holder, servedSince: null },
      {
        inventoryItemId: 'inventory-a',
        holder,
        servedSince: '2026-09-28',
      },
    ]);
  });

  it('reports the launch of an insufficient share', () => {
    const stored = {
      inventoryItemId: 'inventory-a',
      holder,
      servedSince: null,
      quantityMilli: 9000,
    };

    expect(
      applyBalanceStages([stored], [[delta('2026-09-28', -4000)]]),
    ).toMatchObject({
      ok: false,
      error: {
        code: 'INSUFFICIENT_BALANCE',
        inventoryItemId: 'inventory-a',
        servedSince: '2026-09-28',
        available: 0,
        requested: 4000,
      },
    });
  });
});

function operation(id: string, primitive: OperationDto['primitive'], quantityMilli: number,
  operationDate = '2026-09-28', servedSince: string | null = null): OperationDto {
  return { id, primitive, operationDate, operationTypeId: primitive, state: 'POSTED',
    note: null, documentId: null, source: primitive === 'INCOMING' ? null : holder,
    destination: primitive === 'OUTGOING' ? null : holder,
    lines: [{ inventoryItemId: 'inventory-a', quantityMilli, servedSince }],
    editedAt: null, createdAt: '', updatedAt: '' };
}

it('same-date commissions share one balance', () => {
  const result = replayPostedOperations([
    operation('receipt', 'INCOMING', 1_355_000),
    operation('first', 'COMMISSION', 1_315_000),
    operation('second', 'COMMISSION', 40_000),
  ]);
  expect(result).toEqual({ ok: true, value: [
    { inventoryItemId: 'inventory-a', holder, servedSince: null, quantityMilli: 0 },
    { inventoryItemId: 'inventory-a', holder, servedSince: '2026-09-28', quantityMilli: 1_355_000 },
  ] });
});

it('different service dates remain separate', () => {
  const result = replayPostedOperations([
    operation('receipt', 'INCOMING', 1_355_000),
    operation('first', 'COMMISSION', 1_315_000),
    operation('second', 'COMMISSION', 40_000, '2026-09-29'),
  ]);
  expect(result.ok && result.value.map(balance => [balance.servedSince, balance.quantityMilli]))
    .toEqual([[null, 0], ['2026-09-28', 1_315_000], ['2026-09-29', 40_000]]);
});

it('legacy same-date lines replay without losing journal rows', () => {
  const outgoing = operation('outgoing', 'OUTGOING', 1_315_000, '2026-10-07', '2026-09-28');
  const journal = { ...outgoing, lines: [...outgoing.lines,
    { inventoryItemId: 'inventory-a', servedSince: '2026-09-28', quantityMilli: 40_000 }] };
  const original = structuredClone(journal.lines);
  expect(calculateDeltas({ ...journal, operationId: journal.id })).toMatchObject({
    ok: false, error: { code: 'DUPLICATE_SHARE' } });
  const result = replayPostedOperations([operation('receipt', 'INCOMING', 1_355_000),
    operation('commission', 'COMMISSION', 1_355_000), journal]);
  expect(result.ok && result.value.map(balance => balance.quantityMilli)).toEqual([0, 0]);
  expect(journal.lines).toEqual(original);
});

it('keeps different holders and inventory numbers separate', () => {
  expect(applyBalanceStages([], [[delta('2026-09-28', 1000),
    { ...delta('2026-09-28', 2000), holder: { ...holder, personId: 'person-b' } },
    { ...delta('2026-09-28', 3000), inventoryItemId: 'inventory-b' },
    { ...delta('2026-09-28', 4000), holder: { ...holder, locationId: 'elsewhere' } },
  ]])).toMatchObject({ ok: true, value: expect.arrayContaining([
    expect.objectContaining({ quantityMilli: 1000 }), expect.objectContaining({ quantityMilli: 2000 }),
    expect.objectContaining({ quantityMilli: 3000 }), expect.objectContaining({ quantityMilli: 4000 }),
  ]) });
});

it('reports servedSince on safe-integer overflow', () => {
  expect(applyBalanceStages([], [[delta('2026-09-28', Number.MAX_SAFE_INTEGER),
    delta('2026-09-28', 1)]] )).toMatchObject({ ok: false,
    error: { code: 'BALANCE_QUANTITY_OUT_OF_RANGE', servedSince: '2026-09-28' } });
});
