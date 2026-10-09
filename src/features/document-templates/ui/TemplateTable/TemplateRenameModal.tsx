import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Form, Input, Modal } from 'antd';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import type { TemplateSummaryDto } from '../../../../shared/document-templates/contract';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useTemplateRenameMutation } from '../../api/document-template-api';

const renameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Укажіть назву шаблону')
    .max(200, 'Назва має містити не більше 200 символів'),
});

type RenameValues = z.input<typeof renameSchema>;

export function TemplateRenameModal({
  template,
  onClose,
}: {
  readonly template: TemplateSummaryDto;
  readonly onClose: () => void;
}) {
  const inputId = useId();
  const { notification } = AntdApp.useApp();
  const rename = useTemplateRenameMutation();
  const { control, handleSubmit, formState, setError } = useForm<
    RenameValues,
    unknown,
    z.output<typeof renameSchema>
  >({
    resolver: zodResolver(renameSchema),
    defaultValues: { name: template.name },
  });

  async function submit(values: z.output<typeof renameSchema>): Promise<void> {
    try {
      await rename.mutateAsync({ id: template.id, name: values.name });
      onClose();
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося перейменувати шаблон');
      if (failure?.code === 'TEMPLATE_NAME_INVALID') {
        setError('name', { type: 'server', message: failure.message }, { shouldFocus: true });
      } else {
        notification.error(failureNotification(error, 'Не вдалося перейменувати шаблон'));
      }
    }
  }

  return (
    <Modal
      open
      title="Перейменувати шаблон"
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
          validateStatus={formState.errors.name ? 'error' : undefined}
          help={formState.errors.name?.message}
        >
          <Controller
            name="name"
            control={control}
            render={({ field }) => <Input id={inputId} autoFocus {...field} />}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
