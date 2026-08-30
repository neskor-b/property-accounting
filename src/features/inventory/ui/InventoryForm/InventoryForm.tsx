import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Form, Space } from 'antd';
import { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import type { InventoryCardDto, PublicError } from '../../../../shared/contracts';
import { RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import {
  inventoryFormDefaults,
  inventoryFormSchema,
  type InventoryFormInput,
  type InventoryFormValues,
} from '../../model/inventory-form-schema';
import { inventorySaveFailureField } from '../../model/inventory-save-failure';
import { InventoryDetailsFields } from '../InventoryDetailsFields';
import styles from '../InventoryForm.module.css';

type InventoryFormProps = {
  readonly inventory: InventoryCardDto;
  readonly saveInventoryDetails: (values: InventoryFormValues) => Promise<void>;
  readonly saveFailure: PublicError | null;
  readonly isSaving: boolean;
};

export function InventoryForm({ inventory, saveInventoryDetails, saveFailure, isSaving }: InventoryFormProps) {
  const failedField = saveFailure ? inventorySaveFailureField(saveFailure.code) : null;
  const {
    control,
    formState: { errors, isDirty },
    handleSubmit,
    reset,
    watch,
  } = useForm<InventoryFormInput, undefined, InventoryFormValues>({
    resolver: zodResolver(inventoryFormSchema),
    defaultValues: inventoryFormDefaults(inventory),
  });
  const loadedInventoryUpdatedAt = useRef(inventory.updatedAt);
  const resetAfterSuccessfulSave = useRef(false);
  // React Hook Form's watch() is the sanctioned API for a derived UI value here
  // (docs/rules/renderer.md §5); this project does not run the React Compiler,
  // so the memoization-compatibility warning does not apply.
  // eslint-disable-next-line react-hooks/incompatible-library
  const inventoryNumber = watch('inventoryNumber');
  const unitPrice = watch('unitPrice');
  const hasPriceOrNumberChange = inventoryNumber !== inventory.inventoryNumber
    || unitPrice !== inventoryFormDefaults(inventory).unitPrice;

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

  async function submitInventoryDetails(values: InventoryFormValues): Promise<void> {
    resetAfterSuccessfulSave.current = true;
    try {
      await saveInventoryDetails(values);
    } catch (error) {
      resetAfterSuccessfulSave.current = false;
      if (!(error instanceof RendererError)) {
        return;
      }
    }
  }

  return (
    <Form layout="vertical" onFinish={handleSubmit(submitInventoryDetails)}>
      <InventoryDetailsFields control={control} errors={errors} saveFailure={saveFailure} />
      {hasPriceOrNumberChange ? (
        <Alert
          type="warning"
          showIcon
          title="Зв’язки та кількість залишаються незмінними; нова ціна перераховує поточну вартість."
        />
      ) : null}
      {saveFailure && failedField === null ? (
        <Alert className={styles.error} type="error" showIcon title={saveFailure.message} />
      ) : null}
      <Space className={styles.actions}>
        <Button htmlType="submit" type="primary" loading={isSaving}>Зберегти зміни</Button>
      </Space>
    </Form>
  );
}
