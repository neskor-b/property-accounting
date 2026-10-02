import { Card } from 'antd';
import type { DocumentTemplateDetailsDto, InventorySummaryDto, ResponsiblePersonDto } from '../../../../shared/contracts';
import { fieldKindTakesRole, rolesInScope } from '../../model/template-roles';
import { fieldKindAt } from '../../model/template-field-kinds';
import type { TemplateScope } from '../../model/template-setup';
import { FieldSetupTable } from './FieldSetupTable';
import { RolesBar } from './RolesBar';
import styles from './TemplateSetup.module.css';

type Props = {
  readonly templateId: string;
  readonly scope: TemplateScope;
  readonly details: DocumentTemplateDetailsDto;
  readonly previewPerson: ResponsiblePersonDto | null;
  readonly previewItem: InventorySummaryDto | null;
};

export function ScopeSetupCard({ templateId, scope, details, previewPerson, previewItem }: Props) {
  const roles = rolesInScope(details.roles, scope.list);
  // Roles are for people: a scope gets them once a field becomes a person field (it starts a role
  // named after itself), so a scope of inventory and text fields shows no roles bar.
  const hasPersonFields = scope.fields.some((name) => fieldKindTakesRole(fieldKindAt(details.fieldKinds, { list: scope.list, name })));

  return (
    <Card size="small" title={scope.title} className={styles.card}>
      {roles.length > 0 || hasPersonFields ? (
        <RolesBar templateId={templateId} list={scope.list} roles={roles} fieldRoles={details.fieldRoles} />
      ) : null}
      <FieldSetupTable templateId={templateId} scope={scope} details={details} previewPerson={previewPerson} previewItem={previewItem} />
    </Card>
  );
}
