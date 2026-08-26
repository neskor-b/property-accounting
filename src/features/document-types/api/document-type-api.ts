import { queryOptions, useQuery } from '@tanstack/react-query';
import type { DocumentTypeDto, DocumentTypeStatusDto } from '../../../shared/contracts';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

// Hierarchical so invalidation can target a level once this configuration becomes editable:
// every list, or the status route of one type. Private to the feature — the hooks are its API.
const documentTypeKeys = {
  all: ['document-types'] as const,
  lists: () => [...documentTypeKeys.all, 'list'] as const,
  list: (includeInactive: boolean) => [...documentTypeKeys.lists(), { includeInactive }] as const,
  statusRoutes: () => [...documentTypeKeys.all, 'statuses'] as const,
  statusRoute: (documentTypeId: string) => [...documentTypeKeys.statusRoutes(), documentTypeId] as const,
};

export function useDocumentTypes() {
  return useQuery(queryOptions({
    queryKey: documentTypeKeys.list(false),
    queryFn: (): Promise<readonly DocumentTypeDto[]> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.list(false),
        'Не вдалося завантажити типи документів',
      ),
    retry: false,
  }));
}

export function useDocumentTypeStatuses(documentTypeId: string | null) {
  return useQuery(queryOptions({
    queryKey: documentTypeKeys.statusRoute(documentTypeId ?? ''),
    queryFn: (): Promise<readonly DocumentTypeStatusDto[]> =>
      invokeAccountingApi(
        () => window.accountingApi.documentTypes.listStatuses({ documentTypeId: documentTypeId ?? '' }),
        'Не вдалося завантажити статуси типу документа',
      ),
    enabled: documentTypeId !== null,
    retry: false,
  }));
}
