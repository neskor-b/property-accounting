import { invalidateInventoryCards } from '../../inventory';
import {
  keepPreviousData,
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { PageDto } from '../../../shared/page';

import type {
  DocumentCardDto,
  DocumentCreateRequest,
  DocumentDetailsRequest,
  DocumentDto,
  DocumentSaveDto,
  DocumentSearchRequest,
} from '../../../shared/documents/contract';
import {
  type SearchSelectOption,
  type SearchSelectPage,
  useSearchSelectSource,
} from '../../../renderer/lib/components';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';
import { invalidateDataIntegrity } from '../../data';
import { invalidateHome } from '../../home';
import { formatDocumentLabel } from '../lib/format-document-label';

export type DocumentSearchParameters = DocumentSearchRequest;

// Hierarchical so invalidation can target a level: every list regardless of filters, or one card.
// Private to the feature — the keys never leave this module; `invalidateDocument` is the one
// export another feature may call (see the 2026-08-17 correction note in the plan and design
// spec, and `index.ts` for the export itself).
const documentKeys = {
  all: ['documents'] as const,
  lists: () => [...documentKeys.all, 'list'] as const,
  list: (parameters: DocumentSearchParameters) => [...documentKeys.lists(), parameters] as const,
  options: () => [...documentKeys.lists(), 'options'] as const,
  details: () => [...documentKeys.all, 'detail'] as const,
  detail: (documentId: string) => [...documentKeys.details(), documentId] as const,
  summaries: () => [...documentKeys.all, 'summary'] as const,
  summary: (documentId: string) => [...documentKeys.summaries(), documentId] as const,
};

/** While the next page or filter loads, `data` keeps the previous result, so the table dims its
 * rows under a spinner instead of collapsing to an empty state. */
export function useDocumentSearchQuery(parameters: DocumentSearchParameters) {
  return useQuery({
    ...queryOptions({
      queryKey: documentKeys.list(parameters),
      queryFn: (): Promise<PageDto<DocumentDto>> =>
        invokeAccountingApi(
          () => window.accountingApi.documents.list(parameters),
          'Не вдалося завантажити документи',
        ),
    }),
    placeholderData: keepPreviousData,
  });
}

export function useDocumentCardQuery(documentId: string) {
  return useQuery(
    queryOptions({
      queryKey: documentKeys.detail(documentId),
      queryFn: (): Promise<DocumentCardDto | null> =>
        invokeAccountingApi(
          () => window.accountingApi.documents.getCard({ id: documentId }),
          'Не вдалося завантажити картку документа',
        ),
    }),
  );
}

async function fetchDocumentSummary(documentId: string): Promise<DocumentDto | null> {
  const page = await invokeAccountingApi(
    // Deliberately without `documentTypeIds`: the stored value is not re-checked (the same
    // principle as `assertBookSelectable` on the backend). A basis document whose type has since
    // been removed from those allowed for this operation type must stay labelled on its
    // operation instead of turning into a bare identifier.
    () => window.accountingApi.documents.list({ query: '', ids: [documentId], limit: 1 }),
    'Не вдалося завантажити документи',
  );
  return page.items[0] ?? null;
}

/** Names an applied document choice that is not on any loaded page. A document deleted since the
 * choice was made reads as missing, so the choice can still be shown and removed. */
export function useDocumentLabel(documentId: string | null): {
  readonly label: string | undefined;
  readonly isMissing: boolean;
} {
  const { data: document, isSuccess } = useQuery(
    queryOptions({
      queryKey: documentKeys.summary(documentId ?? ''),
      queryFn: () => fetchDocumentSummary(documentId ?? ''),
      enabled: documentId !== null,
    }),
  );
  return {
    label: document ? formatDocumentLabel(document) : undefined,
    isMissing: documentId !== null && isSuccess && document === null,
  };
}

export function excludeDocumentOptionPage(
  page: PageDto<DocumentDto>,
  excludedId: string,
  excludedDocumentMatchesSearch: boolean,
): SearchSelectPage<DocumentDto> {
  const nextOffset = page.offset + page.items.length;
  return {
    items: page.items.filter((document) => document.id !== excludedId),
    // The picker reports the number of records it can offer. Confirm the excluded document
    // against the same server-side search before subtracting, because it may not match a typed
    // document number or the allowed-type filter at all.
    total: page.total - Number(excludedDocumentMatchesSearch),
    ...(nextOffset < page.total ? { nextOffset } : {}),
  };
}

export function useDocumentOptionSource(parameters: {
  readonly selectedValue: string;
  readonly toOption: (document: DocumentDto) => SearchSelectOption;

  readonly documentTypeIds?: readonly string[];
  readonly excludedId?: string;
  /** Offer only documents listed on some inventory card's «Документи» tab. */
  readonly linkedToInventory?: true;
}) {
  const source = useSearchSelectSource<DocumentDto>({
    optionsQueryKey: [
      ...documentKeys.options(),
      {
        documentTypeIds: parameters.documentTypeIds ?? null,
        excludedId: parameters.excludedId ?? null,
        linkedToInventory: parameters.linkedToInventory ?? null,
      },
    ],
    selection: {
      kind: 'query',
      queryKey: documentKeys.summary(parameters.selectedValue),
      fetchSelected: fetchDocumentSummary,
    },
    fetchPage: async ({ query, limit, offset }) => {
      const listFilter = {
        ...(parameters.documentTypeIds === undefined
          ? {}
          : { documentTypeIds: [...parameters.documentTypeIds] }),
        ...(parameters.linkedToInventory ? { linkedToInventory: true as const } : {}),
      };
      const fetchPage = () =>
        invokeAccountingApi(
          () => window.accountingApi.documents.list({ query, limit, offset, ...listFilter }),
          'Не вдалося завантажити документи',
        );
      const excludedId = parameters.excludedId;
      if (excludedId === undefined) {
        return fetchPage();
      }

      // Keep the list IPC contract unchanged. An exact-ID read with the same query and type
      // filter tells us whether self belongs to this result set, so the visible total stays exact
      // even when self lies outside the loaded page.
      const [page, excludedDocument] = await Promise.all([
        fetchPage(),
        invokeAccountingApi(
          () =>
            window.accountingApi.documents.list({
              query,
              ids: [excludedId],
              limit: 1,
              ...listFilter,
            }),
          'Не вдалося завантажити документи',
        ),
      ]);
      return excludeDocumentOptionPage(page, excludedId, excludedDocument.items.length > 0);
    },
    toOption: (document) => ({
      ...parameters.toOption(document),
      documentTypeId: document.documentTypeId,
    }),
    selectedValue: parameters.selectedValue,
  });
  return {
    ...source,
    // Feature-owned metadata identifies the actual document type without a second form value.
    documentTypeIdOf: (documentId: string): string | null => {
      const option = source.options.find(
        (option) => 'value' in option && option.value === documentId,
      );
      return option && 'documentTypeId' in option && typeof option.documentTypeId === 'string'
        ? option.documentTypeId
        : null;
    },
  };
}

export async function invalidateDocument(
  queryClient: QueryClient,
  documentId: string,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: documentKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: documentKeys.detail(documentId) }),
    queryClient.invalidateQueries({ queryKey: documentKeys.summaries() }),
  ]);
}

async function invalidateDocumentAndHome(
  queryClient: QueryClient,
  documentId: string,
): Promise<void> {
  await Promise.all([
    invalidateDocument(queryClient, documentId),
    invalidateHome(queryClient),
    invalidateInventoryCards(queryClient),
  ]);
}

export function useDocumentCreateMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentCreateRequest): Promise<DocumentSaveDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documents.create(request),
        'Не вдалося створити документ',
      ),
    onSuccess: async (saved) => invalidateDocumentAndHome(queryClient, saved.document.id),
  });
}

export function useDocumentUpdateMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentDetailsRequest): Promise<DocumentSaveDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documents.update({ id: documentId, request }),
        'Не вдалося зберегти документ',
      ),
    onSuccess: async () => invalidateDocumentAndHome(queryClient, documentId),
  });
}

export function useDocumentStatusMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (statusId: string): Promise<DocumentDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documents.setStatus({ id: documentId, statusId }),
        'Не вдалося змінити статус документа',
      ),
    onSuccess: async () => invalidateDocumentAndHome(queryClient, documentId),
  });
}

export function useDocumentSignedMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (isSigned: boolean): Promise<DocumentDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documents.setSigned({ id: documentId, isSigned }),
        'Не вдалося змінити ознаку «підписано»',
      ),
    onSuccess: async () => invalidateDocumentAndHome(queryClient, documentId),
  });
}

export function useDocumentTagsMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (labels: readonly string[]): Promise<readonly string[]> =>
      invokeAccountingApi(
        () => window.accountingApi.documents.setTags({ id: documentId, labels: [...labels] }),
        'Не вдалося зберегти позначки',
      ),
    onSuccess: async () => invalidateDocumentAndHome(queryClient, documentId),
  });
}

export function useDocumentLinkMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (targetDocumentId: string): Promise<void> =>
      invokeAccountingApi(
        () =>
          window.accountingApi.documents.link({ sourceDocumentId: documentId, targetDocumentId }),
        'Не вдалося зв’язати документи',
      ),
    onSuccess: async (_value, targetDocumentId) => {
      await Promise.all([
        invalidateDocument(queryClient, documentId),
        invalidateDocument(queryClient, targetDocumentId),
      ]);
    },
  });
}

export function useDocumentUnlinkMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (targetDocumentId: string): Promise<void> =>
      invokeAccountingApi(
        () =>
          window.accountingApi.documents.unlink({ sourceDocumentId: documentId, targetDocumentId }),
        'Не вдалося відкріпити документ',
      ),
    onSuccess: async (_value, targetDocumentId) => {
      await Promise.all([
        invalidateDocument(queryClient, documentId),
        invalidateDocument(queryClient, targetDocumentId),
      ]);
    },
  });
}

export function useDocumentDeleteMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.documents.delete({ id: documentId }),
        'Не вдалося видалити документ',
      ),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: documentKeys.detail(documentId), exact: true });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: documentKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: documentKeys.summaries() }),
        // Other cards may have cached a link to the just-deleted document.
        queryClient.invalidateQueries({
          queryKey: documentKeys.details(),
          predicate: (query) => query.queryKey[2] !== documentId,
        }),
        invalidateHome(queryClient),
        invalidateDataIntegrity(queryClient),
        invalidateInventoryCards(queryClient),
      ]);
    },
  });
}
