import type { ReferenceKind } from '../../../shared/schemas';

export type ReferenceCopy = {
  // Ярлик вкладки на екрані налаштувань (Задача 4).
  readonly tabLabel: string;
  // Заголовок панелі всередині вкладки — навмисно детальніший за tabLabel там, де короткий
  // ярлик вкладки був би неоднозначним поза контекстом («Статуси» → «Статуси документів»).
  readonly sectionTitle: string;
  readonly createLabel: string;
  // Заголовок модального вікна перейменування; сама кнопка дії в таблиці підписана нейтрально
  // («Перейменувати») незалежно від виду.
  readonly renameLabel: string;
  readonly emptyMessage: string;
  readonly deactivateConfirm: string;
};

// Рішення 63: попередження про незворотність деактивації дослівне й однакове для всіх п'яти
// видів довідників — деактивований запис не можна повернути активним через інтерфейс.
const deactivateConfirm =
  'Деактивований запис не пропонується в нових формах. Повернути його активним не можна — ' +
  'доведеться створити запис наново.';

// Рішення 61: один компонент ReferenceSection обслуговує всі п'ять довідників, обираючи копію за
// видом. Українська копія колокована з фічею, що володіє поняттям (CLAUDE.md §8), а не в
// глобальному файлі рядків.
export const referenceCopy: Readonly<Record<ReferenceKind, ReferenceCopy>> = {
  LOCATION: {
    tabLabel: 'Місця зберігання',
    sectionTitle: 'Місця зберігання',
    createLabel: 'Додати місце',
    renameLabel: 'Перейменувати місце',
    emptyMessage: 'Місць зберігання ще немає',
    deactivateConfirm,
  },
  RESPONSIBLE_PERSON: {
    tabLabel: 'Відповідальні особи',
    sectionTitle: 'Відповідальні особи',
    createLabel: 'Додати особу',
    renameLabel: 'Перейменувати особу',
    emptyMessage: 'Відповідальних осіб ще немає',
    deactivateConfirm,
  },
  STATUS: {
    tabLabel: 'Статуси',
    sectionTitle: 'Статуси документів',
    createLabel: 'Додати статус',
    renameLabel: 'Перейменувати статус',
    emptyMessage: 'Статусів ще немає',
    deactivateConfirm,
  },
  ACCOUNTING_BOOK: {
    tabLabel: 'Книги обліку',
    sectionTitle: 'Книги обліку майна',
    createLabel: 'Додати книгу',
    renameLabel: 'Перейменувати книгу',
    emptyMessage: 'Книг обліку ще немає',
    deactivateConfirm,
  },
  DOCUMENT_REGISTER: {
    tabLabel: 'Журнали реєстрації',
    sectionTitle: 'Журнали реєстрації документів',
    createLabel: 'Додати журнал',
    renameLabel: 'Перейменувати журнал',
    emptyMessage: 'Журналів реєстрації ще немає',
    deactivateConfirm,
  },
};
