import { Card, Flex, Space, Switch, Typography } from 'antd';
import { InfoHint, formFieldFor } from '../../../../renderer/lib/components';
import { documentTypeBasisHint } from '../../model/document-type-basis';
import type { DocumentTypeCardValues } from '../../model/document-type-card-form';

const Field = formFieldFor<DocumentTypeCardValues>();

/** The «Підстава операції» section of the document type card form; saved with the card. */
export function DocumentTypeMovementSwitch() {
  return (
    <Card
      title={
        <Flex align="center" gap={6}>
          Підстава операції
          <InfoHint text={documentTypeBasisHint} />
        </Flex>
      }
    >
      <Field name="causesMovement" id="document-type-causes-movement" spacing="none">
        {(field) => (
          <Space>
            <Switch
              id="document-type-causes-movement"
              aria-label="Може бути підставою операції"
              checked={field.value}
              onChange={field.onChange}
            />
            <Typography.Text>Може бути підставою операції</Typography.Text>
          </Space>
        )}
      </Field>
      <Typography.Paragraph type="secondary" style={{ margin: '12px 0 0' }}>
        Вимкнути цю можливість не можна, якщо документ цього типу вже є підставою проведеної
        операції.
      </Typography.Paragraph>
    </Card>
  );
}
