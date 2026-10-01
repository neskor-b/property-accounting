import { Card, Flex, Form, Typography } from 'antd';
import { useId, type ReactNode } from 'react';
import { Controller, type Control } from 'react-hook-form';
import type { TemplateFieldKindDto } from '../../../../shared/contracts';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import { fieldKindAt, type FormFieldEntry } from '../../model/template-field-kinds';
import { FieldKindButton } from './FieldKindButton';
import { TemplateValueInput } from './TemplateValueInput';
import styles from './GenerationForm.module.css';

type Props = {
  readonly control: Control<GenerationFormValues>;
  readonly title: string;
  readonly entries: readonly FormFieldEntry[];
  readonly templateId: string;
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly action?: ReactNode;
};

export function GenerationFieldsCard({ control, title, entries, templateId, fieldKinds, action }: Props) {
  const id = useId();

  return (
    <Card
      size="small"
      title={title}
      extra={
        <Flex align="center" gap="small">
          {action}
          <Typography.Text type="secondary">{entries.length}</Typography.Text>
        </Flex>
      }
      className={styles.card}
    >
      <div className={styles.fieldGrid}>
        {entries.map(({ name, index }) => {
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
