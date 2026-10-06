import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { App as AntdApp } from 'antd';
import type { InventorySummaryDto } from '../../../shared/contracts';
import type { OperationPostRequest } from '../../../shared/schemas';
import { usePostOperationMutation } from '../../operations';
import {
  invalidateInventory,
  useInventoryCreateMutation,
} from '../api/inventory-api';
import { initialBalanceRequest } from './inventory-create-request';
import type { InventoryCreateFormValues } from './inventory-create-schema';
import { inventoryCreateRequestFrom } from './inventory-form-request';

/**
 * A refused save during inventory creation. `step` names the refused business
 * operation — creating the card or posting its initial balance — and `failure`
 * is the original rejection, whose public code the form maps to a field.
 * A card is never created twice: once `CARD` has succeeded, a retry skips it
 * and repeats only the posting, so after a `POSTING` failure the card exists
 * with a zero balance until the retry completes it.
 */
export class InventoryCreationError extends Error {
  constructor(
    readonly step: 'CARD' | 'POSTING',
    readonly failure: unknown,
  ) {
    super(`Inventory creation refused at step ${step}`);
    this.name = 'InventoryCreationError';
  }
}

/**
 * Creates an inventory card, optionally with its initial balance, and opens the
 * card on success. The card and the posting are two business operations in two
 * transactions (decision 23). `createdInventory` is the card this form already
 * created, read from the create mutation itself, or `null` before that. Both
 * save commands reject only with `InventoryCreationError`; «Картку створено» is
 * toasted once, at the moment the card is actually created.
 */
export function useInventoryCreation(): {
  readonly createdInventory: InventorySummaryDto | null;
  readonly isSaving: boolean;
  saveCardOnly(values: InventoryCreateFormValues): Promise<void>;
  saveWithInitialBalance(
    values: InventoryCreateFormValues,
    state: OperationPostRequest['state'],
  ): Promise<void>;
} {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notification } = AntdApp.useApp();
  const createInventory = useInventoryCreateMutation();
  const postOperation = usePostOperationMutation();
  const createdInventory: InventorySummaryDto | null = createInventory.data ?? null;

  async function ensureCard(values: InventoryCreateFormValues): Promise<InventorySummaryDto> {
    if (createdInventory) return createdInventory;
    let card: InventorySummaryDto;
    try {
      card = await createInventory.mutateAsync(inventoryCreateRequestFrom(values));
    } catch (failure) {
      throw new InventoryCreationError('CARD', failure);
    }
    notification.success({
      key: 'inventory-card-created',
      message: 'Картку створено',
      description: `${card.inventoryNumber} · ${card.name}`,
    });
    return card;
  }

  function openCard(inventoryId: string): void {
    navigate({ to: '/inventory/$inventoryId', params: { inventoryId } });
  }

  async function saveCardOnly(values: InventoryCreateFormValues): Promise<void> {
    const card = await ensureCard(values);
    openCard(card.id);
  }

  async function saveWithInitialBalance(
    values: InventoryCreateFormValues,
    state: OperationPostRequest['state'],
  ): Promise<void> {
    const card = await ensureCard(values);
    try {
      await postOperation.mutateAsync(initialBalanceRequest(values, card.id, state));
    } catch (failure) {
      throw new InventoryCreationError('POSTING', failure);
    }
    await invalidateInventory(queryClient, card.id);
    openCard(card.id);
  }

  return {
    createdInventory,
    isSaving: createInventory.isPending || postOperation.isPending,
    saveCardOnly,
    saveWithInitialBalance,
  };
}
