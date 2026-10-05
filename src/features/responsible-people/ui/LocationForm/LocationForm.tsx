import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Button, Card, Form, Input } from 'antd';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { FormActions, FormSection } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import type { ReferenceDto } from '../../../../shared/contracts';
import { useRenameReference } from '../../../references';

type Props = {
  readonly location: ReferenceDto;
  readonly onSaved: () => void;
  readonly onCancel: () => void;
};

const locationFormSchema = z.object({
  name: z.string().trim().min(1, 'Назва є обовʼязковою'),
});

type LocationFormValues = z.infer<typeof locationFormSchema>;

// Поки в місця один реквізит — назва; форма вже розбита на секції, щоб нові поля додавалися поруч, як у картки особи.
export function LocationForm({ location, onSaved, onCancel }: Props) {
  const { notification } = AntdApp.useApp();
  const formId = useId();
  const rename = useRenameReference('LOCATION');
  const { control, handleSubmit, reset, setError, formState: { errors, isDirty } } = useForm<LocationFormValues>({
    resolver: zodResolver(locationFormSchema),
    defaultValues: { name: location.name },
  });

  async function submit(values: LocationFormValues): Promise<void> {
    try {
      await rename.mutateAsync({ id: location.id, name: values.name });
      onSaved();
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося зберегти місце зберігання');
      if (failure?.code === 'REFERENCE_NAME_REQUIRED') {
        setError('name', { type: 'server', message: failure.message }, { shouldFocus: true });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося зберегти місце зберігання'));
    }
  }

  return (
    <Form layout="vertical" onFinish={() => void handleSubmit(submit)()}>
      <Card>
        <FormSection title="Місце" description="За цією назвою місце обирають в операціях, документах і фільтрах.">
          <Form.Item
            label="Назва"
            required
            htmlFor={`${formId}-name`}
            validateStatus={errors.name ? 'error' : undefined}
            help={errors.name?.message}
          >
            <Controller name="name" control={control} render={({ field }) => <Input id={`${formId}-name`} autoFocus {...field} />} />
          </Form.Item>
        </FormSection>
        <FormActions status={isDirty ? 'Є незбережені зміни' : null}>
          {isDirty ? <Button onClick={() => reset()}>Скасувати зміни</Button> : null}
          <Button onClick={onCancel}>Закрити</Button>
          <Button type="primary" htmlType="submit" loading={rename.isPending}>Зберегти</Button>
        </FormActions>
      </Card>
    </Form>
  );
}
