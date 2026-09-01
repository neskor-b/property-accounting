import { Alert, Checkbox, Flex, Form, Input, Modal, Switch, Typography } from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  documentTypeCreateSchema,
  type DocumentTypeCreateValues,
} from '../../model/document-type-forms';

type DocumentTypeCreateModalProps = {
  readonly open: boolean;
  readonly confirmLoading: boolean;
  readonly errorMessage: string | null;
  readonly onSubmit: (values: DocumentTypeCreateValues) => void;
  readonly onCancel: () => void;
};

const requirementFields = [
  { name: 'requirements.requiresNumber', label: 'Номер документа' },
  { name: 'requirements.requiresDocumentDate', label: 'Дата документа' },
  { name: 'requirements.requiresRegister', label: 'Журнал реєстрації' },
  { name: 'requirements.requiresRegisterEntryNumber', label: 'Номер запису в журналі' },
] as const;

export function DocumentTypeCreateModal({
  open,
  confirmLoading,
  errorMessage,
  onSubmit,
  onCancel,
}: DocumentTypeCreateModalProps) {
  const { control, handleSubmit, formState } = useForm<DocumentTypeCreateValues>({
    resolver: zodResolver(documentTypeCreateSchema),
    defaultValues: {
      name: '',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: true,
        requiresRegisterEntryNumber: true,
      },
    },
  });

  return (
    <Modal
      open={open}
      title="Створити тип документа"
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
        <Form.Item label="Спричиняє рух майна">
          <Controller
            name="causesMovement"
            control={control}
            render={({ field }) => <Switch checked={field.value} onChange={field.onChange} />}
          />
        </Form.Item>
        <Form.Item label="Обовʼязкові реквізити">
          <Flex vertical gap="small">
            {requirementFields.map((requirement) => (
              <Controller
                key={requirement.name}
                name={requirement.name}
                control={control}
                render={({ field }) => (
                  <Checkbox
                    checked={field.value}
                    onChange={(event) => field.onChange(event.target.checked)}
                  >
                    {requirement.label}
                  </Checkbox>
                )}
              />
            ))}
          </Flex>
        </Form.Item>
      </Form>
      <Typography.Text type="secondary">
        Маршрут статусів налаштовується на картці типу одразу після створення: типом без жодного
        статусу документи створювати не можна.
      </Typography.Text>
      {errorMessage ? (
        <Alert type="error" showIcon title={errorMessage} style={{ marginTop: 16 }} />
      ) : null}
    </Modal>
  );
}
