import { App as AntdApp, Select, Space, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type { DocumentTemplateDetailsDto, InventorySummaryDto, ResponsiblePersonDto } from '../../../../shared/contracts';
import type { GrammaticalCase, TemplateFieldKind } from '../../../../shared/schemas';
import { useInflectionPreviewQuery, useTemplateFieldCaseMutation, useTemplateFieldKindMutation } from '../../api/document-template-api';
import { usePersonAttributesQuery } from '../../../responsible-people';
import {
  fieldAttributeIdAt, fieldCaseAt, fieldKindAt, fieldKindHasCase, grammaticalCaseLabels, grammaticalCases,
  inventoryValue, isInventoryKind, type TemplateFieldAddressDto,
} from '../../model/template-field-kinds';
import {
  fieldTypeOf, fieldTypeOptions, inventorySubstituteKinds, inventorySubstituteLabels, kindOfFieldType, personPreview,
  personSubstituteKey, personSubstituteSetting, type FieldTypeChoice, type TemplateScope,
} from '../../model/template-setup';
import { defaultRoleChoice, fieldKindTakesRole, fieldRoleIdAt, rolesInScope } from '../../model/template-roles';
import { NewRolePopover } from './NewRolePopover';

type Props = {
  readonly templateId: string;
  readonly scope: TemplateScope;
  readonly details: DocumentTemplateDetailsDto;
  readonly previewPerson: ResponsiblePersonDto | null;
  readonly previewItem: InventorySummaryDto | null;
};

type Row = {
  readonly address: TemplateFieldAddressDto;
  readonly kind: TemplateFieldKind;
  readonly attributeId: string | null;
  readonly roleId: string | null;
  readonly grammaticalCase: GrammaticalCase;
};

export function FieldSetupTable({ templateId, scope, details, previewPerson, previewItem }: Props) {
  const { notification } = AntdApp.useApp();
  const setKind = useTemplateFieldKindMutation(templateId);
  const setCase = useTemplateFieldCaseMutation(templateId);
  const attributes = usePersonAttributesQuery().data ?? [];

  const rows: readonly Row[] = scope.fields.map((name) => {
    const address = { list: scope.list, name };
    return {
      address,
      kind: fieldKindAt(details.fieldKinds, address),
      attributeId: fieldAttributeIdAt(details.fieldKinds, address),
      roleId: fieldRoleIdAt(details.fieldRoles, address),
      grammaticalCase: fieldCaseAt(details.fieldCases, address),
    };
  });

  // One inflection request for the whole table; a result is read back by the position of its request.
  const previews = rows.map((row) => (previewPerson ? personPreview({ person: previewPerson, ...row }) : null));
  const inflected = useInflectionPreviewQuery(previews.flatMap((preview) => preview?.request ?? []));
  let nextInflected = 0;
  const examples = rows.map((row, index) => {
    if (isInventoryKind(row.kind)) return previewItem ? inventoryValue(previewItem, row.kind) : '';
    const preview = previews[index];
    if (preview === null) return '';
    if (preview.request === null) return preview.nominative;
    return inflected.data?.[nextInflected++]?.text ?? '';
  });

  const isChanging = (address: TemplateFieldAddressDto): boolean =>
    [setKind, setCase].some((mutation) => mutation.isPending
      && mutation.variables?.list === address.list && mutation.variables?.name === address.name);

  async function changeKind(row: Row, next: { kind: TemplateFieldKind; attributeId: string | null; role: Parameters<typeof setKind.mutateAsync>[0]['role'] }): Promise<boolean> {
    try {
      await setKind.mutateAsync({ ...row.address, ...next });
      return true;
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося змінити тип поля'));
      return false;
    }
  }

  function chooseType(row: Row, type: FieldTypeChoice): void {
    const kind = kindOfFieldType(type);
    void changeKind(row, { kind, attributeId: null, role: defaultRoleChoice({ roles: details.roles, list: scope.list, kind, fieldName: row.address.name }) });
  }

  function roleChoiceOf(row: Row, kind: TemplateFieldKind) {
    return row.roleId === null
      ? defaultRoleChoice({ roles: details.roles, list: scope.list, kind, fieldName: row.address.name })
      : { roleId: row.roleId };
  }

  async function chooseCase(row: Row, grammaticalCase: GrammaticalCase): Promise<void> {
    try {
      await setCase.mutateAsync({ ...row.address, grammaticalCase });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося змінити відмінок поля'));
    }
  }

  // A deactivated attribute is no longer offered, but a field already bound to it keeps its entry.
  function substituteOptions(row: Row) {
    if (isInventoryKind(row.kind)) {
      return inventorySubstituteKinds.map((kind) => ({ value: kind, label: inventorySubstituteLabels[kind] }));
    }
    return [
      { value: 'RESPONSIBLE_PERSON', label: 'ПІБ' },
      ...attributes
        .filter((attribute) => attribute.isActive || attribute.id === row.attributeId)
        .map((attribute) => ({ value: `attribute:${attribute.id}`, label: `${attribute.name}${attribute.isActive ? '' : ' (неактивний)'}` })),
    ];
  }

  function chooseSubstitute(row: Row, key: string): void {
    if (isInventoryKind(row.kind)) {
      void changeKind(row, { kind: key as TemplateFieldKind, attributeId: null, role: null });
      return;
    }
    const next = personSubstituteSetting(key);
    void changeKind(row, { ...next, role: roleChoiceOf(row, next.kind) });
  }

  const hasPersonFields = rows.some((row) => fieldKindTakesRole(row.kind));
  const hasSubstitutes = hasPersonFields || rows.some((row) => isInventoryKind(row.kind));

  const allColumns: ColumnsType<Row> = [
    { title: 'Поле', width: 180, render: (_value, row) => <Typography.Text strong>{row.address.name}</Typography.Text> },
    {
      title: 'Тип',
      width: 170,
      render: (_value, row) => (
        <Select
          aria-label={`Тип поля «${row.address.name}»`}
          value={fieldTypeOf(row.kind)}
          options={[...fieldTypeOptions.map((group) => ({ label: group.label, options: [...group.options] }))]}
          disabled={isChanging(row.address)}
          onChange={(type) => chooseType(row, type)}
          style={{ width: '100%' }}
        />
      ),
    },
    {
      key: 'role',
      title: 'Роль',
      width: 220,
      render: (_value, row) => {
        if (!fieldKindTakesRole(row.kind)) return null;
        const roles = rolesInScope(details.roles, scope.list);
        return (
          <Space.Compact style={{ width: '100%' }}>
            <Select
              aria-label={`Роль поля «${row.address.name}»`}
              value={row.roleId}
              options={roles.map((role) => ({ value: role.id, label: role.name }))}
              disabled={isChanging(row.address)}
              onChange={(roleId) => void changeKind(row, { kind: row.kind, attributeId: row.attributeId, role: { roleId } })}
              style={{ width: '100%' }}
            />
            <NewRolePopover
              fieldName={row.address.name}
              disabled={isChanging(row.address)}
              onCreate={(name) => changeKind(row, { kind: row.kind, attributeId: row.attributeId, role: { newRoleName: name } })}
            />
          </Space.Compact>
        );
      },
    },
    {
      key: 'substitute',
      title: 'Що підставити',
      width: 200,
      render: (_value, row) => {
        if (!fieldKindTakesRole(row.kind) && !isInventoryKind(row.kind)) return null;
        return (
          <Select
            aria-label={`Що підставити в «${row.address.name}»`}
            value={isInventoryKind(row.kind) ? row.kind : personSubstituteKey(row.kind, row.attributeId)}
            options={substituteOptions(row)}
            disabled={isChanging(row.address)}
            onChange={(key) => chooseSubstitute(row, key)}
            style={{ width: '100%' }}
          />
        );
      },
    },
    {
      key: 'case',
      title: 'Відмінок',
      width: 210,
      render: (_value, row) => fieldKindHasCase(row.kind) ? (
        <Select
          aria-label={`Відмінок поля «${row.address.name}»`}
          value={row.grammaticalCase}
          options={grammaticalCases.map((value) => ({ value, label: grammaticalCaseLabels[value] }))}
          disabled={isChanging(row.address)}
          onChange={(value) => void chooseCase(row, value)}
          style={{ width: '100%' }}
        />
      ) : null,
    },
    {
      title: 'Приклад',
      render: (_value, row) => <Typography.Text type="secondary">{examples[rows.indexOf(row)] || '—'}</Typography.Text>,
    },
  ];

  // A scope without person fields shows no role or case columns, and one with neither person nor
  // inventory fields shows no «Що підставити»: an always-empty column reads as a setting that applies.
  const columns = allColumns.filter((column) =>
    (column.key !== 'role' && column.key !== 'case' || hasPersonFields) && (column.key !== 'substitute' || hasSubstitutes));

  return (
    <Table
      rowKey={(row) => row.address.name}
      size="small"
      columns={columns}
      dataSource={[...rows]}
      pagination={false}
      scroll={{ x: 'max-content' }}
    />
  );
}
