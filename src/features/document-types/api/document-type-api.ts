import { queryOptions, useQuery } from '@tanstack/react-query';
import type {
  DocumentTypeDto,
  DocumentTypeStatusDto,
  PublicError,
  Result,
} from '../../../shared/contracts';

export class DocumentTypesRendererError extends Error {
  public constructor(readonly publicError: PublicError) {
    super(publicError.message);
    this.name = 'DocumentTypesRendererError';
  }
}

async function invokeDocumentTypeApi<Value>(
  operation: () => Promise<Result<Value>>,
  failureMessage: string,
): Promise<Value> {
  try {
    const result = await operation();
    if (!result.ok) {
      throw new DocumentTypesRendererError(result.error);
    }
    return result.value;
  } catch (error) {
    if (error instanceof DocumentTypesRendererError) {
      throw error;
    }
    throw new DocumentTypesRendererError({ code: 'INTERNAL_ERROR', message: failureMessage });
  }
}

function documentTypeListQueryKey(includeInactive: boolean) {
  return ['document-types', 'list', { includeInactive }] as const;
}

function documentTypeStatusesQueryKey(documentTypeId: string) {
  return ['document-types', 'statuses', documentTypeId] as const;
}

export function useDocumentTypes() {
  return useQuery(queryOptions({
    queryKey: documentTypeListQueryKey(false),
    queryFn: (): Promise<readonly DocumentTypeDto[]> =>
      invokeDocumentTypeApi(
        () => window.accountingApi.documentTypes.list(false),
        'Не вдалося завантажити типи документів',
      ),
    retry: false,
  }));
}

export function useDocumentTypeStatuses(documentTypeId: string | null) {
  return useQuery(queryOptions({
    queryKey: documentTypeStatusesQueryKey(documentTypeId ?? ''),
    queryFn: (): Promise<readonly DocumentTypeStatusDto[]> =>
      invokeDocumentTypeApi(
        () => window.accountingApi.documentTypes.listStatuses({ documentTypeId: documentTypeId ?? '' }),
        'Не вдалося завантажити статуси типу документа',
      ),
    enabled: documentTypeId !== null,
    retry: false,
  }));
}
