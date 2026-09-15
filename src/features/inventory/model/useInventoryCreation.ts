import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { InventorySummaryDto } from '../../../shared/contracts';
import type { OperationPostRequest } from '../../../shared/schemas';
import { usePostOperationMutation } from '../../operations';
import {
  invalidateInventory,
  useInventoryCreateMutation,
} from '../api/inventory-api';
import { initialBalanceRequest } from './inventory-create-request';
import type { InventoryCreateFormValues } from './inventory-create-schema';
import { inventoryFormValuesToRequest } from './inventory-form-request';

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
    cardError: createInventory.error,
    postingError: postOperation.error,
    isSaving: createInventory.isPending || postOperation.isPending,
    saveCardOnly,
    saveWithInitialBalance,
  };
}
