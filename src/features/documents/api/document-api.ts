import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  DocumentCardDto,
  DocumentDto,
  DocumentSaveDto,
  PageDto,
} from '../../../shared/contracts';
import type { DocumentCreateRequest, DocumentDetailsRequest, DocumentSearchRequest } from '../../../shared/schemas';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

export type DocumentSearchParameters = DocumentSearchRequest;

// Hierarchical so invalidation can target a level: every list regardless of filters, or one card.
// Private to the feature — the keys never leave this module; `invalidateDocument` is the one
// export another feature may call (see the 2026-08-17 correction note in the plan and design
// spec, and `index.ts` for the export itself).
const documentKeys = {
  all: ['documents'] as const,
  lists: () => [...documentKeys.all, 'list'] as const,
  list: (parameters: DocumentSearchParameters) => [...documentKeys.lists(), parameters] as const,
  details: () => [...documentKeys.all, 'detail'] as const,
  detail: (documentId: string) => [...documentKeys.details(), documentId] as const,
};

export function useDocumentSearchQuery(parameters: DocumentSearchParameters) {
  return useQuery(queryOptions({
    queryKey: documentKeys.list(parameters),
    queryFn: (): Promise<PageDto<DocumentDto>> =>
      invokeAccountingApi(() => window.accountingApi.documents.list(parameters), 'Не вдалося завантажити документи'),
    retry: false,
  }));
}

export function useDocumentCardQuery(documentId: string) {
  return useQuery(queryOptions({
    queryKey: documentKeys.detail(documentId),
    queryFn: (): Promise<DocumentCardDto | null> =>
      invokeAccountingApi(() => window.accountingApi.documents.getCard(documentId), 'Не вдалося завантажити картку документа'),
    retry: false,
  }));
}

export async function invalidateDocument(queryClient: QueryClient, documentId: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: documentKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: documentKeys.detail(documentId) }),
  ]);
}

export function useDocumentCreateMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentCreateRequest): Promise<DocumentSaveDto> =>
      invokeAccountingApi(() => window.accountingApi.documents.create(request), 'Не вдалося створити документ'),
    onSuccess: async (saved) => invalidateDocument(queryClient, saved.document.id),
    retry: false,
  });
}

export function useDocumentUpdateMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentDetailsRequest): Promise<DocumentSaveDto> =>
      invokeAccountingApi(() => window.accountingApi.documents.update(documentId, request), 'Не вдалося зберегти документ'),
    onSuccess: async () => invalidateDocument(queryClient, documentId),
    retry: false,
  });
}

export function useDocumentStatusMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (statusId: string): Promise<DocumentDto> =>
      invokeAccountingApi(() => window.accountingApi.documents.setStatus(documentId, statusId), 'Не вдалося змінити статус документа'),
    onSuccess: async () => invalidateDocument(queryClient, documentId),
    retry: false,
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
    onSuccess: async () => invalidateDocument(queryClient, documentId),
    retry: false,
  });
}

export function useDocumentLinkMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (targetDocumentId: string): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.documents.link({ sourceDocumentId: documentId, targetDocumentId }),
        'Не вдалося зв’язати документи',
      ),
    onSuccess: async (_value, targetDocumentId) => {
      await Promise.all([
        invalidateDocument(queryClient, documentId),
        invalidateDocument(queryClient, targetDocumentId),
      ]);
    },
    retry: false,
  });
}
