import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Form, Input, Modal, Select } from 'antd';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import type { PersonAttributeDto, ResponsiblePersonDto } from '../../../../shared/contracts';
import { useCreateResponsiblePerson, useUpdateResponsiblePerson } from '../../api/responsible-people-api';

type Props = {
  readonly open: boolean;
  // `null` — створення нової особи.
  readonly person: ResponsiblePersonDto | null;
  // Лише активні реквізити, у заданому порядку: для кожного є поле.
  readonly attributes: readonly PersonAttributeDto[];
  readonly onClose: () => void;
};

const genderOptions = [
  { value: 'AUTO', label: 'Визначати автоматично' },
  { value: 'MASCULINE', label: 'Чоловіча' },
  { value: 'FEMININE', label: 'Жіноча' },
] as const;

const personFormSchema = z.object({
  name: z.string().trim().min(1, 'ПІБ є обовʼязковим'),
  gender: z.enum(['AUTO', 'MASCULINE', 'FEMININE']),
  attributeValues: z.record(z.string(), z.string()),
});

type PersonFormValues = z.infer<typeof personFormSchema>;

// Форма монтується заново при кожному відкритті (key у батька), тож `defaultValues` береться з
// особи, яку редагують; атрибути до цього часу вже завантажені.
export function ResponsiblePersonModal({ open, person, attributes, onClose }: Props) {
  const { notification } = AntdApp.useApp();
  const formId = useId();
  const create = useCreateResponsiblePerson();
  const update = useUpdateResponsiblePerson();
  const { control, handleSubmit, formState: { errors }, setError } = useForm<PersonFormValues>({
    resolver: zodResolver(personFormSchema),
    defaultValues: {
      name: person?.name ?? '',
      gender: person?.gender ?? 'AUTO',
      attributeValues: Object.fromEntries(attributes.map((attribute) => [
        attribute.id,
        person?.attributeValues.find((entry) => entry.attributeId === attribute.id)?.value ?? '',
      ])),
    },
  });

  async function submit(values: PersonFormValues): Promise<void> {
    const request = {
      name: values.name,
      gender: values.gender === 'AUTO' ? null : values.gender,
      attributeValues: values.attributeValues,
    };
    try {
      if (person) await update.mutateAsync({ id: person.id, ...request });
      else await create.mutateAsync(request);
      onClose();
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося зберегти відповідальну особу');
      if (failure?.code === 'REFERENCE_NAME_REQUIRED') {
        setError('name', { type: 'server', message: failure.message }, { shouldFocus: true });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося зберегти відповідальну особу'));
    }
  }

  return (
    <Modal
      open={open}
      title={person ? 'Редагувати особу' : 'Додати особу'}
      okText={person ? 'Зберегти' : 'Створити'}
      cancelText="Скасувати"
      confirmLoading={create.isPending || update.isPending}
      onOk={() => void handleSubmit(submit)()}
      onCancel={onClose}
      destroyOnHidden
    >
      <Form layout="vertical" onFinish={() => void handleSubmit(submit)()}>
        <Form.Item label="ПІБ" required htmlFor={`${formId}-name`} validateStatus={errors.name ? 'error' : undefined} help={errors.name?.message}>
          <Controller name="name" control={control} render={({ field }) => <Input id={`${formId}-name`} autoFocus {...field} />} />
        </Form.Item>
        <Form.Item label="Стать (для відмінювання)" htmlFor={`${formId}-gender`}>
          <Controller
            name="gender"
            control={control}
            render={({ field }) => <Select id={`${formId}-gender`} options={[...genderOptions]} {...field} />}
          />
        </Form.Item>
        {attributes.map((attribute) => (
          <Form.Item key={attribute.id} label={attribute.name} htmlFor={`${formId}-${attribute.id}`}>
            <Controller
              name={`attributeValues.${attribute.id}`}
              control={control}
              render={({ field }) => <Input id={`${formId}-${attribute.id}`} {...field} />}
            />
          </Form.Item>
        ))}
      </Form>
    </Modal>
  );
}
