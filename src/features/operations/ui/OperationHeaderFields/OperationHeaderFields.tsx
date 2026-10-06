import type { MovementPrimitive } from '../../../../shared/schemas';
import { operationTypesForPrimitive } from '../../model/operation-type-scope';
import { Col, DatePicker, Form, Input, Row, Select, Space, Typography } from 'antd';
import {
  Controller,
  useWatch,
  type Control,
  type FieldErrors,
  type UseFormSetValue,
} from 'react-hook-form';
import dayjs from 'dayjs';
import { BasisDocumentSelect } from '../../../documents';
import { useOperationTypes } from '../../../operation-types';
import { hasDestinationFields, takesFromSource } from '../../model/mechanism-sides';
import type { OperationFormInput, OperationFormValues } from '../../model/operation-form-schema';

type OperationHeaderFieldsProps = {
  readonly primitiveScope?: MovementPrimitive | null;
  // TContext stays `any` (this component never reads it) to match InitialBalanceFields's own
  // rationale; TTransformedValues is pinned to the resolver's real output, `OperationFormValues`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<OperationFormInput, any, OperationFormValues>;
  readonly errors: FieldErrors<OperationFormInput>;
  // The full React Hook Form setter, not a single-field narrowing like InitialBalanceFields's
  // `setValue`: decision 48 clears the basis document plus up to four holder fields depending on
  // the newly chosen type's primitive, so this component genuinely needs to set five different
  // field names rather than one.
  readonly setValue: UseFormSetValue<OperationFormInput>;
};

export function OperationHeaderFields({
  control,
  errors,
  setValue,
  primitiveScope = null,
}: OperationHeaderFieldsProps) {
  // Configuration shared by the whole application arrives through a hook, not through a prop the
  // page would have to thread (docs/rules/renderer.md §3a).
  const operationTypes = useOperationTypes();
  const selectedOperationTypeId = useWatch({ control, name: 'operationTypeId' });
  const availableTypes = operationTypesForPrimitive(operationTypes.data ?? [], primitiveScope);
  const selectedOperationType =
    availableTypes.find((type) => type.id === selectedOperationTypeId) ?? null;
  function helpFor(field: Exclude<keyof OperationFormInput, 'lines'>): string | undefined {
    return errors[field]?.message;
  }

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Form.Item
            label="Тип операції"
            htmlFor="operation-type"
            required
            validateStatus={errors.operationTypeId ? 'error' : ''}
            help={helpFor('operationTypeId')}
            style={{ marginBottom: 0 }}
          >
            <Controller
              control={control}
              name="operationTypeId"
              render={({ field }) => (
                <Select
                  id="operation-type"
                  aria-label="Тип операції"
                  allowClear
                  placeholder="Не вказано"
                  loading={operationTypes.isLoading}
                  value={field.value === '' ? null : field.value}
                  onChange={(next: string | null) => {
                    field.onChange(next ?? '');
                    // The chosen document may belong to a type the new operation type does not allow
                    // — the same protection InitialBalanceFields already applies.
                    setValue('documentId', '');
                    // Рішення 48: поля, яких новий механізм не має, очищаються в момент зміни типу,
                    // а не лишаються значенням від механізму, що вже не діє. Тримач механізму
                    // стану живе в полях джерела, тож він переходить і з руху, і в рух.
                    const nextPrimitive =
                      availableTypes.find((type) => type.id === next)?.primitive ?? null;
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
                  options={availableTypes.map((type) => ({
                    value: type.id,
                    label: type.name,
                  }))}
                />
              )}
            />
            {operationTypes.isError ? (
              <Typography.Text type="danger">
                {operationTypes.error?.message ?? 'Не вдалося завантажити типи операцій'}
              </Typography.Text>
            ) : null}
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          {/* §6.2 має на увазі дату операції завжди; §4.6 очікує внесення заднім числом — тож поле
              видиме й дефолтне на сьогодні (з emptyOperationForm), а не мовчазний штамп. */}
          <Form.Item
            label={
              (selectedOperationType?.primitive ?? primitiveScope) === 'COMMISSION'
                ? 'Дата введення в експлуатацію'
                : (selectedOperationType?.primitive ?? primitiveScope) === 'DECOMMISSION'
                  ? 'Дата повернення на зберігання'
                  : 'Дата операції'
            }
            htmlFor="operation-date"
            required
            validateStatus={errors.operationDate ? 'error' : ''}
            help={helpFor('operationDate')}
            style={{ marginBottom: 0 }}
          >
            <Controller
              control={control}
              name="operationDate"
              render={({ field }) => (
                <DatePicker
                  id="operation-date"
                  value={field.value ? dayjs(field.value, 'YYYY-MM-DD') : null}
                  onChange={(date) => field.onChange(date ? date.format('YYYY-MM-DD') : '')}
                  onBlur={field.onBlur}
                  format="DD.MM.YYYY"
                  placeholder="Оберіть дату"
                  style={{ width: '100%' }}
                />
              )}
            />
          </Form.Item>
        </Col>
      </Row>
      {selectedOperationType !== null ? (
        <Form.Item
          label="Документ-підстава"
          htmlFor="operation-basis-document"
          required={selectedOperationType.basisDocumentRequired}
          validateStatus={errors.documentId ? 'error' : ''}
          help={helpFor('documentId')}
          style={{ marginBottom: 0 }}
        >
          <Controller
            control={control}
            name="documentId"
            render={({ field }) => (
              <BasisDocumentSelect
                id="operation-basis-document"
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
      <Form.Item label="Примітка" htmlFor="operation-note" style={{ marginBottom: 0 }}>
        <Controller
          control={control}
          name="note"
          render={({ field }) => (
            <Input.TextArea
              id="operation-note"
              aria-label="Примітка"
              autoSize={{ minRows: 2, maxRows: 6 }}
              {...field}
            />
          )}
        />
      </Form.Item>
    </Space>
  );
}
