import { describe, expect, it } from 'vitest';
import { turnoverOf } from '../../src/domain/inventory/turnover';
import type { RecordedMovement } from '../../src/domain/operations/balance-stages';

const warehouse = { locationId: 'warehouse', personId: null };
const unit = { locationId: 'unit', personId: 'p-1' };

function movement(input: {
  id: string;
  primitive: RecordedMovement['primitive'];
  date: string;
  quantityMilli: number;
  source?: RecordedMovement['source'];
  destination?: RecordedMovement['destination'];
}): RecordedMovement {
  return {
    id: input.id,
    primitive: input.primitive,
    operationDate: input.date,
    source: input.source ?? (input.primitive === 'INCOMING' ? null : warehouse),
    destination: input.destination ?? (input.primitive === 'OUTGOING' ? null : warehouse),
    lines: [{ inventoryItemId: 'A', quantityMilli: input.quantityMilli, servedSince: null }],
  };
}

const receipt = (date: string, quantityMilli: number, id = `receipt-${date}`) =>
  movement({ id, primitive: 'INCOMING', date, quantityMilli });
const writeOff = (date: string, quantityMilli: number, id = `write-off-${date}`) =>
  movement({ id, primitive: 'OUTGOING', date, quantityMilli });

function statement(
  operations: RecordedMovement[],
  periodStart = '2026-03-01',
  periodEnd = '2026-03-31',
) {
  const result = turnoverOf({ operations, periodStart, periodEnd });
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

const rowOf = (holders: ReturnType<typeof statement>['holders'], locationId: string) =>
  holders.find((row) => row.holder.locationId === locationId);

describe('turnover of holders over a period', () => {
  it('gives the sender an issue and the receiver a receipt for a transfer, and balances each row', () => {
    const result = statement([
      receipt('2026-01-01', 5000),
      movement({
        id: 'transfer',
        primitive: 'TRANSFER',
        date: '2026-03-05',
        quantityMilli: 2000,
        source: warehouse,
        destination: unit,
      }),
    ]);

    expect(rowOf(result.holders, 'warehouse')).toMatchObject({
      openingMilli: 5000,
      receivedMilli: 0,
      issuedMilli: 2000,
      closingMilli: 3000,
    });
    expect(rowOf(result.holders, 'unit')).toMatchObject({
      openingMilli: 0,
      receivedMilli: 2000,
      issuedMilli: 0,
      closingMilli: 2000,
    });
    for (const row of result.holders) {
      expect(row.closingMilli).toBe(row.openingMilli + row.receivedMilli - row.issuedMilli);
    }
  });

  it('gives commissioning inside one holder no turnover but splits its closing shares', () => {
    const result = statement([
      receipt('2026-01-01', 3000),
      movement({
        id: 'commission',
        primitive: 'COMMISSION',
        date: '2026-03-10',
        quantityMilli: 1000,
      }),
    ]);

    expect(rowOf(result.holders, 'warehouse')).toMatchObject({
      openingMilli: 3000,
      receivedMilli: 0,
      issuedMilli: 0,
      closingMilli: 3000,
    });
    expect(result.openingShares).toHaveLength(1);
    expect(result.closingShares.map((share) => [share.servedSince, share.quantityMilli])).toEqual([
      [null, 2000],
      ['2026-03-10', 1000],
    ]);
  });

  it('counts the first and last day in the period, the day before in the opening and the day after nowhere', () => {
    const result = statement([
      receipt('2026-02-28', 1000, 'before'),
      receipt('2026-03-01', 2000, 'first-day'),
      receipt('2026-03-31', 4000, 'last-day'),
      receipt('2026-04-01', 8000, 'after'),
    ]);

    expect(rowOf(result.holders, 'warehouse')).toMatchObject({
      openingMilli: 1000,
      receivedMilli: 6000,
      issuedMilli: 0,
      closingMilli: 7000,
    });
  });

  it('nets each operation on its own, so a receipt and a write-off in one period are both shown', () => {
    const result = statement([receipt('2026-03-02', 5000), writeOff('2026-03-03', 3000)]);

    expect(rowOf(result.holders, 'warehouse')).toMatchObject({
      openingMilli: 0,
      receivedMilli: 5000,
      issuedMilli: 3000,
      closingMilli: 2000,
    });
  });

  it('keeps a negative opening and closing when a write-off was dated before any receipt', () => {
    const result = statement([writeOff('2026-02-01', 2000)]);

    expect(rowOf(result.holders, 'warehouse')).toMatchObject({
      openingMilli: -2000,
      receivedMilli: 0,
      issuedMilli: 0,
      closingMilli: -2000,
    });
  });

  it('drops a holder whose figures are all zero', () => {
    const result = statement([receipt('2026-01-01', 1000), writeOff('2026-01-02', 1000)]);

    expect(result.holders).toEqual([]);
  });

  it('refuses a movement without lines as an inconsistent journal', () => {
    const empty = { ...receipt('2026-03-02', 1000, 'empty'), lines: [] };

    expect(
      turnoverOf({ operations: [empty], periodStart: '2026-03-01', periodEnd: '2026-03-31' }),
    ).toMatchObject({
      ok: false,
      error: { code: 'INCONSISTENT_JOURNAL', operationId: 'empty' },
    });
  });
});
