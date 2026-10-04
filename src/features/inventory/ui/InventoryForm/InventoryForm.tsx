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
  inventoryFormDefaults,
  inventoryFormSchema,
  type InventoryFormInput,
  type InventoryFormValues,
} from '../../model/inventory-form-schema';
import { FormActions, FormSection } from '../../../../renderer/lib/components';
import type { ServiceTermAction } from '../../model/inventory-form-request';
import { inventorySaveFailureField } from '../../model/inventory-save-failure';
import { ServiceTermFields } from '../ServiceTermFields';
import { InventoryDetailsFields } from '../InventoryDetailsFields';

type InventoryFormProps = {
  readonly inventory: InventoryCardDto;
  readonly saveInventoryDetails: (values: InventoryFormValues, termAction: ServiceTermAction) => Promise<void>;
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
  } = useForm<InventoryFormInput, undefined, InventoryFormValues>({
    resolver: zodResolver(inventoryFormSchema),
    defaultValues: inventoryFormDefaults(inventory),
  });
  const loadedInventoryUpdatedAt = useRef(inventory.updatedAt);
  const resetAfterSuccessfulSave = useRef(false);
  const inventoryNumber = useWatch({ control, name: 'inventoryNumber' });
  const unitPrice = useWatch({ control, name: 'unitPrice' });
  const hasPriceOrNumberChange =
    inventoryNumber !== inventory.inventoryNumber ||
    unitPrice !== inventoryFormDefaults(inventory).unitPrice;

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
      reset(inventoryFormDefaults(inventory));
      resetAfterSuccessfulSave.current = false;
      loadedInventoryUpdatedAt.current = inventory.updatedAt;
    }
  }, [inventory, isDirty, reset]);

  async function submitInventoryDetails(values: InventoryFormValues, termAction: ServiceTermAction): Promise<void> {
    resetAfterSuccessfulSave.current = true;
    try {
      await saveInventoryDetails(values, termAction);
    } catch (error) {
      resetAfterSuccessfulSave.current = false;
      const failure = publicErrorOf(error, 'Не вдалося зберегти зміни');
      const failedField = failure
        ? inventorySaveFailureField(failure.code, {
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
    void handleSubmit((values) => submitInventoryDetails(values, 'AS_ENTERED'))();
  }

  function resetServiceTerm(): void {
    void handleSubmit((values) => submitInventoryDetails(values, 'RESET'))();
  }

  return (
    <Form layout="vertical" onFinish={submitInventoryForm}>
      <InventoryDetailsFields control={control} errors={errors} />
      <FormSection
        title="Експлуатація"
        description="Строк рахується з журналу руху; вказати його вручну можна, поки залишок більший за нуль."
      >
        <ServiceTermFields
          control={control}
          errors={errors}
          disabledReason={inventory.totalQuantityMilli === 0 ? 'Майно не в експлуатації: залишок нульовий' : null}
        />
        {inventory.serviceTerm?.isManual ? (
          <Button htmlType="button" disabled={isSaving} onClick={resetServiceTerm}>
            Рахувати від початку періоду
          </Button>
        ) : null}
      </FormSection>
      <FormActions status={isDirty ? 'Є незбережені зміни' : 'Змін немає'}>
        <Button
          htmlType="button"
          disabled={!isDirty || isSaving}
          onClick={() => reset(inventoryFormDefaults(inventory))}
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
