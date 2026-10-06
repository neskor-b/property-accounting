import type { MovementPrimitive } from '../../../../shared/schemas';
import { operationTypesForPrimitive } from '../../model/operation-type-scope';
import { Col, DatePicker, Input, Row, Select, Space, Typography } from 'antd';
import { useFormContext, useWatch } from 'react-hook-form';
import dayjs from 'dayjs';
import { formFieldFor } from '../../../../renderer/lib/components';
import { BasisDocumentSelect } from '../../../documents';
import { useOperationTypes } from '../../../operation-types';
import { mechanismCopy } from '../../model/mechanism-copy';
import { hasDestinationFields, takesFromSource } from '../../model/mechanism-sides';
import type { OperationFormInput } from '../../model/operation-form-schema';

const Field = formFieldFor<OperationFormInput>();

type OperationHeaderFieldsProps = {
  readonly primitiveScope?: MovementPrimitive | null;
};

/**
 * The operation's header: type, date, basis document and note. Changing the type clears the
 * fields the new mechanism does not have (decision 48). Reads the surrounding `FormProvider`.
 */
export function OperationHeaderFields({ primitiveScope = null }: OperationHeaderFieldsProps) {
  const { control, setValue } = useFormContext<OperationFormInput>();
  // Configuration shared by the whole application arrives through a hook, not through a prop the
  // page would have to thread (docs/rules/renderer.md §3a).
  const operationTypes = useOperationTypes();
  const selectedOperationTypeId = useWatch({ control, name: 'operationTypeId' });
  const availableTypes = operationTypesForPrimitive(operationTypes.data ?? [], primitiveScope);
  const selectedOperationType =
    availableTypes.find((type) => type.id === selectedOperationTypeId) ?? null;

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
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
          {/* §6.2 має на увазі дату операції завжди; §4.6 очікує внесення заднім числом — тож поле
              видиме й дефолтне на сьогодні (з emptyOperationForm), а не мовчазний штамп. */}
          <Field
            name="operationDate"
            id="operation-date"
            label={mechanismCopy(selectedOperationType?.primitive ?? primitiveScope).dateLabel}
            required
            spacing="none"
          >
            {(field) => (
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
          </Field>
        </Col>
      </Row>
      {selectedOperationType !== null ? (
        <Field
          name="documentId"
          id="operation-basis-document"
          label="Документ-підстава"
          required={selectedOperationType.basisDocumentRequired}
          spacing="none"
        >
          {(field) => (
            <BasisDocumentSelect
              id="operation-basis-document"
              label="Документ-підстава"
              allowedDocumentTypeIds={selectedOperationType.allowedDocumentTypeIds}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        </Field>
      ) : null}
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
    </Space>
  );
}
