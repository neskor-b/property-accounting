import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { OperationCardDto, PostedOperationDto } from '../../../shared/contracts';
import type { OperationPostRequest } from '../../../shared/schemas';
import { invalidateDocument } from '../../documents';
import { invalidateInventory } from '../../inventory';
import { usePostOperationMutation, useUpdateOperationMutation } from '../api/operation-api';

/**
 * Both mutations already invalidate the operations journal and this operation's own detail
 * query (`operation-api.ts`); this hook only owns invalidation of the *other* features'
 * cards the save affected — inventory and the basis document — the same shape of union
 * `OperationCardPage`'s delete flow already uses.
 *
 * On edit, `previous` and `result` can each name a different set of inventory lines and a
 * different (or absent) document — decision 48 lets editing change the whole operation,
 * basis document included. A card or document dropped from the operation still had its
 * history change, so both sides of the union are invalidated, not just the new one.
 */
async function invalidateAffectedCards(
  queryClient: QueryClient,
  result: PostedOperationDto,
  previous: OperationCardDto | null,
): Promise<void> {
  const inventoryIds = new Set([
    ...result.lines.map((line) => line.inventoryItemId),
    ...(previous ? previous.lines.map((line) => line.inventoryItemId) : []),
  ]);
  const documentIds = new Set(
    [result.documentId, previous?.documentId ?? null].filter((id): id is string => id !== null),
  );
  await Promise.all([
    ...[...inventoryIds].map((inventoryId) => invalidateInventory(queryClient, inventoryId)),
    ...[...documentIds].map((documentId) => invalidateDocument(queryClient, documentId)),
  ]);
}

/**
 * `operationId === null` is create; a string is edit. Both mutations reject with the shared
 * `RendererError`, and only one of the two is ever active per hook instance, so `failure` and
 * `isSaving` read whichever mode this instance is in — no combining logic needed.
 *
 * `inventoryIdAfterPosting` — майстер, відкритий дією над часткою з картки майна, після
 * проведення повертає на цю картку (спека часток §5.1); чернетка відкриває свою картку операції.
 */
export function useOperationEditor({
  operationId,
  inventoryIdAfterPosting = null,
}: {
  readonly operationId: string | null;
  readonly inventoryIdAfterPosting?: string | null;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const postOperation = usePostOperationMutation();
  // Hooks run unconditionally regardless of mode (as `useInventoryCreation` calls both of its
  // mutations regardless of which path the user takes); the id only matters once `mutateAsync`
  // actually runs, and in create mode it never does.
  const updateOperation = useUpdateOperationMutation(operationId ?? '');
  const mutation = operationId === null ? postOperation : updateOperation;

  function openSavedResult(result: PostedOperationDto): void {
    if (result.state === 'POSTED' && inventoryIdAfterPosting !== null) {
      void navigate({ to: '/inventory/$inventoryId', params: { inventoryId: inventoryIdAfterPosting } });
      return;
    }
    void navigate({ to: '/operations/$operationId', params: { operationId: operationId ?? result.id } });
  }

  async function save(
    request: OperationPostRequest,
    previous: OperationCardDto | null,
  ): Promise<PostedOperationDto> {
    const result = await mutation.mutateAsync(request);
    await invalidateAffectedCards(queryClient, result, previous);
    openSavedResult(result);
    return result;
  }

  // Each entry point, not the caller, owns which state its save produces — `state` is
  // overwritten rather than trusted from `values`, so the form only ever has to build one
  // request per submit and name which button was pressed.
  async function saveDraft(
    values: OperationPostRequest,
    previous: OperationCardDto | null = null,
  ): Promise<void> {
    await save({ ...values, state: 'DRAFT' }, previous);
  }

  /** Повертає проведену операцію: екран після переміщення пропонує ввести отримане. */
  async function saveAndPost(
    values: OperationPostRequest,
    previous: OperationCardDto | null = null,
  ): Promise<PostedOperationDto> {
    return save({ ...values, state: 'POSTED' }, previous);
  }

  return {
    isSaving: mutation.isPending,
    saveDraft,
    saveAndPost,
  };
}
