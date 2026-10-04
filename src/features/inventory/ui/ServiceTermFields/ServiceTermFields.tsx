import { Col, Form, Input, Row, Typography } from 'antd';
import { Controller, useWatch, type Control, type FieldValues, type Path } from 'react-hook-form';
import { todayIsoDate } from '../../model/inventory-create-schema';
import { servedSinceHint, type ServiceTermFieldsInput } from '../../model/service-term-fields';

// The same generic-name cast `InventoryDetailsFields` uses: `Control<T>` is invariant, so the
// edit form and the creation form each hand over their own control.
function serviceFieldName<TValues extends ServiceTermFieldsInput>(
  name: keyof ServiceTermFieldsInput,
): Path<TValues> {
  return name as Path<TValues>;
}

type ServiceTermFieldsProps<TValues extends ServiceTermFieldsInput> = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<TValues, any, FieldValues>;
  readonly errors: Partial<Record<keyof ServiceTermFieldsInput, { readonly message?: string }>>;
  /** Why the fields cannot be edited right now; `null` when they can. */
  readonly disabledReason: string | null;
};

const unitLabels = [
  { name: 'serviceYears', label: 'Років' },
  { name: 'serviceMonths', label: 'Місяців' },
  { name: 'serviceDays', label: 'Днів' },
] as const;

export function ServiceTermFields<TValues extends ServiceTermFieldsInput>({
  control,
  errors,
  disabledReason,
}: ServiceTermFieldsProps<TValues>) {
  const serviceYears = String(useWatch({ control, name: serviceFieldName<TValues>('serviceYears') }) ?? '');
  const serviceMonths = String(useWatch({ control, name: serviceFieldName<TValues>('serviceMonths') }) ?? '');
  const serviceDays = String(useWatch({ control, name: serviceFieldName<TValues>('serviceDays') }) ?? '');
  const servedSince = servedSinceHint(todayIsoDate(), { serviceYears, serviceMonths, serviceDays });
  const failure = errors.serviceYears ?? errors.serviceMonths ?? errors.serviceDays;

  return (
    <Form.Item
      label="Строк експлуатації"
      validateStatus={failure ? 'error' : ''}
      help={failure?.message ?? disabledReason ?? undefined}
    >
      <Row gutter={16}>
        {unitLabels.map(({ name, label }) => (
          <Col key={name} span={8}>
            <Controller
              control={control}
              name={serviceFieldName<TValues>(name)}
              render={({ field }) => (
                <Input
                  aria-label={label}
                  inputMode="numeric"
                  placeholder="0"
                  suffix={label.toLowerCase()}
                  disabled={disabledReason !== null}
                  {...field}
                  value={String(field.value ?? '')}
                />
              )}
            />
          </Col>
        ))}
      </Row>
      {servedSince !== null && disabledReason === null ? (
        <Typography.Text type="secondary">в експлуатації з {servedSince}</Typography.Text>
      ) : null}
    </Form.Item>
  );
}
