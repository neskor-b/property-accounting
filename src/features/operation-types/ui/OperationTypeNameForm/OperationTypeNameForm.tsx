import { useState } from 'react';
import { EditOutlined } from '@ant-design/icons';
import { Button, Card, Col, Flex, Form, Input, Row } from 'antd';
import { OperationTypeMechanism } from '../OperationTypeMechanism';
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

const Field = formFieldFor<OperationTypeNameValues>();

type OperationTypeNameFormProps = {
  readonly operationType: OperationTypeDto;
};

/** The «Назва» section of the operation type card: renames the type; a taken name lands on the field. */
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
    <Card styles={{ body: { padding: 16 } }}>
      <Row gutter={[16, 16]}>
        <Col xs={24} md={12}>
          <FormProvider {...form}>
            <Form layout="vertical" onFinish={() => void form.handleSubmit(submit)()}>
              <Field name="name" id="operation-type-name" label="Назва" required spacing="none">
                {(field) => (
                  <Input
                    id="operation-type-name"
                    {...field}
                    readOnly={!editing}
                    suffix={
                      !editing ? (
                        <Button
                          type="text"
                          size="small"
                          aria-label="Редагувати назву типу операції"
                          icon={<EditOutlined />}
                          onClick={() => setEditing(true)}
                        />
                      ) : null
                    }
                  />
                )}
              </Field>
              {editing ? (
                <Flex gap={8} style={{ marginTop: 8 }}>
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
              ) : null}
            </Form>
          </FormProvider>
        </Col>
        <Col xs={24} md={12}>
          <OperationTypeMechanism primitive={operationType.primitive} />
        </Col>
      </Row>
    </Card>
  );
}
