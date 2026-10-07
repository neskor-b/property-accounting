import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Button, Card, Col, Form, Input, Radio, Row, Select, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { FormActions, FormSection } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import type { PersonAttributeDto, ResponsiblePersonDto } from '../../../../shared/contracts';
import { useReferenceOptions } from '../../../references';
import { useCreateResponsiblePerson, useUpdateResponsiblePerson } from '../../api/responsible-people-api';
import { genderLabels } from '../../model/person-copy';

// What each option means: how the full name is declined in documents depends on it.
const genderHints = {
  AUTO: 'Рід визначається за іменем і по батькові; якщо не вдалося — чоловічі правила й попередження.',
  MASCULINE: 'ПІБ завжди відмінюється за чоловічими правилами.',
  FEMININE: 'ПІБ завжди відмінюється за жіночими правилами.',
} as const;

type Props = {
  // `null` means creating a new person.
  readonly person: ResponsiblePersonDto | null;
  // Only active requisites, in the given order: each has a field.
  readonly attributes: readonly PersonAttributeDto[];
  readonly onSaved: (personId: string) => void;
  readonly onCancel: () => void;
};

const personFormSchema = z.object({
  name: z.string().trim().min(1, 'ПІБ є обовʼязковим'),
  gender: z.enum(['AUTO', 'MASCULINE', 'FEMININE']),
  attributeValues: z.record(z.string(), z.string()),
  locationIds: z.array(z.string()),
});

type PersonFormValues = z.infer<typeof personFormSchema>;

const genderValues = ['AUTO', 'MASCULINE', 'FEMININE'] as const;

// The page mounts the form when the person and requisites are already loaded: `defaultValues` is taken from the person.
export function ResponsiblePersonForm({ person, attributes, onSaved, onCancel }: Props) {
  const { notification } = AntdApp.useApp();
  const formId = useId();
  const create = useCreateResponsiblePerson();
  const update = useUpdateResponsiblePerson();
  const { control, handleSubmit, reset, setError, formState: { errors, isDirty } } = useForm<PersonFormValues>({
    resolver: zodResolver(personFormSchema),
    defaultValues: {
      name: person?.name ?? '',
      gender: person?.gender ?? 'AUTO',
      attributeValues: Object.fromEntries(attributes.map((attribute) => [
        attribute.id,
        person?.attributeValues.find((entry) => entry.attributeId === attribute.id)?.value ?? '',
      ])),
      locationIds: [...(person?.locationIds ?? [])],
    },
  });
  const locations = useReferenceOptions('LOCATION');
  // An inactive place stays in the list only if the person is already assigned to it: the backend rejects a new assignment
  // to a deactivated place, while an existing one does not prevent saving other changes.
  const locationOptions = (locations.data ?? [])
    .filter((location) => location.isActive || person?.locationIds.includes(location.id))
    .map((location) => ({ value: location.id, label: location.isActive ? location.name : `${location.name} (неактивне)` }));

  async function submit(values: PersonFormValues): Promise<void> {
    const request = { name: values.name, gender: values.gender === 'AUTO' ? null : values.gender, attributeValues: values.attributeValues, locationIds: values.locationIds };
    try {
      if (person) {
        await update.mutateAsync({ id: person.id, ...request });
        onSaved(person.id);
      } else {
        onSaved((await create.mutateAsync(request)).id);
      }
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося зберегти відповідальну особу');
      if (failure?.code === 'REFERENCE_NAME_REQUIRED') {
        setError('name', { type: 'server', message: failure.message }, { shouldFocus: true });
        return;
      }
      if (failure?.code === 'PERSON_LOCATION_NOT_FOUND' || failure?.code === 'PERSON_LOCATION_INACTIVE') {
        setError('locationIds', { type: 'server', message: failure.message });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося зберегти відповідальну особу'));
    }
  }

  const gender = useWatch({ control, name: 'gender' });

  return (
    // The card wrapping the form is provided by the page in another feature; here, as on the document form: the action strip inside the card.
    <Form layout="vertical" onFinish={() => void handleSubmit(submit)()}>
      <Card>
        <FormSection title="Особа" description="За цим ім'ям особу обирають в операціях і документах з шаблонів.">
          <Form.Item
            label="ПІБ"
            required
            htmlFor={`${formId}-name`}
            validateStatus={errors.name ? 'error' : undefined}
            help={errors.name?.message}
            extra="Прізвище, ім'я, по батькові — у цьому порядку: так ПІБ відмінюється точніше."
          >
            <Controller name="name" control={control} render={({ field }) => <Input id={`${formId}-name`} autoFocus {...field} />} />
          </Form.Item>
          <Form.Item label="Стать (для відмінювання)" extra={genderHints[gender]}>
            <Controller
              name="gender"
              control={control}
              render={({ field }) => (
                <Radio.Group
                  value={field.value}
                  onChange={field.onChange}
                  optionType="button"
                  buttonStyle="solid"
                  aria-label="Стать для відмінювання"
                  options={genderValues.map((value) => ({ value, label: genderLabels[value] }))}
                />
              )}
            />
          </Form.Item>
          <Form.Item
            label="Місця зберігання"
            htmlFor={`${formId}-locations`}
            validateStatus={errors.locationIds ? 'error' : undefined}
            help={errors.locationIds?.message}
            extra="Підказка при виборі особи в операціях: особи, закріплені за місцем, показуються першими. На залишки не впливає."
          >
            <Controller
              name="locationIds"
              control={control}
              render={({ field }) => (
                <Select
                  id={`${formId}-locations`}
                  mode="multiple"
                  allowClear
                  placeholder="Не закріплено"
                  loading={locations.isLoading}
                  showSearch={{ optionFilterProp: 'label' }}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  options={locationOptions}
                />
              )}
            />
          </Form.Item>
        </FormSection>
        <FormSection title="Реквізити" description="Додаткові дані особи: їх можна показувати в таблиці осіб і підставляти в документи з шаблонів.">
          {attributes.length === 0 ? (
            <Typography.Text type="secondary">
              Реквізитів ще немає. Додайте їх кнопкою «Реквізити» на <Link to="/settings" search={{ tab: 'persons' }}>вкладці осіб</Link>.
            </Typography.Text>
          ) : (
            <Row gutter={16}>
              {attributes.map((attribute) => (
                <Col xs={24} md={12} key={attribute.id}>
                  <Form.Item label={attribute.name} htmlFor={`${formId}-${attribute.id}`}>
                    <Controller
                      name={`attributeValues.${attribute.id}`}
                      control={control}
                      render={({ field }) => <Input id={`${formId}-${attribute.id}`} {...field} />}
                    />
                  </Form.Item>
                </Col>
              ))}
            </Row>
          )}
        </FormSection>
        <FormActions status={isDirty ? 'Є незбережені зміни' : null}>
          {person && isDirty ? <Button onClick={() => reset()}>Скасувати зміни</Button> : null}
          <Button onClick={onCancel}>{person ? 'Закрити' : 'Скасувати'}</Button>
          <Button type="primary" htmlType="submit" loading={create.isPending || update.isPending}>
            {person ? 'Зберегти' : 'Створити'}
          </Button>
        </FormActions>
      </Card>
    </Form>
  );
}
