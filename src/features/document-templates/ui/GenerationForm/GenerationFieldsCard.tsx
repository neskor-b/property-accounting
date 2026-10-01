import { Card, Form, Input, Typography } from 'antd';
import { useId } from 'react';
import { Controller, type Control } from 'react-hook-form';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import styles from './GenerationForm.module.css';

type Props = {
  readonly control: Control<GenerationFormValues>;
  readonly fields: readonly string[];
};

export function GenerationFieldsCard({ control, fields }: Props) {
  const id = useId();

  return (
    <Card
      size="small"
      title="Поля"
      extra={<Typography.Text type="secondary">{fields.length}</Typography.Text>}
      className={styles.card}
    >
      <div className={styles.fieldGrid}>
        {fields.map((name, index) => (
          <Form.Item key={index} label={name} htmlFor={`${id}-${index}`}>
            <Controller
              name={`fields.${index}.value`}
              control={control}
              render={({ field }) => (
                <Input.TextArea id={`${id}-${index}`} {...field} autoSize={{ minRows: 1, maxRows: 6 }} />
              )}
            />
          </Form.Item>
        ))}
      </div>
    </Card>
  );
}
