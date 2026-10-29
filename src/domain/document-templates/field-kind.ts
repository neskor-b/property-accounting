import type { IndirectCase } from '../inflection';
import type { TemplateForm } from './template-form';
import type { Computation } from './computed-field';

export const templateFieldKinds = [
  'TEXT',
  'DATE',
  'RESPONSIBLE_PERSON',
  'LOCATION',
  'ACCOUNTING_BOOK',
  'DOCUMENT_REGISTER',
  'INVENTORY_NAME',
  'INVENTORY_NOMENCLATURE_NUMBER',
  'INVENTORY_NUMBER',
  'INVENTORY_UNIT',
  'INVENTORY_PRICE',
  'INVENTORY_CATEGORY',
  'INVENTORY_SERVICE_START',
  'INVENTORY_SERVICE_TERM',
  'OPERATION_QUANTITY',
  'PERSON_ATTRIBUTE',
  'COMPUTED',
] as const;

export type TemplateFieldKind = (typeof templateFieldKinds)[number];

/** `list === null` addresses a field outside any list. */
export type TemplateFieldAddress = { list: string | null; name: string };

/** `TEXT` is the absence of a setting, so it is never stored; a person attribute field also carries the attribute it is bound to. */
export type TemplateFieldKindSetting = TemplateFieldAddress &
  (
    | { kind: Exclude<TemplateFieldKind, 'TEXT' | 'PERSON_ATTRIBUTE' | 'COMPUTED'> }
    | { kind: 'PERSON_ATTRIBUTE'; attributeId: string }
    | { kind: 'COMPUTED'; computation: Computation }
  );

/** `NOMINATIVE` is the absence of a setting, so it is never stored. */
export type TemplateFieldCaseSetting = TemplateFieldAddress & { grammaticalCase: IndirectCase };

export function fieldKindHasCase(kind: TemplateFieldKind): boolean {
  return kind === 'RESPONSIBLE_PERSON' || kind === 'PERSON_ATTRIBUTE';
}

/** Whether a field of this kind takes its value from a line of the operation a document is made from. */
export function fillsFromOperationLine(kind: TemplateFieldKind): boolean {
  return kind.startsWith('INVENTORY_') || kind === 'OPERATION_QUANTITY';
}

export function hasTemplateField(form: TemplateForm, address: TemplateFieldAddress): boolean {
  if (address.list === null) return form.fields.includes(address.name);
  return form.lists.some(
    (list) => list.name === address.list && list.columns.includes(address.name),
  );
}
