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

import type { InventorySummaryDto } from '../../../shared/inventory/contract';
import type {
  AvailableBalanceDto,
  OperationCardDto,
  OperationJournalRowDto,
  PostedOperationDto,
  OperationAvailableBalancesRequest,
  OperationJournalRequest,
  OperationPostRequest,
} from '../../../shared/operations/contract';
import {
  type SearchSelectEntry,
  type SearchSelectOption,
  useSearchSelectSource,
} from '../../../renderer/lib/components';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';
import { invalidateDocument } from '../../documents';
import { invalidateHome } from '../../home';
import { invalidateInventory, useHolderInventoryLoader } from '../../inventory';

// Hierarchical keys so that invalidation hits a level: all lists regardless of
// filters, or one card.
const operationKeys = {
  all: ['operations'] as const,
  lists: () => [...operationKeys.all, 'list'] as const,
  list: (parameters: OperationJournalRequest) => [...operationKeys.lists(), parameters] as const,
  details: () => [...operationKeys.all, 'detail'] as const,
  detail: (operationId: string) => [...operationKeys.details(), operationId] as const,
  availableBalances: (request: OperationAvailableBalancesRequest | null) =>
    [...operationKeys.all, 'available-balances', request] as const,
  sourcePeople: (locationId: string) =>
    [...operationKeys.all, 'source-people', locationId] as const,
  // `offer` names which cards the field offers (it differs by mechanism), so it is part of the key.
  shareOptions: (holder: ShareHolder, offer: string) =>
    [...operationKeys.all, 'share-options', holder, offer] as const,
};

type ShareHolder = { readonly locationId: string; readonly personId: string | null };

/** While the next page or filter loads, `data` keeps the previous result, so the table dims its
 * rows under a spinner instead of collapsing to an empty state. */
export function useOperationJournalQuery(parameters: OperationJournalRequest) {
  return useQuery({
    ...queryOptions({
      queryKey: operationKeys.list(parameters),
      queryFn: (): Promise<PageDto<OperationJournalRowDto>> =>
        invokeAccountingApi(
          () => window.accountingApi.operations.list(parameters),
          'Не вдалося завантажити журнал операцій',
        ),
    }),
    placeholderData: keepPreviousData,
  });
}

/** `null` reads nothing: the screen has no operation to show, the query stays idle. */
export function useOperationCardQuery(operationId: string | null) {
  return useQuery(
    queryOptions({
      queryKey: operationKeys.detail(operationId ?? ''),
      queryFn:
        operationId === null
          ? skipToken
          : (): Promise<OperationCardDto | null> =>
              invokeAccountingApi(
                () => window.accountingApi.operations.getCard({ id: operationId }),
                'Не вдалося завантажити картку операції',
              ),
    }),
  );
}

async function fetchAvailableBalances(
  request: OperationAvailableBalancesRequest,
): Promise<readonly AvailableBalanceDto[]> {
  const ids = [...new Set(request.inventoryItemIds)];
  const balances: AvailableBalanceDto[] = [];
  // The IPC read has a 200-card limit; an operation can contain more lines.
  for (let offset = 0; offset < ids.length; offset += 200) {
    balances.push(
      ...(await invokeAccountingApi(
        () =>
          window.accountingApi.operations.availableBalances({
            ...request,
            inventoryItemIds: ids.slice(offset, offset + 200),
          }),
        'Не вдалося прочитати доступні залишки',
      )),
    );
  }
  return balances;
}

/**
 * `null` means «the source is not chosen yet»: the intake primitive has no source
 * at all, and the query then does not run instead of going out with an empty place.
 */
export function useAvailableBalancesQuery(request: OperationAvailableBalancesRequest | null) {
  return useQuery(
    queryOptions({
      queryKey: operationKeys.availableBalances(request),
      queryFn: request === null ? skipToken : () => fetchAvailableBalances(request),
      enabled: request !== null,
    }),
  );
}

/** The same holder shares on demand, for an action that needs them at once, not in render. */
export function useAvailableBalancesLoader() {
  const queryClient = useQueryClient();
  return (request: OperationAvailableBalancesRequest) =>
    queryClient.fetchQuery(
      queryOptions({
        queryKey: operationKeys.availableBalances(request),
        queryFn: () => fetchAvailableBalances(request),
      }),
    );
}

/** Persons with a positive balance at the place; `''` means the place is not chosen yet, the query does not run. */
export function useSourcePeopleQuery(locationId: string) {
  return useQuery(
    queryOptions({
      queryKey: operationKeys.sourcePeople(locationId),
      queryFn:
        locationId === ''
          ? skipToken
          : (): Promise<readonly string[]> =>
              invokeAccountingApi(
                () => window.accountingApi.operations.sourcePeople({ locationId }),
                'Не вдалося прочитати осіб із залишком',
              ),
      enabled: locationId !== '',
    }),
  );
}

export async function invalidateOperations(
  queryClient: QueryClient,
  operationId?: string,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: operationKeys.lists() }),
    invalidateHome(queryClient),
    ...(operationId
      ? [queryClient.invalidateQueries({ queryKey: operationKeys.detail(operationId) })]
      : []),
  ]);
}

export async function invalidateAvailableBalances(
  queryClient: QueryClient,
  refetchType: 'active' | 'none' = 'active',
): Promise<void> {
  // The persons of the source are derived from the same balances, so they refresh together with them.
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: [...operationKeys.all, 'available-balances'],
      refetchType,
    }),
    queryClient.invalidateQueries({
      queryKey: [...operationKeys.all, 'source-people'],
      refetchType,
    }),
  ]);
}

/** The inventory cards and the basis documents one state of an operation touches. */
type AffectedRecords = {
  readonly lines: readonly { readonly inventoryItemId: string }[];
  readonly documentIds: readonly string[];
};

function postedRecords(posted: PostedOperationDto): AffectedRecords {
  return { lines: posted.lines, documentIds: posted.basisDocumentIds };
}

function cardRecords(card: OperationCardDto): AffectedRecords {
  return {
    lines: card.lines,
    documentIds: card.basisDocuments.map((basis) => basis.documentId),
  };
}

/**
 * Invalidates the other features' records an operation change touched — inventory cards and
 * the basis documents — through their owners' public invalidators.
 *
 * On edit, `previous` and `current` can each name a different set of inventory lines and of
 * basis documents: editing may change the whole operation, basis documents included. A card or document dropped from the operation still had its
 * history change, so both sides of the union are invalidated, not just the new one.
 */
async function invalidateAffectedRecords(
  queryClient: QueryClient,
  current: AffectedRecords,
  previous: AffectedRecords | null,
): Promise<void> {
  const inventoryIds = new Set([
    ...current.lines.map((line) => line.inventoryItemId),
    ...(previous ? previous.lines.map((line) => line.inventoryItemId) : []),
  ]);
  const documentIds = new Set([...current.documentIds, ...(previous?.documentIds ?? [])]);
  await Promise.all([
    ...[...inventoryIds].map((inventoryId) => invalidateInventory(queryClient, inventoryId)),
    ...[...documentIds].map((documentId) => invalidateDocument(queryClient, documentId)),
  ]);
}

/** Posts a new operation; owns the journal, balances and every card the operation touched. */
export function usePostOperationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: OperationPostRequest): Promise<PostedOperationDto> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.post(request),
        'Не вдалося зберегти операцію',
      ),
    // Mark previews stale, but do not refetch into the form that just submitted:
    // its own posted operation may have consumed the selected share. The next
    // mounted form (or an explicit balance loader) fetches the updated balances.
    onSuccess: async (posted) => {
      await Promise.all([
        invalidateOperations(queryClient),
        invalidateAvailableBalances(queryClient, 'none'),
      ]);
      await invalidateAffectedRecords(queryClient, postedRecords(posted), null);
    },
  });
}

/**
 * Saves an existing operation. `previous` is the operation as it was before the save, so the
 * cards and document it no longer names are refreshed too.
 */
export function useUpdateOperationMutation(operationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      request,
    }: {
      readonly request: OperationPostRequest;
      readonly previous: OperationCardDto;
    }): Promise<PostedOperationDto> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.update({ id: operationId, request }),
        'Не вдалося зберегти операцію',
      ),
    // Like creation, saving exits this form; refreshing it before navigation
    // would validate the submitted quantities against their own changed balances.
    onSuccess: async (posted, { previous }) => {
      await Promise.all([
        invalidateOperations(queryClient, operationId),
        invalidateAvailableBalances(queryClient, 'none'),
      ]);
      await invalidateAffectedRecords(queryClient, postedRecords(posted), cardRecords(previous));
    },
  });
}

export function useOperationTagsMutation(operationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (labels: readonly string[]): Promise<readonly string[]> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.setTags({ id: operationId, labels: [...labels] }),
        'Не вдалося зберегти позначки',
      ),
    onSuccess: async () => invalidateOperations(queryClient, operationId),
  });
}

/**
 * Deletes a draft. `operation` is the deleted draft's card: a draft is visible in the history
 * of its inventory cards and in its basis documents' links, so those are refreshed too.
 */
export function useDeleteDraftOperationMutation(operationId: string) {
  const queryClient = useQueryClient();
  return useMutation<void, Error, OperationCardDto>({
    mutationFn: (): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.deleteDraft({ id: operationId }),
        'Не вдалося видалити чернетку операції',
      ),
    onSuccess: async (_result, operation) => {
      await invalidateOperations(queryClient, operationId);
      await invalidateAffectedRecords(queryClient, cardRecords(operation), null);
    },
  });
}

/** A holder's card together with all of its shares at that holder: one entry of the share picker field. */
export type HolderShareGroup = {
  readonly summary: InventorySummaryDto;
  readonly shares: readonly AvailableBalanceDto[];
};

/**
 * Pages of the «Майно» field for a line that takes property from a holder (spec §8.3, «Частка в рядку»):
 * cards with a positive balance at the holder, each with its shares. Two existing reads per page,
 * card search and the available balances of exactly those cards, instead of a separate channel.
 */
export function useHolderShareOptionSource(parameters: {
  readonly holder: ShareHolder;
  /**
   * Which cards the field offers: those where the mechanism has something to take. The page discards the rest, and `offer`
   * is the stable name of this rule for the cache key.
   */
  readonly offer: { readonly key: string; readonly includes: (group: HolderShareGroup) => boolean };
  readonly selectedValue: string;
  readonly selectedOption: SearchSelectOption | null;
  readonly selectedError: Error | null;
  readonly toOption: (group: HolderShareGroup) => SearchSelectEntry;
}) {
  const loadHolderInventory = useHolderInventoryLoader();
  const loadAvailableBalances = useAvailableBalancesLoader();
  const { holder, offer } = parameters;

  return useSearchSelectSource<HolderShareGroup>({
    optionsQueryKey: operationKeys.shareOptions(holder, offer.key),
    selection: {
      kind: 'provided',
      option: parameters.selectedOption,
      error: parameters.selectedError,
    },
    fetchPage: async (page) => {
      const inventory = await loadHolderInventory(holder, page);
      const inventoryItemIds = inventory.items.map((summary) => summary.id);
      const shares =
        inventoryItemIds.length === 0
          ? []
          : await loadAvailableBalances({ inventoryItemIds, ...holder });
      const groups = inventory.items.map((summary) => ({
        summary,
        shares: shares.filter((share) => share.inventoryItemId === summary.id),
      }));
      const offered = groups.filter(offer.includes);
      const nextOffset = page.offset + inventory.items.length;
      return {
        items: offered,
        // The search counts every card of the holder; the cards this page dropped are known not
        // to be offered. Exact whenever the holder fits one page — the usual case — and an upper
        // bound otherwise, until the later pages are read.
        total: inventory.total - (groups.length - offered.length),
        // The server cursor, not the visible count: a dropped card must not be requested again.
        nextOffset: nextOffset < inventory.total ? nextOffset : null,
      };
    },
    toOption: parameters.toOption,
    selectedValue: parameters.selectedValue,
  });
}
