import { useNavigate } from '@tanstack/react-router';
import type { OperationCardDto, PostedOperationDto } from '../../../shared/contracts';
import type { OperationPostRequest } from '../../../shared/schemas';
import { usePostOperationMutation, useUpdateOperationMutation } from '../api/operation-api';

/**
 * `operationId === null` is create; a string is edit. Both mutations reject with the shared
 * `RendererError`, which `saveDraft` and `saveAndPost` pass on to the caller. Only one of the two
 * mutations is ever active per hook instance, so `isSaving` reads whichever mode this instance is
 * in — no combining logic needed.
 *
 * `inventoryIdAfterPosting`: a wizard opened by an action on a share from a property card returns to that card
 * after posting (share spec §5.1); a draft opens its own operation card.
 */
export function useOperationEditor({
  operationId,
  inventoryIdAfterPosting = null,
}: {
  readonly operationId: string | null;
  readonly inventoryIdAfterPosting?: string | null;
}) {
  const navigate = useNavigate();
  const postOperation = usePostOperationMutation();
  // Hooks run unconditionally regardless of mode (as `useInventoryCreation` calls both of its
  // mutations regardless of which path the user takes); the id only matters once `mutateAsync`
  // actually runs, and in create mode it never does.
  const updateOperation = useUpdateOperationMutation(operationId ?? '');
  const mutation = operationId === null ? postOperation : updateOperation;

  function openSavedResult(result: PostedOperationDto): void {
    if (result.state === 'POSTED' && inventoryIdAfterPosting !== null) {
      void navigate({
        to: '/inventory/$inventoryId',
        params: { inventoryId: inventoryIdAfterPosting },
      });
      return;
    }
    void navigate({
      to: '/operations/$operationId',
      params: { operationId: operationId ?? result.id },
    });
  }

  function persist(
    request: OperationPostRequest,
    previous: OperationCardDto | null,
  ): Promise<PostedOperationDto> {
    if (operationId === null) return postOperation.mutateAsync(request);
    // The edit screen always passes the card it loaded; without it the cards the save
    // dropped could not be refreshed.
    if (previous === null) throw new Error('Editing an operation requires its previous card');
    return updateOperation.mutateAsync({ request, previous });
  }

  async function save(
    request: OperationPostRequest,
    previous: OperationCardDto | null,
  ): Promise<PostedOperationDto> {
    // `mutateAsync` resolves after the mutation's `onSuccess`, so every affected card is
    // already invalidated when the saved result opens.
    const result = await persist(request, previous);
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

  /** Returns the posted operation: the screen after a movement offers to commission what was received. */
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
