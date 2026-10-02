import type { IndirectCase } from '../inflection';
import type { TemplateForm } from './template-form';

export const templateFieldKinds = [
  'TEXT',
  'DATE',
  'RESPONSIBLE_PERSON',
  'LOCATION',
  'ACCOUNTING_BOOK',
  'DOCUMENT_REGISTER',
  'INVENTORY_NAME',
  'INVENTORY_NUMBER',
  'INVENTORY_UNIT',
  'INVENTORY_PRICE',
] as const;

export type TemplateFieldKind = (typeof templateFieldKinds)[number];

/** `list === null` addresses a field outside any list. */
export type TemplateFieldAddress = { list: string | null; name: string };

/** `TEXT` is the absence of a setting, so it is never stored. */
export type TemplateFieldKindSetting = TemplateFieldAddress & { kind: Exclude<TemplateFieldKind, 'TEXT'> };

/** `NOMINATIVE` is the absence of a setting, so it is never stored. */
export type TemplateFieldCaseSetting = TemplateFieldAddress & { grammaticalCase: IndirectCase };

export function fieldKindHasCase(kind: TemplateFieldKind): boolean {
  return kind === 'RESPONSIBLE_PERSON';
}

export function hasTemplateField(form: TemplateForm, address: TemplateFieldAddress): boolean {
  if (address.list === null) return form.fields.includes(address.name);
  return form.lists.some((list) => list.name === address.list && list.columns.includes(address.name));
}
