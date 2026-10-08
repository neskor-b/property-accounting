import { err, ok, type Result } from '../result';
import type { TemplateFieldAddress, TemplateFieldKind } from './field-kind';

/**
 * A person slot of a template («Здав», «Прийняв»): the person fields bound to it are filled from one
 * picked person. Inventory fields need no role: all of them in a scope describe one card.
 * `list === null` is the scope outside any list.
 */
export type TemplateRole = { id: string; list: string | null; name: string };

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
    return err({
      code: 'TEMPLATE_ROLE_NAME_INVALID',
      message: 'Назва ролі має містити від 1 до 100 символів',
    });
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
  return input.roles.some(
    (role) =>
      role.id !== input.exceptId &&
      role.list === input.list &&
      role.name.toLocaleLowerCase('uk-UA') === folded,
  );
}

export function fieldKindTakesRole(kind: TemplateFieldKind): boolean {
  return kind === 'RESPONSIBLE_PERSON' || kind === 'PERSON_ATTRIBUTE';
}

export function checkFieldRole(input: {
  address: TemplateFieldAddress;
  fieldKind: TemplateFieldKind;
  role: TemplateRole;
}): Result<void, TemplateRoleFailure> {
  if (!fieldKindTakesRole(input.fieldKind)) {
    return err({ code: 'TEMPLATE_ROLE_KIND_MISMATCH', message: 'Роль не підходить до типу поля' });
  }
  if (input.role.list !== input.address.list) {
    return err({
      code: 'TEMPLATE_ROLE_SCOPE_MISMATCH',
      message: 'Роль належить іншій частині шаблону',
    });
  }
  return ok(undefined);
}
