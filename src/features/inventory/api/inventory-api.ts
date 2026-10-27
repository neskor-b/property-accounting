import {
  keepPreviousData,
  type QueryClient,
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { PageDto } from '../../../shared/page';

import type {
  InventoryAsOfExportRequest,
  InventoryAsOfPageDto,
  InventoryAsOfSearchRequest,
  InventoryCardDto,
  InventoryCreateRequest,
  InventoryExportListRequest,
  InventoryExportOpenOutcomeDto,
  InventoryExportOutcomeDto,
  InventoryFilterOptionsAsOfRequest,
  InventoryFilterOptionsDto,
  InventoryFilterOptionsRequest,
  InventoryOpenExportRequest,
  InventoryTurnoverDto,
  InventoryTurnoverRequest,
  InventorySearchRequest,
  InventoryShareDto,
  InventorySummaryDto,
  InventoryUpdateRequest,
  InventoryUsageDto,
} from '../../../shared/inventory/contract';
import {
  type SearchSelectEntry,
  type SearchSelectOption,
  type SearchSelectPage,
  type SearchSelectPageRequest,
  useSearchSelectSource,
} from '../../../renderer/lib/components';
import { invokeAccountingApi, publicErrorOf } from '../../../renderer/lib/invoke-accounting-api';
import { invalidateDocument } from '../../documents';
import { invalidateHome } from '../../home';

type InventorySearchParameters = InventorySearchRequest;

const inventoryKeys = {
  all: ['inventory'] as const,
  lists: () => [...inventoryKeys.all, 'list'] as const,
  list: (parameters: InventorySearchParameters) => [...inventoryKeys.lists(), parameters] as const,
  // Deliberately under `lists()`: the existing `invalidateInventory` invalidates exactly this level, so
  // the field pages are refreshed by the same call as the list table.
  options: () => [...inventoryKeys.lists(), 'options'] as const,
  // Under `lists()` as well: shares change with every posted operation.
  shares: (inventoryItemIds: readonly string[]) =>
    [...inventoryKeys.lists(), 'shares', inventoryItemIds] as const,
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
      invokeAccountingApi(
        () => window.accountingApi.inventory.search(parameters),
        'Не вдалося завантажити майно',
      ),
  });
}

function inventoryCardOptions(inventoryId: string) {
  return queryOptions({
    queryKey: inventoryKeys.detail(inventoryId),
    queryFn: (): Promise<InventoryCardDto | null> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.getCard({ id: inventoryId }),
        'Не вдалося завантажити картку майна',
      ),
    // A not-yet-chosen operation line carries `inventoryItemId === ''`, which the backend would
    // refuse through `identifierSchema.min(1)`.
    enabled: inventoryId !== '',
  });
}

/** While the next page, sort or filter loads, `data` keeps the previous result, so the table
 * dims its rows under a spinner instead of collapsing to an empty state. */
export function useInventorySearchQuery(parameters: InventorySearchParameters) {
  return useQuery({ ...inventorySearchOptions(parameters), placeholderData: keepPreviousData });
}

function inventoryAsOfSearchOptions(parameters: InventoryAsOfSearchRequest) {
  return queryOptions({
    // Under `lists()`, so every mutation that changes balances refreshes the as-of screen too.
    queryKey: [...inventoryKeys.lists(), 'as-of', parameters] as const,
    queryFn: (): Promise<InventoryAsOfPageDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.searchAsOf(parameters),
        'Не вдалося завантажити залишки на дату',
      ),
  });
}

/** Keeps the previous result while the next date, page or filter loads, as the live list does. */
export function useInventoryAsOfSearchQuery(parameters: InventoryAsOfSearchRequest) {
  return useQuery({ ...inventoryAsOfSearchOptions(parameters), placeholderData: keepPreviousData });
}

function inventoryTurnoverOptions(parameters: InventoryTurnoverRequest) {
  return queryOptions({
    // Under `lists()`, so every mutation that changes balances refreshes the statement too.
    queryKey: [...inventoryKeys.lists(), 'turnover', parameters] as const,
    queryFn: (): Promise<InventoryTurnoverDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.searchTurnover(parameters),
        'Не вдалося завантажити оборотну відомість',
      ),
  });
}

/** Keeps the previous result while the next period or filter loads. */
export function useInventoryTurnoverQuery(parameters: InventoryTurnoverRequest) {
  return useQuery({ ...inventoryTurnoverOptions(parameters), placeholderData: keepPreviousData });
}

/** Which of the three screens' own selection rule a filter-options count follows: the catalog's
 * current balances, a date's balances, or a period's turnover. */
export type InventoryFilterOptionsQueryRequest =
  | { readonly kind: 'CURRENT'; readonly request: InventoryFilterOptionsRequest }
  | { readonly kind: 'AS_OF'; readonly request: InventoryFilterOptionsAsOfRequest }
  | { readonly kind: 'TURNOVER'; readonly request: InventoryTurnoverRequest };

function fetchInventoryFilterOptions(
  request: InventoryFilterOptionsQueryRequest,
): Promise<InventoryFilterOptionsDto> {
  const failureMessage = 'Не вдалося порахувати варіанти фільтрів';
  switch (request.kind) {
    case 'CURRENT':
      return invokeAccountingApi(
        () => window.accountingApi.inventory.filterOptions(request.request),
        failureMessage,
      );
    case 'AS_OF':
      return invokeAccountingApi(
        () => window.accountingApi.inventory.filterOptionsAsOf(request.request),
        failureMessage,
      );
    case 'TURNOVER':
      return invokeAccountingApi(
        () => window.accountingApi.inventory.filterOptionsTurnover(request.request),
        failureMessage,
      );
  }
}

function inventoryFilterOptionsOptions(request: InventoryFilterOptionsQueryRequest | null) {
  return queryOptions({
    // Under `lists()`, so every mutation that changes balances refreshes the filter panel too.
    queryKey: [...inventoryKeys.lists(), 'filter-options', request] as const,
    queryFn: request === null ? skipToken : () => fetchInventoryFilterOptions(request),
    enabled: request !== null,
  });
}

/** How many cards each value of the five reference-backed filter fields would leave under one of
 * the three screens' own selection rule. `null` means the filter panel is closed or its draft has
 * not settled yet, so no request is made. Keeps the previous result while the next draft's count
 * loads, so the panel's option groups do not flicker between keystrokes. */
export function useInventoryFilterOptionsQuery(request: InventoryFilterOptionsQueryRequest | null) {
  return useQuery({
    ...inventoryFilterOptionsOptions(request),
    placeholderData: keepPreviousData,
  });
}

export function useInventoryCardQuery(inventoryId: string) {
  return useQuery(inventoryCardOptions(inventoryId));
}

function inventoryUsageOptions(inventoryId: string) {
  return queryOptions({
    queryKey: [...inventoryKeys.detail(inventoryId), 'usage'] as const,
    queryFn: (): Promise<InventoryUsageDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.usage({ id: inventoryId }),
        'Не вдалося перевірити використання картки',
      ),
    enabled: inventoryId !== '',
  });
}

/** Explains current incoming references; deletion always rechecks them transactionally. */
export function useInventoryUsageQuery(inventoryId: string) {
  return useQuery(inventoryUsageOptions(inventoryId));
}

/** Deletes one unused card and refreshes its observers, lists, selectors, summaries and home. */
export function useInventoryDeleteMutation(inventoryId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.delete({ id: inventoryId }),
        'Не вдалося видалити картку майна',
      ),
    onSuccess: async () => {
      await Promise.all([
        invalidateInventory(queryClient, inventoryId),
        invalidateHome(queryClient),
      ]);
    },
    onError: async (error) => {
      const refusal = publicErrorOf(error, 'Не вдалося видалити картку майна');
      if (refusal?.code === 'INVENTORY_ITEM_IN_USE') {
        queryClient.setQueryData(inventoryUsageOptions(inventoryId).queryKey, {
          links: refusal.links,
        });
      }
      await queryClient.invalidateQueries({
        queryKey: inventoryUsageOptions(inventoryId).queryKey,
      });
    },
  });
}

function uniqueInventoryItemIds(inventoryItemIds: readonly string[]): string[] {
  return [...new Set(inventoryItemIds.filter((inventoryItemId) => inventoryItemId !== ''))].sort();
}

async function fetchInventorySummaries(
  inventoryItemIds: string[],
): Promise<readonly InventorySummaryDto[]> {
  const summaries: InventorySummaryDto[] = [];
  // Keep labels and units for every operation line within the IPC page limit.
  for (let offset = 0; offset < inventoryItemIds.length; offset += 200) {
    const ids = inventoryItemIds.slice(offset, offset + 200);
    const page = await invokeAccountingApi(
      () =>
        window.accountingApi.inventory.search({ query: '', ids, state: 'ALL', limit: ids.length }),
      'Не вдалося завантажити майно',
    );
    summaries.push(...page.items);
  }
  return summaries;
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
  });
}

export function useInventorySummariesQuery(inventoryItemIds: readonly string[]) {
  return useQuery(inventorySummariesOptions(inventoryItemIds));
}

type HolderInventoryPage = {
  readonly query: string;
  readonly limit: number;
  readonly offset: number;
};

/**
 * One search page of the active cards with a positive balance at the holder, on demand, for the
 * operation wizard's share field.
 */
export function useHolderInventoryLoader() {
  const queryClient = useQueryClient();
  return (
    holder: { readonly locationId: string; readonly personId: string | null },
    page: HolderInventoryPage,
  ) =>
    queryClient.fetchQuery(
      inventorySearchOptions({
        ...page,
        state: 'ACTIVE',
        locationId: holder.locationId,
        personId: holder.personId,
      }),
    );
}

/** Every card matching `request` (its paging is ignored), read in pages of the IPC limit, for
 * «Вибрати все майно» and the operation wizard's «Додати все майно…». */
export function useMatchingInventoryLoader() {
  const queryClient = useQueryClient();
  return async (
    request: Omit<InventorySearchRequest, 'limit' | 'offset'>,
  ): Promise<readonly InventorySummaryDto[]> => {
    const pageLimit = 200;
    const cards: InventorySummaryDto[] = [];
    let total: number;
    do {
      const page = await queryClient.fetchQuery({
        ...inventorySearchOptions({ ...request, limit: pageLimit, offset: cards.length }),
        staleTime: 0,
      });
      cards.push(...page.items);
      total = page.total;
      if (page.items.length === 0) break;
    } while (cards.length < total);
    return cards;
  };
}

/** The same summary on demand, for a choice that needs the whole card at once, not just the identifier. */
export function useInventorySummariesLoader() {
  const queryClient = useQueryClient();
  return (inventoryItemIds: readonly string[]) =>
    queryClient.fetchQuery(inventorySummariesOptions(inventoryItemIds));
}

function inventorySharesOptions(inventoryItemIds: readonly string[]) {
  const uniqueIds = uniqueInventoryItemIds(inventoryItemIds);
  return queryOptions({
    queryKey: inventoryKeys.shares(uniqueIds),
    queryFn: async (): Promise<readonly InventoryShareDto[]> => {
      const shares: InventoryShareDto[] = [];
      // The channel takes at most 200 identifiers.
      for (let offset = 0; offset < uniqueIds.length; offset += 200) {
        shares.push(
          ...(await invokeAccountingApi(
            () =>
              window.accountingApi.inventory.getShares({
                inventoryItemIds: uniqueIds.slice(offset, offset + 200),
              }),
            'Не вдалося завантажити частки майна',
          )),
        );
      }
      return shares;
    },
  });
}

/** The current shares of the given cards as a query, for the label of a chosen share. */
export function useInventorySharesQuery(inventoryItemIds: readonly string[]) {
  return useQuery({
    ...inventorySharesOptions(inventoryItemIds),
    enabled: uniqueInventoryItemIds(inventoryItemIds).length > 0,
  });
}

/** A card of a search page with its current shares; only cards that hold something are listed. */
export type InventoryCardShares = {
  readonly card: InventorySummaryDto;
  readonly shares: readonly InventoryShareDto[];
};

/**
 * One page of the share picker: the next cards of the search, then their shares in one read. The
 * cursor advances by the cards read, so a page whose cards hold nothing does not end the search;
 * the page is read again from the new cursor until it lists a card or the catalog ends.
 */
async function fetchInventoryShareSearchPage(
  request: SearchSelectPageRequest,
): Promise<SearchSelectPage<InventoryCardShares>> {
  let cursor = request.offset;
  for (;;) {
    const page = await invokeAccountingApi(
      () =>
        window.accountingApi.inventory.search({
          query: request.query,
          limit: request.limit,
          offset: cursor,
          state: 'ACTIVE',
        }),
      'Не вдалося завантажити майно',
    );
    cursor += page.items.length;
    const isLastPage = page.items.length === 0 || cursor >= page.total;
    const shares =
      page.items.length === 0
        ? []
        : await invokeAccountingApi(
            () =>
              window.accountingApi.inventory.getShares({
                inventoryItemIds: page.items.map((card) => card.id),
              }),
            'Не вдалося завантажити частки майна',
          );
    const items = page.items
      .map((card) => ({
        card,
        shares: shares.filter((share) => share.inventoryItemId === card.id),
      }))
      .filter((entry) => entry.shares.length > 0);
    if (items.length > 0 || isLastPage) {
      return { items, total: page.total, nextOffset: isLastPage ? null : cursor };
    }
  }
}

/** The source of a field that picks one share of any active card holding something. */
export function useInventoryShareOptionSource(parameters: {
  readonly selectedValue: string;
  readonly retainedOption: SearchSelectOption | null;
  readonly selectedError: Error | null;
  readonly toEntry: (entry: InventoryCardShares) => SearchSelectEntry;
}) {
  return useSearchSelectSource<InventoryCardShares>({
    optionsQueryKey: [...inventoryKeys.options(), 'shares'],
    // A chosen share the search no longer lists is kept to name the closed field only.
    selection: {
      kind: 'provided',
      option: parameters.retainedOption,
      error: parameters.selectedError,
    },
    fetchPage: fetchInventoryShareSearchPage,
    toOption: parameters.toEntry,
    selectedValue: parameters.selectedValue,
  });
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
        ? {
            ...parameters.toOption(parameters.selectedItem),
            disabled: parameters.filters !== undefined,
          }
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
            // §7.4: an archived card is not offered when creating and editing an operation.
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
        request.attachedDocumentId === null
          ? undefined
          : invalidateDocument(queryClient, request.attachedDocumentId),
      ]).then(() => undefined),
  });
}

// Exported through this feature's public API because operation deletion refreshes the affected
// inventory cards without reaching into this feature's private query keys.
export async function invalidateInventory(
  queryClient: QueryClient,
  inventoryId: string,
): Promise<void> {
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
      invokeAccountingApi(
        () => window.accountingApi.inventory.update({ id: inventoryId, request }),
        'Не вдалося зберегти зміни',
      ),
    onSuccess: async () =>
      Promise.all([
        invalidateInventory(queryClient, inventoryId),
        invalidateHome(queryClient),
      ]).then(() => undefined),
  });
}

export function useExportInventoryListMutation() {
  return useMutation({
    mutationFn: (request: InventoryExportListRequest): Promise<InventoryExportOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.exportList(request),
        'Не вдалося експортувати перелік майна',
      ),
    meta: { changesData: false },
  });
}

export function useExportInventoryAsOfMutation() {
  return useMutation({
    mutationFn: (request: InventoryAsOfExportRequest): Promise<InventoryExportOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.exportAsOf(request),
        'Не вдалося експортувати залишки на дату',
      ),
    meta: { changesData: false },
  });
}

export function useExportInventoryTurnoverMutation() {
  return useMutation({
    mutationFn: (request: InventoryTurnoverRequest): Promise<InventoryExportOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.exportTurnover(request),
        'Не вдалося експортувати оборотну відомість',
      ),
    meta: { changesData: false },
  });
}

/** Opens an already exported file. The path comes from the export result, and `main` opens
 * only what it wrote itself (`src/main/exported-files.ts`). */
export function useOpenInventoryExportMutation() {
  return useMutation({
    mutationFn: (request: InventoryOpenExportRequest): Promise<InventoryExportOpenOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.openExport(request),
        'Не вдалося відкрити файл',
      ),
    meta: { changesData: false },
  });
}

export function useInventoryArchiveMutation(inventoryId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.archive({ id: inventoryId }),
        'Не вдалося архівувати картку',
      ),
    onSuccess: async () =>
      Promise.all([
        invalidateInventory(queryClient, inventoryId),
        invalidateHome(queryClient),
      ]).then(() => undefined),
  });
}

export function useInventoryAttachDocumentMutation(inventoryItemId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.attachDocument({ inventoryItemId, documentId }),
        'Не вдалося прикріпити документ',
      ),
    onSuccess: () => invalidateInventory(queryClient, inventoryItemId),
  });
}

export function useInventoryDetachDocumentMutation(inventoryItemId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.detachDocument({ inventoryItemId, documentId }),
        'Не вдалося відкріпити документ',
      ),
    onSuccess: () => invalidateInventory(queryClient, inventoryItemId),
  });
}

/** Document edits and deletion affect metadata shown on already cached inventory cards. */
export async function invalidateInventoryCards(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: inventoryKeys.details() });
}
