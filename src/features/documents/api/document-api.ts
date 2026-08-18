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
  PublicError,
  Result,
} from '../../../shared/contracts';
import type { DocumentCreateRequest, DocumentDetailsRequest, DocumentSearchRequest } from '../../../shared/schemas';

export class DocumentsRendererError extends Error {
  public constructor(readonly publicError: PublicError) {
    super(publicError.message);
    this.name = 'DocumentsRendererError';
  }
}

export type DocumentSearchParameters = DocumentSearchRequest;

async function invokeDocumentApi<Value>(
  operation: () => Promise<Result<Value>>,
  failureMessage: string,
): Promise<Value> {
  try {
    const result = await operation();
    if (!result.ok) {
      throw new DocumentsRendererError(result.error);
    }
    return result.value;
  } catch (error) {
    if (error instanceof DocumentsRendererError) {
      throw error;
    }
    throw new DocumentsRendererError({ code: 'INTERNAL_ERROR', message: failureMessage });
  }
}

// Hierarchical so invalidation can target a level: every list regardless of filters, or one card.
// Private to the feature — `invalidateDocument` has no `index.ts` export and no cross-feature
// caller today (see the 2026-08-17 correction note in the plan and design spec); the public
// surface is the hooks alone.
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
      invokeDocumentApi(() => window.accountingApi.documents.list(parameters), 'Не вдалося завантажити документи'),
    retry: false,
  }));
}

export function useDocumentCardQuery(documentId: string) {
  return useQuery(queryOptions({
    queryKey: documentKeys.detail(documentId),
    queryFn: (): Promise<DocumentCardDto | null> =>
      invokeDocumentApi(() => window.accountingApi.documents.getCard(documentId), 'Не вдалося завантажити картку документа'),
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
      invokeDocumentApi(() => window.accountingApi.documents.create(request), 'Не вдалося створити документ'),
    onSuccess: async (saved) => invalidateDocument(queryClient, saved.document.id),
    retry: false,
  });
}

export function useDocumentUpdateMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentDetailsRequest): Promise<DocumentSaveDto> =>
      invokeDocumentApi(() => window.accountingApi.documents.update(documentId, request), 'Не вдалося зберегти документ'),
    onSuccess: async () => invalidateDocument(queryClient, documentId),
    retry: false,
  });
}

export function useDocumentStatusMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (statusId: string): Promise<DocumentDto> =>
      invokeDocumentApi(() => window.accountingApi.documents.setStatus(documentId, statusId), 'Не вдалося змінити статус документа'),
    onSuccess: async () => invalidateDocument(queryClient, documentId),
    retry: false,
  });
}

export function useDocumentSignedMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (isSigned: boolean): Promise<DocumentDto> =>
      invokeDocumentApi(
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
      invokeDocumentApi(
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
