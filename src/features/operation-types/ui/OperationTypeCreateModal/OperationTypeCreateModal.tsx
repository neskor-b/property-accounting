import { Alert, Form, Input, Modal, Select, Switch, Typography } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { movementPrimitiveLabel } from '../../lib/primitive-label';

const schema = z.object({
  name: z.string().trim().min(1, 'Назва обовʼязкова'),
  primitive: z.enum(['INCOMING', 'TRANSFER', 'OUTGOING']),
  basisDocumentRequired: z.boolean(),
});

export type OperationTypeCreateValues = z.infer<typeof schema>;

type OperationTypeCreateModalProps = {
  readonly open: boolean;
  readonly confirmLoading: boolean;
  readonly errorMessage: string | null;
  readonly onSubmit: (values: OperationTypeCreateValues) => void;
  readonly onCancel: () => void;
};

const primitives: readonly MovementPrimitive[] = ['INCOMING', 'TRANSFER', 'OUTGOING'];

export function OperationTypeCreateModal({
  open,
  confirmLoading,
  errorMessage,
  onSubmit,
  onCancel,
}: OperationTypeCreateModalProps) {
  const { control, handleSubmit, formState } = useForm<OperationTypeCreateValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', primitive: 'INCOMING', basisDocumentRequired: false },
  });

  return (
    <Modal
      open={open}
      title="Створити тип операції"
      okText="Створити"
      cancelText="Скасувати"
      confirmLoading={confirmLoading}
      onOk={() => void handleSubmit(onSubmit)()}
      onCancel={onCancel}
      destroyOnHidden
    >
      <Form layout="vertical">
        <Form.Item
          label="Назва"
          validateStatus={formState.errors.name ? 'error' : undefined}
          help={formState.errors.name?.message}
        >
          <Controller name="name" control={control} render={({ field }) => <Input {...field} />} />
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
      {errorMessage ? <Alert type="error" showIcon title={errorMessage} /> : null}
    </Modal>
  );
}
