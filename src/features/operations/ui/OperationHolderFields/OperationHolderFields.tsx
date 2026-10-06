import { Col, Form, Row, Typography } from 'antd';
import { Controller, useWatch, type Control, type FieldErrors } from 'react-hook-form';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { ReferenceSelect } from '../../../references';
import { usePeopleAssignedToLocation } from '../../../responsible-people';
import { useSourcePeopleQuery } from '../../api/operation-api';
import {
  changesServiceState,
  hasDestinationFields,
  takesFromSource,
} from '../../model/mechanism-sides';
import type { OperationFormInput, OperationFormValues } from '../../model/operation-form-schema';

type OperationHolderFieldsProps = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<OperationFormInput, any, OperationFormValues>;
  readonly errors: FieldErrors<OperationFormInput>;
  readonly primitive: MovementPrimitive | null;
};

/**
 * §3.2: draws exactly the holder sides the mechanism has — INCOMING only the destination,
 * OUTGOING only the source, TRANSFER both, a state mechanism one holder group (shares spec §5.2):
 * it takes a holder's share and returns it to the same holder. Until an operation type is chosen
 * (`primitive === null`) no side exists yet, so the card shows a hint instead of staying empty.
 */
export function OperationHolderFields({ control, errors, primitive }: OperationHolderFieldsProps) {
  const hasSource = takesFromSource(primitive);
  const hasDestination = hasDestinationFields(primitive);
  const sourceHeading = changesServiceState(primitive)
    ? 'Місце та відповідальна особа'
    : primitive === 'TRANSFER'
      ? 'Звідки'
      : 'Вибуває з';
  const destinationHeading = primitive === 'TRANSFER' ? 'Куди' : 'Надходить до';

  const sourceLocationId = useWatch({ control, name: 'sourceLocationId' });
  const sourcePersonId = useWatch({ control, name: 'sourcePersonId' });
  const destinationLocationId = useWatch({ control, name: 'destinationLocationId' });
  const sourcePeople = useSourcePeopleQuery(sourceLocationId);
  const sourcePeopleWithBalance = sourcePeople.data ? new Set(sourcePeople.data) : undefined;
  // Стара чернетка може тримати особу без залишку в місці: вибір лишається, а причину видно під полем.
  const sourcePersonHasNoBalance =
    sourcePersonId !== '' &&
    sourcePeopleWithBalance !== undefined &&
    !sourcePeopleWithBalance.has(sourcePersonId);
  const destinationAssignedPeople = usePeopleAssignedToLocation(destinationLocationId);

  function helpFor(field: Exclude<keyof OperationFormInput, 'lines'>): string | undefined {
    return errors[field]?.message;
  }

  const sourceFields = hasSource ? (
    <div>
      <Typography.Title level={5} style={{ marginTop: 0 }}>
        {sourceHeading}
      </Typography.Title>
      <Form.Item
        label="Місце зберігання"
        htmlFor="operation-source-location"
        validateStatus={errors.sourceLocationId ? 'error' : ''}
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
        help={sourcePersonHasNoBalance && 'У цьому місці в особи немає майна на залишку'}
        validateStatus={sourcePersonHasNoBalance ? 'warning' : undefined}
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
              disabled={sourceLocationId === ''}
              placeholder={
                sourceLocationId === ''
                  ? 'Спершу оберіть місце зберігання'
                  : 'Без відповідальної особи'
              }
              allowedIds={sourcePeopleWithBalance}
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
        validateStatus={errors.destinationLocationId ? 'error' : ''}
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
              preferred={{
                ids: destinationAssignedPeople,
                label: 'Закріплені за місцем',
                othersLabel: 'Інші особи',
              }}
            />
          )}
        />
      </Form.Item>
    </div>
  ) : null;

  if (primitive === 'TRANSFER') {
    return (
      <Row gutter={16} align="middle" justify="space-between">
        <Col xs={24} lg={11}>
          {sourceFields}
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

  if (primitive === 'OUTGOING' || changesServiceState(primitive)) {
    return <>{sourceFields}</>;
  }

  return (
    <Typography.Text type="secondary">
      Виберіть тип операції, щоб вказати місце та відповідальну особу.
    </Typography.Text>
  );
}
