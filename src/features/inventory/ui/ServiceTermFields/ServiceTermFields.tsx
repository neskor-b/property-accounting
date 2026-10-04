import { Col, Form, Input, Row, Typography } from 'antd';
import { Controller, useWatch, type Control } from 'react-hook-form';
import { todayIsoDate } from '../../model/inventory-create-schema';
import type { InventoryFormInput, InventoryFormValues } from '../../model/inventory-form-schema';
import { servedSinceHint, type ServiceTermFieldsInput } from '../../model/service-term-fields';

type ServiceTermFieldsProps = {
  readonly control: Control<InventoryFormInput, undefined, InventoryFormValues>;
  readonly errors: Partial<Record<keyof ServiceTermFieldsInput, { readonly message?: string }>>;
  /** Why the fields cannot be edited right now; `null` when they can. */
  readonly disabledReason: string | null;
};

const unitLabels = [
  { name: 'serviceYears', label: 'Років' },
  { name: 'serviceMonths', label: 'Місяців' },
  { name: 'serviceDays', label: 'Днів' },
] as const;

export function ServiceTermFields({ control, errors, disabledReason }: ServiceTermFieldsProps) {
  const serviceYears = useWatch({ control, name: 'serviceYears' });
  const serviceMonths = useWatch({ control, name: 'serviceMonths' });
  const serviceDays = useWatch({ control, name: 'serviceDays' });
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
              name={name}
              render={({ field }) => (
                <Input
                  aria-label={label}
                  inputMode="numeric"
                  placeholder="0"
                  suffix={label.toLowerCase()}
                  disabled={disabledReason !== null}
                  {...field}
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
