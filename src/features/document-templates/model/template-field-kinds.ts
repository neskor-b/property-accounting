import type { InventorySummaryDto, TemplateFieldCaseDto, TemplateFieldKindDto } from '../../../shared/contracts';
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

// Groups are separated by dividers in the kind menu.
export const fieldKindGroups: readonly (readonly TemplateFieldKind[])[] = [
  ['TEXT', 'DATE'],
  ['RESPONSIBLE_PERSON', 'LOCATION', 'ACCOUNTING_BOOK', 'DOCUMENT_REGISTER'],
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
  return kind === 'RESPONSIBLE_PERSON';
}

export function fieldCaseAt(cases: readonly TemplateFieldCaseDto[], address: TemplateFieldAddressDto): GrammaticalCase {
  return cases.find((setting) => setting.list === address.list && setting.name === address.name)?.grammaticalCase ?? 'NOMINATIVE';
}

export function fieldKindAt(kinds: readonly TemplateFieldKindDto[], address: TemplateFieldAddressDto): TemplateFieldKind {
  return kinds.find((setting) => setting.list === address.list && setting.name === address.name)?.kind ?? 'TEXT';
}

export function referenceKindOf(kind: TemplateFieldKind): ReferenceKind | null {
  switch (kind) {
    case 'RESPONSIBLE_PERSON':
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
