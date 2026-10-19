import { Card, Form, Typography } from 'antd';
import { useId } from 'react';
import { Controller, useFormContext } from 'react-hook-form';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import type { TemplateSettings } from '../../model/operation-autofill';
import { fieldAttributeIdAt } from '../../model/template-field-kinds';
import { fieldsOfSlot, roleFillHint, type FillSlot } from '../../model/template-roles';
import { RolePicker } from './RolePicker';
import type { RoleSubject } from './useGenerationInflection';
import styles from './GenerationForm.module.css';

type Props = {
  // The slots of the fields outside lists, and those fields.
  readonly slots: readonly FillSlot[];
  readonly fields: readonly string[];
  readonly settings: TemplateSettings;
  readonly onPick: (input: {
    readonly slot: FillSlot;
    readonly subject: RoleSubject;
    readonly subjectId: string;
  }) => void;
};

export function RolesCard({ slots, fields, settings, onPick }: Props) {
  const id = useId();
  const { control } = useFormContext<GenerationFormValues>();
  const { fieldRoles, fieldKinds, fieldCases } = settings;

  return (
    <Card size="small" title="Особи та майно" className={styles.card}>
      <div className={styles.fieldGrid}>
        {slots.map((slot) => {
          const slotFields = fieldsOfSlot({ slot, fieldRoles, fieldKinds, list: null, fields });
          const attributeIds = slotFields.flatMap(
            (address) => fieldAttributeIdAt(fieldKinds, address) ?? [],
          );
          return (
            <Form.Item
              key={slot.key}
              label={slot.name}
              htmlFor={`${id}-${slot.key}`}
              extra={
                <Typography.Text type="secondary">
                  {roleFillHint({ fields: slotFields, kinds: fieldKinds, cases: fieldCases })}
                </Typography.Text>
              }
            >
              <Controller
                name={`rolePicks.${slot.key}`}
                control={control}
                defaultValue=""
                render={({ field }) => (
                  <RolePicker
                    id={`${id}-${slot.key}`}
                    ariaLabel={slot.name}
                    slot={slot}
                    attributeIds={attributeIds}
                    value={field.value ?? null}
                    onClear={() => field.onChange('')}
                    onPick={({ subject, subjectId }) => onPick({ slot, subject, subjectId })}
                  />
                )}
              />
            </Form.Item>
          );
        })}
      </div>
    </Card>
  );
}
