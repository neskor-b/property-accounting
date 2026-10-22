import type { ReferenceKind } from '../../../shared/references/contract';

export type ReferenceCopy = {
  // Tab label on the settings screen.
  readonly tabLabel: string;
  // The panel title inside a tab is deliberately more detailed than tabLabel where the short
  // tab label would be ambiguous out of context («Статуси» → «Статуси документів»).
  readonly sectionTitle: string;
  readonly createLabel: string;
  // The title of the rename modal; the action button itself in the table is labelled neutrally
  // («Перейменувати») regardless of the kind.
  readonly renameLabel: string;
  readonly emptyMessage: string;
  readonly deactivateConfirm: string;
  // The section heading's hint: the catalog's role in accounting, not how to use the table, since
  // a new user meets these tabs empty.
  readonly hint: string;
};

// Verbatim and identical for every catalog kind: deactivation has no undo.
// See architecture.md, "Реактивації немає: деактивація — дія в один бік".
const deactivateConfirm =
  'Деактивований запис не пропонується в нових формах. Повернути його активним не можна — ' +
  'доведеться створити запис наново.';

/** Copy for the one ReferenceSection that serves every catalog, selected by kind. */
export const referenceCopy: Readonly<Record<ReferenceKind, ReferenceCopy>> = {
  LOCATION: {
    tabLabel: 'Місця зберігання',
    sectionTitle: 'Місця зберігання',
    createLabel: 'Додати місце',
    renameLabel: 'Перейменувати місце',
    emptyMessage: 'Місць зберігання ще немає',
    deactivateConfirm,
    hint: 'Місце — обовʼязкова сторона будь-якого руху: залишок завжди лежить у якомусь місці.',
  },
  RESPONSIBLE_PERSON: {
    tabLabel: 'Відповідальні особи',
    sectionTitle: 'Відповідальні особи',
    createLabel: 'Додати особу',
    renameLabel: 'Перейменувати особу',
    emptyMessage: 'Відповідальних осіб ще немає',
    deactivateConfirm,
    hint: 'Відповідальна особа необовʼязкова: залишок може лежати в місці, не закріплений за людиною.',
  },
  STATUS: {
    tabLabel: 'Статуси',
    sectionTitle: 'Статуси документів',
    createLabel: 'Додати статус',
    renameLabel: 'Перейменувати статус',
    emptyMessage: 'Статусів ще немає',
    deactivateConfirm,
    hint: 'Спільний перелік кроків для всіх документів; порядок і завершальний крок задає маршрут кожного типу.',
  },
  ACCOUNTING_BOOK: {
    tabLabel: 'Книги обліку',
    sectionTitle: 'Книги обліку майна',
    createLabel: 'Додати книгу',
    renameLabel: 'Перейменувати книгу',
    emptyMessage: 'Книг обліку ще немає',
    deactivateConfirm,
    hint: 'Реквізит картки майна. Назви беріть із ваших паперових книг обліку — вони мають збігатися дослівно.',
  },
  DOCUMENT_REGISTER: {
    tabLabel: 'Журнали реєстрації',
    sectionTitle: 'Журнали реєстрації документів',
    createLabel: 'Додати журнал',
    renameLabel: 'Перейменувати журнал',
    emptyMessage: 'Журналів реєстрації ще немає',
    deactivateConfirm,
    hint: 'Реквізит документа: назва паперового журналу, у якому документ зареєстровано.',
  },
  INVENTORY_CATEGORY: {
    tabLabel: 'Категорії майна',
    sectionTitle: 'Категорії майна',
    createLabel: 'Додати категорію',
    renameLabel: 'Перейменувати категорію',
    emptyMessage: 'Категорій майна ще немає',
    deactivateConfirm,
    hint: 'Категорія групує картки майна: за нею фільтрують список і експорт.',
  },
  INVENTORY_SOURCE: {
    tabLabel: 'Джерела надходження',
    sectionTitle: 'Джерела надходження',
    createLabel: 'Додати джерело',
    renameLabel: 'Перейменувати джерело',
    emptyMessage: 'Джерел надходження ще немає',
    deactivateConfirm,
    hint: 'Джерело надходження показує, звідки майно прийшло в облік: за ним фільтрують список і експорт.',
  },
};
