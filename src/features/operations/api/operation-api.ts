import { useMutation } from '@tanstack/react-query';
import type { PostedOperationDto } from '../../../shared/contracts';
import type { OperationPostRequest } from '../../../shared/schemas';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

// No invalidation here on purpose: this feature owns no query yet (roadmap item 7 adds the
// journal), and posting changes balances that belong to the inventory feature — whose own
// `invalidateInventory` its screen calls. A feature never invalidates a key it does not own.
export function usePostOperationMutation() {
  return useMutation({
    mutationFn: (request: OperationPostRequest): Promise<PostedOperationDto> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.post(request),
        'Не вдалося зберегти операцію',
      ),
    retry: false,
  });
}
