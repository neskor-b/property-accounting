import type {
  TemplateFieldCaseDto,
  TemplateFieldKind,
  TemplateFieldKindDto,
  TemplateFieldRoleDto,
  TemplateRoleDto,
} from '../../../shared/document-templates/contract';
import {
  fieldCaseAt,
  fieldKindAt,
  fieldKindHasCase,
  grammaticalCaseLabels,
  isInventoryKind,
  isShareServiceKind,
  type TemplateFieldAddressDto,
} from './template-field-kinds';

export function rolesInScope(
  roles: readonly TemplateRoleDto[],
  list: string | null,
): readonly TemplateRoleDto[] {
  return roles.filter((role) => role.list === list);
}

export function fieldRoleIdAt(
  fieldRoles: readonly TemplateFieldRoleDto[],
  address: TemplateFieldAddressDto,
): string | null {
  return (
    fieldRoles.find((setting) => setting.list === address.list && setting.name === address.name)
      ?.roleId ?? null
  );
}

export function fieldsOfRole(
  fieldRoles: readonly TemplateFieldRoleDto[],
  roleId: string,
): readonly TemplateFieldAddressDto[] {
  return fieldRoles
    .filter((setting) => setting.roleId === roleId)
    .map((setting) => ({ list: setting.list, name: setting.name }));
}

// Mirrors the backend rule (domain fieldKindTakesRole): only person fields belong to a role.
export function fieldKindTakesRole(kind: TemplateFieldKind): boolean {
  return kind === 'RESPONSIBLE_PERSON' || kind === 'PERSON_ATTRIBUTE';
}

// One picker on the generation form: a person role, or the one inventory card (or share of a card)
// that all inventory fields of a scope (outside lists, or a row of a list) are filled from. The
// pick of a CARD slot is a card id; a scope with a service start or term field has a SHARE slot, and
// its pick is an `inventoryShareChoiceKey`.
export type FillSlot = {
  readonly key: string;
  readonly name: string;
} & (
  { readonly kind: 'PERSON' } | { readonly kind: 'INVENTORY'; readonly selection: 'CARD' | 'SHARE' }
);

// Role ids are UUIDs, so this key never meets one in the same picks record.
const inventorySlotKey = 'inventory';

type ScopeFields = {
  readonly roles: readonly TemplateRoleDto[];
  readonly fieldRoles: readonly TemplateFieldRoleDto[];
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly list: string | null;
  readonly fields: readonly string[];
};

export function fillSlotKeyOf(
  input: Omit<ScopeFields, 'roles' | 'fields'> & { readonly name: string },
): string | null {
  const address = { list: input.list, name: input.name };
  if (isInventoryKind(fieldKindAt(input.fieldKinds, address))) return inventorySlotKey;
  return fieldRoleIdAt(input.fieldRoles, address);
}

export function fillSlots(input: ScopeFields): readonly FillSlot[] {
  const people = rolesInScope(input.roles, input.list).map((role): FillSlot => ({
    key: role.id,
    name: role.name,
    kind: 'PERSON',
  }));
  const kinds = input.fields.map((name) =>
    fieldKindAt(input.fieldKinds, { list: input.list, name }),
  );
  if (!kinds.some(isInventoryKind)) return people;
  const selection = kinds.some(isShareServiceKind) ? 'SHARE' : 'CARD';
  return [
    ...people,
    { key: inventorySlotKey, name: 'Майно', kind: 'INVENTORY', selection } satisfies FillSlot,
  ];
}

/** How the inventory slot of a scope is picked; `null` when the scope has no inventory field. */
export function inventorySelectionOf(input: ScopeFields): 'CARD' | 'SHARE' | null {
  const slot = fillSlots(input).find((candidate) => candidate.kind === 'INVENTORY');
  return slot?.kind === 'INVENTORY' ? slot.selection : null;
}

export function fieldsOfSlot(
  input: Omit<ScopeFields, 'roles'> & { readonly slot: FillSlot },
): readonly TemplateFieldAddressDto[] {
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
