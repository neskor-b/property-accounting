import { useState } from 'react';
import { EditOutlined } from '@ant-design/icons';
import { Button, Card, Flex, Form, Input, Typography } from 'antd';
import { FormProvider, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { formFieldFor } from '../../../../renderer/lib/components';
import { useSaveFailure } from '../../../../renderer/lib/notifications';
import { useFollowSavedRecord } from '../../../../renderer/lib/use-follow-saved-record';
import { useRenameOperationType } from '../../api/operation-type-api';
import {
  operationTypeNameSchema,
  type OperationTypeNameValues,
} from '../../model/operation-type-create-schema';
import { OperationTypeMechanism } from '../OperationTypeMechanism';

const Field = formFieldFor<OperationTypeNameValues>();

type OperationTypeNameFormProps = {
  readonly operationType: OperationTypeDto;
};

/**
 * The «Основне» card of the operation type card: the name, renamed by an explicit edit and save
 * (a taken name lands on the field), and the fixed mechanism.
 */
export function OperationTypeNameForm({ operationType }: OperationTypeNameFormProps) {
  const [editing, setEditing] = useState(false);
  const rename = useRenameOperationType();
  const defaults = { name: operationType.name };
  const form = useForm<OperationTypeNameValues>({
    resolver: zodResolver(operationTypeNameSchema),
    defaultValues: defaults,
  });
  const followSave = useFollowSavedRecord({
    version: operationType.updatedAt,
    defaults,
    isDirty: form.formState.isDirty,
    reset: form.reset,
  });
  const saveFailure = useSaveFailure({
    setError: form.setError,
    message: 'Не вдалося перейменувати тип операції',
  });

  async function submit(values: OperationTypeNameValues): Promise<void> {
    try {
      await followSave(async () => {
        await rename.mutateAsync({ operationTypeId: operationType.id, name: values.name });
      });
      setEditing(false);
    } catch (error) {
      saveFailure(error, ({ code }) => (code === 'OPERATION_TYPE_NAME_TAKEN' ? 'name' : null));
    }
  }

  return (
    <Card title="Основне">
      <Flex vertical gap={16}>
        {editing ? (
          <FormProvider {...form}>
            <Form layout="vertical" onFinish={() => void form.handleSubmit(submit)()}>
              <Field name="name" id="operation-type-name" label="Назва" required>
                {(field) => <Input id="operation-type-name" autoFocus {...field} />}
              </Field>
              <Flex gap={8} justify="end">
                <Button
                  onClick={() => {
                    form.reset();
                    setEditing(false);
                  }}
                >
                  Скасувати
                </Button>
                <Button
                  type="primary"
                  htmlType="submit"
                  disabled={!form.formState.isDirty}
                  loading={rename.isPending}
                >
                  Зберегти назву
                </Button>
              </Flex>
            </Form>
          </FormProvider>
        ) : (
          <Flex vertical gap={2}>
            <Typography.Text type="secondary">Назва</Typography.Text>
            <Flex justify="space-between" align="center" gap={8}>
              <Typography.Text strong>{operationType.name}</Typography.Text>
              <Button
                type="text"
                size="small"
                aria-label="Перейменувати тип операції"
                icon={<EditOutlined />}
                onClick={() => setEditing(true)}
              />
            </Flex>
          </Flex>
        )}
        <OperationTypeMechanism primitive={operationType.primitive} />
      </Flex>
    </Card>
  );
}
