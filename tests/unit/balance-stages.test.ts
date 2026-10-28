import { describe, expect, it } from 'vitest';
import {
  historicalOperationDeltas,
  invertDeltas,
  affectedBalanceKeys,
  applyBalanceStages,
  netBalancesOf,
  replayPostedOperations,
  type RecordedMovement,
} from '../../src/domain/operations/balance-stages';
import type { OperationRecord } from '../../src/application/operations/ports';
import { calculateDeltas } from '../../src/domain/operations/accounting';
import type { BalanceDelta } from '../../src/domain/inventory/inventory';

const holder = { locationId: 'warehouse', personId: 'person-a' };

function delta(servedSince: string | null, quantityDeltaMilli: number): BalanceDelta {
  return {
    inventoryItemId: 'inventory-a',
    holder,
    servedSince,
    quantityDeltaMilli,
  };
}

describe('balance stages', () => {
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
    expect(affectedBalanceKeys([[delta('2026-09-28', 1), delta(null, 1)]])).toEqual([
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

    expect(applyBalanceStages([stored], [[delta('2026-09-28', -4000)]])).toMatchObject({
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

function operation(
  id: string,
  primitive: OperationRecord['primitive'],
  quantityMilli: number,
  operationDate = '2026-09-28',
  servedSince: string | null = null,
): OperationRecord {
  return {
    id,
    primitive,
    operationDate,
    operationTypeId: primitive,
    state: 'POSTED',
    note: null,
    basisDocumentIds: [],
    source: primitive === 'INCOMING' ? null : holder,
    destination: primitive === 'OUTGOING' ? null : holder,
    lines: [{ inventoryItemId: 'inventory-a', quantityMilli, servedSince }],
    editedAt: null,
    createdAt: '',
    updatedAt: '',
  };
}

it('same-date commissions share one balance', () => {
  const result = replayPostedOperations([
    operation('receipt', 'INCOMING', 1_355_000),
    operation('first', 'COMMISSION', 1_315_000),
    operation('second', 'COMMISSION', 40_000),
  ]);
  expect(result).toEqual({
    ok: true,
    value: [
      { inventoryItemId: 'inventory-a', holder, servedSince: null, quantityMilli: 0 },
      {
        inventoryItemId: 'inventory-a',
        holder,
        servedSince: '2026-09-28',
        quantityMilli: 1_355_000,
      },
    ],
  });
});

it('different service dates remain separate', () => {
  const result = replayPostedOperations([
    operation('receipt', 'INCOMING', 1_355_000),
    operation('first', 'COMMISSION', 1_315_000),
    operation('second', 'COMMISSION', 40_000, '2026-09-29'),
  ]);
  expect(
    result.ok && result.value.map((balance) => [balance.servedSince, balance.quantityMilli]),
  ).toEqual([
    [null, 0],
    ['2026-09-28', 1_315_000],
    ['2026-09-29', 40_000],
  ]);
});

it('legacy same-date lines replay without losing journal rows', () => {
  const outgoing = operation('outgoing', 'OUTGOING', 1_315_000, '2026-10-07', '2026-09-28');
  const journal = {
    ...outgoing,
    lines: [
      ...outgoing.lines,
      { inventoryItemId: 'inventory-a', servedSince: '2026-09-28', quantityMilli: 40_000 },
    ],
  };
  const original = structuredClone(journal.lines);
  expect(calculateDeltas({ ...journal, operationId: journal.id })).toMatchObject({
    ok: false,
    error: { code: 'DUPLICATE_SHARE' },
  });
  const result = replayPostedOperations([
    operation('receipt', 'INCOMING', 1_355_000),
    operation('commission', 'COMMISSION', 1_355_000),
    journal,
  ]);
  expect(result.ok && result.value.map((balance) => balance.quantityMilli)).toEqual([0, 0]);
  expect(journal.lines).toEqual(original);
});

it('keeps different holders and nomenclature numbers separate', () => {
  expect(
    applyBalanceStages(
      [],
      [
        [
          delta('2026-09-28', 1000),
          { ...delta('2026-09-28', 2000), holder: { ...holder, personId: 'person-b' } },
          { ...delta('2026-09-28', 3000), inventoryItemId: 'inventory-b' },
          { ...delta('2026-09-28', 4000), holder: { ...holder, locationId: 'elsewhere' } },
        ],
      ],
    ),
  ).toMatchObject({
    ok: true,
    value: expect.arrayContaining([
      expect.objectContaining({ quantityMilli: 1000 }),
      expect.objectContaining({ quantityMilli: 2000 }),
      expect.objectContaining({ quantityMilli: 3000 }),
      expect.objectContaining({ quantityMilli: 4000 }),
    ]),
  });
});

it('reports servedSince on safe-integer overflow', () => {
  expect(
    applyBalanceStages(
      [],
      [[delta('2026-09-28', Number.MAX_SAFE_INTEGER), delta('2026-09-28', 1)]],
    ),
  ).toMatchObject({
    ok: false,
    error: { code: 'BALANCE_QUANTITY_OUT_OF_RANGE', servedSince: '2026-09-28' },
  });
});

it('replays and reverses safe historical sums above the editable line maximum', () => {
  const quantity = 600_000_000_000;
  const originalMovement = operation('outgoing', 'OUTGOING', quantity, '2026-10-07', '2026-09-28');
  const outgoing = {
    ...originalMovement,
    lines: [originalMovement.lines[0], { ...originalMovement.lines[0] }],
  };
  const original = structuredClone(outgoing);
  const history = [
    operation('receipt1', 'INCOMING', quantity),
    operation('receipt2', 'INCOMING', quantity),
    operation('commission1', 'COMMISSION', quantity),
    operation('commission2', 'COMMISSION', quantity),
    outgoing,
  ];
  expect(replayPostedOperations(history)).toMatchObject({
    ok: true,
    value: [
      expect.objectContaining({ quantityMilli: 0 }),
      expect.objectContaining({ quantityMilli: 0 }),
    ],
  });
  const effect = historicalOperationDeltas(outgoing);
  expect(effect).toMatchObject({
    ok: true,
    value: [expect.objectContaining({ quantityDeltaMilli: -1_200_000_000_000 })],
  });
  if (!effect.ok) throw new Error('Expected historical effect');
  expect(applyBalanceStages([], [invertDeltas(effect.value)])).toMatchObject({
    ok: true,
    value: [expect.objectContaining({ quantityMilli: 1_200_000_000_000 })],
  });
  expect(outgoing).toEqual(original);
  expect(calculateDeltas({ ...outgoing, operationId: outgoing.id })).toMatchObject({
    ok: false,
    error: { code: 'DUPLICATE_SHARE' },
  });
  expect(
    calculateDeltas({
      ...outgoing,
      operationId: outgoing.id,
      lines: [{ ...outgoing.lines[0], quantityMilli: 1_200_000_000_000 }],
    }),
  ).toMatchObject({ ok: false, error: { code: 'QUANTITY_TOO_LARGE' } });
});

describe('net balances of posted operations', () => {
  const holderA = { locationId: 'warehouse', personId: null };

  function movement(
    id: string,
    primitive: RecordedMovement['primitive'],
    operationDate: string,
    quantityMilli: number,
  ): RecordedMovement {
    return {
      id,
      primitive,
      operationDate,
      source: primitive === 'INCOMING' ? null : holderA,
      destination: primitive === 'OUTGOING' ? null : holderA,
      lines: [{ inventoryItemId: 'inventory-a', quantityMilli, servedSince: null }],
    };
  }

  const share = (servedSince: string | null, quantityMilli: number) => ({
    inventoryItemId: 'inventory-a',
    holder: holderA,
    servedSince,
    quantityMilli,
  });

  it('sums receipts and write-offs without regard to their order', () => {
    const receipt = movement('receipt', 'INCOMING', '2026-01-01', 5000);
    const writeOff = movement('write-off', 'OUTGOING', '2026-02-01', 2000);

    expect(netBalancesOf([receipt, writeOff])).toEqual({ ok: true, value: [share(null, 3000)] });
    expect(netBalancesOf([writeOff, receipt])).toEqual({ ok: true, value: [share(null, 3000)] });
  });

  it('keeps a negative share when a write-off is dated before any receipt', () => {
    const writeOff = movement('write-off', 'OUTGOING', '2026-02-01', 2000);

    expect(netBalancesOf([writeOff])).toEqual({ ok: true, value: [share(null, -2000)] });
  });

  it('drops a share that nets to zero', () => {
    const receipt = movement('receipt', 'INCOMING', '2026-01-01', 1000);
    const writeOff = movement('write-off', 'OUTGOING', '2026-01-02', 1000);

    expect(netBalancesOf([receipt, writeOff])).toEqual({ ok: true, value: [] });
  });

  it('splits a share into storage and a dated service share on commissioning', () => {
    const receipt = movement('receipt', 'INCOMING', '2026-01-01', 3000);
    const commissioning = movement('commission', 'COMMISSION', '2026-03-01', 1000);

    expect(netBalancesOf([receipt, commissioning])).toEqual({
      ok: true,
      value: [share(null, 2000), share('2026-03-01', 1000)],
    });
  });

  it('refuses a movement without lines as an inconsistent journal', () => {
    const empty = { ...movement('empty', 'INCOMING', '2026-01-01', 1000), lines: [] };

    expect(netBalancesOf([empty])).toMatchObject({
      ok: false,
      error: { code: 'INCONSISTENT_JOURNAL', operationId: 'empty' },
    });
  });
});
