import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { InventorySummaryDto, PublicError } from '../../../shared/contracts';
import type { OperationPostRequest } from '../../../shared/schemas';
import { OperationsRendererError, usePostOperationMutation } from '../../operations';
import {
  invalidateInventory,
  useInventoryCreateMutation,
} from '../api/inventory-api';
import { RendererError } from '../../../renderer/lib/invoke-accounting-api';
import { initialBalanceRequest } from './inventory-create-request';
import type { InventoryCreateFormValues } from './inventory-create-schema';
import { inventoryFormValuesToRequest } from './inventory-form-request';

// The card mutation (this feature's own `useInventoryCreateMutation`) already rejects with the
// shared `RendererError`, but the posting mutation still comes from `../../operations`, which
// Task 8 has not yet migrated onto the same class — its own `OperationsRendererError` is a
// distinct type. This narrows on both until that migration lands and unifies them.
function publicErrorOf(error: Error | null, failureMessage: string): PublicError | null {
  if (!error) {
    return null;
  }
  return error instanceof RendererError || error instanceof OperationsRendererError
    ? error.publicError
    : { code: 'INTERNAL_ERROR', message: failureMessage };
}

/**
 * Decision 23: the card and the posting are two business operations in two transactions. The
 * "card already exists" phase is read from the create mutation's own data instead of mirrored
 * into state — which is why retrying a refused posting cannot create the card twice.
 */
export function useInventoryCreation() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const createInventory = useInventoryCreateMutation();
  const postOperation = usePostOperationMutation();
  const createdInventory: InventorySummaryDto | null = createInventory.data ?? null;

  async function ensureCard(values: InventoryCreateFormValues): Promise<InventorySummaryDto> {
    return createdInventory ?? createInventory.mutateAsync(inventoryFormValuesToRequest(values));
  }

  function openCard(inventoryId: string): void {
    navigate({ to: '/inventory/$inventoryId', params: { inventoryId } });
  }

  async function saveCardOnly(values: InventoryCreateFormValues): Promise<void> {
    try {
      const card = await ensureCard(values);
      openCard(card.id);
    } catch {
      // The refusal already lives in the mutation state, and the form reads it from there (§9).
      return;
    }
  }

  async function saveWithInitialBalance(
    values: InventoryCreateFormValues,
    state: OperationPostRequest['state'],
  ): Promise<void> {
    try {
      const card = await ensureCard(values);
      await postOperation.mutateAsync(initialBalanceRequest(values, card.id, state));
      await invalidateInventory(queryClient, card.id);
      openCard(card.id);
    } catch {
      // Either step can be refused; a card that was already created stays (decision 23).
      return;
    }
  }

  return {
    createdInventory,
    cardFailure: publicErrorOf(createInventory.error, 'Не вдалося створити картку майна'),
    postingFailure: publicErrorOf(postOperation.error, 'Не вдалося зберегти операцію'),
    isSaving: createInventory.isPending || postOperation.isPending,
    saveCardOnly,
    saveWithInitialBalance,
  };
}
