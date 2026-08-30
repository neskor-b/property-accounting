import { Col, Form, Row, Typography } from 'antd';
import { Controller, type Control, type FieldErrors } from 'react-hook-form';
import type { PublicError } from '../../../../shared/contracts';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { ReferenceSelect } from '../../../references';
import type { OperationFormInput, OperationFormValues } from '../../model/operation-form-schema';
import { operationSaveFailureField } from '../../model/operation-save-failure';

type OperationHolderFieldsProps = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<OperationFormInput, any, OperationFormValues>;
  readonly errors: FieldErrors<OperationFormInput>;
  readonly primitive: MovementPrimitive | null;
  readonly failure: PublicError | null;
};

/**
 * §3.2: малює рівно ті боки, які має примітив — INCOMING лише отримувача, OUTGOING лише
 * джерело, TRANSFER обидва. Доки тип операції не обрано (`primitive === null`), жодного боку
 * ще не видно: показувати «джерело» чи «отримувач» без відомого примітиву нічим обґрунтувати.
 */
export function OperationHolderFields({
  control,
  errors,
  primitive,
  failure,
}: OperationHolderFieldsProps) {
  const failedField = failure ? operationSaveFailureField(failure.code) : null;
  const hasSource = primitive === 'TRANSFER' || primitive === 'OUTGOING';
  const hasDestination = primitive === 'INCOMING' || primitive === 'TRANSFER';
  const sourceHeading = primitive === 'TRANSFER' ? 'Звідки' : 'Вибуває з';
  const destinationHeading = primitive === 'TRANSFER' ? 'Куди' : 'Надходить до';

  function helpFor(field: Exclude<keyof OperationFormInput, 'lines'>): string | undefined {
    return errors[field]?.message ?? (failedField === field ? failure?.message : undefined);
  }

  const sourceFields = hasSource ? (
    <div>
      <Typography.Title level={5} style={{ marginTop: 0 }}>
        {sourceHeading}
      </Typography.Title>
      <Form.Item
        label="Місце зберігання"
        htmlFor="operation-source-location"
        validateStatus={
          errors.sourceLocationId || failedField === 'sourceLocationId' ? 'error' : ''
        }
        help={helpFor('sourceLocationId')}
        style={{ marginBottom: 12 }}
      >
        <Controller
          control={control}
          name="sourceLocationId"
          render={({ field }) => (
            <ReferenceSelect
              kind="LOCATION"
              id="operation-source-location"
              label={`${sourceHeading}: місце зберігання`}
              createLabel="Створити місце зберігання"
              emptyMessage="Місць зберігання ще немає"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </Form.Item>
      {/* §4.4: місце без персонально відповідальної особи лишається з порожнім полем, а не
          вигаданим користувачем. */}
      <Form.Item
        label="Відповідальна особа"
        htmlFor="operation-source-person"
        style={{ marginBottom: 0 }}
      >
        <Controller
          control={control}
          name="sourcePersonId"
          render={({ field }) => (
            <ReferenceSelect
              kind="RESPONSIBLE_PERSON"
              id="operation-source-person"
              label={`${sourceHeading}: відповідальна особа`}
              createLabel="Створити відповідальну особу"
              emptyMessage="Відповідальних осіб ще немає"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </Form.Item>
    </div>
  ) : null;

  const destinationFields = hasDestination ? (
    <div>
      <Typography.Title level={5} style={{ marginTop: 0 }}>
        {destinationHeading}
      </Typography.Title>
      <Form.Item
        label="Місце зберігання"
        htmlFor="operation-destination-location"
        validateStatus={
          errors.destinationLocationId || failedField === 'destinationLocationId' ? 'error' : ''
        }
        help={helpFor('destinationLocationId')}
        style={{ marginBottom: 12 }}
      >
        <Controller
          control={control}
          name="destinationLocationId"
          render={({ field }) => (
            <ReferenceSelect
              kind="LOCATION"
              id="operation-destination-location"
              label={`${destinationHeading}: місце зберігання`}
              createLabel="Створити місце зберігання"
              emptyMessage="Місць зберігання ще немає"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </Form.Item>
      <Form.Item
        label="Відповідальна особа"
        htmlFor="operation-destination-person"
        style={{ marginBottom: 0 }}
      >
        <Controller
          control={control}
          name="destinationPersonId"
          render={({ field }) => (
            <ReferenceSelect
              kind="RESPONSIBLE_PERSON"
              id="operation-destination-person"
              label={`${destinationHeading}: відповідальна особа`}
              createLabel="Створити відповідальну особу"
              emptyMessage="Відповідальних осіб ще немає"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </Form.Item>
    </div>
  ) : null;

  if (primitive === 'TRANSFER') {
    return (
      <Row gutter={16} align="middle">
        <Col xs={24} lg={11}>
          {sourceFields}
        </Col>
        <Col
          xs={24}
          lg={2}
          style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}
        >
          <Typography.Text
            type="secondary"
            style={{ fontSize: 20, lineHeight: 1 }}
            aria-hidden="true"
          >
            →
          </Typography.Text>
        </Col>
        <Col xs={24} lg={11}>
          {destinationFields}
        </Col>
      </Row>
    );
  }

  if (primitive === 'INCOMING') {
    return <>{destinationFields}</>;
  }

  if (primitive === 'OUTGOING') {
    return <>{sourceFields}</>;
  }

  return null;
}
