import { Col, DatePicker, Input, Row, Select, Typography } from 'antd';
import { useFormContext, useWatch, type FieldPath } from 'react-hook-form';
import { Link } from '@tanstack/react-router';
import { BasisDocumentFields, keepAllowedChoices } from '../../../documents';
import { useOperationTypes } from '../../../operation-types';
import dayjs from 'dayjs';
import { formFieldFor } from '../../../../renderer/lib/components';
import { ReferenceSelect } from '../../../references';
import { usePeopleAssignedToLocation } from '../../../responsible-people';
import { incomingOperationTypes } from '../../model/initial-balance-policy';
import type { InventoryCreateFormInput } from '../../model/inventory-create-schema';
import styles from './InitialBalanceFields.module.css';

const Field = formFieldFor<InventoryCreateFormInput>();

/** The opening operation's fields of the creation form (§8.2.1). Reads the surrounding `FormProvider`. */
export function InitialBalanceFields() {
  const { control, clearErrors, getValues, setValue } = useFormContext<InventoryCreateFormInput>();
  const operationTypes = useOperationTypes();
  const selectedOperationTypeId = useWatch({ control, name: 'operationTypeId' });
  const unit = useWatch({ control, name: 'unit' });
  const locationId = useWatch({ control, name: 'locationId' });
  const assignedPeople = usePeopleAssignedToLocation(locationId);
  const incoming = incomingOperationTypes(operationTypes.data ?? []);
  const selectedOperationType =
    incoming.find((type) => type.id === selectedOperationTypeId) ?? null;

  return (
    <>
      <Row gutter={16}>
        <Col span={16}>
          <Field name="operationTypeId" id="initial-operation-type" label="Тип операції" required>
            {(field) => (
              <>
                <Select
                  id="initial-operation-type"
                  aria-label="Тип операції"
                  allowClear
                  placeholder="Оберіть тип надходження"
                  loading={operationTypes.isLoading}
                  value={field.value === '' ? null : field.value}
                  onChange={(next: string | null) => {
                    field.onChange(next ?? '');
                    // A document whose type the new list also holds stays; the rest leave the
                    // form and the request. A refusal about the old list no longer applies.
                    const nextType = incoming.find((type) => type.id === next);
                    clearErrors([
                      'basisDocuments',
                      'basisDocumentsGroupFields' as FieldPath<InventoryCreateFormInput>,
                    ]);
                    setValue(
                      'basisDocuments',
                      keepAllowedChoices(
                        getValues('basisDocuments'),
                        nextType?.basisDocuments ?? [],
                        nextType?.basisDocumentGroups ?? [],
                      ),
                    );
                  }}
                  onBlur={field.onBlur}
                  options={incoming.map((type) => ({ value: type.id, label: type.name }))}
                />
                {/* Specification §8.7: the dead end is visible at once and links to the settings tab
                    where an incoming type is created. */}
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
              </>
            )}
          </Field>
        </Col>
        <Col span={8}>
          {/* §8.2.1 does not list the date, but §6.2 has no operation without one and §4.6 expects
              entries made days after the fact — so it is a visible field defaulted to today, never a
              silent stamp. */}
          <Field name="operationDate" id="initial-operation-date" label="Дата операції" required>
            {(field) => (
              <DatePicker
                id="initial-operation-date"
                value={field.value ? dayjs(field.value, 'YYYY-MM-DD') : null}
                onChange={(date) => {
                  field.onChange(date ? date.format('YYYY-MM-DD') : '');
                }}
                onBlur={field.onBlur}
                format="DD.MM.YYYY"
                placeholder="Оберіть дату"
                style={{ width: '100%' }}
              />
            )}
          </Field>
        </Col>
      </Row>
      {selectedOperationType !== null ? (
        <div className={styles.basis}>
          <BasisDocumentFields<InventoryCreateFormInput>
            idPrefix="initial-basis"
            operationTypeId={selectedOperationType.id}
            requirements={selectedOperationType.basisDocuments}
            groups={selectedOperationType.basisDocumentGroups}
            name="basisDocuments"
          />
        </div>
      ) : null}
      <Row gutter={16}>
        <Col span={12}>
          <Field name="locationId" id="initial-location" label="Місце зберігання" required>
            {(field) => (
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
          </Field>
        </Col>
        <Col span={12}>
          {/* §4.4: a place with nobody personally responsible keeps an empty person, not an invented
              user. The field is therefore optional and its empty value is legitimate. */}
          <Field name="personId" id="initial-person" label="Відповідальна особа">
            {(field) => (
              <ReferenceSelect
                kind="RESPONSIBLE_PERSON"
                id="initial-person"
                label="Відповідальна особа"
                createLabel="Створити відповідальну особу"
                emptyMessage="Відповідальних осіб ще немає"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                preferred={{
                  ids: assignedPeople,
                  label: 'Закріплені за місцем',
                  othersLabel: 'Інші особи',
                }}
              />
            )}
          </Field>
        </Col>
      </Row>
      <Row gutter={16}>
        <Col span={8}>
          <Field name="quantity" id="initial-quantity" label="Кількість" required>
            {(field) => (
              <Input
                id="initial-quantity"
                aria-label="Кількість"
                inputMode="decimal"
                placeholder="0"
                suffix={unit === '' ? null : unit}
                {...field}
              />
            )}
          </Field>
        </Col>
      </Row>
    </>
  );
}
