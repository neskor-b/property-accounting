import { Button, Col, Form, Input, Row, Space } from 'antd';
import { FormSection } from '../../../../renderer/lib/components';
import { Controller, type Control, type FieldValues, type Path } from 'react-hook-form';
import { ReferenceSelect } from '../../../references';
import type { InventoryDetailsFormInput } from '../../model/inventory-form-schema';

// The card's edit form and the creation form render exactly these seven requisites (§4.1), so they
// live in one place, already split into the two sections both forms show. The generic parameter is what lets the creation form add its own fields on
// top: React Hook Form's `Control<T>` is invariant, so `Control<InventoryCreateFormInput>` is not
// assignable to `Control<InventoryDetailsFormInput>`; this one cast helper is the price of not
// duplicating six fields and their refusal wiring.
function detailsFieldName<TValues extends InventoryDetailsFormInput>(
  name: keyof InventoryDetailsFormInput,
): Path<TValues> {
  return name as Path<TValues>;
}

type InventoryDetailsFieldsProps<TValues extends InventoryDetailsFormInput> = {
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
  readonly errors: Partial<Record<keyof InventoryDetailsFormInput, { readonly message?: string }>>;
  readonly onGenerateInventoryNumber?: () => void;
};

export function InventoryDetailsFields<TValues extends InventoryDetailsFormInput>({
  control,
  errors,
  onGenerateInventoryNumber,
}: InventoryDetailsFieldsProps<TValues>) {
  return (
    <>
      <FormSection
        title="Ідентифікація"
        description="За номером і назвою майно знаходять у списках, операціях і документах."
      >
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item
              label="Інвентарний номер"
              htmlFor="inventory-number"
              required
              validateStatus={errors.inventoryNumber ? 'error' : ''}
              help={errors.inventoryNumber?.message}
            >
              <Controller
                control={control}
                name={detailsFieldName<TValues>('inventoryNumber')}
                render={({ field }) => {
                  const value = String(field.value ?? '');
                  const input = <Input id="inventory-number" {...field} value={value} />;

                  return onGenerateInventoryNumber ? (
                    <Space.Compact block>
                      {input}
                      <Button
                        htmlType="button"
                        disabled={value.trim().length > 0}
                        onClick={onGenerateInventoryNumber}
                      >
                        Згенерувати
                      </Button>
                    </Space.Compact>
                  ) : (
                    input
                  );
                }}
              />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Form.Item
              label="Назва"
              htmlFor="inventory-name"
              required
              validateStatus={errors.name ? 'error' : ''}
              help={errors.name?.message}
            >
              <Controller
                control={control}
                name={detailsFieldName<TValues>('name')}
                render={({ field }) => (
                  <Input id="inventory-name" {...field} value={String(field.value ?? '')} />
                )}
              />
            </Form.Item>
          </Col>
        </Row>
      </FormSection>
      <FormSection
        title="Облік і вартість"
        description="Одиниця й ціна визначають вартість залишку; книга й аркуш — де позицію записано на папері."
      >
        <Row gutter={16}>
          <Col span={8}>
            <Form.Item
              label="Одиниця виміру"
              htmlFor="inventory-unit"
              required
              validateStatus={errors.unit ? 'error' : ''}
              help={errors.unit?.message}
            >
              <Controller
                control={control}
                name={detailsFieldName<TValues>('unit')}
                render={({ field }) => (
                  <Input
                    id="inventory-unit"
                    placeholder="шт, кг, л…"
                    {...field}
                    value={String(field.value ?? '')}
                  />
                )}
              />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item
              label="Ціна за одиницю"
              htmlFor="inventory-unit-price"
              required
              validateStatus={errors.unitPrice ? 'error' : ''}
              help={errors.unitPrice?.message}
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
                    placeholder="0,00"
                    suffix="грн"
                  />
                )}
              />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={16}>
            <Form.Item
              label="Книга обліку"
              htmlFor="inventory-book-id"
              validateStatus={errors.bookId ? 'error' : ''}
              help={errors.bookId?.message}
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
          <Col span={8}>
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
        <Row gutter={16}>
          <Col span={16}>
            <Form.Item
              label="Категорія"
              htmlFor="inventory-category-id"
              validateStatus={errors.categoryId ? 'error' : ''}
              help={errors.categoryId?.message}
            >
              <Controller
                control={control}
                name={detailsFieldName<TValues>('categoryId')}
                render={({ field }) => (
                  <ReferenceSelect
                    kind="INVENTORY_CATEGORY"
                    id="inventory-category-id"
                    label="Категорія"
                    createLabel="Створити категорію"
                    emptyMessage="Категорій майна ще немає"
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                )}
              />
            </Form.Item>
          </Col>
        </Row>
      </FormSection>
    </>
  );
}
