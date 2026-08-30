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
import {
  type SearchSelectOption,
  useSearchSelectSource,
} from '../../../renderer/lib/components';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

type InventorySearchParameters = InventorySearchRequest;

const inventoryKeys = {
  all: ['inventory'] as const,
  lists: () => [...inventoryKeys.all, 'list'] as const,
  list: (parameters: InventorySearchParameters) => [...inventoryKeys.lists(), parameters] as const,
  // Під `lists()` навмисно: наявний `invalidateInventory` інвалідує саме цей рівень, тож
  // сторінки поля оновлюються тим самим викликом, що й таблиця списку.
  options: () => [...inventoryKeys.lists(), 'options'] as const,
  details: () => [...inventoryKeys.all, 'detail'] as const,
  detail: (inventoryId: string) => [...inventoryKeys.details(), inventoryId] as const,
  summaries: () => [...inventoryKeys.all, 'summary'] as const,
  summary: (inventoryItemId: string) => [...inventoryKeys.summaries(), inventoryItemId] as const,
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

async function fetchInventorySummary(
  inventoryItemId: string,
): Promise<InventorySummaryDto | null> {
  const page = await invokeAccountingApi(
    () =>
      window.accountingApi.inventory.search({
        query: '',
        ids: [inventoryItemId],
        // 'ALL' навмисно: картку могли заархівувати вже після того, як вона потрапила в
        // операцію, а §7.4 обіцяє, що така картка лишається доступною — підпис обраного
        // значення мусить лишатися видимим.
        state: 'ALL',
        limit: 1,
      }),
    'Не вдалося завантажити майно',
  );
  return page.items[0] ?? null;
}

/**
 * Легке читання одного зведення: `inventoryNumber`, `name` і `unit` — усе, що потрібно рядку
 * майстра операції та підпису обраного значення. Замінює `useInventoryCardQuery` у цих ролях:
 * повна картка тягла ще розподіл, історію операцій і документи, яких рядок не показує.
 */
export function useInventorySummaryQuery(inventoryItemId: string) {
  return useQuery(queryOptions({
    queryKey: inventoryKeys.summary(inventoryItemId),
    queryFn: () => fetchInventorySummary(inventoryItemId),
    enabled: inventoryItemId !== '',
    retry: false,
  }));
}

export function useInventoryOptionSource(parameters: {
  readonly selectedValue: string;
  readonly toOption: (item: InventorySummaryDto) => SearchSelectOption;
}) {
  return useSearchSelectSource<InventorySummaryDto>({
    optionsQueryKey: inventoryKeys.options(),
    selectedQueryKey: inventoryKeys.summary(parameters.selectedValue),
    fetchPage: ({ query, limit, offset }) =>
      invokeAccountingApi(
        () =>
          window.accountingApi.inventory.search({
            query,
            limit,
            offset,
            // §7.4: заархівована картка не пропонується при створенні й редагуванні операції.
            state: 'ACTIVE',
          }),
        'Не вдалося завантажити майно',
      ),
    fetchSelected: fetchInventorySummary,
    toOption: parameters.toOption,
    selectedValue: parameters.selectedValue,
  });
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
