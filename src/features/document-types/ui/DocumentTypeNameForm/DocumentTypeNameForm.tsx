import { Alert, Button, Card, Form, Input } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { DocumentTypeDto } from '../../../../shared/contracts';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useRenameDocumentType } from '../../api/document-type-api';
import {
  documentTypeNameSchema,
  type DocumentTypeNameValues,
} from '../../model/document-type-forms';

type DocumentTypeNameFormProps = {
  readonly documentType: DocumentTypeDto;
};

export function DocumentTypeNameForm({ documentType }: DocumentTypeNameFormProps) {
  const rename = useRenameDocumentType();
  const { control, handleSubmit, formState } = useForm<DocumentTypeNameValues>({
    resolver: zodResolver(documentTypeNameSchema),
    values: { name: documentType.name },
  });
  const failure = publicErrorOf(rename.error, 'Не вдалося перейменувати тип документа');

  return (
    <Card title="Назва">
      <Form
        layout="vertical"
        onFinish={() =>
          void handleSubmit((values) =>
            rename
              .mutateAsync({ documentTypeId: documentType.id, name: values.name })
              .catch(() => undefined),
          )()
        }
      >
        <Form.Item
          label="Назва типу"
          validateStatus={formState.errors.name ? 'error' : undefined}
          help={formState.errors.name?.message}
        >
          <Controller name="name" control={control} render={({ field }) => <Input {...field} />} />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={rename.isPending}>
          Зберегти назву
        </Button>
        {failure ? (
          <Alert type="error" showIcon title={failure.message} style={{ marginTop: 16 }} />
        ) : null}
      </Form>
      <Alert
        type="info"
        showIcon
        style={{ marginTop: 16 }}
        title="Назва зберігається посиланням: зміна видно й на вже створених документах цього типу."
      />
    </Card>
  );
}
