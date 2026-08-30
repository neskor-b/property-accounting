import { Col, Flex, Form, Input, Row } from 'antd';
import { Controller, type Control, type FieldValues, type Path } from 'react-hook-form';
import type { PublicError } from '../../../../shared/contracts';
import { ReferenceSelect } from '../../../references';
import type { InventoryFormInput } from '../../model/inventory-form-schema';
import { inventorySaveFailureField } from '../../model/inventory-save-failure';
import styles from '../InventoryDetailsFields.module.css';

// The card's edit form and the creation form render exactly these six requisites (§4.1), so they
// live in one place. The generic parameter is what lets the creation form add its own fields on
// top: React Hook Form's `Control<T>` is invariant, so `Control<InventoryCreateFormInput>` is not
// assignable to `Control<InventoryFormInput>`; this one cast helper is the price of not
// duplicating six fields and their refusal wiring.
function detailsFieldName<TValues extends InventoryFormInput>(
  name: keyof InventoryFormInput,
): Path<TValues> {
  return name as Path<TValues>;
}

type InventoryDetailsFieldsProps<TValues extends InventoryFormInput> = {
  // `Control`'s second type parameter, TContext, is the resolver's validation context; this
  // component never reads it, so it stays at the library's own default of `any` (an explicit
  // argument is required here only because TypeScript has no way to skip a middle type parameter
  // and reach the third). The third, TTransformedValues, is the resolver's *transformed* output
  // (e.g. `unitPrice` as a number, `bookId` as `string | null`), which differs between the card's
  // schema and a future caller's schema and is likewise irrelevant to rendering these six fields,
  // which only read and write raw input values by path — so it is pinned to react-hook-form's own
  // `FieldValues`, its idiom for "unconstrained shape", rather than widened to `any`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<TValues, any, FieldValues>;
  readonly errors: Partial<Record<keyof InventoryFormInput, { readonly message?: string }>>;
  readonly saveFailure: PublicError | null;
};

export function InventoryDetailsFields<TValues extends InventoryFormInput>({
  control,
  errors,
  saveFailure,
}: InventoryDetailsFieldsProps<TValues>) {
  const failedField = saveFailure ? inventorySaveFailureField(saveFailure.code) : null;
  return (
    <>
      <Form.Item
        label="Інвентарний номер"
        htmlFor="inventory-number"
        validateStatus={errors.inventoryNumber || failedField === 'inventoryNumber' ? 'error' : ''}
        help={
          errors.inventoryNumber?.message ??
          (failedField === 'inventoryNumber' ? saveFailure?.message : undefined)
        }
      >
        <Controller
          control={control}
          name={detailsFieldName<TValues>('inventoryNumber')}
          render={({ field }) => (
            <Input id="inventory-number" {...field} value={String(field.value ?? '')} />
          )}
        />
      </Form.Item>
      <Form.Item
        label="Назва"
        htmlFor="inventory-name"
        validateStatus={errors.name || failedField === 'name' ? 'error' : ''}
        help={errors.name?.message ?? (failedField === 'name' ? saveFailure?.message : undefined)}
      >
        <Controller
          control={control}
          name={detailsFieldName<TValues>('name')}
          render={({ field }) => (
            <Input id="inventory-name" {...field} value={String(field.value ?? '')} />
          )}
        />
      </Form.Item>
      <Form.Item
        label="Одиниця виміру"
        htmlFor="inventory-unit"
        validateStatus={errors.unit || failedField === 'unit' ? 'error' : ''}
        help={errors.unit?.message ?? (failedField === 'unit' ? saveFailure?.message : undefined)}
      >
        <Controller
          control={control}
          name={detailsFieldName<TValues>('unit')}
          render={({ field }) => (
            <Input id="inventory-unit" {...field} value={String(field.value ?? '')} />
          )}
        />
      </Form.Item>
      <Form.Item
        label="Ціна за одиницю, грн"
        htmlFor="inventory-unit-price"
        validateStatus={errors.unitPrice || failedField === 'unitPrice' ? 'error' : ''}
        help={
          errors.unitPrice?.message ??
          (failedField === 'unitPrice' ? saveFailure?.message : undefined)
        }
      >
        <Controller
          control={control}
          name={detailsFieldName<TValues>('unitPrice')}
          render={({ field }) => (
            <Input
              id="inventory-unit-price"
              {...field}
              value={String(field.value ?? '')}
              inputMode="decimal"
              className={styles.priceInput}
            />
          )}
        />
      </Form.Item>
      <Row gutter={[16, 0]}>
        <Col span={12}>
          <Form.Item
            label="Книга обліку"
            htmlFor="inventory-book-id"
            validateStatus={failedField === 'bookId' ? 'error' : ''}
            help={failedField === 'bookId' ? saveFailure?.message : undefined}
          >
            <Controller
              control={control}
              name={detailsFieldName<TValues>('bookId')}
              render={({ field }) => (
                <ReferenceSelect
                  kind="ACCOUNTING_BOOK"
                  id="inventory-book-id"
                  label="Книга обліку"
                  createLabel="Створити книгу обліку"
                  emptyMessage="Книг обліку ще немає"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                />
              )}
            />
          </Form.Item>
        </Col>

        <Col span={3}>
          <Form.Item label="Аркуш" htmlFor="inventory-sheet">
            <Controller
              control={control}
              name={detailsFieldName<TValues>('sheet')}
              render={({ field }) => (
                <Input id="inventory-sheet" {...field} value={String(field.value ?? '')} />
              )}
            />
          </Form.Item>
        </Col>
      </Row>
    </>
  );
}
