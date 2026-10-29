import { computationAt, computationDescription } from '../../model/computed-fields';
import { Button, Table, Typography } from 'antd';
import type { DocumentTemplateDetailsDto } from '../../../../shared/document-templates/contract';
import { usePersonAttributesQuery } from '../../../responsible-people';
import {
  fieldAttributeIdAt,
  fieldCaseAt,
  fieldKindAt,
  fieldKindLabels,
  grammaticalCaseLabels,
  isInventoryKind,
  type TemplateFieldAddressDto,
} from '../../model/template-field-kinds';
import { fieldKindTakesRole, fieldRoleIdAt } from '../../model/template-roles';
import { inventorySubstituteLabels, type TemplateScope } from '../../model/template-setup';

export function FieldSetupTable({
  scope,
  details,
  onEdit,
}: {
  readonly scope: TemplateScope;
  readonly details: DocumentTemplateDetailsDto;
  readonly onEdit: (address: TemplateFieldAddressDto) => void;
}) {
  const attributes = usePersonAttributesQuery().data ?? [];
  const rows = scope.fields.map((name) => {
    const address = { list: scope.list, name };
    const kind = fieldKindAt(details.fieldKinds, address);
    let source = kind === 'TEXT' ? 'Ввести вручну' : fieldKindLabels[kind];
    const computation = computationAt(details.fieldKinds, address);
    if (computation) source = `Обчислюване → ${computationDescription(computation)}`;
    if (isInventoryKind(kind)) source = `Майно → ${inventorySubstituteLabels[kind]}`;
    if (fieldKindTakesRole(kind)) {
      const role = details.roles.find(
        (role) => role.id === fieldRoleIdAt(details.fieldRoles, address),
      );
      const attribute = attributes.find(
        (attribute) => attribute.id === fieldAttributeIdAt(details.fieldKinds, address),
      );
      source = `${role?.name ?? 'Оберіть учасника'} → ${kind === 'RESPONSIBLE_PERSON' ? 'ПІБ' : (attribute?.name ?? 'Реквізит')}`;
      const grammaticalCase = fieldCaseAt(details.fieldCases, address);
      if (grammaticalCase !== 'NOMINATIVE')
        source += ` · ${grammaticalCaseLabels[grammaticalCase]}`;
    }
    return { address, source };
  });

  return (
    <Table
      rowKey={(row) => row.address.name}
      size="small"
      pagination={false}
      dataSource={rows}
      columns={[
        {
          title: 'Поле у Word',
          render: (_value, row) => <Typography.Text strong>{row.address.name}</Typography.Text>,
        },
        {
          title: 'Як заповнюється',
          render: (_value, row) => (
            <Button
              type="link"
              style={{ height: 'auto', whiteSpace: 'normal', textAlign: 'left', paddingInline: 0 }}
              aria-label={`Налаштувати поле «${row.address.name}»: ${row.source}`}
              onClick={() => onEdit(row.address)}
            >
              {row.source}
            </Button>
          ),
        },
      ]}
    />
  );
}
