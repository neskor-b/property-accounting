import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from '@tanstack/react-router';
import { App as AntdApp, Button, Flex, Form, Radio, Space } from 'antd';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { InventorySummaryDto } from '../../../../shared/contracts';
import type { OperationPostRequest } from '../../../../shared/schemas';
import { InfoHint } from '../../../../renderer/lib/components';
import { generateAccountingNumber } from '../../../../renderer/lib/utils';
import { useOperationTypes } from '../../../operation-types';
import { canPostInitialBalance, incomingOperationTypes } from '../../model/initial-balance-policy';
import {
  inventoryCreateDefaults,
  inventoryCreateSchema,
  todayIsoDate,
  type InventoryCreateFormInput,
  type InventoryCreateFormValues,
} from '../../model/inventory-create-schema';
import { inventorySaveFailureField } from '../../model/inventory-save-failure';
import { operationSaveFailureField } from '../../model/operation-save-failure';
import { InitialBalanceFields } from '../InitialBalanceFields';
import { InventoryDetailsFields } from '../InventoryDetailsFields';
import styles from './InventoryCreateForm.module.css';
import {
  failureNotification,
  publicErrorOf,
} from '../../../../renderer/lib/invoke-accounting-api';

type InventoryCreateFormProps = {
  readonly createdInventory: InventorySummaryDto | null;
  readonly cardError: Error | null;
  readonly postingError: Error | null;
  readonly isSaving: boolean;
  readonly saveCardOnly: (values: InventoryCreateFormValues) => Promise<void>;
  readonly saveWithInitialBalance: (
    values: InventoryCreateFormValues,
    state: OperationPostRequest['state'],
  ) => Promise<void>;
};

export function InventoryCreateForm({
  createdInventory,
  cardError,
  postingError,
  isSaving,
  saveCardOnly,
  saveWithInitialBalance,
}: InventoryCreateFormProps) {
  const { notification } = AntdApp.useApp();
  // The default date is read once per mount: a form that quietly changed its own date at midnight
  // would be a second owner of the value the user is looking at.
  const [defaultValues] = useState(() => inventoryCreateDefaults(todayIsoDate()));
  const {
    control,
    formState: { errors },
    handleSubmit,
    setError,
    setValue,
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

  useEffect(() => {
    if (!cardError) return;
    const failure = publicErrorOf(cardError, 'Не вдалося створити картку майна');
    const failedField = failure ? inventorySaveFailureField(failure.code) : null;
    if (failure && failedField) {
      setError(failedField, { type: 'server', message: failure.message }, { shouldFocus: true });
      return;
    }
    notification.error({
      key: 'inventory-create-card-error',
      ...failureNotification(cardError, 'Не вдалося створити картку майна'),
    });
  }, [cardError, notification, setError]);

  useEffect(() => {
    if (!postingError) return;
    const failure = publicErrorOf(postingError, 'Не вдалося зберегти операцію');
    const failedField = failure ? operationSaveFailureField(failure.code) : null;
    if (failure && failedField) {
      setError(failedField, { type: 'server', message: failure.message }, { shouldFocus: true });
      return;
    }
    notification.error({
      key: 'inventory-create-posting-error',
      ...failureNotification(postingError, 'Не вдалося зберегти операцію'),
    });
  }, [notification, postingError, setError]);

  useEffect(() => {
    if (createdInventory) {
      notification.success({
        key: 'inventory-card-created',
        message: 'Картку створено',
        description: `${createdInventory.inventoryNumber} · ${createdInventory.name}`,
      });
    }
  }, [createdInventory, notification]);

  // Ant Design's Form supplies layout only. Three finishing actions (§8.2.1) mean each button
  // carries its own intent instead of one `onFinish` — the intent is the operation's state, a
  // domain value, not a boolean switch.
  return (
    <Form layout="vertical">
      {createdInventory ? null : (
        <InventoryDetailsFields
          control={control}
          errors={errors}
          onGenerateInventoryNumber={() =>
            setValue('inventoryNumber', generateAccountingNumber('INVENTORY'), {
              shouldDirty: true,
              shouldValidate: true,
            })
          }
        />
      )}
      {createdInventory === null ? (
        <Form.Item
          label={
            <Flex align="center" gap={6}>
              Як майно потрапляє в облік
              <InfoHint text="«Поки лише картка» заводить позицію без залишку. «З початковим залишком» додатково проводить операцію надходження, тому вимагає типу операції та місця зберігання." />
            </Flex>
          }
        >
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
      ) : null}
      {createdInventory !== null || entry === 'WITH_BALANCE' ? (
        <InitialBalanceFields
          control={control}
          errors={errors}
          setValue={(name, value) => setValue(name, value)}
        />
      ) : null}
      <Space className={styles.actions}>
        {createdInventory === null && entry === 'CARD_ONLY' ? (
          <Button type="primary" loading={isSaving} onClick={handleSubmit((values) => saveCardOnly(values))}>
            Зберегти картку
          </Button>
        ) : (
          <>
            {/* Decision 22: a draft is validated for neither basis nor balance, so this action is
                never disabled by `canPost` — it is the way out §8.7 promises when the paper the
                posting needs does not exist yet. */}
            <Button
              loading={isSaving}
              onClick={handleSubmit((values) => saveWithInitialBalance(values, 'DRAFT'))}
            >
              Зберегти чернетку
            </Button>
            <Button
              type="primary"
              disabled={!canPost}
              loading={isSaving}
              onClick={handleSubmit((values) => saveWithInitialBalance(values, 'POSTED'))}
            >
              {createdInventory ? 'Повторити проведення' : 'Зберегти й провести'}
            </Button>
          </>
        )}
        {createdInventory ? (
          <Link to="/inventory/$inventoryId" params={{ inventoryId: createdInventory.id }}>
            Перейти до картки
          </Link>
        ) : null}
      </Space>
    </Form>
  );
}
