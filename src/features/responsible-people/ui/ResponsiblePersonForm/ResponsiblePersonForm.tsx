import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Button, Card, Col, Flex, Form, Input, Radio, Row, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { FormActions, FormSection } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import type { PersonAttributeDto, ResponsiblePersonDto } from '../../../../shared/contracts';
import { useCreateResponsiblePerson, useUpdateResponsiblePerson } from '../../api/responsible-people-api';
import { genderLabels } from '../../model/person-copy';

// Що означає кожен варіант: від цього залежить, як відмінюється ПІБ у документах.
const genderHints = {
  AUTO: 'Рід визначається за іменем і по батькові; якщо не вдалося — чоловічі правила й попередження.',
  MASCULINE: 'ПІБ завжди відмінюється за чоловічими правилами.',
  FEMININE: 'ПІБ завжди відмінюється за жіночими правилами.',
} as const;

type Props = {
  // `null` — створення нової особи.
  readonly person: ResponsiblePersonDto | null;
  // Лише активні реквізити, у заданому порядку: для кожного є поле.
  readonly attributes: readonly PersonAttributeDto[];
  readonly onSaved: (personId: string) => void;
  readonly onCancel: () => void;
};

const personFormSchema = z.object({
  name: z.string().trim().min(1, 'ПІБ є обовʼязковим'),
  gender: z.enum(['AUTO', 'MASCULINE', 'FEMININE']),
  attributeValues: z.record(z.string(), z.string()),
});

type PersonFormValues = z.infer<typeof personFormSchema>;

const genderValues = ['AUTO', 'MASCULINE', 'FEMININE'] as const;

// Форму монтує сторінка, коли особа й реквізити вже завантажені: `defaultValues` береться з особи.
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
    },
  });

  async function submit(values: PersonFormValues): Promise<void> {
    const request = { name: values.name, gender: values.gender === 'AUTO' ? null : values.gender, attributeValues: values.attributeValues };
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
      notification.error(failureNotification(error, 'Не вдалося зберегти відповідальну особу'));
    }
  }

  return (
    <Form layout="vertical" onFinish={() => void handleSubmit(submit)()} style={{ maxWidth: 960 }}>
      <Card>
        <FormSection title="Особа" description="За цим ім'ям особу обирають в операціях і документах з шаблонів.">
          <Form.Item
            label="ПІБ"
            required
            htmlFor={`${formId}-name`}
            validateStatus={errors.name ? 'error' : undefined}
            help={errors.name?.message ?? 'Прізвище, ім\'я, по батькові — у цьому порядку: так ПІБ відмінюється точніше.'}
          >
            <Controller name="name" control={control} render={({ field }) => <Input id={`${formId}-name`} autoFocus {...field} />} />
          </Form.Item>
          <Form.Item label="Стать (для відмінювання)" style={{ marginBottom: 0 }}>
            <Controller
              name="gender"
              control={control}
              render={({ field }) => (
                <Radio.Group value={field.value} onChange={field.onChange} aria-label="Стать для відмінювання">
                  <Flex vertical gap={8}>
                    {genderValues.map((value) => (
                      <Radio key={value} value={value}>
                        {genderLabels[value]}
                        <Typography.Text type="secondary" style={{ display: 'block' }}>{genderHints[value]}</Typography.Text>
                      </Radio>
                    ))}
                  </Flex>
                </Radio.Group>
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
                  <Form.Item label={attribute.name} htmlFor={`${formId}-${attribute.id}`} style={{ marginBottom: 12 }}>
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
      </Card>
      <FormActions status={isDirty ? 'Є незбережені зміни' : null}>
        {person && isDirty ? <Button onClick={() => reset()}>Скасувати зміни</Button> : null}
        <Button onClick={onCancel}>{person ? 'Закрити' : 'Скасувати'}</Button>
        <Button type="primary" htmlType="submit" loading={create.isPending || update.isPending}>
          {person ? 'Зберегти' : 'Створити'}
        </Button>
      </FormActions>
    </Form>
  );
}
