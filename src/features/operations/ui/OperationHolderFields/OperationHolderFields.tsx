import { Col, Flex, Form, Row, Typography } from 'antd';
import { useController, useFormContext, useWatch } from 'react-hook-form';
import type { MovementPrimitive } from '../../../../shared/operations/movement';
import { formFieldFor } from '../../../../renderer/lib/components';
import { ReferenceSelect } from '../../../references';
import { usePeopleAssignedToLocation } from '../../../responsible-people';
import { useSourcePeopleQuery } from '../../api/operation-api';
import {
  changesServiceState,
  hasDestinationFields,
  takesFromSource,
} from '../../model/mechanism-sides';
import { mechanismTexts } from '../../model/mechanism-texts';
import type { OperationFormInput } from '../../model/operation-form-schema';

const Field = formFieldFor<OperationFormInput>();

type OperationHolderFieldsProps = {
  readonly primitive: MovementPrimitive | null;
};

/**
 * §3.2: draws exactly the holder sides the mechanism has — INCOMING only the destination,
 * OUTGOING only the source, TRANSFER both, a state mechanism one holder group (shares spec §5.2):
 * it takes a holder's share and returns it to the same holder. Until an operation type is chosen
 * (`primitive === null`) no side exists yet, so the card shows a hint instead of staying empty.
 * Reads the surrounding `FormProvider`.
 */
export function OperationHolderFields({ primitive }: OperationHolderFieldsProps) {
  const { control } = useFormContext<OperationFormInput>();
  const hasSource = takesFromSource(primitive);
  const hasDestination = hasDestinationFields(primitive);
  const { sourceHeading, destinationHeading } = mechanismTexts(primitive);

  const sourceLocationId = useWatch({ control, name: 'sourceLocationId' });
  const sourcePersonId = useWatch({ control, name: 'sourcePersonId' });
  const destinationLocationId = useWatch({ control, name: 'destinationLocationId' });
  const sourcePeople = useSourcePeopleQuery(sourceLocationId);
  const sourcePeopleWithBalance = sourcePeople.data ? new Set(sourcePeople.data) : undefined;
  // An old draft may hold a person with no balance at the place: the choice stays, and the reason is visible under the field.
  const sourcePersonHasNoBalance =
    sourcePersonId !== '' &&
    sourcePeopleWithBalance !== undefined &&
    !sourcePeopleWithBalance.has(sourcePersonId);
  const destinationAssignedPeople = usePeopleAssignedToLocation(destinationLocationId);

  const sourceFields = hasSource ? (
    <div>
      <Typography.Title level={5} style={{ marginTop: 0 }}>
        {sourceHeading}
      </Typography.Title>
      <Flex vertical gap={12}>
        <Field
          name="sourceLocationId"
          id="operation-source-location"
          label="Місце зберігання"
          spacing="none"
        >
          {(field) => (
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
        </Field>
        {/* §4.4: a place without a personally responsible person stays with an empty field, not an
                    invented user. */}
        <SourcePersonField
          sourceHeading={sourceHeading}
          sourceLocationId={sourceLocationId}
          sourcePeopleWithBalance={sourcePeopleWithBalance}
          hasNoBalance={sourcePersonHasNoBalance}
        />
      </Flex>
    </div>
  ) : null;

  const destinationFields = hasDestination ? (
    <div>
      <Typography.Title level={5} style={{ marginTop: 0 }}>
        {destinationHeading}
      </Typography.Title>
      <Flex vertical gap={12}>
        <Field
          name="destinationLocationId"
          id="operation-destination-location"
          label="Місце зберігання"
          spacing="none"
        >
          {(field) => (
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
        </Field>
        <Field
          name="destinationPersonId"
          id="operation-destination-person"
          label="Відповідальна особа"
          spacing="none"
        >
          {(field) => (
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
        </Field>
      </Flex>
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

type SourcePersonFieldProps = {
  readonly sourceHeading: string;
  readonly sourceLocationId: string;
  readonly sourcePeopleWithBalance: ReadonlySet<string> | undefined;
  readonly hasNoBalance: boolean;
};

/**
 * The source's responsible person. A deliberate exception to `FormField`, which renders schema
 * errors only: this field shows a warning status instead (a person without stock in the place), so
 * it keeps its own `Form.Item` and binds the value with `useController` from the form context.
 */
function SourcePersonField({
  sourceHeading,
  sourceLocationId,
  sourcePeopleWithBalance,
  hasNoBalance,
}: SourcePersonFieldProps) {
  const { control } = useFormContext<OperationFormInput>();
  const { field } = useController({ control, name: 'sourcePersonId' });

  return (
    <Form.Item
      label="Відповідальна особа"
      htmlFor="operation-source-person"
      help={hasNoBalance && 'У цьому місці в особи немає майна на залишку'}
      validateStatus={hasNoBalance ? 'warning' : undefined}
      style={{ marginBottom: 0 }}
    >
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
          sourceLocationId === '' ? 'Спершу оберіть місце зберігання' : 'Без відповідальної особи'
        }
        allowedIds={sourcePeopleWithBalance}
      />
    </Form.Item>
  );
}
