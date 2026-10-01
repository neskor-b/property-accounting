import { App as AntdApp, Button, Card, Checkbox, Col, Form, Row, Typography } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { DocumentTypeDto } from '../../../../shared/contracts';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { useSetDocumentTypeRequiredFields } from '../../api/document-type-api';
import {
  documentTypeRequirementsSchema,
  type DocumentTypeRequirementsValues,
} from '../../model/document-type-forms';

type DocumentTypeRequirementsFormProps = {
  readonly documentType: DocumentTypeDto;
};

const fields: readonly { name: keyof DocumentTypeRequirementsValues; label: string }[] = [
  { name: 'requiresNumber', label: 'Номер документа' },
  { name: 'requiresDocumentDate', label: 'Дата документа' },
  { name: 'requiresRegister', label: 'Журнал реєстрації' },
  { name: 'requiresRegisterEntryNumber', label: 'Номер запису в журналі' },
];

export function DocumentTypeRequirementsForm({ documentType }: DocumentTypeRequirementsFormProps) {
  const { notification } = AntdApp.useApp();
  const requiredFields = useSetDocumentTypeRequiredFields();
  const {
    control,
    handleSubmit,
    formState: { isDirty },
  } = useForm<DocumentTypeRequirementsValues>({
    resolver: zodResolver(documentTypeRequirementsSchema),
    values: {
      requiresNumber: documentType.requiresNumber,
      requiresDocumentDate: documentType.requiresDocumentDate,
      requiresRegister: documentType.requiresRegister,
      requiresRegisterEntryNumber: documentType.requiresRegisterEntryNumber,
    },
  });

  async function submit(values: DocumentTypeRequirementsValues): Promise<void> {
    try {
      await requiredFields.mutateAsync({ documentTypeId: documentType.id, requirements: values });
    } catch (error) {
      notification.error(
        failureNotification(error, 'Не вдалося зберегти обовʼязкові реквізити'),
      );
    }
  }

  return (
    <Card title="Обовʼязкові реквізити">
      <Form
        layout="vertical"
        onFinish={handleSubmit(submit)}
      >
        <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
          Позначені реквізити треба буде заповнити, щоб створити чи зберегти документ цього типу.
        </Typography.Paragraph>
        <Row gutter={[16, 8]} style={{ marginBottom: 16, maxWidth: 560 }}>
          {fields.map((field) => (
            <Col span={12} key={field.name}>
              <Controller
                name={field.name}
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
        <Button
          type="primary"
          htmlType="submit"
          disabled={!isDirty}
          loading={requiredFields.isPending}
        >
          Зберегти реквізити
        </Button>
      </Form>
    </Card>
  );
}
