import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Form, Input, Select, Space, Typography } from 'antd';
import { useEffect, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import type { InventoryCardDto } from '../../../shared/contracts';
import { useReferenceOptions } from '../../references';
import { InventoryRendererError } from '../api/inventory-api';
import {
  inventoryFormDefaults,
  inventoryFormSchema,
  type InventoryFormInput,
  type InventoryFormValues,
} from '../model/inventory-form-schema';

type InventoryFormProps = {
  readonly inventory: InventoryCardDto;
  readonly saveInventoryDetails: (values: InventoryFormValues) => Promise<void>;
  readonly saveError: string | null;
  readonly isSaving: boolean;
};

export function InventoryForm({ inventory, saveInventoryDetails, saveError, isSaving }: InventoryFormProps) {
  const books = useReferenceOptions('ACCOUNTING_BOOK');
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
      if (!(error instanceof InventoryRendererError)) {
        return;
      }
    }
  }

  return (
    <Form layout="vertical" onFinish={handleSubmit(submitInventoryDetails)}>
      <Form.Item label="Інвентарний номер" htmlFor="inventory-number" validateStatus={errors.inventoryNumber ? 'error' : ''} help={errors.inventoryNumber?.message}>
        <Controller control={control} name="inventoryNumber" render={({ field }) => <Input id="inventory-number" {...field} />} />
      </Form.Item>
      <Form.Item label="Назва" htmlFor="inventory-name" validateStatus={errors.name ? 'error' : ''} help={errors.name?.message}>
        <Controller control={control} name="name" render={({ field }) => <Input id="inventory-name" {...field} />} />
      </Form.Item>
      <Form.Item label="Одиниця виміру" htmlFor="inventory-unit" validateStatus={errors.unit ? 'error' : ''} help={errors.unit?.message}>
        <Controller control={control} name="unit" render={({ field }) => <Input id="inventory-unit" {...field} />} />
      </Form.Item>
      <Form.Item label="Ціна за одиницю, грн" htmlFor="inventory-unit-price" validateStatus={errors.unitPrice ? 'error' : ''} help={errors.unitPrice?.message}>
        <Controller
          control={control}
          name="unitPrice"
          render={({ field }) => <Input id="inventory-unit-price" {...field} inputMode="decimal" className="inventory-price-input" />}
        />
      </Form.Item>
      <Form.Item label="Книга обліку" htmlFor="inventory-book-id">
        <Controller
          control={control}
          name="bookId"
          render={({ field }) => (
            <Select
              id="inventory-book-id"
              aria-label="Книга обліку"
              allowClear
              placeholder="Не вказано"
              loading={books.isLoading}
              disabled={books.isError}
              // Ant Design's Select shows its placeholder only for a `null`/`undefined` value; a bound
              // `''` renders as a real, empty-label selection instead. RHF/Zod still only ever see the
              // form's own `''` "nothing chosen" sentinel (`inventory-form-schema.ts`'s single transform
              // point stays untouched) — this is a presentational mapping local to the Select's own prop.
              value={field.value === '' ? null : field.value}
              onChange={(value) => field.onChange(value ?? '')}
              onBlur={field.onBlur}
              options={(books.data ?? []).map((book) => ({
                value: book.id,
                label: book.name,
                disabled: !book.isActive,
              }))}
            />
          )}
        />
        {books.isError ? (
          <Typography.Text type="danger">{books.error?.message}</Typography.Text>
        ) : null}
      </Form.Item>
      <Form.Item label="Аркуш" htmlFor="inventory-sheet">
        <Controller control={control} name="sheet" render={({ field }) => <Input id="inventory-sheet" {...field} />} />
      </Form.Item>
      {hasPriceOrNumberChange ? (
        <Alert
          type="warning"
          showIcon
          title="Зв’язки та кількість залишаються незмінними; нова ціна перераховує поточну вартість."
        />
      ) : null}
      {saveError ? <Alert className="inventory-form-error" type="error" showIcon title={saveError} /> : null}
      <Space className="inventory-form-actions">
        <Button htmlType="submit" type="primary" loading={isSaving}>Зберегти зміни</Button>
      </Space>
    </Form>
  );
}
