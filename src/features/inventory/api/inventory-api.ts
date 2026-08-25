import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  InventoryCardDto,
  InventorySummaryDto,
  PageDto,
  PublicError,
  Result,
} from '../../../shared/contracts';
import type { InventoryCreateRequest, InventorySearchRequest } from '../../../shared/schemas';

export class InventoryRendererError extends Error {
  public constructor(readonly publicError: PublicError) {
    super(publicError.message);
    this.name = 'InventoryRendererError';
  }
}

type InventorySearchParameters = InventorySearchRequest;

const inventoryKeys = {
  all: ['inventory'] as const,
  lists: () => [...inventoryKeys.all, 'list'] as const,
  list: (parameters: InventorySearchParameters) => [...inventoryKeys.lists(), parameters] as const,
  details: () => [...inventoryKeys.all, 'detail'] as const,
  detail: (inventoryId: string) => [...inventoryKeys.details(), inventoryId] as const,
};

function unwrapInventoryResult<Value>(result: Result<Value>): Value {
  if (!result.ok) {
    throw new InventoryRendererError(result.error);
  }
  return result.value;
}

async function invokeInventoryApi<Value>(operation: () => Promise<Result<Value>>, failureMessage: string): Promise<Value> {
  try {
    return unwrapInventoryResult(await operation());
  } catch (error) {
    if (error instanceof InventoryRendererError) {
      throw error;
    }
    throw new InventoryRendererError({ code: 'INTERNAL_ERROR', message: failureMessage });
  }
}

function inventorySearchOptions(parameters: InventorySearchParameters) {
  return queryOptions({
    queryKey: inventoryKeys.list(parameters),
    queryFn: (): Promise<PageDto<InventorySummaryDto>> =>
      invokeInventoryApi(() => window.accountingApi.inventory.search(parameters), 'Не вдалося завантажити майно'),
    retry: false,
  });
}

function inventoryCardOptions(inventoryId: string) {
  return queryOptions({
    queryKey: inventoryKeys.detail(inventoryId),
    queryFn: (): Promise<InventoryCardDto | null> =>
      invokeInventoryApi(() => window.accountingApi.inventory.getCard(inventoryId), 'Не вдалося завантажити картку майна'),
    retry: false,
  });
}

export function useInventorySearchQuery(parameters: InventorySearchParameters) {
  return useQuery(inventorySearchOptions(parameters));
}

export function useInventoryCardQuery(inventoryId: string) {
  return useQuery(inventoryCardOptions(inventoryId));
}

export function useInventoryCreateMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: InventoryCreateRequest) =>
      invokeInventoryApi(
        () => window.accountingApi.inventory.create(request),
        'Не вдалося створити картку майна',
      ),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: inventoryKeys.lists() }),
    retry: false,
  });
}

// Called by this same feature's creation model after posting the initial-balance operation — not
// exported from index.ts, so this is not a cross-feature widening of the public API.
export async function invalidateInventory(queryClient: QueryClient, inventoryId: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: inventoryKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: inventoryKeys.detail(inventoryId) }),
  ]);
}

export function useInventoryUpdateMutation(inventoryId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: InventoryCreateRequest) =>
      invokeInventoryApi(() => window.accountingApi.inventory.update(inventoryId, request), 'Не вдалося зберегти зміни'),
    onSuccess: async () => invalidateInventory(queryClient, inventoryId),
    retry: false,
  });
}

export function useInventoryArchiveMutation(inventoryId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      invokeInventoryApi(() => window.accountingApi.inventory.archive(inventoryId), 'Не вдалося архівувати картку'),
    onSuccess: async () => invalidateInventory(queryClient, inventoryId),
    retry: false,
  });
}
