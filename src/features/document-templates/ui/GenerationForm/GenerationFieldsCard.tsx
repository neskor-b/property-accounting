import { ComputedValue } from './ComputedValue';
import { Card, Flex, Form, Tag, Typography } from 'antd';
import { useId } from 'react';
import { Controller, useFormContext } from 'react-hook-form';
import { fieldCellPath, type GenerationFormValues } from '../../model/generation-form-schema';
import type { TemplateSettings } from '../../model/operation-autofill';
import { fieldInflectionAt } from '../../model/template-field-kinds';
import { fillSlotKeyOf, fillSlots } from '../../model/template-roles';
import { FieldCaseButton } from './FieldCaseButton';
import { OperationValueTag } from './OperationValueTag';
import { TemplateValueInput } from './TemplateValueInput';
import type { FieldInflection } from './useGenerationInflection';
import styles from './GenerationForm.module.css';

type Props = {
  readonly fields: readonly string[];
  readonly settings: TemplateSettings;
  readonly onApplyCase: (index: number, field: FieldInflection) => Promise<void>;
};

export function GenerationFieldsCard({ fields, settings, onApplyCase }: Props) {
  const id = useId();
  const { control } = useFormContext<GenerationFormValues>();
  const { fieldKinds, roles, fieldRoles } = settings;
  const slots = fillSlots({ roles, fieldRoles, fieldKinds, list: null, fields });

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
          const inflection = fieldInflectionAt(settings, address);
          const { kind } = inflection;
          const slotKey = fillSlotKeyOf({ fieldRoles, fieldKinds, list: null, name });
          const slot = slots.find((candidate) => candidate.key === slotKey);
          return (
            <Form.Item
              key={index}
              label={
                <Flex align="center" gap={4}>
                  {name}
                  {slot ? <Tag style={{ marginInlineEnd: 0 }}>{slot.name}</Tag> : null}
                  <OperationValueTag path={fieldCellPath(index)} />
                  {kind === 'TEXT' ? (
                    <FieldCaseButton
                      fieldName={name}
                      onApply={(next) =>
                        onApplyCase(index, { ...inflection, grammaticalCase: next })
                      }
                    />
                  ) : null}
                </Flex>
              }
              htmlFor={`${id}-${index}`}
            >
              {kind === 'COMPUTED' ? (
                <ComputedValue address={address} id={`${id}-${index}`} />
              ) : (
                <Controller
                  name={`fields.${index}.value`}
                  control={control}
                  render={({ field }) => (
                    <TemplateValueInput id={`${id}-${index}`} kind={kind} field={field} />
                  )}
                />
              )}
            </Form.Item>
          );
        })}
      </div>
    </Card>
  );
}
