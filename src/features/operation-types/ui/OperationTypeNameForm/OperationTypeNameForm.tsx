import { Button, Card, Flex, Form, Input } from 'antd';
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
    } catch (error) {
      saveFailure(error, ({ code }) => (code === 'OPERATION_TYPE_NAME_TAKEN' ? 'name' : null));
    }
  }

  return (
    <Card title="Назва">
      <FormProvider {...form}>
        <Form layout="vertical" onFinish={() => void form.handleSubmit(submit)()}>
          {/* One field, one action next to it: the button sits in the field's row, not under it. */}
          <Flex align="flex-start" gap={8}>
            <div style={{ flex: '0 1 480px' }}>
              <Field
                name="name"
                id="operation-type-name"
                label="Назва типу"
                required
                spacing="none"
              >
                {(field) => <Input id="operation-type-name" {...field} />}
              </Field>
            </div>
            <Button
              type="primary"
              htmlType="submit"
              disabled={!form.formState.isDirty}
              loading={rename.isPending}
              style={{ marginTop: 30 }}
            >
              Зберегти
            </Button>
          </Flex>
        </Form>
      </FormProvider>
    </Card>
  );
}
