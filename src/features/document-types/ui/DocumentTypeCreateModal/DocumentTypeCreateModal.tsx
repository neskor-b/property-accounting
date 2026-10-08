import {
  App as AntdApp,
  Checkbox,
  Col,
  Flex,
  Form,
  Input,
  Modal,
  Row,
  Switch,
  Typography,
} from 'antd';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { InfoHint } from '../../../../renderer/lib/components';
import { documentTypeBasisHint } from '../../model/document-type-basis';
import {
  documentTypeCreateSchema,
  type DocumentTypeCreateValues,
} from '../../model/document-type-forms';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';

type DocumentTypeCreateModalProps = {
  readonly open: boolean;
  readonly confirmLoading: boolean;
  readonly onSubmit: (values: DocumentTypeCreateValues) => Promise<void>;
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
  onSubmit,
  onCancel,
}: DocumentTypeCreateModalProps) {
  const { notification } = AntdApp.useApp();
  const { control, handleSubmit, formState, setError } = useForm<DocumentTypeCreateValues>({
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

  async function submit(values: DocumentTypeCreateValues): Promise<void> {
    try {
      await onSubmit(values);
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося створити тип документа');
      if (
        failure?.code === 'DOCUMENT_TYPE_NAME_REQUIRED' ||
        failure?.code === 'DOCUMENT_TYPE_NAME_TAKEN'
      ) {
        setError('name', { type: 'server', message: failure.message }, { shouldFocus: true });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося створити тип документа'));
    }
  }

  return (
    <Modal
      open={open}
      title="Створити тип документа"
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
          htmlFor="document-type-name"
          required
          validateStatus={formState.errors.name ? 'error' : undefined}
          help={formState.errors.name?.message}
        >
          <Controller
            name="name"
            control={control}
            render={({ field }) => (
              <Input
                id="document-type-name"
                autoFocus
                placeholder="Напр. Акт приймання"
                {...field}
              />
            )}
          />
        </Form.Item>
        {/* The switch sits in the row with what it enables, not under a separate label: this way it reads
                    as a yes/no statement, and the explanation stands next to it. */}
        <Form.Item>
          <Flex justify="space-between" align="flex-start" gap={16}>
            <label htmlFor="document-type-causes-movement">
              <Typography.Text strong>Може бути підставою операції</Typography.Text>{' '}
              <InfoHint text={documentTypeBasisHint} />
              <br />
              <Typography.Text type="secondary">
                Лише такий тип можна обрати підставою операції.
              </Typography.Text>
            </label>
            <Controller
              name="causesMovement"
              control={control}
              render={({ field }) => (
                <Switch
                  id="document-type-causes-movement"
                  checked={field.value}
                  onChange={field.onChange}
                />
              )}
            />
          </Flex>
        </Form.Item>
        <Form.Item label="Обовʼязкові реквізити">
          <Row gutter={[16, 8]}>
            {requirementFields.map((requirement) => (
              <Col span={12} key={requirement.name}>
                <Controller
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
              </Col>
            ))}
          </Row>
        </Form.Item>
      </Form>
      <Typography.Text type="secondary">
        Маршрут статусів налаштовується на картці типу одразу після створення: типом без жодного
        статусу документи створювати не можна.
      </Typography.Text>
    </Modal>
  );
}
