import { Card, Flex, Form, Typography } from 'antd';
import { useId } from 'react';
import { Controller, type Control } from 'react-hook-form';
import type { TemplateFieldKindDto } from '../../../../shared/contracts';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import { fieldKindAt } from '../../model/template-field-kinds';
import { FieldKindButton } from './FieldKindButton';
import { TemplateValueInput } from './TemplateValueInput';
import styles from './GenerationForm.module.css';

type Props = {
  readonly control: Control<GenerationFormValues>;
  readonly fields: readonly string[];
  readonly templateId: string;
  readonly fieldKinds: readonly TemplateFieldKindDto[];
};

export function GenerationFieldsCard({ control, fields, templateId, fieldKinds }: Props) {
  const id = useId();

  return (
    <Card
      size="small"
      title="Поля"
      extra={<Typography.Text type="secondary">{fields.length}</Typography.Text>}
      className={styles.card}
    >
      <div className={styles.fieldGrid}>
        {fields.map((name, index) => {
          const address = { list: null, name };
          const kind = fieldKindAt(fieldKinds, address);
          return (
            <Form.Item
              key={index}
              label={
                <Flex align="center" gap={2}>
                  {name}
                  <FieldKindButton templateId={templateId} address={address} kind={kind} />
                </Flex>
              }
              htmlFor={`${id}-${index}`}
            >
              <Controller
                name={`fields.${index}.value`}
                control={control}
                render={({ field }) => <TemplateValueInput id={`${id}-${index}`} kind={kind} field={field} />}
              />
            </Form.Item>
          );
        })}
      </div>
    </Card>
  );
}
