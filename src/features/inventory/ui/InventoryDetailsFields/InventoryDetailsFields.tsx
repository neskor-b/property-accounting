import { Button, Col, Input, Row, Space } from 'antd';
import { FormSection, formFieldFor } from '../../../../renderer/lib/components';
import { ReferenceSelect } from '../../../references';
import type { InventoryDetailsFormInput } from '../../model/inventory-form-schema';

// The card's edit form and the creation form both extend this shape, so the set reads either as it.
const Field = formFieldFor<InventoryDetailsFormInput>();

type InventoryDetailsFieldsProps = {
  readonly onGenerateNomenclatureNumber?: () => void;
  /** Where each section's title stands; a window puts it above the fields. */
  readonly titlePlacement?: 'side' | 'top';
};

/**
 * The nine requisites the card's edit form and the creation form both show (§4.1), already split
 * into their two sections. Reads the surrounding `FormProvider`.
 */
export function InventoryDetailsFields({
  onGenerateNomenclatureNumber,
  titlePlacement,
}: InventoryDetailsFieldsProps) {
  return (
    <>
      <FormSection
        titlePlacement={titlePlacement}
        title="Ідентифікація"
        description="За номером і назвою майно знаходять у списках, операціях і документах."
      >
        <Row gutter={16}>
          <Col span={12}>
            <Field
              name="nomenclatureNumber"
              id="nomenclature-number"
              label="Номенклатурний номер"
              required
            >
              {(field) => {
                const input = <Input id="nomenclature-number" {...field} />;

                return onGenerateNomenclatureNumber ? (
                  <Space.Compact block>
                    {input}
                    <Button
                      htmlType="button"
                      disabled={field.value.trim().length > 0}
                      onClick={onGenerateNomenclatureNumber}
                    >
                      Згенерувати
                    </Button>
                  </Space.Compact>
                ) : (
                  input
                );
              }}
            </Field>
          </Col>
          <Col span={12}>
            <Field name="inventoryNumber" id="inventory-number" label="Інвентарний номер">
              {(field) => <Input id="inventory-number" {...field} />}
            </Field>
          </Col>
          <Col span={24}>
            <Field name="name" id="inventory-name" label="Назва" required>
              {(field) => <Input id="inventory-name" {...field} />}
            </Field>
          </Col>
        </Row>
      </FormSection>
      <FormSection
        titlePlacement={titlePlacement}
        title="Облік і вартість"
        description="Одиниця й ціна визначають вартість залишку; книга й аркуш — де позицію записано на папері."
      >
        <Row gutter={16}>
          <Col span={8}>
            <Field name="unit" id="inventory-unit" label="Одиниця виміру" required>
              {(field) => <Input id="inventory-unit" placeholder="шт, кг, л…" {...field} />}
            </Field>
          </Col>
          <Col span={8}>
            <Field name="unitPrice" id="inventory-unit-price" label="Ціна за одиницю" required>
              {(field) => (
                <Input
                  id="inventory-unit-price"
                  {...field}
                  inputMode="decimal"
                  placeholder="0,00"
                  suffix="грн"
                />
              )}
            </Field>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={16}>
            <Field name="bookId" id="inventory-book-id" label="Книга обліку">
              {(field) => (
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
            </Field>
          </Col>
          <Col span={8}>
            <Field name="sheet" id="inventory-sheet" label="Аркуш">
              {(field) => <Input id="inventory-sheet" {...field} />}
            </Field>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={12}>
            <Field name="categoryId" id="inventory-category-id" label="Категорія">
              {(field) => (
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
            </Field>
          </Col>
          <Col span={12}>
            <Field name="sourceId" id="inventory-source-id" label="Джерело надходження">
              {(field) => (
                <ReferenceSelect
                  kind="INVENTORY_SOURCE"
                  id="inventory-source-id"
                  label="Джерело надходження"
                  createLabel="Створити джерело"
                  emptyMessage="Джерел надходження ще немає"
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                />
              )}
            </Field>
          </Col>
        </Row>
      </FormSection>
    </>
  );
}
