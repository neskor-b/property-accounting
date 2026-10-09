import { App as AntdApp, Button, Card, Flex, Form, Input, Typography } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { DocumentTypeDto } from '../../../../shared/document-types/contract';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useRenameDocumentType } from '../../api/document-type-api';
import {
  documentTypeNameSchema,
  type DocumentTypeNameValues,
} from '../../model/document-type-forms';

type DocumentTypeNameFormProps = {
  readonly documentType: DocumentTypeDto;
};

export function DocumentTypeNameForm({ documentType }: DocumentTypeNameFormProps) {
  const { notification } = AntdApp.useApp();
  const rename = useRenameDocumentType();
  const {
    control,
    handleSubmit,
    formState: { errors, isDirty },
    setError,
  } = useForm<DocumentTypeNameValues>({
    resolver: zodResolver(documentTypeNameSchema),
    values: { name: documentType.name },
  });

  async function submit(values: DocumentTypeNameValues): Promise<void> {
    try {
      await rename.mutateAsync({ documentTypeId: documentType.id, name: values.name });
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося перейменувати тип документа');
      if (
        failure?.code === 'DOCUMENT_TYPE_NAME_REQUIRED' ||
        failure?.code === 'DOCUMENT_TYPE_NAME_TAKEN'
      ) {
        setError('name', { type: 'server', message: failure.message }, { shouldFocus: true });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося перейменувати тип документа'));
    }
  }

  return (
    <Card title="Назва">
      <Form layout="vertical" onFinish={handleSubmit(submit)}>
        {/* One field, one action next to it: the button sits in the field's row, not under it. */}
        <Flex align="flex-start" gap={8}>
          <Form.Item
            label="Назва типу"
            htmlFor="document-type-name"
            required
            validateStatus={errors.name ? 'error' : undefined}
            help={errors.name?.message}
            style={{ flex: '0 1 480px', marginBottom: 0 }}
          >
            <Controller
              name="name"
              control={control}
              render={({ field }) => <Input id="document-type-name" {...field} />}
            />
          </Form.Item>
          <Button
            type="primary"
            htmlType="submit"
            disabled={!isDirty}
            loading={rename.isPending}
            style={{ marginTop: 30 }}
          >
            Зберегти назву
          </Button>
        </Flex>
      </Form>
      <Typography.Paragraph type="secondary" style={{ margin: '12px 0 0' }}>
        Назва зберігається посиланням: зміну видно й на вже створених документах цього типу.
      </Typography.Paragraph>
    </Card>
  );
}
