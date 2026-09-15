import { App as AntdApp, Form, Input, Modal, Select, Switch, Typography } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { movementPrimitiveLabel } from '../../lib/primitive-label';
import {
  failureNotification,
  publicErrorOf,
} from '../../../../renderer/lib/invoke-accounting-api';

const schema = z.object({
  name: z.string().trim().min(1, 'Назва обовʼязкова'),
  primitive: z.enum(['INCOMING', 'TRANSFER', 'OUTGOING']),
  basisDocumentRequired: z.boolean(),
});

export type OperationTypeCreateValues = z.infer<typeof schema>;

type OperationTypeCreateModalProps = {
  readonly open: boolean;
  readonly confirmLoading: boolean;
  readonly onSubmit: (values: OperationTypeCreateValues) => Promise<void>;
  readonly onCancel: () => void;
};

const primitives: readonly MovementPrimitive[] = ['INCOMING', 'TRANSFER', 'OUTGOING'];

export function OperationTypeCreateModal({
  open,
  confirmLoading,
  onSubmit,
  onCancel,
}: OperationTypeCreateModalProps) {
  const { notification } = AntdApp.useApp();
  const { control, handleSubmit, formState, setError } = useForm<OperationTypeCreateValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', primitive: 'INCOMING', basisDocumentRequired: false },
  });

  async function submit(values: OperationTypeCreateValues): Promise<void> {
    try {
      await onSubmit(values);
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося створити тип операції');
      if (failure?.code === 'OPERATION_TYPE_NAME_TAKEN') {
        setError('name', { type: 'server', message: failure.message }, { shouldFocus: true });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося створити тип операції'));
    }
  }

  return (
    <Modal
      open={open}
      title="Створити тип операції"
      okText="Створити"
      cancelText="Скасувати"
      confirmLoading={confirmLoading}
      onOk={() => void handleSubmit(submit)()}
      onCancel={onCancel}
      destroyOnHidden
    >
      <Form layout="vertical">
        <Form.Item
          label="Назва"
          htmlFor="operation-type-name"
          validateStatus={formState.errors.name ? 'error' : undefined}
          help={formState.errors.name?.message}
        >
          <Controller
            name="name"
            control={control}
            render={({ field }) => <Input id="operation-type-name" {...field} />}
          />
        </Form.Item>
        <Form.Item label="Примітив руху">
          <Controller
            name="primitive"
            control={control}
            render={({ field }) => (
              <Select
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                options={primitives.map((primitive) => ({
                  value: primitive,
                  label: movementPrimitiveLabel(primitive),
                }))}
              />
            )}
          />
          <Typography.Text type="secondary">
            Примітив не змінюється після створення: історичні залишки мають відтворюватися
            однаково завжди. Потрібен інший механізм — створіть новий тип.
          </Typography.Text>
        </Form.Item>
        <Form.Item label="Документ-підстава обовʼязковий">
          <Controller
            name="basisDocumentRequired"
            control={control}
            render={({ field }) => <Switch checked={field.value} onChange={field.onChange} />}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
