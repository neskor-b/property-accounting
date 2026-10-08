import { describe, expect, it } from 'vitest';
import type {
  OperationJournalQuery,
  OperationReader,
} from '../../src/application/operations/ports';
import { OperationQueries } from '../../src/application/operations/operation-queries';

function recordingRepository() {
  const received: OperationJournalQuery[] = [];
  const receivedBalances: Array<{
    inventoryItemIds: readonly string[];
    locationId: string;
    personId: string | null;
  }> = [];
  const repository: OperationReader = {
    checkBalances: async () => ({
      ok: true,
      value: { wasConsistent: true, operationCount: 0, balanceCount: 0 },
    }),
    list: async (query) => {
      received.push(query);
      return {
        ok: true,
        value: { items: [], total: 0, limit: query.limit ?? 0, offset: query.offset ?? 0 },
      };
    },
    getCard: async () => ({ ok: true, value: null }),
    sourcePeople: async () => ({ ok: true, value: [] }),
    availableBalances: async (query) => {
      receivedBalances.push(query);
      return { ok: true, value: [] };
    },
  };
  return { received, receivedBalances, repository };
}

describe('OperationQueries.list', () => {
  it('стан за замовчуванням — усі: журнал є єдиним місцем, де видно чернетку', async () => {
    const { received, repository } = recordingRepository();
    await new OperationQueries(repository).list({});
    expect(received[0].state).toBe('ALL');
  });

  it("обмежує сторінку та відкидає від'ємний зсув", async () => {
    const { received, repository } = recordingRepository();
    await new OperationQueries(repository).list({ limit: 5000, offset: -3 });
    expect(received[0].limit).toBe(200);
    expect(received[0].offset).toBe(0);
  });

  it('підставляє типовий розмір сторінки, коли ліміт не заданий', async () => {
    const { received, repository } = recordingRepository();
    await new OperationQueries(repository).list({});
    expect(received[0].limit).toBe(50);
    expect(received[0].offset).toBe(0);
  });

  it('порожній діапазон дат не є фільтром', async () => {
    const { received, repository } = recordingRepository();
    await new OperationQueries(repository).list({ dateFrom: '   ', dateTo: '2026-08-01' });
    expect(received[0].dateFrom).toBeUndefined();
    expect(received[0].dateTo).toBe('2026-08-01');
  });

  it('editedOnly=false не є фільтром', async () => {
    const { received, repository } = recordingRepository();
    await new OperationQueries(repository).list({ editedOnly: false });
    expect(received[0].editedOnly).toBeUndefined();
  });
});

describe('OperationQueries.getCard', () => {
  it('віддає null для відсутньої операції', async () => {
    const { repository } = recordingRepository();
    await expect(new OperationQueries(repository).getCard('missing')).resolves.toEqual({
      ok: true,
      value: null,
    });
  });
});

describe('OperationQueries.availableBalances', () => {
  it('порожній перелік не доходить до сховища', async () => {
    const { receivedBalances, repository } = recordingRepository();
    await new OperationQueries(repository).availableBalances({
      inventoryItemIds: [],
      locationId: 'loc-1',
      personId: null,
    });
    expect(receivedBalances).toHaveLength(0);
  });

  it('дублікати й порожні рядки згортаються перед викликом', async () => {
    const { receivedBalances, repository } = recordingRepository();
    await new OperationQueries(repository).availableBalances({
      inventoryItemIds: ['item-1', '  ', 'item-1', 'item-2', '   ', 'item-2'],
      locationId: 'loc-1',
      personId: 'person-1',
    });
    expect(receivedBalances[0].inventoryItemIds).toEqual(['item-1', 'item-2']);
  });

  it('понад ліміт — обрізається', async () => {
    const { receivedBalances, repository } = recordingRepository();
    const ids = Array.from({ length: 250 }, (_, i) => `item-${i}`);
    await new OperationQueries(repository).availableBalances({
      inventoryItemIds: ids,
      locationId: 'loc-1',
      personId: null,
    });
    expect(receivedBalances[0].inventoryItemIds).toHaveLength(200);
  });
});
