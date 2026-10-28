import type { MovementPrimitive } from '../../../../shared/operations/movement';
import { operationTypeCategories, operationTypesForPrimitive } from '../../model/operation-type-scope';
import { Card, Col, DatePicker, Flex, Input, Row, Select, Typography } from 'antd';
import { useFormContext, useWatch, type FieldPath } from 'react-hook-form';
import dayjs from 'dayjs';
import { formFieldFor } from '../../../../renderer/lib/components';
import { BasisDocumentFields, keepAllowedChoices } from '../../../documents';
import { useOperationTypes } from '../../../operation-types';
import { mechanismTexts } from '../../model/mechanism-texts';
import { hasDestinationFields, takesFromSource } from '../../model/mechanism-sides';
import type { OperationFormInput } from '../../model/operation-form-schema';

const Field = formFieldFor<OperationFormInput>();

type OperationHeaderFieldsProps = {
  readonly primitiveScope?: MovementPrimitive | null;
};

/**
 * The operation's metadata: type, date and note. Changing the type clears the
 * fields the new mechanism does not have, and the basis documents of types the new type does not
 * list. Reads the surrounding `FormProvider`.
 */
export function OperationHeaderFields({ primitiveScope = null }: OperationHeaderFieldsProps) {
  const { control, clearErrors, getValues, setValue } = useFormContext<OperationFormInput>();
  const operationTypes = useOperationTypes(true);
  const selectedOperationTypeId = useWatch({ control, name: 'operationTypeId' });
  const availableTypes = operationTypesForPrimitive(
    (operationTypes.data ?? []).filter((type) => type.isActive),
    primitiveScope,
  );
  const typeOptions = operationTypeCategories
    .map((group) => ({
      label: group.label,
      options: availableTypes
        .filter((type) => group.primitives.includes(type.primitive))
        .map((type) => ({ value: type.id, label: type.name })),
    }))
    .filter((group) => group.options.length > 0);
  const selectedOperationType =
    (operationTypes.data ?? []).find((type) => type.id === selectedOperationTypeId) ?? null;

  return (
    <Flex vertical gap="middle">
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Field
            name="operationTypeId"
            id="operation-type"
            label="Тип операції"
            required
            spacing="none"
          >
            {(field) => (
              <>
                <Select
                  id="operation-type"
                  ref={field.ref}
                  aria-label="Тип операції"
                  allowClear
                  placeholder="Не вказано"
                  loading={operationTypes.isLoading}
                  value={field.value === '' ? null : field.value}
                  onChange={(next: string | null) => {
                    field.onChange(next ?? '');
                    // A document whose type the new list also holds stays; the rest leave the
                    // form and the request. A refusal about the old list no longer applies.
                    const nextType = availableTypes.find((type) => type.id === next);
                    clearErrors([
                      'basisDocuments',
                      'basisDocumentsGroupFields' as FieldPath<OperationFormInput>,
                    ]);
                    setValue(
                      'basisDocuments',
                      keepAllowedChoices(
                        getValues('basisDocuments'),
                        nextType?.basisDocuments ?? [],
                        nextType?.basisDocumentGroups ?? [],
                      ),
                    );
                    // A state mechanism keeps its holder in the source fields, so the holder
                    // survives a change between a movement and a state mechanism.
                    // See architecture.md, "Редагування проведеної дозволяє змінити примітив".
                    const nextPrimitive = nextType?.primitive ?? null;
                    if (nextPrimitive !== null && !takesFromSource(nextPrimitive)) {
                      setValue('sourceLocationId', '');
                      setValue('sourcePersonId', '');
                    }
                    if (nextPrimitive !== null && !hasDestinationFields(nextPrimitive)) {
                      setValue('destinationLocationId', '');
                      setValue('destinationPersonId', '');
                    }
                  }}
                  onBlur={field.onBlur}
                  options={typeOptions}
                />
                {operationTypes.isError ? (
                  <Typography.Text type="danger">
                    {operationTypes.error?.message ?? 'Не вдалося завантажити типи операцій'}
                  </Typography.Text>
                ) : null}
              </>
            )}
          </Field>
        </Col>
        <Col xs={24} md={12}>
          {/* Visible and defaulting to today rather than a silent stamp: specification §4.6
              expects operations entered after the fact. */}
          <Field
            name="operationDate"
            id="operation-date"
            label={mechanismTexts(selectedOperationType?.primitive ?? primitiveScope).dateLabel}
            required
            spacing="none"
          >
            {(field) => (
              <Flex vertical>
                <DatePicker
                  id="operation-date"
                  ref={field.ref}
                  value={field.value ? dayjs(field.value, 'YYYY-MM-DD') : null}
                  onChange={(date) => field.onChange(date ? date.format('YYYY-MM-DD') : '')}
                  onBlur={field.onBlur}
                  format="DD.MM.YYYY"
                  placeholder="Оберіть дату"
                />
              </Flex>
            )}
          </Field>
        </Col>
      </Row>
      <Field name="note" id="operation-note" label="Примітка" spacing="none">
        {(field) => (
          <Input.TextArea
            id="operation-note"
            aria-label="Примітка"
            autoSize={{ minRows: 2, maxRows: 6 }}
            {...field}
          />
        )}
      </Field>
    </Flex>
  );
}

/** A dedicated basis card right after the main data, before the route, using the surrounding form. */
export function OperationBasisFields() {
  const { control } = useFormContext<OperationFormInput>();
  const selectedId = useWatch({ control, name: 'operationTypeId' });
  const selected = useOperationTypes(true).data?.find((type) => type.id === selectedId);
  if (!selected) return null;
  return (
    <Card title="Документи-підстави" size="small">
      <BasisDocumentFields<OperationFormInput>
        heading={false}
        idPrefix="operation-basis"
        operationTypeId={selected.id}
        requirements={selected.basisDocuments}
        groups={selected.basisDocumentGroups}
        name="basisDocuments"
      />
    </Card>
  );
}
