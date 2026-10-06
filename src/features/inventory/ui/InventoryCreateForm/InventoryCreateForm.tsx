import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from '@tanstack/react-router';
import { App as AntdApp, Button, Form, Radio } from 'antd';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { InventorySummaryDto } from '../../../../shared/contracts';
import type { OperationPostRequest } from '../../../../shared/schemas';
import { FormActions, FormSection } from '../../../../renderer/lib/components';
import { generateAccountingNumber } from '../../../../renderer/lib/generate-accounting-number';
import { useOperationTypes } from '../../../operation-types';
import { canPostInitialBalance, incomingOperationTypes } from '../../model/initial-balance-policy';
import {
  inventoryCreateDefaults,
  inventoryCreateSchema,
  todayIsoDate,
  type InventoryCreateFormInput,
  type InventoryCreateFormValues,
} from '../../model/inventory-create-schema';
import { inventoryCreateFailureField } from '../../model/inventory-save-failure';
import { operationSaveFailureField } from '../../model/operation-save-failure';
import { AttachedDocumentField } from '../AttachedDocumentField';
import { InitialBalanceFields } from '../InitialBalanceFields';
import { InventoryDetailsFields } from '../InventoryDetailsFields';
import styles from './InventoryCreateForm.module.css';
import {
  failureNotification,
  publicErrorOf,
} from '../../../../renderer/lib/invoke-accounting-api';

// Два способи з §8.2.1. Наслідки кожного видно до вибору — тому текст, а не підказка.
const entryOptions = [
  {
    value: 'CARD_ONLY',
    title: 'Поки лише картка',
    description: 'Позиція з’явиться без залишку; надходження проведете пізніше.',
  },
  {
    value: 'WITH_BALANCE',
    title: 'З початковим залишком',
    description: 'Одразу проводиться надходження: потрібні тип операції, місце й кількість.',
  },
] as const;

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
    getValues,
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
    const chosen = getValues();
    const failedField = failure
      ? inventoryCreateFailureField(failure.code, {
          bookId: chosen.bookId !== '',
          categoryId: chosen.categoryId !== '',
        })
      : null;
    if (failure && failedField) {
      setError(failedField, { type: 'server', message: failure.message }, { shouldFocus: true });
      return;
    }
    notification.error({
      key: 'inventory-create-card-error',
      ...failureNotification(cardError, 'Не вдалося створити картку майна'),
    });
  }, [cardError, getValues, notification, setError]);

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
        <FormSection
          title="Як майно потрапляє в облік"
          description="Картку можна завести без залишку або одразу провести надходження."
        >
          <Form.Item>
            <Controller
              control={control}
              name="entry"
              render={({ field }) => (
                <Radio.Group
                  aria-label="Як майно потрапляє в облік"
                  value={field.value}
                  onChange={(event) => field.onChange(event.target.value)}
                  onBlur={field.onBlur}
                  className={styles.entryChoice}
                >
                  {entryOptions.map((option) => (
                    <Radio
                      key={option.value}
                      value={option.value}
                      className={
                        field.value === option.value
                          ? `${styles.entryOption} ${styles.entryOptionSelected}`
                          : styles.entryOption
                      }
                    >
                      <span className={styles.entryTitle}>{option.title}</span>
                      <span className={styles.entryDescription}>{option.description}</span>
                    </Radio>
                  ))}
                </Radio.Group>
              )}
            />
          </Form.Item>
        </FormSection>
      ) : null}
      {createdInventory !== null || entry === 'WITH_BALANCE' ? (
        <FormSection
          title="Операція надходження"
          description={
            createdInventory
              ? `Картку ${createdInventory.inventoryNumber} уже створено — лишилося провести залишок.`
              : 'Без документа-підстави операцію можна зберегти чернеткою й провести пізніше.'
          }
        >
          <InitialBalanceFields
            control={control}
            errors={errors}
            setValue={(name, value) => setValue(name, value)}
          />
          {createdInventory === null ? (
            <AttachedDocumentField control={control} error={errors.attachedDocumentId?.message} />
          ) : null}
        </FormSection>
      ) : null}
      <FormActions
        status={
          createdInventory ? (
            <Link to="/inventory/$inventoryId" params={{ inventoryId: createdInventory.id }}>
              Перейти до картки
            </Link>
          ) : null
        }
      >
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
      </FormActions>
    </Form>
  );
}
