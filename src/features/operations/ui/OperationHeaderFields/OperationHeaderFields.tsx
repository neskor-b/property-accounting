import { Col, DatePicker, Form, Input, Row, Select, Space, Typography } from 'antd';
import {
  Controller,
  useWatch,
  type Control,
  type FieldErrors,
  type UseFormSetValue,
} from 'react-hook-form';
import dayjs from 'dayjs';
import type { PublicError } from '../../../../shared/contracts';
import { BasisDocumentSelect } from '../../../documents';
import { useOperationTypes } from '../../../operation-types';
import type { OperationFormInput, OperationFormValues } from '../../model/operation-form-schema';
import { operationSaveFailureField } from '../../model/operation-save-failure';

type OperationHeaderFieldsProps = {
  // TContext stays `any` (this component never reads it) to match InitialBalanceFields's own
  // rationale; TTransformedValues is pinned to the resolver's real output, `OperationFormValues`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<OperationFormInput, any, OperationFormValues>;
  readonly errors: FieldErrors<OperationFormInput>;
  readonly failure: PublicError | null;
  // The full React Hook Form setter, not a single-field narrowing like InitialBalanceFields's
  // `setValue`: decision 48 clears the basis document plus up to four holder fields depending on
  // the newly chosen type's primitive, so this component genuinely needs to set five different
  // field names rather than one.
  readonly setValue: UseFormSetValue<OperationFormInput>;
};

export function OperationHeaderFields({
  control,
  errors,
  failure,
  setValue,
}: OperationHeaderFieldsProps) {
  // Configuration shared by the whole application arrives through a hook, not through a prop the
  // page would have to thread (docs/rules/renderer.md §3a).
  const operationTypes = useOperationTypes();
  const selectedOperationTypeId = useWatch({ control, name: 'operationTypeId' });
  // Unlike InitialBalanceFields, which narrows to incoming types for its own narrower screen, the
  // wizard spans all three primitives (§3.2): every active type is offered here.
  const selectedOperationType =
    operationTypes.data?.find((type) => type.id === selectedOperationTypeId) ?? null;
  const failedField = failure ? operationSaveFailureField(failure.code) : null;

  function helpFor(field: Exclude<keyof OperationFormInput, 'lines'>): string | undefined {
    return errors[field]?.message ?? (failedField === field ? failure?.message : undefined);
  }

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Form.Item
            label="Тип операції"
            htmlFor="operation-type"
            validateStatus={
              errors.operationTypeId || failedField === 'operationTypeId' ? 'error' : ''
            }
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
                    // Рішення 48: поля, яких новий примітив не має, очищаються в момент зміни типу,
                    // а не лишаються значенням від примітиву, що вже не діє.
                    const nextPrimitive =
                      operationTypes.data?.find((type) => type.id === next)?.primitive ?? null;
                    if (nextPrimitive === 'INCOMING') {
                      setValue('sourceLocationId', '');
                      setValue('sourcePersonId', '');
                    }
                    if (nextPrimitive === 'OUTGOING') {
                      setValue('destinationLocationId', '');
                      setValue('destinationPersonId', '');
                    }
                    // TRANSFER keeps both sides — nothing to clear.
                  }}
                  onBlur={field.onBlur}
                  options={(operationTypes.data ?? []).map((type) => ({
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
            label="Дата операції"
            htmlFor="operation-date"
            validateStatus={errors.operationDate || failedField === 'operationDate' ? 'error' : ''}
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
          label={
            selectedOperationType.basisDocumentRequired
              ? 'Документ-підстава (обов’язковий)'
              : 'Документ-підстава'
          }
          htmlFor="operation-basis-document"
          validateStatus={failedField === 'documentId' ? 'error' : ''}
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
          render={({ field }) => <Input id="operation-note" aria-label="Примітка" {...field} />}
        />
      </Form.Item>
    </Space>
  );
}
