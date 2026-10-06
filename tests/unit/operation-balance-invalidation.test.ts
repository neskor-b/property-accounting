import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { expect, it } from 'vitest';
import { invalidateAvailableBalances } from '../../src/features/operations/api/operation-api';

it('marks saved-operation previews stale without replacing the submitted form balances', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const balanceKey = ['operations', 'available-balances', { locationId: 'location' }];
  const peopleKey = ['operations', 'source-people', 'location'];
  const balances = new QueryObserver(client, {
    queryKey: balanceKey,
    queryFn: async () => [],
    initialData: [{ quantityMilli: 7000 }],
    staleTime: Infinity,
  });
  const people = new QueryObserver(client, {
    queryKey: peopleKey,
    queryFn: async () => [],
    initialData: ['person'],
    staleTime: Infinity,
  });
  const unsubscribeBalances = balances.subscribe(() => undefined);
  const unsubscribePeople = people.subscribe(() => undefined);
  try {
    await invalidateAvailableBalances(client, 'none');
    expect(balances.getCurrentResult().data).toEqual([{ quantityMilli: 7000 }]);
    expect(people.getCurrentResult().data).toEqual(['person']);
    expect(client.getQueryState(balanceKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(peopleKey)?.isInvalidated).toBe(true);
    // The next consumer must receive the actual new balances, not the submitted snapshot.
    expect(await client.fetchQuery({ queryKey: balanceKey, queryFn: async () => [] })).toEqual([]);
  } finally {
    unsubscribeBalances();
    unsubscribePeople();
    client.clear();
  }
});

it('still refreshes active previews during an external balance rebuild', async () => {
  const client = new QueryClient();
  const observer = new QueryObserver(client, {
    queryKey: ['operations', 'available-balances', {}],
    queryFn: async () => [{ quantityMilli: 9000 }],
    initialData: [{ quantityMilli: 7000 }],
    staleTime: Infinity,
  });
  const unsubscribe = observer.subscribe(() => undefined);
  try {
    await invalidateAvailableBalances(client);
    expect(observer.getCurrentResult().data).toEqual([{ quantityMilli: 9000 }]);
  } finally {
    unsubscribe();
    client.clear();
  }
});
