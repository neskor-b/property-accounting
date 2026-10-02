import { Card } from 'antd';
import type { DocumentTemplateDetailsDto, InventorySummaryDto, ResponsiblePersonDto } from '../../../../shared/contracts';
import { rolesInScope } from '../../model/template-roles';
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
  return (
    <Card size="small" title={scope.title} className={styles.card}>
      <RolesBar
        templateId={templateId}
        list={scope.list}
        roles={rolesInScope(details.roles, scope.list)}
        fieldRoles={details.fieldRoles}
      />
      <FieldSetupTable templateId={templateId} scope={scope} details={details} previewPerson={previewPerson} previewItem={previewItem} />
    </Card>
  );
}
