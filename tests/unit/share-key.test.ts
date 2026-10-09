import { describe, expect, it } from 'vitest';
import type { HolderShareGroup } from '../../src/features/operations/api/operation-api';
import { UNSELECTED_SHARE } from '../../src/features/operations/model/mechanism-sides';
import type { OperationLineInput } from '../../src/features/operations/model/operation-form-schema';
import {
  holderShareOffer,
  lineShareDate,
  parseShareValue,
  shareValue,
  sortedEligibleShares,
  takenShareValues,
} from '../../src/features/operations/model/share-key';
import type { InventorySummaryDto } from '../../src/shared/inventory/contract';
import type { AvailableBalanceDto } from '../../src/shared/operations/contract';

function line(inventoryItemId: string, servedSince: string): OperationLineInput {
  return { inventoryItemId, servedSince, quantity: '1' };
}

function stored(): AvailableBalanceDto {
  return { inventoryItemId: 'item', servedSince: null, quantityMilli: 1000 };
}

function served(servedSince: string): AvailableBalanceDto {
  return {
    inventoryItemId: 'item',
    servedSince,
    quantityMilli: 1000,
  };
}

/** One card of the holder; the summary is not read by the offer rule. */
function group(shares: readonly AvailableBalanceDto[]): HolderShareGroup {
  return { summary: { id: 'item' } as InventorySummaryDto, shares };
}

describe('share key', () => {
  it('round-trips a share key', () => {
    expect(parseShareValue(shareValue('item-1', ''))).toEqual({
      inventoryItemId: 'item-1',
      servedSince: '',
    });
    expect(parseShareValue(shareValue('item-1', '2026-10-07'))).toEqual({
      inventoryItemId: 'item-1',
      servedSince: '2026-10-07',
    });
  });
  it('collects keys of the other lines only', () =>
    expect([
      ...takenShareValues([line('a', ''), line('b', '2026-10-01'), line('', '')], 'TRANSFER', 0),
    ]).toEqual([shareValue('b', '2026-10-01')]));
  it('keeps an unchosen share unchosen for every mechanism', () => {
    expect(lineShareDate('COMMISSION', UNSELECTED_SHARE)).toBe(UNSELECTED_SHARE);
    expect(lineShareDate('COMMISSION', '2026-10-01')).toBe('');
    expect(lineShareDate('TRANSFER', '2026-10-01')).toBe('2026-10-01');
  });
  it('offers for commission only cards with a share in storage', () => {
    const offer = holderShareOffer('COMMISSION');
    expect(offer.includes(group([served('2026-01-01')]))).toBe(false);
    expect(offer.includes(group([stored(), served('2026-01-01')]))).toBe(true);
    expect(holderShareOffer('TRANSFER').key).not.toBe(offer.key);
  });
  it('orders storage first, then launches from the oldest', () =>
    expect(
      sortedEligibleShares('TRANSFER', [served('2026-05-01'), stored(), served('2026-01-01')]).map(
        (s) => s.servedSince,
      ),
    ).toEqual([null, '2026-01-01', '2026-05-01']));
});
