import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Form, Input, Modal } from 'antd';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import type { GeneratedDocumentSummaryDto } from '../../../../shared/document-templates/contract';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useGeneratedDocumentRenameMutation } from '../../api/document-template-api';

const renameSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Укажіть назву документа')
    .max(200, 'Назва має містити не більше 200 символів'),
});

export function GeneratedDocumentRenameModal({
  document,
  onClose,
}: {
  readonly document: GeneratedDocumentSummaryDto;
  readonly onClose: () => void;
}) {
  const inputId = useId();
  const { notification } = AntdApp.useApp();
  const rename = useGeneratedDocumentRenameMutation();
  const { control, handleSubmit, formState, setError } = useForm<
    z.input<typeof renameSchema>,
    unknown,
    z.output<typeof renameSchema>
  >({
    resolver: zodResolver(renameSchema),
    defaultValues: { title: document.title },
  });

  async function submit(values: z.output<typeof renameSchema>): Promise<void> {
    try {
      await rename.mutateAsync({ id: document.id, title: values.title });
      onClose();
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося перейменувати документ');
      if (failure?.code === 'GENERATED_DOCUMENT_TITLE_INVALID') {
        setError('title', { type: 'server', message: failure.message }, { shouldFocus: true });
      } else {
        notification.error(failureNotification(error, 'Не вдалося перейменувати документ'));
      }
    }
  }

  return (
    <Modal
      open
      title="Перейменувати сформований документ"
      okText="Зберегти"
      cancelText="Скасувати"
      confirmLoading={rename.isPending}
      onOk={() => void handleSubmit(submit)()}
      onCancel={onClose}
      destroyOnHidden
    >
      <Form layout="vertical" onFinish={handleSubmit(submit)}>
        <Form.Item
          label="Назва"
          htmlFor={inputId}
          validateStatus={formState.errors.title ? 'error' : undefined}
          help={formState.errors.title?.message}
        >
          <Controller
            name="title"
            control={control}
            render={({ field }) => <Input id={inputId} autoFocus {...field} />}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
