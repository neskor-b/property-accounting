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

type InventorySearchParameters = Required<Pick<InventorySearchRequest, 'query' | 'limit' | 'offset'>>;

const dashboardSummaryQueryKey = ['dashboard', 'summary'] as const;

function unwrapInventoryResult<Value>(result: Result<Value>): Value {
  if (!result.ok) {
    throw new InventoryRendererError(result.error);
  }
  return result.value;
}

function inventorySearchQueryKey(parameters: InventorySearchParameters) {
  return ['inventory', 'list', parameters] as const;
}

function inventoryCardQueryKey(inventoryId: string) {
  return ['inventory', 'detail', inventoryId] as const;
}

function inventorySearchOptions(parameters: InventorySearchParameters) {
  return queryOptions({
    queryKey: inventorySearchQueryKey(parameters),
    queryFn: async (): Promise<PageDto<InventorySummaryDto>> =>
      unwrapInventoryResult(await window.accountingApi.inventory.search(parameters)),
    retry: false,
  });
}

function inventoryCardOptions(inventoryId: string) {
  return queryOptions({
    queryKey: inventoryCardQueryKey(inventoryId),
    queryFn: async (): Promise<InventoryCardDto | null> =>
      unwrapInventoryResult(await window.accountingApi.inventory.getCard(inventoryId)),
    retry: false,
  });
}

export function useInventorySearchQuery(parameters: InventorySearchParameters) {
  return useQuery(inventorySearchOptions(parameters));
}

export function useInventoryCardQuery(inventoryId: string) {
  return useQuery(inventoryCardOptions(inventoryId));
}

export async function invalidateInventoryQueries(queryClient: QueryClient, inventoryId: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['inventory', 'list'] }),
    queryClient.invalidateQueries({ queryKey: inventoryCardQueryKey(inventoryId) }),
    queryClient.invalidateQueries({ queryKey: dashboardSummaryQueryKey }),
  ]);
}

export function useInventoryUpdateMutation(inventoryId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (request: InventoryCreateRequest) =>
      unwrapInventoryResult(await window.accountingApi.inventory.update(inventoryId, request)),
    onSuccess: async () => invalidateInventoryQueries(queryClient, inventoryId),
    retry: false,
  });
}
