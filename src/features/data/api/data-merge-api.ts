import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { MergeApplyRequest, MergePickOutcomeDto } from '../../../shared/data-merge/contract';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

/**
 * Opens the native dialog for the copy files and analyses them. The analysis reads the copies and
 * the working database and writes nothing, so it does not count as a change awaiting a backup.
 */
export function useMergePickMutation() {
  return useMutation({
    mutationFn: (): Promise<MergePickOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.dataMerge.pickSources(),
        'Не вдалося проаналізувати копії',
      ),
    meta: { changesData: false },
  });
}

/**
 * Applies the merge. It may touch every reference book and every record, so on success all cached
 * queries are invalidated: a recorded exception to targeted invalidation (see the backup-merge
 * plan), revisited if the merge ever reports the aggregates it changed.
 */
export function useMergeApplyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: MergeApplyRequest) =>
      invokeAccountingApi(
        () => window.accountingApi.dataMerge.apply(request),
        'Не вдалося обʼєднати копії',
      ),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}
