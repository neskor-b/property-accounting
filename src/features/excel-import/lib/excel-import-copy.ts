import type {
  ReconcileStatus,
  ReferenceField,
  RowActionKind,
  RowProblemKind,
} from '../../../shared/excel-import/contract';

/** How a reconciliation status reads on screen and in which colour its tag is drawn. */
export const reconcileStatusCopy: Readonly<
  Record<ReconcileStatus, { readonly label: string; readonly color: string }>
> = {
  MATCH: { label: 'Збігається', color: 'green' },
  FILE_MORE: { label: 'У файлі більше', color: 'blue' },
  SYSTEM_MORE: { label: 'В обліку більше', color: 'gold' },
  ONLY_IN_FILE: { label: 'Лише у файлі', color: 'red' },
  AMBIGUOUS: { label: 'Неоднозначно', color: 'orange' },
  ARCHIVED: { label: 'Архівна картка', color: 'default' },
  IDENTITY_CONFLICT: { label: 'Номери суперечать', color: 'red' },
  NUMBER_CELL_LOOKALIKE: { label: 'Номер збережено числом', color: 'volcano' },
};

/** The label of each action a review row can take; `USE_CARD` is completed with a card number. */
export const rowActionCopy: Readonly<Record<RowActionKind, string>> = {
  SKIP: 'Пропустити',
  SET_TO_FILE: 'Привести до файла',
  USE_FIRST_ROW: 'Взяти реквізити першого рядка',
  CREATE_NEW_CARD: 'Створити окрему картку',
  USE_CARD: 'Об’єднати з карткою',
};

/** The group heading and the one-line explanation of each kind of problem, in screen order. */
export const problemCopy: Readonly<
  Record<RowProblemKind, { readonly title: string; readonly hint: string }>
> = {
  MISSING_VALUE: {
    title: 'Не заповнено обов’язкове поле',
    hint: 'Впишіть значення тут (файл не зміниться) або пропустіть рядок.',
  },
  INVALID_NUMBER: {
    title: 'Число не вдалося прочитати',
    hint: 'Ціна — до двох знаків після коми, кількість — до трьох і більша за нуль. Виправте значення або пропустіть рядок.',
  },
  EXISTING_CARD: {
    title: 'Картка вже є в обліку',
    hint: 'Файл і облік — дві версії одного факту: кількості не додаються. Залиште облік як є або приведіть його до файла.',
  },
  CONFLICTS_WITH_EARLIER_ROW: {
    title: 'Суперечить попередньому рядку файла',
    hint: 'Той самий номер, але інші найменування, одиниця чи ціна.',
  },
  POSSIBLE_DUPLICATE: {
    title: 'Можливий дубль',
    hint: 'Різні номери, але однакові найменування, одиниця й ціна. За замовчуванням це окремі картки.',
  },
  AMBIGUOUS_CARD: {
    title: 'Підходить кілька карток',
    hint: 'Рядок без номера збігається з кількома картками за найменуванням.',
  },
  ARCHIVED_CARD: {
    title: 'Картка в архіві',
    hint: 'На архівну картку майно не надходить.',
  },
  IDENTITY_CONFLICT: {
    title: 'Номери суперечать один одному',
    hint: 'Номенклатурний та інвентарний номери вказують на різні картки або інвентарний номер картки інший. Виправте номер у файлі; рядок пропускається.',
  },
  NUMBER_CELL_LOOKALIKE: {
    title: 'Номер збережено як число — перевірте нулі на початку',
    hint: 'Комірка з номером числова, тож нулі на початку могли зникнути, а такий номер без нулів схожий на номер наявної картки. Впишіть номер текстом тут (файл не зміниться) або пропустіть рядок.',
  },
  INACTIVE_REFERENCE: {
    title: 'Деактивований запис довідника',
    hint: 'Місце, особа, книга, категорія чи джерело вимкнені; такий рядок пропускається.',
  },
};

export const referenceFieldCopy = {
  LOCATION: 'Місце зберігання',
  PERSON: 'Відповідальна особа',
  BOOK: 'Книга обліку',
  CATEGORY: 'Категорія',
  SOURCE: 'Джерело надходження',
} as const;

/**
 * The «skip» choice for an unknown name. A place or a person is needed by every row, so its rows
 * are skipped; a book, category or source skips only the rows that would create a card with it —
 * on a registry card the name just does not fill the field and the row goes on.
 */
export const referenceSkipCopy: Readonly<Record<ReferenceField, string>> = {
  LOCATION: 'Пропустити рядки з цією назвою',
  PERSON: 'Пропустити рядки з цією назвою',
  BOOK: 'Пропустити рядки нових карток із цією назвою',
  CATEGORY: 'Пропустити рядки нових карток із цією назвою',
  SOURCE: 'Пропустити рядки нових карток із цією назвою',
};
