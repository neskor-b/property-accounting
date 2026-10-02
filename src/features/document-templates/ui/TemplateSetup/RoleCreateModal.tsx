import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Form, Input, Modal, Segmented } from 'antd';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useTemplateRoleCreateMutation } from '../../api/document-template-api';

const roleSchema = z.object({
  name: z.string().trim().min(1, 'Укажіть назву ролі').max(100, 'Назва має містити не більше 100 символів'),
  kind: z.enum(['PERSON', 'INVENTORY']),
});

type RoleValues = z.input<typeof roleSchema>;
type RoleOutput = z.output<typeof roleSchema>;

const kindOptions = [{ label: 'Особа', value: 'PERSON' }, { label: 'Майно', value: 'INVENTORY' }];

export function RoleCreateModal({ templateId, list, onClose }: {
  readonly templateId: string;
  readonly list: string | null;
  readonly onClose: () => void;
}) {
  const nameId = useId();
  const kindId = useId();
  const { notification } = AntdApp.useApp();
  const create = useTemplateRoleCreateMutation(templateId);
  const { control, handleSubmit, formState, setError } = useForm<RoleValues, unknown, RoleOutput>({
    resolver: zodResolver(roleSchema),
    defaultValues: { name: '', kind: 'PERSON' },
  });

  async function submit(values: RoleOutput): Promise<void> {
    try {
      await create.mutateAsync({ list, name: values.name, kind: values.kind });
      onClose();
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося створити роль');
      if (failure?.code === 'TEMPLATE_ROLE_NAME_INVALID' || failure?.code === 'TEMPLATE_ROLE_NAME_TAKEN') {
        setError('name', { type: 'server', message: failure.message }, { shouldFocus: true });
      } else {
        notification.error(failureNotification(error, 'Не вдалося створити роль'));
      }
    }
  }

  return (
    <Modal
      open
      title="Нова роль"
      okText="Створити"
      cancelText="Скасувати"
      confirmLoading={create.isPending}
      onOk={() => void handleSubmit(submit)()}
      onCancel={onClose}
      destroyOnHidden
    >
      <Form layout="vertical" onFinish={handleSubmit(submit)}>
        <Form.Item
          label="Назва"
          htmlFor={nameId}
          validateStatus={formState.errors.name ? 'error' : undefined}
          help={formState.errors.name?.message}
        >
          <Controller name="name" control={control} render={({ field }) => <Input id={nameId} autoFocus placeholder="Наприклад, Здав" {...field} />} />
        </Form.Item>
        <Form.Item label="Хто або що" htmlFor={kindId} style={{ marginBottom: 0 }}>
          <Controller name="kind" control={control} render={({ field }) => <Segmented id={kindId} options={kindOptions} {...field} />} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
