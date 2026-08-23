import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Form, Space } from 'antd';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { InventorySummaryDto, PublicError } from '../../../shared/contracts';
import type { OperationPostRequest } from '../../../shared/schemas';
import {
  inventoryCreateDefaults,
  inventoryCreateSchema,
  todayIsoDate,
  type InventoryCreateFormInput,
  type InventoryCreateFormValues,
} from '../model/inventory-create-schema';
import { inventorySaveFailureField } from '../model/inventory-save-failure';
import { InventoryDetailsFields } from './InventoryDetailsFields';
import styles from './InventoryCreateForm.module.css';

type InventoryCreateFormProps = {
  readonly createdInventory: InventorySummaryDto | null;
  readonly cardFailure: PublicError | null;
  readonly postingFailure: PublicError | null;
  readonly isSaving: boolean;
  readonly saveCardOnly: (values: InventoryCreateFormValues) => Promise<void>;
  readonly saveWithInitialBalance: (
    values: InventoryCreateFormValues,
    state: OperationPostRequest['state'],
  ) => Promise<void>;
};

export function InventoryCreateForm({
  cardFailure, isSaving, saveCardOnly,
}: InventoryCreateFormProps) {
  // The default date is read once per mount: a form that quietly changed its own date at midnight
  // would be a second owner of the value the user is looking at.
  const [defaultValues] = useState(() => inventoryCreateDefaults(todayIsoDate()));
  const {
    control,
    formState: { errors },
    handleSubmit,
  } = useForm<InventoryCreateFormInput, undefined, InventoryCreateFormValues>({
    resolver: zodResolver(inventoryCreateSchema),
    defaultValues,
  });

  // Ant Design's Form supplies layout only. Three finishing actions (§8.2.1) mean each button
  // carries its own intent instead of one `onFinish` — the intent is the operation's state, a
  // domain value, not a boolean switch.
  return (
    <Form layout="vertical">
      <InventoryDetailsFields control={control} errors={errors} saveFailure={cardFailure} />
      {cardFailure && inventorySaveFailureField(cardFailure.code) === null ? (
        <Alert type="error" showIcon title={cardFailure.message} />
      ) : null}
      <Space className={styles.actions}>
        <Button
          type="primary"
          loading={isSaving}
          onClick={handleSubmit((values) => saveCardOnly(values))}
        >
          Зберегти картку
        </Button>
      </Space>
    </Form>
  );
}
