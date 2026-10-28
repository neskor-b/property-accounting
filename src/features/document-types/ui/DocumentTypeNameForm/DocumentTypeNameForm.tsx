import { Card, Input, Typography } from 'antd';
import { formFieldFor } from '../../../../renderer/lib/components';
import type { DocumentTypeCardValues } from '../../model/document-type-card-form';

const Field = formFieldFor<DocumentTypeCardValues>();

/** The «Назва» section of the document type card form; saved with the rest of the card. */
export function DocumentTypeNameForm() {
  return (
    <Card title="Назва">
      <Field name="name" id="document-type-name" label="Назва типу" required spacing="none">
        {(field) => <Input id="document-type-name" style={{ maxWidth: 480 }} {...field} />}
      </Field>
      <Typography.Paragraph type="secondary" style={{ margin: '12px 0 0' }}>
        Назва зберігається посиланням: зміну видно й на вже створених документах цього типу.
      </Typography.Paragraph>
    </Card>
  );
}
