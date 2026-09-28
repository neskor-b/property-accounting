import { zodResolver } from '@hookform/resolvers/zod';
import { Checkbox, Form, Input, Modal, Select } from 'antd';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import type { ValueKind } from '../../model/layout-draft';

const fieldSchema = z.object({
  label: z.string().trim().min(1, 'Укажіть підпис поля').max(200, 'Підпис має містити не більше 200 символів'),
  kind: z.enum(['TEXT', 'MULTILINE_TEXT', 'DATE', 'NUMBER']),
  allSame: z.boolean(),
});
type FieldInput = z.input<typeof fieldSchema>;
export type FieldValues = z.output<typeof fieldSchema>;

const kinds: { value: ValueKind; label: string }[] = [
  { value: 'TEXT', label: 'Текст' },
  { value: 'MULTILINE_TEXT', label: 'Багаторядковий текст' },
  { value: 'DATE', label: 'Дата' },
  { value: 'NUMBER', label: 'Число' },
];

export function FieldDialog({ initial, sameCount, onSubmit, onClose }: {
  readonly initial?: { label: string; kind: ValueKind };
  readonly sameCount: number;
  readonly onSubmit: (values: FieldValues) => void;
  readonly onClose: () => void;
}) {
  const labelId = useId();
  const kindId = useId();
  const { control, handleSubmit, formState } = useForm<FieldInput, unknown, FieldValues>({
    resolver: zodResolver(fieldSchema),
    defaultValues: { label: initial?.label ?? '', kind: initial?.kind ?? 'TEXT', allSame: false },
  });
  return (
    <Modal open title={initial ? 'Змінити поле' : 'Нове поле'} okText="Зберегти" cancelText="Скасувати" onOk={() => void handleSubmit(onSubmit)()} onCancel={onClose} destroyOnHidden>
      <Form layout="vertical" onFinish={handleSubmit(onSubmit)}>
        <Form.Item label="Підпис" htmlFor={labelId} validateStatus={formState.errors.label ? 'error' : undefined} help={formState.errors.label?.message}>
          <Controller name="label" control={control} render={({ field }) => <Input id={labelId} {...field} />} />
        </Form.Item>
        <Form.Item label="Тип" htmlFor={kindId}>
          <Controller name="kind" control={control} render={({ field }) => <Select id={kindId} {...field} options={kinds} />} />
        </Form.Item>
        {sameCount > 0 ? (
          <Form.Item>
            <Controller name="allSame" control={control} render={({ field }) => (
              <Checkbox checked={field.value} onChange={(event) => field.onChange(event.target.checked)}>
                Позначити всі такі самі фрагменти (ще {sameCount})
              </Checkbox>
            )} />
          </Form.Item>
        ) : null}
      </Form>
    </Modal>
  );
}
