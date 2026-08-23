import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Form, Radio, Space } from 'antd';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { InventorySummaryDto, PublicError } from '../../../shared/contracts';
import type { OperationPostRequest } from '../../../shared/schemas';
import { useOperationTypes } from '../../operation-types';
import { canPostInitialBalance, incomingOperationTypes } from '../model/initial-balance-policy';
import {
  inventoryCreateDefaults,
  inventoryCreateSchema,
  todayIsoDate,
  type InventoryCreateFormInput,
  type InventoryCreateFormValues,
} from '../model/inventory-create-schema';
import { inventorySaveFailureField } from '../model/inventory-save-failure';
import { operationSaveFailureField } from '../model/operation-save-failure';
import { InitialBalanceFields } from './InitialBalanceFields';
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
  cardFailure, postingFailure, isSaving, saveCardOnly, saveWithInitialBalance,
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

  const entry = useWatch({ control, name: 'entry' });
  const operationTypeId = useWatch({ control, name: 'operationTypeId' });
  const documentId = useWatch({ control, name: 'documentId' });
  // The same cached query the fields below use: configuration comes from a hook, never from a
  // prop that forwards what a hook already provides (docs/rules/renderer.md §2).
  const operationTypes = useOperationTypes();
  const selectedOperationType =
    incomingOperationTypes(operationTypes.data ?? []).find((type) => type.id === operationTypeId) ?? null;
  const canPost = canPostInitialBalance({ operationType: selectedOperationType, documentId });

  // Ant Design's Form supplies layout only. Three finishing actions (§8.2.1) mean each button
  // carries its own intent instead of one `onFinish` — the intent is the operation's state, a
  // domain value, not a boolean switch.
  return (
    <Form layout="vertical">
      <InventoryDetailsFields control={control} errors={errors} saveFailure={cardFailure} />
      {cardFailure && inventorySaveFailureField(cardFailure.code) === null ? (
        <Alert type="error" showIcon title={cardFailure.message} />
      ) : null}
      <Form.Item label="Як майно потрапляє в облік">
        <Controller
          control={control}
          name="entry"
          render={({ field }) => (
            <Radio.Group
              {...field}
              options={[
                { value: 'CARD_ONLY', label: 'Поки лише картка' },
                { value: 'WITH_BALANCE', label: 'З початковим залишком' },
              ]}
            />
          )}
        />
      </Form.Item>
      {entry === 'WITH_BALANCE' ? (
        <InitialBalanceFields control={control} errors={errors} postingFailure={postingFailure} />
      ) : null}
      {postingFailure && operationSaveFailureField(postingFailure.code) === null ? (
        <Alert type="error" showIcon title={postingFailure.message} />
      ) : null}
      <Space className={styles.actions}>
        {entry === 'CARD_ONLY' ? (
          <Button type="primary" loading={isSaving} onClick={handleSubmit((values) => saveCardOnly(values))}>
            Зберегти картку
          </Button>
        ) : (
          <Button
            type="primary"
            disabled={!canPost}
            loading={isSaving}
            onClick={handleSubmit((values) => saveWithInitialBalance(values, 'POSTED'))}
          >
            Зберегти й провести
          </Button>
        )}
      </Space>
    </Form>
  );
}
