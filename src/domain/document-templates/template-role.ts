import { err, ok, type Result } from '../result';
import type { TemplateFieldAddress, TemplateFieldKind } from './field-kind';

export type TemplateRoleKind = 'PERSON' | 'INVENTORY';

/** `list === null` is the scope outside any list. */
export type TemplateRole = { id: string; list: string | null; name: string; kind: TemplateRoleKind };

export type TemplateFieldRoleSetting = TemplateFieldAddress & { roleId: string };

export type TemplateRoleFailure =
  | { code: 'TEMPLATE_ROLE_NAME_INVALID'; message: 'Назва ролі має містити від 1 до 100 символів' }
  | { code: 'TEMPLATE_ROLE_NAME_TAKEN'; message: 'Роль з такою назвою вже є' }
  | { code: 'TEMPLATE_ROLE_NOT_FOUND'; message: 'Роль не знайдено' }
  | { code: 'TEMPLATE_ROLE_KIND_MISMATCH'; message: 'Роль не підходить до типу поля' }
  | { code: 'TEMPLATE_ROLE_SCOPE_MISMATCH'; message: 'Роль належить іншій частині шаблону' }
  | { code: 'TEMPLATE_FIELD_ROLE_REQUIRED'; message: 'Для цього типу поля потрібна роль' };

const roleNameMaxLength = 100;

export function templateRoleName(raw: string): Result<string, TemplateRoleFailure> {
  const name = raw.trim();
  if (name.length < 1 || name.length > roleNameMaxLength) {
    return err({ code: 'TEMPLATE_ROLE_NAME_INVALID', message: 'Назва ролі має містити від 1 до 100 символів' });
  }
  return ok(name);
}

export function roleNameTaken(input: {
  roles: readonly TemplateRole[];
  list: string | null;
  name: string;
  exceptId?: string;
}): boolean {
  const folded = input.name.toLocaleLowerCase('uk-UA');
  return input.roles.some((role) =>
    role.id !== input.exceptId && role.list === input.list && role.name.toLocaleLowerCase('uk-UA') === folded);
}

export function roleKindForFieldKind(kind: TemplateFieldKind): TemplateRoleKind | null {
  if (kind === 'RESPONSIBLE_PERSON' || kind === 'PERSON_ATTRIBUTE') return 'PERSON';
  if (kind.startsWith('INVENTORY_')) return 'INVENTORY';
  return null;
}

export function checkFieldRole(input: {
  address: TemplateFieldAddress;
  fieldKind: TemplateFieldKind;
  role: TemplateRole;
}): Result<void, TemplateRoleFailure> {
  if (roleKindForFieldKind(input.fieldKind) !== input.role.kind) {
    return err({ code: 'TEMPLATE_ROLE_KIND_MISMATCH', message: 'Роль не підходить до типу поля' });
  }
  if (input.role.list !== input.address.list) {
    return err({ code: 'TEMPLATE_ROLE_SCOPE_MISMATCH', message: 'Роль належить іншій частині шаблону' });
  }
  return ok(undefined);
}
