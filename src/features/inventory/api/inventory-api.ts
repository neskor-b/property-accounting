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
} from '../../../shared/contracts';
import type { InventoryCreateRequest, InventorySearchRequest } from '../../../shared/schemas';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

type InventorySearchParameters = InventorySearchRequest;

const inventoryKeys = {
  all: ['inventory'] as const,
  lists: () => [...inventoryKeys.all, 'list'] as const,
  list: (parameters: InventorySearchParameters) => [...inventoryKeys.lists(), parameters] as const,
  details: () => [...inventoryKeys.all, 'detail'] as const,
  detail: (inventoryId: string) => [...inventoryKeys.details(), inventoryId] as const,
};

function inventorySearchOptions(parameters: InventorySearchParameters) {
  return queryOptions({
    queryKey: inventoryKeys.list(parameters),
    queryFn: (): Promise<PageDto<InventorySummaryDto>> =>
      invokeAccountingApi(() => window.accountingApi.inventory.search(parameters), 'Не вдалося завантажити майно'),
    retry: false,
  });
}

function inventoryCardOptions(inventoryId: string) {
  return queryOptions({
    queryKey: inventoryKeys.detail(inventoryId),
    queryFn: (): Promise<InventoryCardDto | null> =>
      invokeAccountingApi(() => window.accountingApi.inventory.getCard(inventoryId), 'Не вдалося завантажити картку майна'),
    // A not-yet-chosen row in the operation wizard's line list carries `inventoryItemId === ''`
    // (Task 8); firing a real IPC call for it would be wasteful and would hit the backend's
    // `identifierSchema.min(1)` as a spurious error. Every other caller already always passes a
    // real route-param id, so this changes nothing for them.
    enabled: inventoryId !== '',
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
      invokeAccountingApi(
        () => window.accountingApi.inventory.create(request),
        'Не вдалося створити картку майна',
      ),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: inventoryKeys.lists() }),
    retry: false,
  });
}

// Exported through this feature's public API because operation deletion refreshes the affected
// inventory cards without reaching into this feature's private query keys.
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
      invokeAccountingApi(() => window.accountingApi.inventory.update(inventoryId, request), 'Не вдалося зберегти зміни'),
    onSuccess: async () => invalidateInventory(queryClient, inventoryId),
    retry: false,
  });
}

export function useInventoryArchiveMutation(inventoryId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      invokeAccountingApi(() => window.accountingApi.inventory.archive(inventoryId), 'Не вдалося архівувати картку'),
    onSuccess: async () => invalidateInventory(queryClient, inventoryId),
    retry: false,
  });
}
