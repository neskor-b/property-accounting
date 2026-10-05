import { describe, expect, it } from 'vitest';
import type {
  OperationCardDto,
  OperationJournalQuery,
  OperationJournalRowDto,
  OperationQueryRepository,
} from '../../src/application/ports/operation-queries';
import type { Page } from '../../src/application/ports/catalog-repositories';
import { ViewOperations } from '../../src/application/use-cases/operations/view-operations';

function recordingRepository() {
  const received: OperationJournalQuery[] = [];
  const receivedBalances: Array<{
    inventoryItemIds: readonly string[];
    locationId: string;
    personId: string | null;
  }> = [];
  const repository: OperationQueryRepository = {
    list: async (query): Promise<Page<OperationJournalRowDto>> => {
      received.push(query);
      return { items: [], total: 0, limit: query.limit ?? 0, offset: query.offset ?? 0 };
    },
    getCard: async (): Promise<OperationCardDto | null> => null,
    sourcePeople: async () => [],
    availableBalances: async (query): Promise<readonly {
      inventoryItemId: string;
      quantityMilli: number;
    }[]> => {
      receivedBalances.push(query);
      return [];
    },
  };
  return { received, receivedBalances, repository };
}

describe('ViewOperations.list', () => {
  it('стан за замовчуванням — усі: журнал є єдиним місцем, де видно чернетку', async () => {
    const { received, repository } = recordingRepository();
    await new ViewOperations(repository).list({});
    expect(received[0].state).toBe('ALL');
  });

  it('обмежує сторінку та відкидає від\'ємний зсув', async () => {
    const { received, repository } = recordingRepository();
    await new ViewOperations(repository).list({ limit: 5000, offset: -3 });
    expect(received[0].limit).toBe(200);
    expect(received[0].offset).toBe(0);
  });

  it('підставляє типовий розмір сторінки, коли ліміт не заданий', async () => {
    const { received, repository } = recordingRepository();
    await new ViewOperations(repository).list({});
    expect(received[0].limit).toBe(50);
    expect(received[0].offset).toBe(0);
  });

  it('порожній діапазон дат не є фільтром', async () => {
    const { received, repository } = recordingRepository();
    await new ViewOperations(repository).list({ dateFrom: '   ', dateTo: '2026-08-01' });
    expect(received[0].dateFrom).toBeUndefined();
    expect(received[0].dateTo).toBe('2026-08-01');
  });

  it('editedOnly=false не є фільтром', async () => {
    const { received, repository } = recordingRepository();
    await new ViewOperations(repository).list({ editedOnly: false });
    expect(received[0].editedOnly).toBeUndefined();
  });
});

describe('ViewOperations.getCard', () => {
  it('віддає null для відсутньої операції', async () => {
    const { repository } = recordingRepository();
    await expect(new ViewOperations(repository).getCard('missing')).resolves.toBeNull();
  });
});

describe('ViewOperations.availableBalances', () => {
  it('порожній перелік не доходить до сховища', async () => {
    const { receivedBalances, repository } = recordingRepository();
    await new ViewOperations(repository).availableBalances({
      inventoryItemIds: [],
      locationId: 'loc-1',
      personId: null,
    });
    expect(receivedBalances).toHaveLength(0);
  });

  it('дублікати й порожні рядки згортаються перед викликом', async () => {
    const { receivedBalances, repository } = recordingRepository();
    await new ViewOperations(repository).availableBalances({
      inventoryItemIds: ['item-1', '  ', 'item-1', 'item-2', '   ', 'item-2'],
      locationId: 'loc-1',
      personId: 'person-1',
    });
    expect(receivedBalances[0].inventoryItemIds).toEqual(['item-1', 'item-2']);
  });

  it('понад ліміт — обрізається', async () => {
    const { receivedBalances, repository } = recordingRepository();
    const ids = Array.from({ length: 250 }, (_, i) => `item-${i}`);
    await new ViewOperations(repository).availableBalances({
      inventoryItemIds: ids,
      locationId: 'loc-1',
      personId: null,
    });
    expect(receivedBalances[0].inventoryItemIds).toHaveLength(200);
  });
});
