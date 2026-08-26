import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  OperationCardDto,
  OperationJournalRowDto,
  PageDto,
  PostedOperationDto,
} from '../../../shared/contracts';
import type { OperationJournalRequest, OperationPostRequest } from '../../../shared/schemas';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

// Ієрархічні ключі, щоб інвалідація била в рівень: усі списки незалежно від
// фільтрів, або одна картка.
const operationKeys = {
  all: ['operations'] as const,
  lists: () => [...operationKeys.all, 'list'] as const,
  list: (parameters: OperationJournalRequest) => [...operationKeys.lists(), parameters] as const,
  details: () => [...operationKeys.all, 'detail'] as const,
  detail: (operationId: string) => [...operationKeys.details(), operationId] as const,
};

export function useOperationJournalQuery(parameters: OperationJournalRequest) {
  return useQuery(queryOptions({
    queryKey: operationKeys.list(parameters),
    queryFn: (): Promise<PageDto<OperationJournalRowDto>> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.list(parameters),
        'Не вдалося завантажити журнал операцій',
      ),
    retry: false,
  }));
}

export function useOperationCardQuery(operationId: string) {
  return useQuery(queryOptions({
    queryKey: operationKeys.detail(operationId),
    queryFn: (): Promise<OperationCardDto | null> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.getCard(operationId),
        'Не вдалося завантажити картку операції',
      ),
    retry: false,
  }));
}

export async function invalidateOperations(
  queryClient: QueryClient,
  operationId?: string,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: operationKeys.lists() }),
    ...(operationId
      ? [queryClient.invalidateQueries({ queryKey: operationKeys.detail(operationId) })]
      : []),
  ]);
}

// Мутація проведення володіє інвалідацією журналу. Екран-споживач окремо
// інвалідує зачеплені картки через публічний API фічі-власника.
export function usePostOperationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: OperationPostRequest): Promise<PostedOperationDto> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.post(request),
        'Не вдалося зберегти операцію',
      ),
    onSuccess: async () => invalidateOperations(queryClient),
    retry: false,
  });
}

export function useDeleteDraftOperationMutation(operationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.deleteDraft(operationId),
        'Не вдалося видалити чернетку операції',
      ),
    onSuccess: async () => invalidateOperations(queryClient, operationId),
    retry: false,
  });
}

export function useDeletePostedOperationMutation(operationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.deletePosted(operationId),
        'Не вдалося видалити проведену операцію',
      ),
    // Залишки й пов'язані документи належать іншим фічам; їхню інвалідацію
    // викликає екран, який знає, які саме картки зачепило (Task 15).
    onSuccess: async () => invalidateOperations(queryClient, operationId),
    retry: false,
  });
}
