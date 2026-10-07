import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Button, Card, Form, Input, Select } from 'antd';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { FormActions, FormSection } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import type { ReferenceDto, ResponsiblePersonDto } from '../../../../shared/contracts';
import { useUpdateLocation } from '../../api/responsible-people-api';

type Props = {
  readonly location: ReferenceDto;
  // All people, including inactive: an inactive person assigned to the place is visible and can be unassigned.
  readonly people: readonly ResponsiblePersonDto[];
  readonly onSaved: () => void;
  readonly onCancel: () => void;
};

const locationFormSchema = z.object({
  name: z.string().trim().min(1, 'Назва є обовʼязковою'),
  personIds: z.array(z.string()),
});

type LocationFormValues = z.infer<typeof locationFormSchema>;

// The form is split into sections so that new place fields are added alongside, as in the person card.
export function LocationForm({ location, people, onSaved, onCancel }: Props) {
  const { notification } = AntdApp.useApp();
  const formId = useId();
  const update = useUpdateLocation();
  const assignedIds = people.filter((person) => person.locationIds.includes(location.id)).map((person) => person.id);
  const { control, handleSubmit, reset, setError, formState: { errors, isDirty } } = useForm<LocationFormValues>({
    resolver: zodResolver(locationFormSchema),
    defaultValues: { name: location.name, personIds: assignedIds },
  });

  // A new assignment is only an active person and only to an active place; an existing one (even of an inactive person) stays in the list.
  const personOptions = people
    .filter((person) => assignedIds.includes(person.id) || (location.isActive && person.isActive))
    .map((person) => ({ value: person.id, label: person.isActive ? person.name : `${person.name} (неактивна)` }));

  async function submit(values: LocationFormValues): Promise<void> {
    try {
      await update.mutateAsync({ id: location.id, name: values.name, personIds: values.personIds });
      onSaved();
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося зберегти місце зберігання');
      if (failure?.code === 'REFERENCE_NAME_REQUIRED') {
        setError('name', { type: 'server', message: failure.message }, { shouldFocus: true });
        return;
      }
      if (failure?.code === 'PERSON_LOCATION_INACTIVE' || failure?.code === 'PERSON_INACTIVE' || failure?.code === 'CATALOG_RECORD_NOT_FOUND') {
        setError('personIds', { type: 'server', message: failure.message });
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
        <FormSection
          title="Відповідальні особи"
          description="Закріплені особи показуються першими, коли в операції обирають особу для цього місця. На залишки й проведення закріплення не впливає."
        >
          <Form.Item
            label="Відповідальні особи"
            htmlFor={`${formId}-people`}
            validateStatus={errors.personIds ? 'error' : undefined}
            help={errors.personIds?.message}
          >
            <Controller
              name="personIds"
              control={control}
              render={({ field }) => (
                <Select
                  id={`${formId}-people`}
                  mode="multiple"
                  allowClear
                  placeholder="Не закріплено"
                  showSearch={{ optionFilterProp: 'label' }}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  options={personOptions}
                />
              )}
            />
          </Form.Item>
        </FormSection>
        <FormActions status={isDirty ? 'Є незбережені зміни' : null}>
          {isDirty ? <Button onClick={() => reset()}>Скасувати зміни</Button> : null}
          <Button onClick={onCancel}>Закрити</Button>
          <Button type="primary" htmlType="submit" loading={update.isPending}>Зберегти</Button>
        </FormActions>
      </Card>
    </Form>
  );
}
