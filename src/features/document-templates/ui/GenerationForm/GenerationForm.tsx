import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, App as AntdApp, Button, Card, Flex, Form, Input } from 'antd';
import { useId } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { TemplateFormDto } from '../../../../shared/contracts';
import type { GenerationValuesRequest } from '../../../../shared/schemas';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useGenerateDocumentMutation } from '../../api/document-template-api';
import {
  buildGenerationSchema,
  initialGenerationFormValues,
  toGenerationValues,
  type GenerationFormSubmitValues,
  type GenerationFormValues,
} from '../../model/generation-form-schema';
import { GenerationListTable } from './GenerationListTable';

type Props = {
  readonly form: TemplateFormDto;
  readonly templateId: string;
  readonly templateName: string;
  readonly initialValues?: GenerationValuesRequest;
  readonly documentId: string | null;
  readonly onGenerated: (result: { readonly id: string; readonly fileName: string }) => void;
};

export function GenerationForm({
  form,
  templateId,
  templateName,
  initialValues,
  documentId,
  onGenerated,
}: Props) {
  const id = useId();
  const { notification } = AntdApp.useApp();
  const generate = useGenerateDocumentMutation();
  const schema = buildGenerationSchema(form);
  const { control, handleSubmit, formState, setError } = useForm<
    GenerationFormValues,
    unknown,
    GenerationFormSubmitValues
  >({
    resolver: zodResolver(schema),
    values: initialGenerationFormValues(form, templateName, initialValues),
  });
  const current = useWatch({ control });
  const unfilled = [
    ...form.fields.filter((_name, index) => !(current.fields?.[index]?.value ?? '').trim()),
    ...form.lists.filter(
      (_list, index) =>
        !(current.lists?.[index]?.rows ?? []).some((row) =>
          (row.cells ?? []).some((cell) => (cell.value ?? '').trim()),
        ),
    ),
  ].map((entry) => (typeof entry === 'string' ? entry : entry.name));

  async function submit(values: GenerationFormSubmitValues): Promise<void> {
    try {
      const result = await generate.mutateAsync({
        templateId,
        title: values.title,
        values: toGenerationValues(form, values),
        documentId,
      });
      onGenerated(result);
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося сформувати документ');
      if (failure?.code === 'GENERATED_DOCUMENT_TITLE_INVALID') {
        setError('title', { type: 'server', message: failure.message }, { shouldFocus: true });
      } else {
        notification.error(failureNotification(error, 'Не вдалося сформувати документ'));
      }
    }
  }

  return (
    <Form layout="vertical" onFinish={handleSubmit(submit)}>
      <Flex vertical gap="middle">
        {form.fields.map((name, index) => (
          <Form.Item key={index} label={name} htmlFor={`${id}-field-${index}`}>
            <Controller
              name={`fields.${index}.value`}
              control={control}
              render={({ field }) => (
                <Input.TextArea id={`${id}-field-${index}`} {...field} autoSize={{ minRows: 1 }} />
              )}
            />
          </Form.Item>
        ))}
        {form.lists.map((list, index) => (
          <GenerationListTable
            control={control}
            listIndex={index}
            name={list.name}
            columns={list.columns}
          />
        ))}
        <Form.Item
          label="Назва документа"
          htmlFor={`${id}-title`}
          validateStatus={formState.errors.title ? 'error' : undefined}
          help={formState.errors.title?.message}
        >
          <Controller
            name="title"
            control={control}
            render={({ field }) => <Input id={`${id}-title`} {...field} />}
          />
        </Form.Item>
        {unfilled.length > 0 ? (
          <Alert type="warning" showIcon title={`Не заповнено: ${unfilled.join(', ')}`} />
        ) : null}
        <Button type="primary" htmlType="submit" loading={generate.isPending}>
          Сформувати
        </Button>
      </Flex>
    </Form>
  );
}
