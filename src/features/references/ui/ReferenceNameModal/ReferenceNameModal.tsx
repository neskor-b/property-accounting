import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Form, Input, Modal } from 'antd';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  failureNotification,
  publicErrorOf,
} from '../../../../renderer/lib/invoke-accounting-api';

const referenceNameSchema = z.object({
  name: z.string().trim().min(1, 'Назва довідникового запису є обовʼязковою'),
});

type ReferenceNameFormValues = z.infer<typeof referenceNameSchema>;

type ReferenceNameModalProps = {
  readonly open: boolean;
  readonly title: string;
  readonly okText: string;
  // '' for creation; a caller renaming an existing entry passes its current name.
  readonly initialValue?: string;
  readonly confirmLoading: boolean;
  readonly onSubmit: (name: string) => Promise<void>;
  readonly onCancel: () => void;
};

// Shared by every screen that names a reference entry: creation from a select field, creation and
// renaming from the settings table. It knows nothing about the reference kind or the mutation
// that saves the name — the caller supplies both through props.
//
// `destroyOnHidden` only unmounts the `Modal`'s children, not this component or its RHF state. A
// caller that opens it for more than one target must force a remount per open (for example, with a
// changing `key`) so the form re-seeds from the new `initialValue`.
export function ReferenceNameModal({
  open,
  title,
  okText,
  initialValue = '',
  confirmLoading,
  onSubmit,
  onCancel,
}: ReferenceNameModalProps) {
  const { notification } = AntdApp.useApp();
  const inputId = useId();
  const {
    control,
    formState: { errors },
    handleSubmit,
    setError,
  } = useForm<ReferenceNameFormValues>({
    resolver: zodResolver(referenceNameSchema),
    defaultValues: { name: initialValue },
  });

  async function submit(values: ReferenceNameFormValues): Promise<void> {
    try {
      await onSubmit(values.name);
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося зберегти назву');
      if (
        failure?.code === 'REFERENCE_NAME_REQUIRED' ||
        failure?.code === 'OPERATION_TYPE_NAME_TAKEN' ||
        failure?.code === 'PERSON_ATTRIBUTE_NAME_REQUIRED' ||
        failure?.code === 'PERSON_ATTRIBUTE_NAME_TAKEN'
      ) {
        setError('name', { type: 'server', message: failure.message }, { shouldFocus: true });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося зберегти назву'));
    }
  }

  return (
    <Modal
      open={open}
      title={title}
      okText={okText}
      cancelText="Скасувати"
      confirmLoading={confirmLoading}
      onOk={() => void handleSubmit(submit)()}
      onCancel={onCancel}
      destroyOnHidden
    >
      <Form layout="vertical" onFinish={() => void handleSubmit(submit)()}>
        <Form.Item
          label="Назва"
          htmlFor={inputId}
          validateStatus={errors.name ? 'error' : undefined}
          help={errors.name?.message}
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
