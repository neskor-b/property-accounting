import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DocumentTypeDto, DocumentTypeStatusDto } from '../../../shared/contracts';
import type {
  DocumentTypeCausesMovementRequest,
  DocumentTypeCreateRequest,
  DocumentTypeDeactivateRequest,
  DocumentTypeRenameRequest,
  DocumentTypeRequiredFieldsRequest,
  DocumentTypeStatusFinalityRequest,
  DocumentTypeStatusRouteRequest,
} from '../../../shared/schemas';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';
import { invalidateHome } from '../../home';

// Hierarchical so invalidation can target a level, now that this configuration is editable:
// every list, or the status route of one type. Private to the feature — the hooks are its API.
const documentTypeKeys = {
  all: ['document-types'] as const,
  lists: () => [...documentTypeKeys.all, 'list'] as const,
  list: (includeInactive: boolean) => [...documentTypeKeys.lists(), { includeInactive }] as const,
  statusRoutes: () => [...documentTypeKeys.all, 'statuses'] as const,
  statusRoute: (documentTypeId: string, includeInactive: boolean) =>
    [...documentTypeKeys.statusRoutes(), documentTypeId, { includeInactive }] as const,
};

// `includeInactive` типово `false`: форми пропонують лише активні типи. Перелік із неактивними
// потрібен фільтру списку документів (документи знятого типу мають лишатися знайденими) і
// таблиці налаштувань — обидва вмикають його явно, дзеркально `useOperationTypes`.
export function useDocumentTypes(includeInactive = false) {
  return useQuery(queryOptions({
    queryKey: documentTypeKeys.list(includeInactive),
    queryFn: (): Promise<readonly DocumentTypeDto[]> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.list(includeInactive),
        'Не вдалося завантажити типи документів',
      ),
    retry: false,
  }));
}

// Картка типу показує й ті кроки маршруту, чий статус деактивовано в довіднику: маршрут
// лишається чинним, поки його не перезаписано, і сховати з нього крок означало б показати
// користувачеві не той маршрут, який діє.
export function useDocumentTypeStatuses(documentTypeId: string | null, includeInactive = false) {
  return useQuery(queryOptions({
    queryKey: documentTypeKeys.statusRoute(documentTypeId ?? '', includeInactive),
    queryFn: (): Promise<readonly DocumentTypeStatusDto[]> =>
      invokeAccountingApi(
        () =>
          window.accountingApi.documentTypes.listStatuses({
            documentTypeId: documentTypeId ?? '',
            includeInactive,
          }),
        'Не вдалося завантажити статуси типу документа',
      ),
    enabled: documentTypeId !== null,
    retry: false,
  }));
}

export function useCreateDocumentType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentTypeCreateRequest): Promise<DocumentTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.create(request),
        'Не вдалося створити тип документа',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.lists() });
      void invalidateHome(queryClient);
    },
    retry: false,
  });
}

export function useRenameDocumentType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentTypeRenameRequest): Promise<DocumentTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.rename(request),
        'Не вдалося перейменувати тип документа',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.lists() });
      void invalidateHome(queryClient);
    },
    retry: false,
  });
}

export function useSetDocumentTypeCausesMovement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentTypeCausesMovementRequest): Promise<DocumentTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.setCausesMovement(request),
        'Не вдалося змінити можливість використання як підстави операції',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.lists() });
      void invalidateHome(queryClient);
    },
    retry: false,
  });
}

export function useSetDocumentTypeRequiredFields() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentTypeRequiredFieldsRequest): Promise<DocumentTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.setRequiredFields(request),
        'Не вдалося зберегти обовʼязкові реквізити',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.lists() });
    },
    retry: false,
  });
}

export function useSetDocumentTypeStatusRoute() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (
      request: DocumentTypeStatusRouteRequest,
    ): Promise<readonly DocumentTypeStatusDto[]> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.setStatusRoute(request),
        'Не вдалося зберегти маршрут статусів',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.statusRoutes() });
    },
    retry: false,
  });
}

export function useSetDocumentTypeStatusFinality() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentTypeStatusFinalityRequest): Promise<DocumentTypeStatusDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.setStatusFinality(request),
        'Не вдалося змінити завершальність статусу',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.statusRoutes() });
      void invalidateHome(queryClient);
    },
    retry: false,
  });
}

export function useDeactivateDocumentType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentTypeDeactivateRequest): Promise<DocumentTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.deactivate(request),
        'Не вдалося деактивувати тип документа',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentTypeKeys.lists() });
      void invalidateHome(queryClient);
    },
    retry: false,
  });
}
