import { Card, Form, Typography } from 'antd';
import { useId } from 'react';
import { Controller, type Control } from 'react-hook-form';
import type { TemplateFieldCaseDto, TemplateFieldKindDto, TemplateFieldRoleDto, TemplateRoleDto } from '../../../../shared/contracts';
import type { GenerationFormValues } from '../../model/generation-form-schema';
import { fieldAttributeIdAt } from '../../model/template-field-kinds';
import { fieldsOfRole, roleFillHint } from '../../model/template-roles';
import { RolePicker } from './RolePicker';
import type { RoleSubject } from './useGenerationInflection';
import styles from './GenerationForm.module.css';

type Props = {
  readonly control: Control<GenerationFormValues>;
  // The roles of the fields outside lists.
  readonly roles: readonly TemplateRoleDto[];
  readonly fieldRoles: readonly TemplateFieldRoleDto[];
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly fieldCases: readonly TemplateFieldCaseDto[];
  readonly onPick: (input: { readonly role: TemplateRoleDto; readonly subject: RoleSubject; readonly subjectId: string }) => void;
};

export function RolesCard({ control, roles, fieldRoles, fieldKinds, fieldCases, onPick }: Props) {
  const id = useId();

  return (
    <Card size="small" title="Особи та майно" className={styles.card}>
      <div className={styles.fieldGrid}>
        {roles.map((role) => {
          const fields = fieldsOfRole(fieldRoles, role.id);
          const attributeIds = fields.flatMap((address) => fieldAttributeIdAt(fieldKinds, address) ?? []);
          return (
            <Form.Item
              key={role.id}
              label={role.name}
              htmlFor={`${id}-${role.id}`}
              extra={<Typography.Text type="secondary">{roleFillHint({ fields, kinds: fieldKinds, cases: fieldCases })}</Typography.Text>}
            >
              <Controller
                name={`rolePicks.${role.id}`}
                control={control}
                render={({ field }) => (
                  <RolePicker
                    id={`${id}-${role.id}`}
                    role={role}
                    attributeIds={attributeIds}
                    value={field.value ?? null}
                    onPick={({ subject, subjectId }) => onPick({ role, subject, subjectId })}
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
