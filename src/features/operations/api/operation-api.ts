import { useMutation } from '@tanstack/react-query';
import type { PostedOperationDto, PublicError, Result } from '../../../shared/contracts';
import type { OperationPostRequest } from '../../../shared/schemas';

export class OperationsRendererError extends Error {
  public constructor(readonly publicError: PublicError) {
    super(publicError.message);
    this.name = 'OperationsRendererError';
  }
}

async function invokeOperationApi<Value>(
  operation: () => Promise<Result<Value>>,
  failureMessage: string,
): Promise<Value> {
  try {
    const result = await operation();
    if (!result.ok) {
      throw new OperationsRendererError(result.error);
    }
    return result.value;
  } catch (error) {
    if (error instanceof OperationsRendererError) {
      throw error;
    }
    throw new OperationsRendererError({ code: 'INTERNAL_ERROR', message: failureMessage });
  }
}

// No invalidation here on purpose: this feature owns no query yet (roadmap item 7 adds the
// journal), and posting changes balances that belong to the inventory feature — whose own
// `invalidateInventory` its screen calls. A feature never invalidates a key it does not own.
export function usePostOperationMutation() {
  return useMutation({
    mutationFn: (request: OperationPostRequest): Promise<PostedOperationDto> =>
      invokeOperationApi(
        () => window.accountingApi.operations.post(request),
        'Не вдалося зберегти операцію',
      ),
    retry: false,
  });
}
