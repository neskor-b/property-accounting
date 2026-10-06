import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Button, Form } from 'antd';
import { useEffect, useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type { InventoryCardDto } from '../../../../shared/contracts';
import {
  failureNotification,
  publicErrorOf,
} from '../../../../renderer/lib/invoke-accounting-api';
import {
  inventoryDetailsFormDefaults,
  inventoryDetailsFormSchema,
  type InventoryDetailsFormInput,
  type InventoryDetailsFormValues,
} from '../../model/inventory-form-schema';
import { FormActions } from '../../../../renderer/lib/components';
import { inventoryDetailsFailureField } from '../../model/inventory-save-failure';
import { InventoryDetailsFields } from '../InventoryDetailsFields';

type InventoryFormProps = {
  readonly inventory: InventoryCardDto;
  readonly saveInventoryDetails: (values: InventoryDetailsFormValues) => Promise<void>;
  readonly isSaving: boolean;
};

export function InventoryForm({ inventory, saveInventoryDetails, isSaving }: InventoryFormProps) {
  const { notification } = AntdApp.useApp();
  const {
    control,
    formState: { errors, isDirty },
    handleSubmit,
    reset,
    setError,
  } = useForm<InventoryDetailsFormInput, undefined, InventoryDetailsFormValues>({
    resolver: zodResolver(inventoryDetailsFormSchema),
    defaultValues: inventoryDetailsFormDefaults(inventory),
  });
  const loadedInventoryUpdatedAt = useRef(inventory.updatedAt);
  const resetAfterSuccessfulSave = useRef(false);
  const inventoryNumber = useWatch({ control, name: 'inventoryNumber' });
  const unitPrice = useWatch({ control, name: 'unitPrice' });
  const hasPriceOrNumberChange =
    inventoryNumber !== inventory.inventoryNumber ||
    unitPrice !== inventoryDetailsFormDefaults(inventory).unitPrice;

  useEffect(() => {
    if (hasPriceOrNumberChange) {
      notification.warning({
        key: 'inventory-price-number-change',
        message: 'Історичні зв’язки та кількість не зміняться',
        description:
          'Зміна номера оновить реквізит картки; зміна ціни перераховує її поточну вартість.',
      });
    }
  }, [hasPriceOrNumberChange, notification]);

  // A sanctioned §8 effect: the saved inventory is an authoritative value that arrives later, and
  // the form must follow it. `updatedAt` is the marker that a genuinely newer version arrived; a
  // dirty form is left alone unless the user's own save is what produced that version, so a
  // background refetch never discards an unsaved draft. Deriving this in render is not possible —
  // `reset` is an imperative call into an external state store, not a rendered value.
  useEffect(() => {
    const receivedAuthoritativeInventory = loadedInventoryUpdatedAt.current !== inventory.updatedAt;
    if (receivedAuthoritativeInventory && (resetAfterSuccessfulSave.current || !isDirty)) {
      reset(inventoryDetailsFormDefaults(inventory));
      resetAfterSuccessfulSave.current = false;
      loadedInventoryUpdatedAt.current = inventory.updatedAt;
    }
  }, [inventory, isDirty, reset]);

  async function submitInventoryDetails(values: InventoryDetailsFormValues): Promise<void> {
    resetAfterSuccessfulSave.current = true;
    try {
      await saveInventoryDetails(values);
    } catch (error) {
      resetAfterSuccessfulSave.current = false;
      const failure = publicErrorOf(error, 'Не вдалося зберегти зміни');
      const failedField = failure
        ? inventoryDetailsFailureField(failure.code, {
            bookId: values.bookId !== null && values.bookId !== inventory.bookId,
            categoryId: values.categoryId !== null && values.categoryId !== inventory.categoryId,
          })
        : null;
      if (failure && failedField) {
        setError(failedField, { type: 'server', message: failure.message }, { shouldFocus: true });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося зберегти зміни'));
    }
  }

  function submitInventoryForm(): void {
    void handleSubmit(submitInventoryDetails)();
  }

  return (
    <Form layout="vertical" onFinish={submitInventoryForm}>
      <InventoryDetailsFields control={control} errors={errors} />
      <FormActions status={isDirty ? 'Є незбережені зміни' : 'Змін немає'}>
        <Button
          htmlType="button"
          disabled={!isDirty || isSaving}
          onClick={() => reset(inventoryDetailsFormDefaults(inventory))}
        >
          Скасувати зміни
        </Button>
        <Button htmlType="submit" type="primary" loading={isSaving}>
          Зберегти зміни
        </Button>
      </FormActions>
    </Form>
  );
}
