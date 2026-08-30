import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { OperationCardDto, PostedOperationDto } from '../../../shared/contracts';
import type { OperationPostRequest } from '../../../shared/schemas';
import { publicErrorOf } from '../../../renderer/lib/invoke-accounting-api';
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
 */
export function useOperationEditor({ operationId }: { operationId: string | null }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const postOperation = usePostOperationMutation();
  // Hooks run unconditionally regardless of mode (as `useInventoryCreation` calls both of its
  // mutations regardless of which path the user takes); the id only matters once `mutateAsync`
  // actually runs, and in create mode it never does.
  const updateOperation = useUpdateOperationMutation(operationId ?? '');
  const mutation = operationId === null ? postOperation : updateOperation;

  function openCard(savedOperationId: string): void {
    navigate({ to: '/operations/$operationId', params: { operationId: savedOperationId } });
  }

  async function save(request: OperationPostRequest, previous: OperationCardDto | null): Promise<void> {
    try {
      const result = await mutation.mutateAsync(request);
      await invalidateAffectedCards(queryClient, result, previous);
      openCard(operationId ?? result.id);
    } catch {
      // The refusal already lives in the mutation state, and the form reads it from there (§9).
      return;
    }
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

  async function saveAndPost(
    values: OperationPostRequest,
    previous: OperationCardDto | null = null,
  ): Promise<void> {
    await save({ ...values, state: 'POSTED' }, previous);
  }

  return {
    failure: publicErrorOf(mutation.error, 'Не вдалося зберегти операцію'),
    isSaving: mutation.isPending,
    saveDraft,
    saveAndPost,
  };
}
