import { Alert, Button, Card, Checkbox, Flex, Form } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { DocumentTypeDto } from '../../../../shared/contracts';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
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
  const requiredFields = useSetDocumentTypeRequiredFields();
  const { control, handleSubmit } = useForm<DocumentTypeRequirementsValues>({
    resolver: zodResolver(documentTypeRequirementsSchema),
    values: {
      requiresNumber: documentType.requiresNumber,
      requiresDocumentDate: documentType.requiresDocumentDate,
      requiresRegister: documentType.requiresRegister,
      requiresRegisterEntryNumber: documentType.requiresRegisterEntryNumber,
    },
  });
  const failure = publicErrorOf(requiredFields.error, 'Не вдалося зберегти обовʼязкові реквізити');

  return (
    <Card title="Обовʼязкові реквізити">
      <Form
        layout="vertical"
        onFinish={() =>
          void handleSubmit((values) =>
            requiredFields
              .mutateAsync({ documentTypeId: documentType.id, requirements: values })
              .catch(() => undefined),
          )()
        }
      >
        <Flex vertical gap="small" style={{ marginBottom: 16 }}>
          {fields.map((field) => (
            <Controller
              key={field.name}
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
          ))}
        </Flex>
        <Button type="primary" htmlType="submit" loading={requiredFields.isPending}>
          Зберегти реквізити
        </Button>
        {failure ? (
          <Alert type="error" showIcon title={failure.message} style={{ marginTop: 16 }} />
        ) : null}
      </Form>
    </Card>
  );
}
