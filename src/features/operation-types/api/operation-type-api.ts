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

// `includeInactive` defaults to `false`: the creation form (§8.2.1) offers active types only. A
// filter needs the deactivated ones too — a retired type's past operations must stay findable —
// so it opts in explicitly rather than this hook silently changing behaviour under existing callers.
export function useOperationTypes(includeInactive = false) {
  return useQuery(queryOptions({
    queryKey: operationTypeKeys.list(includeInactive),
    queryFn: (): Promise<readonly OperationTypeDto[]> =>
      invokeAccountingApi(
        () => window.accountingApi.operationTypes.list(includeInactive),
        'Не вдалося завантажити типи операцій',
      ),
    retry: false,
  }));
}
