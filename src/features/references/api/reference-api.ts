import { queryOptions, useQuery } from '@tanstack/react-query';
import type { PublicError, ReferenceDto, Result } from '../../../shared/contracts';
import type { ReferenceKind } from '../../../shared/schemas';

export class ReferencesRendererError extends Error {
  public constructor(readonly publicError: PublicError) {
    super(publicError.message);
    this.name = 'ReferencesRendererError';
  }
}

async function invokeReferenceApi<Value>(
  operation: () => Promise<Result<Value>>,
  failureMessage: string,
): Promise<Value> {
  try {
    const result = await operation();
    if (!result.ok) {
      throw new ReferencesRendererError(result.error);
    }
    return result.value;
  } catch (error) {
    if (error instanceof ReferencesRendererError) {
      throw error;
    }
    throw new ReferencesRendererError({ code: 'INTERNAL_ERROR', message: failureMessage });
  }
}

// Kind is part of the key: LOCATION, RESPONSIBLE_PERSON, STATUS, ACCOUNTING_BOOK and
// DOCUMENT_REGISTER are five distinct catalogs and must never share a cache entry.
// Private to the feature — the hook is its API.
const referenceKeys = {
  all: ['references'] as const,
  lists: () => [...referenceKeys.all, 'list'] as const,
  list: (kind: ReferenceKind) => [...referenceKeys.lists(), kind] as const,
};

export function useReferenceOptions(kind: ReferenceKind) {
  return useQuery(queryOptions({
    queryKey: referenceKeys.list(kind),
    queryFn: (): Promise<readonly ReferenceDto[]> =>
      invokeReferenceApi(
        () => window.accountingApi.references.list({ kind, includeInactive: true }),
        'Не вдалося завантажити довідник',
      ),
    retry: false,
  }));
}
