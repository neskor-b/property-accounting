import { Card, Flex, Form, Tag, Typography } from 'antd';
import { useId } from 'react';
import { Controller, type Control } from 'react-hook-form';
import type {
  TemplateFieldCaseDto,
  TemplateFieldKindDto,
  TemplateFieldRoleDto,
  TemplateRoleDto,
} from '../../../../shared/document-templates/contract';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import { fieldAttributeIdAt, fieldCaseAt, fieldKindAt } from '../../model/template-field-kinds';
import { fillSlotKeyOf, fillSlots } from '../../model/template-roles';
import { FieldCaseButton } from './FieldCaseButton';
import { TemplateValueInput } from './TemplateValueInput';
import type { FieldInflection } from './useGenerationInflection';
import styles from './GenerationForm.module.css';

type Props = {
  readonly control: Control<GenerationFormValues>;
  readonly fields: readonly string[];
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly fieldCases: readonly TemplateFieldCaseDto[];
  readonly roles: readonly TemplateRoleDto[];
  readonly fieldRoles: readonly TemplateFieldRoleDto[];
  readonly onApplyCase: (index: number, field: FieldInflection) => Promise<void>;
};

export function GenerationFieldsCard({
  control,
  fields,
  fieldKinds,
  fieldCases,
  roles,
  fieldRoles,
  onApplyCase,
}: Props) {
  const id = useId();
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
          const kind = fieldKindAt(fieldKinds, address);
          const grammaticalCase = fieldCaseAt(fieldCases, address);
          const attributeId = fieldAttributeIdAt(fieldKinds, address);
          const inflection: FieldInflection = { kind, attributeId, grammaticalCase };
          const slotKey = fillSlotKeyOf({ fieldRoles, fieldKinds, list: null, name });
          const slot = slots.find((candidate) => candidate.key === slotKey);
          return (
            <Form.Item
              key={index}
              label={
                <Flex align="center" gap={4}>
                  {name}
                  {slot ? <Tag style={{ marginInlineEnd: 0 }}>{slot.name}</Tag> : null}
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
              <Controller
                name={`fields.${index}.value`}
                control={control}
                render={({ field }) => (
                  <TemplateValueInput id={`${id}-${index}`} kind={kind} field={field} />
                )}
              />
            </Form.Item>
          );
        })}
      </div>
    </Card>
  );
}
