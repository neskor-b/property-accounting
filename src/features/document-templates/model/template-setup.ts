import type {
  GrammaticalCase,
  InflectionRequestDto,
  TemplateFieldKind,
  TemplateFormDto,
} from '../../../shared/document-templates/contract';
import { fieldKindLabels, personFieldSetting, personNominative } from './template-field-kinds';
import type { ResponsiblePersonDto } from '../../../shared/responsible-people/contract';

// «Особа» and «Майно» stand for several stored kinds; the second choice («Що підставити») picks the stored one.
export type FieldTypeChoice =
  | 'COMPUTED'
  | 'TEXT'
  | 'DATE'
  | 'PERSON'
  | 'INVENTORY'
  | 'LOCATION'
  | 'ACCOUNTING_BOOK'
  | 'DOCUMENT_REGISTER';

export const fieldTypeOptions = [
  {
    label: 'Загальне',
    options: [
      { value: 'TEXT', label: fieldKindLabels.TEXT },
      { value: 'DATE', label: fieldKindLabels.DATE },
      { value: 'COMPUTED', label: fieldKindLabels.COMPUTED },
    ],
  },
  { label: 'Особа', options: [{ value: 'PERSON', label: 'Особа' }] },
  { label: 'Майно', options: [{ value: 'INVENTORY', label: 'Майно' }] },
  {
    label: 'Довідники',
    options: [
      { value: 'LOCATION', label: fieldKindLabels.LOCATION },
      { value: 'ACCOUNTING_BOOK', label: fieldKindLabels.ACCOUNTING_BOOK },
      { value: 'DOCUMENT_REGISTER', label: fieldKindLabels.DOCUMENT_REGISTER },
    ],
  },
] as const;

export function fieldTypeOf(kind: TemplateFieldKind): FieldTypeChoice {
  if (kind === 'RESPONSIBLE_PERSON' || kind === 'PERSON_ATTRIBUTE') return 'PERSON';
  return kind.startsWith('INVENTORY_') || kind === 'OPERATION_QUANTITY'
    ? 'INVENTORY'
    : (kind as FieldTypeChoice);
}

// What a field becomes when its type is chosen: «Що підставити» starts at the full name or the item name.
export function kindOfFieldType(type: FieldTypeChoice): TemplateFieldKind {
  if (type === 'PERSON') return 'RESPONSIBLE_PERSON';
  return type === 'INVENTORY' ? 'INVENTORY_NAME' : type;
}

export const inventorySubstituteKinds = [
  'INVENTORY_NAME',
  'INVENTORY_NOMENCLATURE_NUMBER',
  'INVENTORY_NUMBER',
  'INVENTORY_UNIT',
  'INVENTORY_PRICE',
  'INVENTORY_CATEGORY',
  'INVENTORY_SERVICE_START',
  'INVENTORY_SERVICE_TERM',
  'OPERATION_QUANTITY',
] as const;

export const inventorySubstituteLabels: Record<(typeof inventorySubstituteKinds)[number], string> =
  {
    INVENTORY_NAME: 'Назва',
    INVENTORY_NOMENCLATURE_NUMBER: 'Номенклатурний номер',
    INVENTORY_NUMBER: 'Інвентарний номер',
    INVENTORY_UNIT: 'Одиниця виміру',
    INVENTORY_PRICE: 'Ціна',
    INVENTORY_CATEGORY: 'Категорія',
    INVENTORY_SERVICE_START: 'Експлуатація: початок',
    INVENTORY_SERVICE_TERM: 'Експлуатація: термін',
    OPERATION_QUANTITY: 'Кількість в операції',
  };

const attributeKeyPrefix = 'attribute:';

// One select key for «Що підставити» of a person field: the full name or a person attribute.
export function personSubstituteKey(kind: TemplateFieldKind, attributeId: string | null): string {
  return kind === 'PERSON_ATTRIBUTE' && attributeId !== null
    ? `${attributeKeyPrefix}${attributeId}`
    : 'RESPONSIBLE_PERSON';
}

export function personSubstituteSetting(key: string): {
  readonly kind: TemplateFieldKind;
  readonly attributeId: string | null;
} {
  return key.startsWith(attributeKeyPrefix)
    ? { kind: 'PERSON_ATTRIBUTE', attributeId: key.slice(attributeKeyPrefix.length) }
    : { kind: 'RESPONSIBLE_PERSON', attributeId: null };
}

export type TemplateScope = {
  readonly list: string | null;
  readonly title: string;
  readonly fields: readonly string[];
};

// Fields outside any list first, then one scope per list; roles and fields never cross a scope.
export function templateScopes(form: TemplateFormDto): readonly TemplateScope[] {
  return [
    ...(form.fields.length > 0
      ? [{ list: null, title: 'Основні поля документа', fields: form.fields }]
      : []),
    ...form.lists.map((list) => ({
      list: list.name,
      title: `Список «${list.name}»`,
      fields: list.columns,
    })),
  ];
}

export type PersonPreview = {
  readonly nominative: string;
  // Absent when the nominative text is the whole answer; present when the inflection channel must be asked.
  readonly request: InflectionRequestDto | null;
};

export function personPreview(input: {
  readonly person: ResponsiblePersonDto;
  readonly kind: TemplateFieldKind;
  readonly attributeId: string | null;
  readonly grammaticalCase: GrammaticalCase;
}): PersonPreview | null {
  const setting = personFieldSetting(input.kind, input.attributeId);
  if (setting === null) return null;
  const nominative = personNominative(input.person, setting);
  const needsInflection = input.grammaticalCase !== 'NOMINATIVE' && nominative.text.trim() !== '';
  return {
    nominative: nominative.text,
    request: needsInflection
      ? {
          text: nominative.text,
          grammaticalCase: input.grammaticalCase,
          as: nominative.as,
          gender: nominative.gender,
        }
      : null,
  };
}
