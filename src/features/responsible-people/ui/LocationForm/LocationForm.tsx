import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Form, Input, Select } from 'antd';
import { useId, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { z } from 'zod';
import { FormActions, FormSection, formFieldFor } from '../../../../renderer/lib/components';
import { useSaveFailure } from '../../../../renderer/lib/notifications';
import { useFollowSavedRecord } from '../../../../renderer/lib/use-follow-saved-record';
import type { ReferenceDto } from '../../../../shared/references/contract';
import { useUpdateLocation } from '../../api/responsible-people-api';
import { ResponsiblePersonCreateModal } from '../ResponsiblePersonCreateModal/ResponsiblePersonCreateModal';
import type { ResponsiblePersonDto } from '../../../../shared/responsible-people/contract';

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

const Field = formFieldFor<LocationFormValues>();

/** Edits a location and its assignments together. Inline creation saves the person immediately; assignment waits for this form's save. */
export function LocationForm({ location, people, onSaved, onCancel }: Props) {
  const formId = useId();
  const update = useUpdateLocation();
  const [isCreatingPerson, setIsCreatingPerson] = useState(false);
  const assignedIds = people
    .filter((person) => person.locationIds.includes(location.id))
    .map((person) => person.id);
  const defaults = { name: location.name, personIds: assignedIds };
  const form = useForm<LocationFormValues>({
    resolver: zodResolver(locationFormSchema),
    defaultValues: defaults,
  });
  const {
    handleSubmit,
    reset,
    setError,
    getValues,
    setValue,
    formState: { isDirty, isSubmitting },
  } = form;
  const saveFailure = useSaveFailure({ setError, message: 'Не вдалося зберегти місце зберігання' });
  // Assignments arrive through the people query and may change without a new location timestamp.
  const followSavedRecord = useFollowSavedRecord({
    version: JSON.stringify([location.updatedAt, [...assignedIds].sort()]),
    defaults,
    isDirty,
    reset,
  });

  // A new assignment is only an active person and only to an active place; an existing one (even of an inactive person) stays in the list.
  const personOptions = people
    .filter((person) => assignedIds.includes(person.id) || (location.isActive && person.isActive))
    .map((person) => ({
      value: person.id,
      label: person.isActive ? person.name : `${person.name} (неактивна)`,
    }));

  async function submit(values: LocationFormValues): Promise<void> {
    try {
      await followSavedRecord(async () => {
        await update.mutateAsync({
          id: location.id,
          name: values.name,
          personIds: values.personIds,
        });
      });
      onSaved();
    } catch (error) {
      saveFailure(error, ({ code }) => {
        if (code === 'REFERENCE_NAME_REQUIRED') return 'name';
        if (
          code === 'PERSON_LOCATION_INACTIVE' ||
          code === 'PERSON_INACTIVE' ||
          code === 'CATALOG_RECORD_NOT_FOUND'
        )
          return 'personIds';
        return null;
      });
    }
  }

  return (
    <>
      <FormProvider {...form}>
        <Form layout="vertical" onFinish={() => void handleSubmit(submit)()}>
          <FormSection
            title="Місце"
            description="За цією назвою місце обирають в операціях, документах і фільтрах."
          >
            <Field name="name" label="Назва" required id={`${formId}-name`}>
              {(field) => <Input id={`${formId}-name`} autoFocus {...field} />}
            </Field>
          </FormSection>
          <FormSection
            title="Відповідальні особи"
            description="Закріплені особи показуються першими, коли в операції обирають особу для цього місця. На залишки й проведення закріплення не впливає."
          >
            <Field name="personIds" label="Відповідальні особи" id={`${formId}-people`}>
              {(field) => (
                <Select
                  id={`${formId}-people`}
                  mode="multiple"
                  allowClear
                  placeholder="Не закріплено"
                  showSearch={{ optionFilterProp: 'label' }}
                  {...field}
                  options={personOptions}
                />
              )}
            </Field>
            <Button
              disabled={!location.isActive || isSubmitting}
              onClick={() => setIsCreatingPerson(true)}
            >
              Створити особу
            </Button>
          </FormSection>
          <FormActions status={isDirty ? 'Є незбережені зміни' : null}>
            {isDirty ? (
              <Button disabled={isSubmitting} onClick={() => reset()}>
                Скасувати зміни
              </Button>
            ) : null}
            <Button disabled={isSubmitting} onClick={onCancel}>
              Закрити
            </Button>
            <Button type="primary" htmlType="submit" loading={isSubmitting}>
              Зберегти
            </Button>
          </FormActions>
        </Form>
      </FormProvider>
      {isCreatingPerson ? (
        <ResponsiblePersonCreateModal
          onSaved={(personId) => {
            setValue('personIds', [...new Set([...getValues('personIds'), personId])], {
              shouldDirty: true,
              shouldValidate: true,
            });
            setIsCreatingPerson(false);
          }}
          onCancel={() => setIsCreatingPerson(false)}
        />
      ) : null}
    </>
  );
}
