import { DatePicker, Form, Input, Select, Typography } from 'antd';
import { Controller, useWatch, type Control, type FieldValues } from 'react-hook-form';
import { Link } from '@tanstack/react-router';
import type { PublicError } from '../../../../shared/contracts';
import { BasisDocumentSelect } from '../../../documents';
import { useOperationTypes } from '../../../operation-types';
import dayjs from 'dayjs';
import { ReferenceSelect } from '../../../references';
import { incomingOperationTypes } from '../../model/initial-balance-policy';
import type { InventoryCreateFormInput } from '../../model/inventory-create-schema';
import { operationSaveFailureField } from '../../model/operation-save-failure';

type InitialBalanceFieldsProps = {
  // `InventoryCreateForm.tsx` calls `useForm<InventoryCreateFormInput, undefined,
  // InventoryCreateFormValues>()`, so its `control`'s third type parameter (TTransformedValues, the
  // zod resolver's output shape) is `InventoryCreateFormValues`, not the library's own default of
  // `undefined` — `Control<InventoryCreateFormInput>` alone would not accept that value. TContext
  // stays `any` to match react-hook-form's own default (this component never reads it);
  // TTransformedValues is pinned to `FieldValues`, the library's idiom for "unconstrained shape",
  // rather than widened to a second `any` (same rationale as InventoryDetailsFields.tsx).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<InventoryCreateFormInput, any, FieldValues>;
  readonly errors: Partial<Record<keyof InventoryCreateFormInput, { readonly message?: string }>>;
  readonly postingFailure: PublicError | null;
  // Narrowed to the one field this component resets itself (finding #2): switching the operation
  // type can leave a chosen document whose type the new operation type no longer allows, which is
  // a client/server policy split the field-level Controller cannot fix on its own.
  readonly setValue: (name: 'documentId', value: '') => void;
};

export function InitialBalanceFields({
  control,
  errors,
  postingFailure,
  setValue,
}: InitialBalanceFieldsProps) {
  // Configuration shared by the whole application arrives through a hook, not through a prop the
  // page would have to thread (docs/rules/renderer.md §3a).
  const operationTypes = useOperationTypes();
  const selectedOperationTypeId = useWatch({ control, name: 'operationTypeId' });
  const unit = useWatch({ control, name: 'unit' });
  const incoming = incomingOperationTypes(operationTypes.data ?? []);
  const selectedOperationType =
    incoming.find((type) => type.id === selectedOperationTypeId) ?? null;
  const failedField = postingFailure ? operationSaveFailureField(postingFailure.code) : null;

  function helpFor(field: keyof InventoryCreateFormInput): string | undefined {
    return errors[field]?.message ?? (failedField === field ? postingFailure?.message : undefined);
  }

  return (
    <>
      <Form.Item
        label="Тип операції"
        htmlFor="initial-operation-type"
        validateStatus={errors.operationTypeId || failedField === 'operationTypeId' ? 'error' : ''}
        help={helpFor('operationTypeId')}
      >
        <Controller
          control={control}
          name="operationTypeId"
          render={({ field }) => (
            <Select
              id="initial-operation-type"
              aria-label="Тип операції"
              allowClear
              placeholder="Не вказано"
              loading={operationTypes.isLoading}
              value={field.value === '' ? null : field.value}
              onChange={(next: string | null) => {
                field.onChange(next ?? '');
                // The chosen document may belong to a type the new operation type does not allow
                // (finding #2) — clearing it here keeps the client-side policy in
                // `initial-balance-policy.ts` honest about what it is actually checking.
                setValue('documentId', '');
              }}
              onBlur={field.onBlur}
              options={incoming.map((type) => ({ value: type.id, label: type.name }))}
            />
          )}
        />
        {/* §8.7: перешкода видима одразу і має дію — вкладка «Типи операцій» екрана налаштувань
            (пункт 9b), де тип надходження створюється. */}
        {operationTypes.isSuccess && incoming.length === 0 ? (
          <Typography.Text type="secondary">
            Активних типів надходження ще немає.{' '}
            <Link to="/settings" search={{ tab: 'operation-types' }}>
              Налаштувати типи операцій
            </Link>
          </Typography.Text>
        ) : null}
        {operationTypes.isError ? (
          <Typography.Text type="danger">
            {operationTypes.error?.message ?? 'Не вдалося завантажити типи операцій'}
          </Typography.Text>
        ) : null}
      </Form.Item>
      {selectedOperationType !== null ? (
        <Form.Item
          label={
            selectedOperationType.basisDocumentRequired
              ? 'Документ-підстава (обов’язковий)'
              : 'Документ-підстава'
          }
          htmlFor="initial-basis-document"
          validateStatus={failedField === 'documentId' ? 'error' : ''}
          help={helpFor('documentId')}
        >
          <Controller
            control={control}
            name="documentId"
            render={({ field }) => (
              <BasisDocumentSelect
                id="initial-basis-document"
                label="Документ-підстава"
                allowedDocumentTypeIds={selectedOperationType.allowedDocumentTypeIds}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                disabled={false}
              />
            )}
          />
        </Form.Item>
      ) : null}
      <Form.Item
        label="Місце зберігання"
        htmlFor="initial-location"
        validateStatus={errors.locationId || failedField === 'locationId' ? 'error' : ''}
        help={helpFor('locationId')}
      >
        <Controller
          control={control}
          name="locationId"
          render={({ field }) => (
            <ReferenceSelect
              kind="LOCATION"
              id="initial-location"
              label="Місце зберігання"
              createLabel="Створити місце зберігання"
              emptyMessage="Місць зберігання ще немає"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </Form.Item>
      {/* §4.4: a place with nobody personally responsible keeps an empty person, not an invented
          user. The field is therefore optional and its empty value is legitimate. */}
      <Form.Item label="Відповідальна особа" htmlFor="initial-person">
        <Controller
          control={control}
          name="personId"
          render={({ field }) => (
            <ReferenceSelect
              kind="RESPONSIBLE_PERSON"
              id="initial-person"
              label="Відповідальна особа"
              createLabel="Створити відповідальну особу"
              emptyMessage="Відповідальних осіб ще немає"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </Form.Item>
      <Form.Item
        label={unit === '' ? 'Кількість' : `Кількість, ${unit}`}
        htmlFor="initial-quantity"
        validateStatus={errors.quantity || failedField === 'quantity' ? 'error' : ''}
        help={helpFor('quantity')}
      >
        <Controller
          control={control}
          name="quantity"
          render={({ field }) => (
            <Input id="initial-quantity" aria-label="Кількість" inputMode="decimal" {...field} />
          )}
        />
      </Form.Item>
      {/* §8.2.1 does not list the date, but §6.2 has no operation without one and §4.6 expects
          entries made days after the fact — so it is a visible field defaulted to today, never a
          silent stamp. */}
      <Form.Item
        label="Дата операції"
        htmlFor="initial-operation-date"
        validateStatus={errors.operationDate || failedField === 'operationDate' ? 'error' : ''}
        help={helpFor('operationDate')}
      >
        <Controller
          control={control}
          name="operationDate"
          render={({ field }) => (
            <DatePicker
              id="initial-operation-date"
              value={field.value ? dayjs(field.value, 'YYYY-MM-DD') : null}
              onChange={(date) => {
                field.onChange(date ? date.format('YYYY-MM-DD') : '');
              }}
              onBlur={field.onBlur}
              format="DD.MM.YYYY"
              placeholder="Оберіть дату"
            />
          )}
        />
      </Form.Item>
    </>
  );
}
