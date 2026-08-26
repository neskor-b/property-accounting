import { queryOptions, useQuery } from '@tanstack/react-query';
import type { OperationTypeDto } from '../../../shared/contracts';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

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
      invokeAccountingApi(
        () => window.accountingApi.operationTypes.list(false),
        'Не вдалося завантажити типи операцій',
      ),
    retry: false,
  }));
}
