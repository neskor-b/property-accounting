import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  InventoryCardDto,
  InventoryExportOpenOutcomeDto,
  InventoryExportOutcomeDto,
  InventoryServiceStartReportDto,
  InventorySummaryDto,
  PageDto,
} from '../../../shared/contracts';
import type {
  InventoryCreateRequest,
  InventoryUpdateRequest,
  InventoryExportListRequest,
  InventoryOpenExportRequest,
  InventorySearchRequest,
  InventoryStartServiceRequest,
} from '../../../shared/schemas';
import {
  type SearchSelectOption,
  useSearchSelectSource,
} from '../../../renderer/lib/components';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';
import { invalidateDocument } from '../../documents';
import { invalidateHome } from '../../home';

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
  summaryList: (inventoryItemIds: readonly string[]) =>
    [...inventoryKeys.summaries(), 'list', inventoryItemIds] as const,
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

function uniqueInventoryItemIds(inventoryItemIds: readonly string[]): string[] {
  return [...new Set(inventoryItemIds.filter((inventoryItemId) => inventoryItemId !== ''))].sort();
}

async function fetchInventorySummaries(
  inventoryItemIds: string[],
): Promise<readonly InventorySummaryDto[]> {
  const page = await invokeAccountingApi(
    () =>
      window.accountingApi.inventory.search({
        query: '',
        ids: inventoryItemIds,
        // Operation rows must retain labels and units for archived cards already present in an
        // existing operation; catalog pages still request ACTIVE cards below.
        state: 'ALL',
        limit: inventoryItemIds.length,
      }),
    'Не вдалося завантажити майно',
  );
  return page.items;
}

/**
 * One lightweight summary read for all rows in an operation. This uses the existing `ids` search
 * filter rather than adding another IPC channel; a row consumes only the matching result from
 * this batch, never a query of its own.
 */
function inventorySummariesOptions(inventoryItemIds: readonly string[]) {
  const uniqueIds = uniqueInventoryItemIds(inventoryItemIds);
  return queryOptions({
    queryKey: inventoryKeys.summaryList(uniqueIds),
    queryFn: () => fetchInventorySummaries(uniqueIds),
    enabled: uniqueIds.length > 0,
    retry: false,
  });
}

export function useInventorySummariesQuery(inventoryItemIds: readonly string[]) {
  return useQuery(inventorySummariesOptions(inventoryItemIds));
}

/**
 * Активні картки з додатним залишком у тримача — за вимогою, для дії майстра операції «Додати
 * всі частки на зберіганні». Межа — одна сторінка в 200 карток, та сама, що в запиті доступних
 * залишків, якому ці ідентифікатори йдуть далі.
 */
export function useHolderInventoryLoader() {
  const queryClient = useQueryClient();
  return (holder: { readonly locationId: string; readonly personId: string | null }) =>
    queryClient.fetchQuery(
      inventorySearchOptions({
        query: '',
        state: 'ACTIVE',
        locationId: holder.locationId,
        personId: holder.personId,
        limit: 200,
      }),
    );
}

/** Те саме зведення за вимогою — для вибору, який одразу потребує всієї картки, а не лише ідентифікатора. */
export function useInventorySummariesLoader() {
  const queryClient = useQueryClient();
  return (inventoryItemIds: readonly string[]) => queryClient.fetchQuery(inventorySummariesOptions(inventoryItemIds));
}

export function useInventoryOptionSource(parameters: {
  readonly filters?: Pick<InventorySearchRequest, 'locationId' | 'personId' | 'ids'>;
  readonly selectedValue: string;
  readonly selectedItem: InventorySummaryDto | null;
  readonly selectedItemError: Error | null;
  readonly toOption: (item: InventorySummaryDto) => SearchSelectOption;
}) {
  return useSearchSelectSource<InventorySummaryDto>({
    optionsQueryKey: [...inventoryKeys.options(), parameters.filters ?? {}],
    selection: {
      kind: 'provided',
      // Retain a saved label without offering an out-of-scope selection as a search result.
      // When it belongs to the loaded page, that page supplies the enabled option instead.
      option: parameters.selectedItem
        ? { ...parameters.toOption(parameters.selectedItem), disabled: parameters.filters !== undefined }
        : null,
      error: parameters.selectedItemError,
    },
    fetchPage: ({ query, limit, offset }) =>
      invokeAccountingApi(
        () =>
          window.accountingApi.inventory.search({
            query,
            limit,
            offset,
            // §7.4: заархівована картка не пропонується при створенні й редагуванні операції.
            state: 'ACTIVE',
            ...parameters.filters,
          }),
        'Не вдалося завантажити майно',
      ),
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
    onSuccess: async (card, request) =>
      Promise.all([
        invalidateInventory(queryClient, card.id),
        invalidateHome(queryClient),
        // The attached document's «Майно за документом» count and the document list change too.
        request.attachedDocumentId === null ? undefined : invalidateDocument(queryClient, request.attachedDocumentId),
      ]).then(() => undefined),
    retry: false,
  });
}

// Exported through this feature's public API because operation deletion refreshes the affected
// inventory cards without reaching into this feature's private query keys.
export async function invalidateInventory(queryClient: QueryClient, inventoryId: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: inventoryKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: inventoryKeys.detail(inventoryId) }),
    queryClient.invalidateQueries({ queryKey: inventoryKeys.summaries() }),
  ]);
}

export async function invalidateAllInventory(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: inventoryKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: inventoryKeys.details() }),
    queryClient.invalidateQueries({ queryKey: inventoryKeys.summaries() }),
  ]);
}

export function useInventoryUpdateMutation(inventoryId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: InventoryUpdateRequest['request']) =>
      invokeAccountingApi(() => window.accountingApi.inventory.update(inventoryId, request), 'Не вдалося зберегти зміни'),
    onSuccess: async () => Promise.all([invalidateInventory(queryClient, inventoryId), invalidateHome(queryClient)]).then(() => undefined),
    retry: false,
  });
}

export function useExportInventoryListMutation() {
  return useMutation({
    mutationFn: (request: InventoryExportListRequest): Promise<InventoryExportOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.exportList(request),
        'Не вдалося експортувати перелік майна',
      ),
    retry: false,
  });
}

/** Відкриває вже експортований файл. Шлях приходить із результату експорту, а `main` відкриває
 * лише те, що сам записав (`src/main/exported-files.ts`). */
export function useOpenInventoryExportMutation() {
  return useMutation({
    mutationFn: (request: InventoryOpenExportRequest): Promise<InventoryExportOpenOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.openExport(request),
        'Не вдалося відкрити файл',
      ),
    retry: false,
  });
}

export function useInventoryArchiveMutation(inventoryId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      invokeAccountingApi(() => window.accountingApi.inventory.archive(inventoryId), 'Не вдалося архівувати картку'),
    onSuccess: async () => Promise.all([invalidateInventory(queryClient, inventoryId), invalidateHome(queryClient)]).then(() => undefined),
    retry: false,
  });
}

/** Each IPC request respects the 1000-card limit; retries skip existing links. */
export function useInventoryAttachDocumentMutation(inventoryItemIds: readonly string[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (documentId: string) => {
      if (inventoryItemIds.length === 1) {
        await invokeAccountingApi(
          () => window.accountingApi.inventory.attachDocument({ inventoryItemId: inventoryItemIds[0], documentId }),
          'Не вдалося прикріпити документ',
        );
        return;
      }
      // FILTER starts may exceed the explicit-list IPC limit. Each batch is atomic;
      // if a later batch fails, retrying all batches is safe because links are idempotent.
      const attachmentBatchSize = 1000;
      for (let offset = 0; offset < inventoryItemIds.length; offset += attachmentBatchSize) {
        await invokeAccountingApi(
          () => window.accountingApi.inventory.attachDocumentToMany({
            documentId,
            inventoryItemIds: inventoryItemIds.slice(offset, offset + attachmentBatchSize),
          }),
          'Не вдалося прикріпити документ до всіх карток. Повторіть прикріплення: наявні зв’язки збережено',
        );
      }
    },
    // Refresh partial successes too, without one invalidation per card.
    onSettled: () => inventoryItemIds.length === 1
      ? invalidateInventory(queryClient, inventoryItemIds[0])
      : invalidateAllInventory(queryClient),
    retry: false,
  });
}

/** A filter target names no cards up front, so every cached card and list is refreshed at once. */
export function useInventoryStartServiceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: InventoryStartServiceRequest): Promise<InventoryServiceStartReportDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.startService(request),
        'Не вдалося почати експлуатацію',
      ),
    onSuccess: async () => Promise.all([invalidateAllInventory(queryClient), invalidateHome(queryClient)]).then(() => undefined),
    retry: false,
  });
}

export function useInventoryCancelServiceMutation(inventoryId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.cancelService(inventoryId),
        'Не вдалося скасувати експлуатацію',
      ),
    onSuccess: async () => Promise.all([invalidateInventory(queryClient, inventoryId), invalidateHome(queryClient)]).then(() => undefined),
    retry: false,
  });
}

export function useInventoryDetachDocumentMutation(inventoryItemId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) => invokeAccountingApi(
      () => window.accountingApi.inventory.detachDocument({ inventoryItemId, documentId }),
      'Не вдалося відкріпити документ',
    ),
    onSuccess: () => invalidateInventory(queryClient, inventoryItemId),
    retry: false,
  });
}

/** Document edits and deletion affect metadata shown on already cached inventory cards. */
export async function invalidateInventoryCards(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: inventoryKeys.details() });
}
