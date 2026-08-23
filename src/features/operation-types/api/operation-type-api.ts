import { queryOptions, useQuery } from '@tanstack/react-query';
import type { OperationTypeDto, PublicError, Result } from '../../../shared/contracts';

export class OperationTypesRendererError extends Error {
  public constructor(readonly publicError: PublicError) {
    super(publicError.message);
    this.name = 'OperationTypesRendererError';
  }
}

async function invokeOperationTypeApi<Value>(
  operation: () => Promise<Result<Value>>,
  failureMessage: string,
): Promise<Value> {
  try {
    const result = await operation();
    if (!result.ok) {
      throw new OperationTypesRendererError(result.error);
    }
    return result.value;
  } catch (error) {
    if (error instanceof OperationTypesRendererError) {
      throw error;
    }
    throw new OperationTypesRendererError({ code: 'INTERNAL_ERROR', message: failureMessage });
  }
}

// Hierarchical so invalidation can target a level once the settings screen (roadmap item 9) makes
// this configuration editable. Private to the feature — the hook is its API.
const operationTypeKeys = {
  all: ['operation-types'] as const,
  lists: () => [...operationTypeKeys.all, 'list'] as const,
  list: (includeInactive: boolean) => [...operationTypeKeys.lists(), { includeInactive }] as const,
};

export function useOperationTypes() {
  return useQuery(queryOptions({
    queryKey: operationTypeKeys.list(false),
    queryFn: (): Promise<readonly OperationTypeDto[]> =>
      invokeOperationTypeApi(
        () => window.accountingApi.operationTypes.list(false),
        'Не вдалося завантажити типи операцій',
      ),
    retry: false,
  }));
}
