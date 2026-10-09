import { Card, Typography } from 'antd';
import type { DocumentTemplateDetailsDto } from '../../../../shared/document-templates/contract';
import type { TemplateFieldAddressDto } from '../../model/template-field-kinds';
import type { TemplateScope } from '../../model/template-setup';
import { FieldSetupTable } from './FieldSetupTable';

export function ScopeSetupCard({
  scope,
  details,
  onEdit,
}: {
  readonly scope: TemplateScope;
  readonly details: DocumentTemplateDetailsDto;
  readonly onEdit: (address: TemplateFieldAddressDto) => void;
}) {
  return (
    <Card size="small" title={scope.title}>
      {scope.list !== null ? (
        <Typography.Paragraph type="secondary">
          Ці налаштування застосовуються до кожного запису списку.
        </Typography.Paragraph>
      ) : null}
      <FieldSetupTable scope={scope} details={details} onEdit={onEdit} />
    </Card>
  );
}
