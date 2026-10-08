import { describe, expect, it } from 'vitest';
import {
  lineConsequences,
  lineShares,
  previewSide,
  type PreviewSides,
} from '../../src/features/operations/model/balance-preview';
import type { AvailableBalanceDto } from '../../src/shared/operations/contract';

function share(inventoryItemId: string): AvailableBalanceDto {
  return { inventoryItemId, servedSince: null, quantityMilli: 1000 };
}

function stored(inventoryItemId: string, quantityMilli: number): AvailableBalanceDto {
  return { inventoryItemId, servedSince: null, quantityMilli };
}

function readyPreview(balances: readonly AvailableBalanceDto[]): PreviewSides {
  return { source: { status: 'ready', balances }, destination: { status: 'off' } };
}

describe('balance preview side', () => {
  it('is off while the side is not asked for', () =>
    expect(previewSide({ enabled: false, data: undefined, isError: false })).toEqual({
      status: 'off',
    }));
  it('is loading until balances arrive', () =>
    expect(previewSide({ enabled: true, data: undefined, isError: false })).toEqual({
      status: 'loading',
    }));
  it('fails without data on error', () =>
    expect(previewSide({ enabled: true, data: undefined, isError: true })).toEqual({
      status: 'failed',
    }));
  it('fails on error even when earlier data is still there', () =>
    expect(previewSide({ enabled: true, data: [share('a')], isError: true })).toEqual({
      status: 'failed',
    }));
  it('gives the shares of one item when ready', () => {
    const side = previewSide({ enabled: true, data: [share('a'), share('b')], isError: false });
    expect(lineShares(side, 'a')).toEqual([share('a')]);
    expect(lineShares({ status: 'loading' }, 'a')).toBeNull();
  });
});

describe('line consequences', () => {
  it('computes one line against shared balances', () =>
    expect(
      lineConsequences(
        readyPreview([stored('a', 5000)]),
        {
          lineIndex: 0,
          operationDate: '2026-10-01',
          inventoryItemId: 'a',
          servedSince: null,
          label: 'a',
          quantityMilli: 2000,
        },
        'OUTGOING',
      ).map((c) => c.afterMilli),
    ).toEqual([3000]));
});
