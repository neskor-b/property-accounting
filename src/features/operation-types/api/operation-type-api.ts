import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  OperationTypeAllowedDocumentTypesRequest,
  OperationTypeCreateRequest,
  OperationTypeDto,
} from '../../../shared/operation-types/contract';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';
import { invalidateHome } from '../../home';

// Hierarchical so invalidation can target a level, now that the settings screen makes this
// configuration editable. Private to the feature — the hook is its API.
const operationTypeKeys = {
  all: ['operation-types'] as const,
  lists: () => [...operationTypeKeys.all, 'list'] as const,
  list: (includeInactive: boolean) => [...operationTypeKeys.lists(), { includeInactive }] as const,
};

// `includeInactive` defaults to `false`: the creation form (§8.2.1) offers active types only. A
// filter needs the deactivated ones too — a retired type's past operations must stay findable —
// so it opts in explicitly rather than this hook silently changing behaviour under existing callers.
export function useOperationTypes(includeInactive = false) {
  return useQuery(
    queryOptions({
      queryKey: operationTypeKeys.list(includeInactive),
      queryFn: (): Promise<readonly OperationTypeDto[]> =>
        invokeAccountingApi(
          () => window.accountingApi.operationTypes.list({ includeInactive }),
          'Не вдалося завантажити типи операцій',
        ),
    }),
  );
}

/** Refreshes every operation type cache after a type is deleted through the catalogs' channel. */
export function useInvalidateOperationTypes(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: operationTypeKeys.all });
}

export function useCreateOperationType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: OperationTypeCreateRequest): Promise<OperationTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.operationTypes.create(request),
        'Не вдалося створити тип операції',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: operationTypeKeys.lists() });
      void invalidateHome(queryClient);
    },
  });
}

export function useRenameOperationType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      operationTypeId,
      name,
    }: {
      operationTypeId: string;
      name: string;
    }): Promise<OperationTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.operationTypes.rename({ operationTypeId, name }),
        'Не вдалося перейменувати тип операції',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: operationTypeKeys.lists() });
      void invalidateHome(queryClient);
    },
  });
}

export function useSetBasisDocumentRequired() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      operationTypeId,
      required,
    }: {
      operationTypeId: string;
      required: boolean;
    }): Promise<OperationTypeDto> =>
      invokeAccountingApi(
        () =>
          window.accountingApi.operationTypes.setBasisDocumentRequired({
            operationTypeId,
            required,
          }),
        'Не вдалося змінити обовʼязковість документа-підстави',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: operationTypeKeys.lists() });
    },
  });
}

export function useSetAllowedDocumentTypes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: OperationTypeAllowedDocumentTypesRequest): Promise<OperationTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.operationTypes.setAllowedDocumentTypes(request),
        'Не вдалося зберегти перелік допустимих підстав',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: operationTypeKeys.lists() });
    },
  });
}

export function useDeactivateOperationType() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (operationTypeId: string): Promise<OperationTypeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.operationTypes.deactivate({ operationTypeId }),
        'Не вдалося деактивувати тип операції',
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: operationTypeKeys.lists() });
      void invalidateHome(queryClient);
    },
  });
}
