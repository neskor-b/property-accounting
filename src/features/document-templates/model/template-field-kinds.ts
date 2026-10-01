import type { TemplateFieldKindDto } from '../../../shared/contracts';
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

export function isInventoryKind(kind: TemplateFieldKind): boolean {
  return kind.startsWith('INVENTORY_');
}

const printDateFormat = new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric' });

export function formatPrintDate(date: Date): string {
  return printDateFormat.format(date);
}
