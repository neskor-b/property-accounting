import type { InventorySummaryDto, TemplateFieldKindDto } from '../../../shared/contracts';
import type { ReferenceKind, TemplateFieldKind } from '../../../shared/schemas';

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
};

// Groups are separated by dividers in the kind menu.
export const fieldKindGroups: readonly (readonly TemplateFieldKind[])[] = [
  ['TEXT', 'DATE'],
  ['RESPONSIBLE_PERSON', 'LOCATION', 'ACCOUNTING_BOOK', 'DOCUMENT_REGISTER'],
  ['INVENTORY_NAME', 'INVENTORY_NUMBER', 'INVENTORY_UNIT', 'INVENTORY_PRICE'],
];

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

export type FormFieldEntry = { readonly name: string; readonly index: number };

// Inventory fields outside lists belong to one inventory card, so they are shown together.
export function splitFieldsByInventory(
  fields: readonly string[],
  kinds: readonly TemplateFieldKindDto[],
): { readonly general: readonly FormFieldEntry[]; readonly inventory: readonly FormFieldEntry[] } {
  const entries = fields.map((name, index) => ({ name, index }));
  const isInventory = (entry: FormFieldEntry) => isInventoryKind(fieldKindAt(kinds, { list: null, name: entry.name }));
  return { general: entries.filter((entry) => !isInventory(entry)), inventory: entries.filter(isInventory) };
}
