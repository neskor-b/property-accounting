import { App as AntdApp, Flex, Form, Input, Modal, Select, Switch, Typography } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  primitiveGroups,
  primitiveHint,
  primitiveLabel,
} from '../../../../renderer/lib/primitive-label';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';

const schema = z.object({
  name: z.string().trim().min(1, 'Назва обовʼязкова'),
  primitive: z.enum(['INCOMING', 'TRANSFER', 'OUTGOING', 'COMMISSION', 'DECOMMISSION']),
  basisDocumentRequired: z.boolean(),
});

export type OperationTypeCreateValues = z.infer<typeof schema>;

type OperationTypeCreateModalProps = {
  readonly open: boolean;
  /** When set, the mechanism is preselected and cannot be changed. */
  readonly fixedPrimitive?: OperationTypeCreateValues['primitive'];
  readonly confirmLoading: boolean;
  readonly onSubmit: (values: OperationTypeCreateValues) => Promise<void>;
  readonly onCancel: () => void;
};

const primitiveOptions = primitiveGroups.map((group) => ({
  label: group.label,
  options: group.primitives.map((primitive) => ({
    value: primitive,
    label: primitiveLabel(primitive),
  })),
}));

export function OperationTypeCreateModal({
  open,
  fixedPrimitive,
  confirmLoading,
  onSubmit,
  onCancel,
}: OperationTypeCreateModalProps) {
  const { notification } = AntdApp.useApp();
  const { control, handleSubmit, formState, setError } = useForm<OperationTypeCreateValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', primitive: fixedPrimitive ?? 'INCOMING', basisDocumentRequired: false },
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
      <Form layout="vertical" onFinish={() => void handleSubmit(submit)()}>
        <Form.Item
          label="Назва"
          htmlFor="operation-type-name"
          required
          validateStatus={formState.errors.name ? 'error' : undefined}
          help={formState.errors.name?.message}
        >
          <Controller
            name="name"
            control={control}
            render={({ field }) => <Input id="operation-type-name" autoFocus {...field} />}
          />
        </Form.Item>
        <Form.Item label="Механізм" htmlFor="operation-type-primitive" required>
          <Controller
            name="primitive"
            control={control}
            render={({ field }) => (
              <>
                <Select
                  id="operation-type-primitive"
                  value={field.value}
                  onChange={field.onChange}
                  disabled={fixedPrimitive !== undefined}
                  options={primitiveOptions}
                />
                <Typography.Text type="secondary" style={{ display: 'block', marginTop: 8 }}>
                  {primitiveHint(field.value)}
                </Typography.Text>
              </>
            )}
          />
          <Typography.Text type="secondary" style={{ display: 'block', marginTop: 8 }}>
            Механізм не змінюється після створення: історичні залишки мають відтворюватися однаково
            завжди. Потрібен інший механізм — створіть новий тип.
          </Typography.Text>
        </Form.Item>
        <Form.Item>
          <Flex justify="space-between" align="center" gap={16}>
            <label htmlFor="operation-type-basis-required">
              <Typography.Text strong>Документ-підстава обовʼязковий</Typography.Text>
            </label>
            <Controller
              name="basisDocumentRequired"
              control={control}
              render={({ field }) => (
                <Switch
                  id="operation-type-basis-required"
                  checked={field.value}
                  onChange={field.onChange}
                />
              )}
            />
          </Flex>
        </Form.Item>
      </Form>
    </Modal>
  );
}
