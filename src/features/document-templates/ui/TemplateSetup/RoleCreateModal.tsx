import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Form, Input, Modal } from 'antd';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import type { TemplateRoleDto } from '../../../../shared/document-templates/contract';
import { useTemplateRoleCreateMutation } from '../../api/document-template-api';

const roleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Укажіть назву учасника')
    .max(100, 'Назва має містити не більше 100 символів'),
});

type RoleValues = z.input<typeof roleSchema>;
type RoleOutput = z.output<typeof roleSchema>;

export function RoleCreateModal({
  templateId,
  list,
  onClose,
  onCreated,
}: {
  readonly templateId: string;
  readonly list: string | null;
  readonly onClose: () => void;
  readonly onCreated?: (role: TemplateRoleDto) => void;
}) {
  const nameId = useId();
  const { notification } = AntdApp.useApp();
  const create = useTemplateRoleCreateMutation(templateId);
  const { control, handleSubmit, formState, setError } = useForm<RoleValues, unknown, RoleOutput>({
    resolver: zodResolver(roleSchema),
    defaultValues: { name: '' },
  });

  async function submit(values: RoleOutput): Promise<void> {
    try {
      const role = await create.mutateAsync({ list, name: values.name });
      if (onCreated) onCreated(role);
      else onClose();
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося додати учасника');
      if (
        failure?.code === 'TEMPLATE_ROLE_NAME_INVALID' ||
        failure?.code === 'TEMPLATE_ROLE_NAME_TAKEN'
      ) {
        setError('name', { type: 'server', message: failure.message }, { shouldFocus: true });
      } else {
        notification.error(failureNotification(error, 'Не вдалося додати учасника'));
      }
    }
  }

  return (
    <Modal
      open
      title="Новий учасник"
      okText="Створити"
      cancelText="Скасувати"
      confirmLoading={create.isPending}
      onOk={() => void handleSubmit(submit)()}
      onCancel={() => {
        if (!create.isPending) onClose();
      }}
      cancelButtonProps={{ disabled: create.isPending }}
      destroyOnHidden
    >
      <Form layout="vertical" onFinish={handleSubmit(submit)}>
        <Form.Item
          label="Назва"
          htmlFor={nameId}
          validateStatus={formState.errors.name ? 'error' : undefined}
          help={
            formState.errors.name?.message ?? 'Хто в документі: наприклад, Здав, Прийняв, Начальник'
          }
          style={{ marginBottom: 0 }}
        >
          <Controller
            name="name"
            control={control}
            render={({ field }) => (
              <Input id={nameId} autoFocus placeholder="Наприклад, Отримувач" {...field} />
            )}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
