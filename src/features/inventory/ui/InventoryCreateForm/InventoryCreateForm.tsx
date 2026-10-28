import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from '@tanstack/react-router';
import { Button, Form, Radio } from 'antd';
import { useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import type { OperationPostRequest } from '../../../../shared/operations/contract';
import { FormActions, FormSection, formFieldFor } from '../../../../renderer/lib/components';
import { generateAccountingNumber } from '../../../../renderer/lib/generate-accounting-number';
import { useSaveFailure } from '../../../../renderer/lib/notifications';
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
import { InventoryCreationError } from '../../model/useInventoryCreation';
import { AttachedDocumentField } from '../AttachedDocumentField';
import { InitialBalanceFields } from '../InitialBalanceFields';
import { InventoryDetailsFields } from '../InventoryDetailsFields';
import styles from './InventoryCreateForm.module.css';

// Two ways from §8.2.1. The consequences of each are visible before choosing, hence text, not a hint.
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

const Field = formFieldFor<InventoryCreateFormInput>();

type InventoryCreateFormProps = {
  readonly createdInventory: InventorySummaryDto | null;
  readonly isSaving: boolean;
  readonly saveCardOnly: (values: InventoryCreateFormValues) => Promise<void>;
  readonly saveWithInitialBalance: (
    values: InventoryCreateFormValues,
    state: OperationPostRequest['state'],
  ) => Promise<void>;
};

export function InventoryCreateForm({
  createdInventory,
  isSaving,
  saveCardOnly,
  saveWithInitialBalance,
}: InventoryCreateFormProps) {
  // The default date is read once per mount: a form that quietly changed its own date at midnight
  // would be a second owner of the value the user is looking at.
  const [defaultValues] = useState(() => inventoryCreateDefaults(todayIsoDate()));
  const form = useForm<InventoryCreateFormInput, undefined, InventoryCreateFormValues>({
    resolver: zodResolver(inventoryCreateSchema),
    defaultValues,
  });
  const { control, handleSubmit, setError, setValue } = form;
  const applyCardFailure = useSaveFailure({
    setError,
    message: 'Не вдалося створити картку майна',
  });
  const applyPostingFailure = useSaveFailure({ setError, message: 'Не вдалося зберегти операцію' });

  const entry = useWatch({ control, name: 'entry' });
  const operationTypeId = useWatch({ control, name: 'operationTypeId' });
  const basisDocuments = useWatch({ control, name: 'basisDocuments' });
  const operationTypes = useOperationTypes();
  const selectedOperationType =
    incomingOperationTypes(operationTypes.data ?? []).find((type) => type.id === operationTypeId) ??
    null;
  const canPost = canPostInitialBalance({
    operationType: selectedOperationType,
    basisDocuments,
  });

  async function save(values: InventoryCreateFormValues, saving: Promise<void>): Promise<void> {
    try {
      await saving;
    } catch (error) {
      if (!(error instanceof InventoryCreationError)) throw error;
      if (error.step === 'CARD') {
        applyCardFailure(error.failure, ({ code }) =>
          inventoryCreateFailureField(code, {
            bookId: values.bookId !== '',
            categoryId: values.categoryId !== '',
            sourceId: values.sourceId !== '',
          }),
        );
        return;
      }
      applyPostingFailure(error.failure, (failure) =>
        operationSaveFailureField(failure, selectedOperationType?.basisDocumentGroups ?? []),
      );
    }
  }

  // Ant Design's Form supplies layout only. Three finishing actions (§8.2.1) mean each button
  // carries its own intent instead of one `onFinish` — the intent is the operation's state, a
  // domain value, not a boolean switch.
  return (
    <FormProvider {...form}>
      <Form layout="vertical">
        {createdInventory ? null : (
          <InventoryDetailsFields
            onGenerateNomenclatureNumber={() =>
              setValue('nomenclatureNumber', generateAccountingNumber('INVENTORY'), {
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
            <Field name="entry" id="inventory-entry">
              {(field) => (
                <Radio.Group
                  id="inventory-entry"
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
            </Field>
          </FormSection>
        ) : null}
        {createdInventory !== null || entry === 'WITH_BALANCE' ? (
          <FormSection
            title="Операція надходження"
            description={
              createdInventory
                ? `Картку ${createdInventory.nomenclatureNumber} уже створено — лишилося провести залишок.`
                : 'Без документа-підстави операцію можна зберегти чернеткою й провести пізніше.'
            }
          >
            <InitialBalanceFields />
            {createdInventory === null ? <AttachedDocumentField /> : null}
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
            <Button
              type="primary"
              loading={isSaving}
              onClick={handleSubmit((values) => save(values, saveCardOnly(values)))}
            >
              Зберегти картку
            </Button>
          ) : (
            <>
              {/* A draft is validated for neither basis nor balance, so this action is
                never disabled by `canPost` — it is the way out §8.7 promises when the paper the
                posting needs does not exist yet. */}
              <Button
                loading={isSaving}
                onClick={handleSubmit((values) =>
                  save(values, saveWithInitialBalance(values, 'DRAFT')),
                )}
              >
                Зберегти чернетку
              </Button>
              <Button
                type="primary"
                disabled={!canPost}
                loading={isSaving}
                onClick={handleSubmit((values) =>
                  save(values, saveWithInitialBalance(values, 'POSTED')),
                )}
              >
                {createdInventory ? 'Повторити проведення' : 'Зберегти й провести'}
              </Button>
            </>
          )}
        </FormActions>
      </Form>
    </FormProvider>
  );
}
