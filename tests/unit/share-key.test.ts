import { describe, expect, it } from 'vitest';
import type { HolderShareGroup } from '../../src/features/operations/api/operation-api';
import { UNSELECTED_SHARE } from '../../src/features/operations/model/mechanism-sides';
import type { OperationLineInput } from '../../src/features/operations/model/operation-form-schema';
import {
  holderShareOffer,
  lineShareLaunch,
  parseShareValue,
  shareValue,
  sortedEligibleShares,
  takenShareValues,
} from '../../src/features/operations/model/share-key';
import type { AvailableBalanceDto, InventorySummaryDto } from '../../src/shared/contracts';

function line(inventoryItemId: string, serviceOperationId: string): OperationLineInput {
  return { inventoryItemId, serviceOperationId, quantity: '1' };
}

function stored(): AvailableBalanceDto {
  return { inventoryItemId: 'item', serviceOperationId: null, servedSince: null, quantityMilli: 1000 };
}

function served(servedSince: string): AvailableBalanceDto {
  return {
    inventoryItemId: 'item',
    serviceOperationId: `launch-${servedSince}`,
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
      serviceOperationId: '',
    });
    expect(parseShareValue(shareValue('item-1', 'op-7'))).toEqual({
      inventoryItemId: 'item-1',
      serviceOperationId: 'op-7',
    });
  });
  it('collects keys of the other lines only', () =>
    expect([
      ...takenShareValues([line('a', ''), line('b', 'op-1'), line('', '')], 'TRANSFER', 0),
    ]).toEqual([shareValue('b', 'op-1')]));
  it('keeps an unchosen share unchosen for every mechanism', () => {
    expect(lineShareLaunch('COMMISSION', UNSELECTED_SHARE)).toBe(UNSELECTED_SHARE);
    expect(lineShareLaunch('COMMISSION', 'op-1')).toBe('');
    expect(lineShareLaunch('TRANSFER', 'op-1')).toBe('op-1');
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
