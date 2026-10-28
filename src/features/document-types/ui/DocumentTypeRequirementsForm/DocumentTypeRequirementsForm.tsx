import { Card, Checkbox, Col, Row, Typography } from 'antd';
import { Controller, useFormContext } from 'react-hook-form';
import type { DocumentTypeCardValues } from '../../model/document-type-card-form';

const fields: readonly {
  name: keyof DocumentTypeCardValues['requirements'];
  label: string;
}[] = [
  { name: 'requiresNumber', label: 'Номер документа' },
  { name: 'requiresDocumentDate', label: 'Дата документа' },
  { name: 'requiresRegister', label: 'Журнал реєстрації' },
  { name: 'requiresRegisterEntryNumber', label: 'Номер запису в журналі' },
];

/** The «Обовʼязкові реквізити» section of the document type card form; saved with the card. */
export function DocumentTypeRequirementsForm() {
  const { control } = useFormContext<DocumentTypeCardValues>();
  return (
    <Card title="Обовʼязкові реквізити">
      <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
        Позначені реквізити треба буде заповнити, щоб створити чи зберегти документ цього типу.
      </Typography.Paragraph>
      <Row gutter={[16, 8]} style={{ maxWidth: 560 }}>
        {fields.map((field) => (
          <Col span={12} key={field.name}>
            <Controller
              name={`requirements.${field.name}`}
              control={control}
              render={({ field: controlled }) => (
                <Checkbox
                  checked={controlled.value}
                  onChange={(event) => controlled.onChange(event.target.checked)}
                >
                  {field.label}
                </Checkbox>
              )}
            />
          </Col>
        ))}
      </Row>
    </Card>
  );
}
