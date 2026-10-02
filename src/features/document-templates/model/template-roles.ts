import type { TemplateFieldCaseDto, TemplateFieldKindDto, TemplateFieldRoleChoiceDto, TemplateFieldRoleDto, TemplateRoleDto } from '../../../shared/contracts';
import type { TemplateFieldKind } from '../../../shared/schemas';
import { fieldCaseAt, fieldKindAt, fieldKindHasCase, grammaticalCaseLabels, isInventoryKind, type TemplateFieldAddressDto } from './template-field-kinds';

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

// Mirrors the backend rule (domain fieldKindTakesRole): only person fields belong to a role.
export function fieldKindTakesRole(kind: TemplateFieldKind): boolean {
  return kind === 'RESPONSIBLE_PERSON' || kind === 'PERSON_ATTRIBUTE';
}

// A field switched to a person kind joins the scope's first role, and starts a role named after itself
// when the scope has none. The name gets « 2», « 3»… when the scope already has a role named like the field.
export function defaultRoleChoice(input: {
  readonly roles: readonly TemplateRoleDto[];
  readonly list: string | null;
  readonly kind: TemplateFieldKind;
  readonly fieldName: string;
}): TemplateFieldRoleChoiceDto | null {
  if (!fieldKindTakesRole(input.kind)) return null;
  const scopeRoles = rolesInScope(input.roles, input.list);
  if (scopeRoles.length > 0) return { roleId: scopeRoles[0].id };
  return { newRoleName: input.fieldName };
}

// One picker on the generation form: a person role, or the one inventory card that all inventory
// fields of a scope (outside lists, or a row of a list) are filled from.
export type FillSlot = { readonly key: string; readonly name: string; readonly kind: 'PERSON' | 'INVENTORY' };

// Role ids are UUIDs, so this key never meets one in the same picks record.
const inventorySlot: FillSlot = { key: 'inventory', name: 'Майно', kind: 'INVENTORY' };

type ScopeFields = {
  readonly roles: readonly TemplateRoleDto[];
  readonly fieldRoles: readonly TemplateFieldRoleDto[];
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly list: string | null;
  readonly fields: readonly string[];
};

export function fillSlotKeyOf(input: Omit<ScopeFields, 'roles' | 'fields'> & { readonly name: string }): string | null {
  const address = { list: input.list, name: input.name };
  if (isInventoryKind(fieldKindAt(input.fieldKinds, address))) return inventorySlot.key;
  return fieldRoleIdAt(input.fieldRoles, address);
}

export function fillSlots(input: ScopeFields): readonly FillSlot[] {
  const people = rolesInScope(input.roles, input.list).map((role): FillSlot => ({ key: role.id, name: role.name, kind: 'PERSON' }));
  const hasInventory = input.fields.some((name) => isInventoryKind(fieldKindAt(input.fieldKinds, { list: input.list, name })));
  return hasInventory ? [...people, inventorySlot] : people;
}

export function fieldsOfSlot(input: Omit<ScopeFields, 'roles'> & { readonly slot: FillSlot }): readonly TemplateFieldAddressDto[] {
  return input.fields
    .filter((name) => fillSlotKeyOf({ ...input, name }) === input.slot.key)
    .map((name) => ({ list: input.list, name }));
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
