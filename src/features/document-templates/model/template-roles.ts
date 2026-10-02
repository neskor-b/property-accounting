import type { TemplateFieldCaseDto, TemplateFieldKindDto, TemplateFieldRoleChoiceDto, TemplateFieldRoleDto, TemplateRoleDto } from '../../../shared/contracts';
import type { TemplateFieldKind } from '../../../shared/schemas';
import { fieldCaseAt, fieldKindAt, fieldKindHasCase, grammaticalCaseLabels, type TemplateFieldAddressDto } from './template-field-kinds';

export const roleKindLabels: Record<TemplateRoleDto['kind'], string> = { PERSON: 'Особа', INVENTORY: 'Майно' };

export function rolesInScope(roles: readonly TemplateRoleDto[], list: string | null): readonly TemplateRoleDto[] {
  return roles.filter((role) => role.list === list);
}

export function fieldRoleIdAt(fieldRoles: readonly TemplateFieldRoleDto[], address: TemplateFieldAddressDto): string | null {
  return fieldRoles.find((setting) => setting.list === address.list && setting.name === address.name)?.roleId ?? null;
}

export function fieldsOfRole(fieldRoles: readonly TemplateFieldRoleDto[], roleId: string): readonly TemplateFieldAddressDto[] {
  return fieldRoles
    .filter((setting) => setting.roleId === roleId)
    .map((setting) => ({ list: setting.list, name: setting.name }));
}

// Mirrors the backend rule (domain roleKindForFieldKind): the server rejects a role of any other kind.
export function roleKindOfFieldKind(kind: TemplateFieldKind): TemplateRoleDto['kind'] | null {
  if (kind === 'RESPONSIBLE_PERSON' || kind === 'PERSON_ATTRIBUTE') return 'PERSON';
  return kind.startsWith('INVENTORY_') ? 'INVENTORY' : null;
}

// A field switched to a person or inventory kind joins the scope's only role of that kind, the first one
// when there are several, and starts a role named after itself when there is none. The name gets « 2», « 3»…
// when the scope already has a role of the other kind named like the field (a «ПІБ» field turned into inventory).
export function defaultRoleChoice(input: {
  readonly roles: readonly TemplateRoleDto[];
  readonly list: string | null;
  readonly kind: TemplateFieldKind;
  readonly fieldName: string;
}): TemplateFieldRoleChoiceDto | null {
  const roleKind = roleKindOfFieldKind(input.kind);
  if (roleKind === null) return null;
  const role = rolesInScope(input.roles, input.list).find((candidate) => candidate.kind === roleKind);
  if (role) return { roleId: role.id };
  const taken = new Set(rolesInScope(input.roles, input.list).map((candidate) => candidate.name.toLocaleLowerCase('uk-UA')));
  let name = input.fieldName;
  for (let suffix = 2; taken.has(name.toLocaleLowerCase('uk-UA')); suffix += 1) name = `${input.fieldName} ${suffix}`;
  return { newRoleName: name };
}

// «Заповнює: ПІБ (давальний), Звання (давальний)» — what a role fills, for the line under its picker.
export function roleFillHint(input: {
  readonly fields: readonly TemplateFieldAddressDto[];
  readonly kinds: readonly TemplateFieldKindDto[];
  readonly cases: readonly TemplateFieldCaseDto[];
}): string {
  const parts = input.fields.map((address) => {
    const grammaticalCase = fieldCaseAt(input.cases, address);
    return grammaticalCase === 'NOMINATIVE' || !fieldKindHasCase(fieldKindAt(input.kinds, address))
      ? address.name
      : `${address.name} (${grammaticalCaseLabels[grammaticalCase].split(' (')[0].toLowerCase()})`;
  });
  return `Заповнює: ${parts.join(', ')}`;
}
