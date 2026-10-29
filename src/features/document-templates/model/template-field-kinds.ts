import type {
  GrammaticalCase,
  InflectedValueDto,
  InflectionRequestDto,
  TemplateFieldCaseDto,
  TemplateFieldKind,
  TemplateFieldKindDto,
  ShareServiceDto,
} from '../../../shared/document-templates/contract';
import type { InventorySummaryDto } from '../../../shared/inventory/contract';
import type { ReferenceKind } from '../../../shared/references/contract';
import type { ResponsiblePersonDto } from '../../../shared/responsible-people/contract';

export type TemplateFieldAddressDto = Pick<TemplateFieldKindDto, 'list' | 'name'>;

export const fieldKindLabels: Record<TemplateFieldKind, string> = {
  COMPUTED: 'Обчислюване',
  TEXT: 'Текст',
  DATE: 'Дата',
  RESPONSIBLE_PERSON: 'Відповідальна особа',
  LOCATION: 'Місце зберігання',
  ACCOUNTING_BOOK: 'Книга обліку',
  DOCUMENT_REGISTER: 'Журнал реєстрації',
  INVENTORY_NAME: 'Майно: назва',
  INVENTORY_NOMENCLATURE_NUMBER: 'Майно: номенклатурний номер',
  INVENTORY_NUMBER: 'Майно: інвентарний номер',
  INVENTORY_UNIT: 'Майно: одиниця виміру',
  INVENTORY_PRICE: 'Майно: ціна',
  INVENTORY_CATEGORY: 'Майно: категорія',
  INVENTORY_SERVICE_START: 'Експлуатація: початок',
  INVENTORY_SERVICE_TERM: 'Експлуатація: термін',
  OPERATION_QUANTITY: 'Майно: кількість в операції',
  PERSON_ATTRIBUTE: 'Особа: реквізит',
};

// Groups are separated by dividers in the kind menu. The person group is built from the person
// attributes, so it is not here: it goes between the first and the second group.
export const fieldKindGroups: readonly (readonly TemplateFieldKind[])[] = [
  ['TEXT', 'DATE', 'COMPUTED'],
  ['LOCATION', 'ACCOUNTING_BOOK', 'DOCUMENT_REGISTER'],
  [
    'INVENTORY_NAME',
    'INVENTORY_NOMENCLATURE_NUMBER',
    'INVENTORY_NUMBER',
    'INVENTORY_UNIT',
    'INVENTORY_PRICE',
    'INVENTORY_CATEGORY',
    'INVENTORY_SERVICE_START',
    'INVENTORY_SERVICE_TERM',
    'OPERATION_QUANTITY',
  ],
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
  'NOMINATIVE',
  'GENITIVE',
  'DATIVE',
  'ACCUSATIVE',
  'ABLATIVE',
  'LOCATIVE',
  'VOCATIVE',
];

// Mirrors the backend rule (domain fieldKindHasCase): the server rejects a case for any other kind.
export function fieldKindHasCase(kind: TemplateFieldKind): boolean {
  return kind === 'RESPONSIBLE_PERSON' || kind === 'PERSON_ATTRIBUTE';
}

// A case can be chosen for plain text and for person fields; the other kinds hold values with no case.
export function fieldKindAllowsCaseChoice(kind: TemplateFieldKind): boolean {
  return kind === 'TEXT' || fieldKindHasCase(kind);
}

export function fieldCaseAt(
  cases: readonly TemplateFieldCaseDto[],
  address: TemplateFieldAddressDto,
): GrammaticalCase {
  return (
    cases.find((setting) => setting.list === address.list && setting.name === address.name)
      ?.grammaticalCase ?? 'NOMINATIVE'
  );
}

export function fieldKindAt(
  kinds: readonly TemplateFieldKindDto[],
  address: TemplateFieldAddressDto,
): TemplateFieldKind {
  return (
    kinds.find((setting) => setting.list === address.list && setting.name === address.name)?.kind ??
    'TEXT'
  );
}

// The attribute a `PERSON_ATTRIBUTE` field is bound to; `null` for every other kind.
export function fieldAttributeIdAt(
  kinds: readonly TemplateFieldKindDto[],
  address: TemplateFieldAddressDto,
): string | null {
  const setting = kinds.find(
    (candidate) => candidate.list === address.list && candidate.name === address.name,
  );
  return setting?.kind === 'PERSON_ATTRIBUTE' ? setting.attributeId : null;
}

/** The field's fill and inflection settings, including defaults for unconfigured fields. */
export function fieldInflectionAt(
  settings: {
    readonly fieldKinds: readonly TemplateFieldKindDto[];
    readonly fieldCases: readonly TemplateFieldCaseDto[];
  },
  address: TemplateFieldAddressDto,
) {
  return {
    kind: fieldKindAt(settings.fieldKinds, address),
    attributeId: fieldAttributeIdAt(settings.fieldKinds, address),
    grammaticalCase: fieldCaseAt(settings.fieldCases, address),
  };
}

export type PersonFieldSetting =
  | { readonly kind: 'RESPONSIBLE_PERSON' }
  | { readonly kind: 'PERSON_ATTRIBUTE'; readonly attributeId: string };

export function personFieldSetting(
  kind: TemplateFieldKind,
  attributeId: string | null,
): PersonFieldSetting | null {
  if (kind === 'RESPONSIBLE_PERSON') return { kind };
  return kind === 'PERSON_ATTRIBUTE' && attributeId !== null ? { kind, attributeId } : null;
}

// What a person gives a field in the nominative: the full name (inflected as a name, with the
// person's gender) or an attribute value (inflected as a phrase). A person without the attribute
// gives an empty text.
export function personNominative(
  person: ResponsiblePersonDto,
  setting: PersonFieldSetting,
): {
  readonly text: string;
  readonly as: InflectionRequestDto['as'];
  readonly gender: InflectionRequestDto['gender'];
} {
  if (setting.kind === 'RESPONSIBLE_PERSON')
    return { text: person.name, as: 'PERSON_NAME', gender: person.gender };
  const text =
    person.attributeValues.find((entry) => entry.attributeId === setting.attributeId)?.value ?? '';
  return { text, as: 'PHRASE', gender: null };
}

export function inflectionWarningMessage(input: {
  readonly warning: InflectedValueDto['warning'];
  readonly text: string;
}): string | null {
  if (input.warning === 'GENDER_UNKNOWN')
    return `Не вдалося визначити рід для «${input.text}» — перевірте відмінок або вкажіть стать у картці особи`;
  if (input.warning === 'NAME_NOT_RECOGNIZED')
    return `Не вдалося розпізнати ПІБ «${input.text}» — вставлено без змін`;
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

const printDateFormat = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

export function formatPrintDate(date: Date): string {
  return printDateFormat.format(date);
}

const printWholeFormat = new Intl.NumberFormat('uk-UA');

// Integer split of kopiykas, as in renderer/lib/format-hryvnia.ts; no currency sign.
export function formatPrintPrice(minorUnits: number): string {
  const padded = String(minorUnits).padStart(3, '0');
  return `${printWholeFormat.format(Number(padded.slice(0, -2)))},${padded.slice(-2)}`;
}

/** The kinds that read the service of one share, not the card: the start date and the elapsed term. */
export function isShareServiceKind(kind: TemplateFieldKind): boolean {
  return kind === 'INVENTORY_SERVICE_START' || kind === 'INVENTORY_SERVICE_TERM';
}

/** What an inventory field gets from a card and the share picked for it; `service` is `null` until a share is chosen. */
export type InventorySubject = {
  readonly item: InventorySummaryDto;
  readonly service: ShareServiceDto | null;
};

export function inventoryValue(subject: InventorySubject, kind: InventoryFieldKind): string {
  const { item, service } = subject;
  switch (kind) {
    case 'INVENTORY_NAME':
      return item.name;
    case 'INVENTORY_NOMENCLATURE_NUMBER':
      return item.nomenclatureNumber;
    case 'INVENTORY_NUMBER':
      return item.inventoryNumber ?? '';
    case 'INVENTORY_UNIT':
      return item.unit;
    case 'INVENTORY_PRICE':
      return formatPrintPrice(item.unitPriceMinor);
    case 'INVENTORY_CATEGORY':
      return item.categoryName ?? '';
    case 'INVENTORY_SERVICE_START':
      return service?.start ?? '';
    case 'INVENTORY_SERVICE_TERM':
      return service?.term ?? '';
  }
}
