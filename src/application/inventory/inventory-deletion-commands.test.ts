import { describe, expect, it } from 'vitest';
import { ok, type Result } from '../../domain/result';
import type { InventoryUsageLinkDto } from '../../shared/inventory/contract';
import type { TransactionRunner } from '../transaction-runner';
import { InventoryDeletionCommands } from './inventory-deletion-commands';
import type { InventoryDeletionWriter, InventoryUsageReader } from './ports';

function fixture(input: { exists?: boolean; links?: readonly InventoryUsageLinkDto[] } = {}) {
  const transaction = { id: 'transaction' };
  const calls: string[] = [];
  let runs = 0;
  const transactions: TransactionRunner<typeof transaction> = {
    async run<Value, Failure>(request: {
      work: (handle: typeof transaction) => Result<Value, Failure>;
      persistenceFailure: Failure;
    }) {
      runs += 1;
      return request.work(transaction);
    },
  };
  const check = (handle: typeof transaction, request: { id: string }) => {
    expect(handle).toBe(transaction);
    expect(request).toEqual({ id: 'card' });
  };
  const cards: InventoryDeletionWriter<typeof transaction> = {
    exists(handle, request) {
      check(handle, request);
      calls.push('exists');
      return input.exists ?? true;
    },
    delete(handle, request) {
      check(handle, request);
      calls.push('delete');
    },
  };
  const usage: InventoryUsageReader<typeof transaction> = {
    linksOf(handle, request) {
      check(handle, request);
      calls.push('linksOf');
      return input.links ?? [];
    },
  };
  return {
    commands: new InventoryDeletionCommands(transactions, usage, cards),
    calls,
    runs: () => runs,
  };
}

describe('InventoryDeletionCommands', () => {
  it('checks existence and current links before its only write in one transaction', async () => {
    const f = fixture();
    expect(await f.commands.delete({ id: 'card' })).toEqual(ok(undefined));
    expect(f.calls).toEqual(['exists', 'linksOf', 'delete']);
    expect(f.runs()).toBe(1);
  });

  it('returns typed not-found without reading links or writing', async () => {
    const f = fixture({ exists: false });
    expect(await f.commands.delete({ id: 'card' })).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'INVENTORY_ITEM', recordId: 'card' },
    });
    expect(f.calls).toEqual(['exists']);
    expect(f.runs()).toBe(1);
  });

  it.each<InventoryUsageLinkDto>([
    { code: 'OPERATION', count: 2, draftCount: 1 },
    { code: 'DOCUMENT', count: 1 },
    { code: 'BALANCE', count: 1 },
  ])('refuses $code before writing and returns its current links', async (link) => {
    const f = fixture({ links: [link] });
    expect(await f.commands.delete({ id: 'card' })).toMatchObject({
      ok: false,
      error: { code: 'INVENTORY_ITEM_IN_USE', inventoryItemId: 'card', links: [link] },
    });
    expect(f.calls).toEqual(['exists', 'linksOf']);
    expect(f.runs()).toBe(1);
  });
});
