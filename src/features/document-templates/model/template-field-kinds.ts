import type { InflectedValueDto, InflectionRequestDto, InventorySummaryDto, ResponsiblePersonDto, TemplateFieldCaseDto, TemplateFieldKindDto } from '../../../shared/contracts';
import type { GrammaticalCase, ReferenceKind, TemplateFieldKind } from '../../../shared/schemas';

export type TemplateFieldAddressDto = Pick<TemplateFieldKindDto, 'list' | 'name'>;

export const fieldKindLabels: Record<TemplateFieldKind, string> = {
  TEXT: 'Текст',
  DATE: 'Дата',
  RESPONSIBLE_PERSON: 'Відповідальна особа',
  LOCATION: 'Місце зберігання',
  ACCOUNTING_BOOK: 'Книга обліку',
  DOCUMENT_REGISTER: 'Журнал реєстрації',
  INVENTORY_NAME: 'Майно: назва',
  INVENTORY_NUMBER: 'Майно: інвентарний номер',
  INVENTORY_UNIT: 'Майно: одиниця виміру',
  INVENTORY_PRICE: 'Майно: ціна',
  PERSON_ATTRIBUTE: 'Особа: реквізит',
};

// Groups are separated by dividers in the kind menu. The person group is built from the person
// attributes, so it is not here: it goes between the first and the second group.
export const fieldKindGroups: readonly (readonly TemplateFieldKind[])[] = [
  ['TEXT', 'DATE'],
  ['LOCATION', 'ACCOUNTING_BOOK', 'DOCUMENT_REGISTER'],
  ['INVENTORY_NAME', 'INVENTORY_NUMBER', 'INVENTORY_UNIT', 'INVENTORY_PRICE'],
];

export const grammaticalCaseLabels: Record<GrammaticalCase, string> = {
  NOMINATIVE: 'Називний (хто? що?)',
  GENITIVE: 'Родовий (кого? чого?)',
  DATIVE: 'Давальний (кому? чому?)',
  ACCUSATIVE: 'Знахідний (кого? що?)',
  ABLATIVE: 'Орудний (ким? чим?)',
  LOCATIVE: 'Місцевий (на кому? на чому?)',
  VOCATIVE: 'Кличний',
};

export const grammaticalCases: readonly GrammaticalCase[] = [
  'NOMINATIVE', 'GENITIVE', 'DATIVE', 'ACCUSATIVE', 'ABLATIVE', 'LOCATIVE', 'VOCATIVE',
];

export const indirectCases = grammaticalCases.filter((grammaticalCase) => grammaticalCase !== 'NOMINATIVE');

// Mirrors the backend rule (domain fieldKindHasCase): the server rejects a case for any other kind.
export function fieldKindHasCase(kind: TemplateFieldKind): boolean {
  return kind === 'RESPONSIBLE_PERSON' || kind === 'PERSON_ATTRIBUTE';
}

export function fieldCaseAt(cases: readonly TemplateFieldCaseDto[], address: TemplateFieldAddressDto): GrammaticalCase {
  return cases.find((setting) => setting.list === address.list && setting.name === address.name)?.grammaticalCase ?? 'NOMINATIVE';
}

export function fieldKindAt(kinds: readonly TemplateFieldKindDto[], address: TemplateFieldAddressDto): TemplateFieldKind {
  return kinds.find((setting) => setting.list === address.list && setting.name === address.name)?.kind ?? 'TEXT';
}

// The attribute a `PERSON_ATTRIBUTE` field is bound to; `null` for every other kind.
export function fieldAttributeIdAt(kinds: readonly TemplateFieldKindDto[], address: TemplateFieldAddressDto): string | null {
  const setting = kinds.find((candidate) => candidate.list === address.list && candidate.name === address.name);
  return setting?.kind === 'PERSON_ATTRIBUTE' ? setting.attributeId : null;
}

export type PersonFieldSetting = { readonly kind: 'RESPONSIBLE_PERSON' } | { readonly kind: 'PERSON_ATTRIBUTE'; readonly attributeId: string };

// One field of a person-picking target (a section or a list row): its position among the fields
// or columns, what it shows and the case it is written in.
export type PersonTarget = { readonly index: number; readonly setting: PersonFieldSetting; readonly grammaticalCase: GrammaticalCase };

export function personTargets(input: {
  readonly names: readonly string[];
  readonly list: string | null;
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly fieldCases: readonly TemplateFieldCaseDto[];
}): readonly PersonTarget[] {
  return input.names.flatMap((name, index): PersonTarget[] => {
    const address = { list: input.list, name };
    const kind = fieldKindAt(input.fieldKinds, address);
    const grammaticalCase = fieldCaseAt(input.fieldCases, address);
    if (kind === 'RESPONSIBLE_PERSON') return [{ index, setting: { kind }, grammaticalCase }];
    const attributeId = fieldAttributeIdAt(input.fieldKinds, address);
    return attributeId === null ? [] : [{ index, setting: { kind: 'PERSON_ATTRIBUTE', attributeId }, grammaticalCase }];
  });
}

// The full name is inflected as a name (with the person's gender); an attribute value as a phrase.
// A person without the attribute gives an empty value.
export function personInflectionRequest(person: ResponsiblePersonDto, target: PersonTarget): InflectionRequestDto | null {
  if (target.setting.kind === 'RESPONSIBLE_PERSON') {
    return { text: person.name, grammaticalCase: target.grammaticalCase, as: 'PERSON_NAME', gender: person.gender };
  }
  const { attributeId } = target.setting;
  const text = person.attributeValues.find((entry) => entry.attributeId === attributeId)?.value ?? '';
  return text === '' ? null : { text, grammaticalCase: target.grammaticalCase, as: 'PHRASE', gender: null };
}

export function inflectionWarningMessage(input: { readonly warning: InflectedValueDto['warning']; readonly text: string }): string | null {
  if (input.warning === 'GENDER_UNKNOWN') return `Не вдалося визначити рід для «${input.text}» — перевірте відмінок або вкажіть стать у картці особи`;
  if (input.warning === 'NAME_NOT_RECOGNIZED') return `Не вдалося розпізнати ПІБ «${input.text}» — вставлено без змін`;
  return null;
}

export function referenceKindOf(kind: TemplateFieldKind): ReferenceKind | null {
  switch (kind) {
    case 'LOCATION':
    case 'ACCOUNTING_BOOK':
    case 'DOCUMENT_REGISTER':
      return kind;
    default:
      return null;
  }
}

export type InventoryFieldKind = Extract<TemplateFieldKind, `INVENTORY_${string}`>;

export function isInventoryKind(kind: TemplateFieldKind): kind is InventoryFieldKind {
  return kind.startsWith('INVENTORY_');
}

const printDateFormat = new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric' });

export function formatPrintDate(date: Date): string {
  return printDateFormat.format(date);
}

const printWholeFormat = new Intl.NumberFormat('uk-UA');

// Integer split of kopiykas, as in renderer/lib/utils/format-hryvnia.ts; no currency sign.
export function formatPrintPrice(minorUnits: number): string {
  const padded = String(minorUnits).padStart(3, '0');
  return `${printWholeFormat.format(Number(padded.slice(0, -2)))},${padded.slice(-2)}`;
}

export function inventoryValue(item: InventorySummaryDto, kind: InventoryFieldKind): string {
  switch (kind) {
    case 'INVENTORY_NAME':
      return item.name;
    case 'INVENTORY_NUMBER':
      return item.inventoryNumber;
    case 'INVENTORY_UNIT':
      return item.unit;
    case 'INVENTORY_PRICE':
      return formatPrintPrice(item.unitPriceMinor);
  }
}
