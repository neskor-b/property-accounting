/**
 * The fields a spreadsheet column can feed, how columns are bound to them (`ColumnMapping`), what
 * each tool still needs from a mapping, and the guess of a mapping from the file's headings.
 * Reconciliation and import share all of it, so a file is mapped the same way for both.
 */
import { foldName } from './import-cell';

export const importFields = [
  'NOMENCLATURE_NUMBER',
  'INVENTORY_NUMBER',
  'NAME',
  'UNIT',
  'PRICE',
  'QUANTITY',
  'LOCATION',
  'PERSON',
  'BOOK',
  'SHEET',
  'CATEGORY',
  'SOURCE',
] as const;
export type ImportField = (typeof importFields)[number];

/** The reference books a name in a file may point to. */
export const referenceFields = ['LOCATION', 'PERSON', 'BOOK', 'CATEGORY', 'SOURCE'] as const;
export type ReferenceField = (typeof referenceFields)[number];

export type CatalogReference = {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
};

/** Where a field's value comes from: nowhere, a column (0-based), or one value for the whole file. */
export type FieldSource =
  | { readonly kind: 'NONE' }
  | { readonly kind: 'COLUMN'; readonly column: number }
  | { readonly kind: 'FIXED'; readonly value: string };

export type ColumnMapping = Readonly<Record<ImportField, FieldSource>>;

const none: FieldSource = { kind: 'NONE' };

export const emptyMapping: ColumnMapping = {
  NOMENCLATURE_NUMBER: none,
  INVENTORY_NUMBER: none,
  NAME: none,
  UNIT: none,
  PRICE: none,
  QUANTITY: none,
  LOCATION: none,
  PERSON: none,
  BOOK: none,
  SHEET: none,
  CATEGORY: none,
  SOURCE: none,
};

/** The only fields that may carry one fixed value for the whole file. */
export const fixedValueFields: readonly ImportField[] = ['LOCATION', 'PERSON', 'SOURCE'];

export type ImportMode = 'RECONCILE' | 'IMPORT';

/** The fields a card number is read from: exact text, never a number and never a folded name. */
export const identifierFields = ['NOMENCLATURE_NUMBER', 'INVENTORY_NUMBER'] as const;
export type IdentifierField = (typeof identifierFields)[number];

/** A field still unmapped, or `IDENTITY` — neither card number nor a name is mapped. */
export type MappingGap = ImportField | 'IDENTITY';

/**
 * What a mode still needs: reconciliation needs a quantity and either number or a name;
 * import needs name, unit, price, quantity and a location (a column or one fixed value).
 */
export function missingMappings(mapping: ColumnMapping, mode: ImportMode): readonly MappingGap[] {
  const gaps: MappingGap[] = [];
  if (mapping.QUANTITY.kind !== 'COLUMN') gaps.push('QUANTITY');
  if (mode === 'RECONCILE') {
    const identities = [...identifierFields, 'NAME'] as const;
    if (identities.every((field) => mapping[field].kind !== 'COLUMN')) {
      gaps.push('IDENTITY');
    }
    return gaps;
  }
  for (const field of ['NAME', 'UNIT', 'PRICE'] as const) {
    if (mapping[field].kind !== 'COLUMN') gaps.push(field);
  }
  if (mapping.LOCATION.kind === 'NONE') gaps.push('LOCATION');
  return gaps;
}

/**
 * Whether quantities are compared per holder (card + place + person) rather than per card: true
 * when the place or the person comes from a column. A fixed value alone does not narrow the
 * comparison.
 */
export function isHolderLevel(mapping: ColumnMapping): boolean {
  return mapping.LOCATION.kind === 'COLUMN' || mapping.PERSON.kind === 'COLUMN';
}

const headingSynonyms: Readonly<Record<ImportField, readonly string[]>> = {
  NOMENCLATURE_NUMBER: [
    'номенклатурний номер',
    'номенклатурний №',
    'номенклатурний',
    'номенкл. номер',
    'номенкл. №',
    'номенкл №',
    'номенкл.номер',
    'номенкл',
    'номер',
    'nomenclature number',
  ],
  INVENTORY_NUMBER: [
    'інвентарний номер',
    'інвентарний №',
    'інвентарний',
    'інв. номер',
    'інв. №',
    'інв №',
    'інв.номер',
    'інв',
    'inventory number',
  ],
  NAME: ['найменування', 'найменування майна', 'назва', 'назва майна', 'майно', 'name'],
  UNIT: ['одиниця виміру', 'од. виміру', 'од.виміру', 'од. вим.', 'одиниця', 'од.', 'unit'],
  PRICE: ['ціна', 'ціна за одиницю', 'ціна, грн', 'вартість одиниці', 'price'],
  QUANTITY: ['кількість', 'к-сть', 'кільк.', 'кількість, шт', 'quantity', 'qty'],
  LOCATION: ['місце зберігання', 'місце', 'склад', 'підрозділ', 'location'],
  PERSON: [
    'відповідальна особа',
    'матеріально відповідальна особа',
    'мво',
    'особа',
    'піб',
    'піп',
    'відповідальний',
    'person',
  ],
  BOOK: ['книга обліку', 'книга', 'книга №', '№ книги', 'book'],
  SHEET: ['аркуш', 'аркуш книги', 'лист', 'sheet'],
  CATEGORY: ['категорія', 'кат.', 'category'],
  SOURCE: ['джерело надходження', 'джерело', 'source'],
};

function headingKey(text: string): string {
  return foldName(text)
    .replace(/[.,:;№#()/\\_-]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * Guesses the mapping from the heading row: each field takes the first column whose heading
 * equals one of its synonyms, ignoring case, spaces and punctuation; a column feeds one field.
 */
export function suggestMapping(headers: readonly string[]): ColumnMapping {
  const keys = headers.map(headingKey);
  const taken = new Set<number>();
  const pick = (field: ImportField): FieldSource => {
    const wanted = headingSynonyms[field].map(headingKey);
    const column = keys.findIndex(
      (key, position) => key !== '' && !taken.has(position) && wanted.includes(key),
    );
    if (column < 0) return none;
    taken.add(column);
    return { kind: 'COLUMN', column };
  };
  return {
    NOMENCLATURE_NUMBER: pick('NOMENCLATURE_NUMBER'),
    INVENTORY_NUMBER: pick('INVENTORY_NUMBER'),
    NAME: pick('NAME'),
    UNIT: pick('UNIT'),
    PRICE: pick('PRICE'),
    QUANTITY: pick('QUANTITY'),
    LOCATION: pick('LOCATION'),
    PERSON: pick('PERSON'),
    BOOK: pick('BOOK'),
    SHEET: pick('SHEET'),
    CATEGORY: pick('CATEGORY'),
    SOURCE: pick('SOURCE'),
  };
}
