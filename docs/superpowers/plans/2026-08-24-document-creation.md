# Створення документа — план виконання

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** дати застосунку другий шлях створення — екран «Створити документ» (`/documents/new`), досяжний зі списку документів і з його порожнього стану, та створення документа-підстави просто з форми, що його потребує (§8.7). Після цього пункту користувач може завести папір в облік, не редагуючи базу вручну, і майстер створення майна перестає впиратися в глухий кут «документів цього типу ще немає».

**Підхід:** уся робота в рендерері — бекенд уже вміє все потрібне. Канал `documents.create` приймає реквізити разом зі `statusId` та `isSigned`; `SqliteDocumentRepository.create` в одній транзакції перевіряє статус проти маршруту типу (`STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE`) і повертає `possibleDuplicate`, з якого `ManageDocuments` робить попередження `POSSIBLE_DUPLICATE_DOCUMENT` (§9). Реквізити виносяться в спільний компонент полів (дзеркало `InventoryDetailsFields`), схема створення будується поверх наявної `buildDocumentFormSchema`, а форма додає два поля, яких немає в редагуванні: тип документа (при редагуванні він заблокований) і статус.

**Стек:** TypeScript, React 19, Ant Design 6, TanStack Query і Router, React Hook Form, Zod, Vitest + Testing Library.

**Спека:** `docs/spec.md` §8.4 (створення й картка документа), §6.1 (реквізити документа), §5.2 і §5.5 (тип, маршрут статусів, завершальність), §8.7 (порожні стани й глухі кути), §9 (попередження про дублікат і адресні відмови), рішення 12, 16, 17, 22 у §12, критерій приймання §15.7. Дизайн узгоджено в брейнштормі 24.08.2026; окремого документа дизайну немає свідомо — `CLAUDE.md` і `docs/superpowers/plans/README.md` забороняють четвертий документ, що уточнює спеку, тож цей план і є артефактом, а чинні рішення після виконання переїжджають у `docs/architecture.md`.

## Рішення, узгоджені перед планом

1. **Статус нового документа — поле з дефолтом на першому активному статусі маршруту.** Не зашита «чернетка»: маршрут налаштовується типом (§5.5), тож дефолт — це перший рядок конфігурації, а не константа. Користувач може одразу поставити «передано», якщо папір уже пішов, — §5.5 прямо дозволяє вносити заднім числом. Дефолт **похідний**: форма зберігає лише свідомий вибір користувача, а ефективний статус обчислюється під час рендеру з маршруту (правила рендерера §1 — нічого не дублюється між власниками).
2. **`isSigned` при створенні завжди `false`.** Ознакою «підписано» володіє картка з власним каналом (`documents.setSigned`, пункт 1 чек-ліста). Форма створення, що несла б її, знову зробила б два власники одного значення — дефект, який пункт 1 щойно прибрав. За замовчуванням «ні» — це і є вимога §6.1.
3. **Після збереження — перехід на картку; попередження про можливий дублікат утримує на екрані створення.** §9: попередження показується після збереження і **не пропонує скасування**. Якщо піти на картку одразу, попередження або губиться, або доводиться тягти його маршрутом. Тому: попереджень немає — `navigate` на `/documents/$documentId`; попередження є — лишаємось, показуємо блок «Документ створено» з посиланням на картку і текстом попередження. Документ у будь-якому разі збережений, і повторне збереження неможливе структурно (фаза читається з `data` мутації, як у майстрі майна, рішення 23).
4. **Дві форми, одна група полів.** `DocumentRequisiteFields` (шість реквізитів §6.1) + `DocumentForm` (редагування, тип заблокований, ефект стеження за `updatedAt`) + `DocumentCreateForm` (створення: тип і статус редаговані, ефекту немає). Дзеркало `InventoryDetailsFields` / `InventoryForm` / `InventoryCreateForm`. Один компонент із прапорцем режиму дав би булевий аргумент, що перемикає непов'язані поведінки, — заборонено `CLAUDE.md`.
5. **Інлайн-створення документа-підстави живе всередині `BasisDocumentSelect`** і монтує ту саму `DocumentCreateForm` у модалці, звужену до допустимих типів операції. Так вирішив пункт 4: поле, що обирає документ, належить власнику документів, і створення з'являється в ньому, а не гачком у чужій фічі.
6. **Створення *типу* документа з форми лишається пункту 9.** §8.7 називає типи документів серед довідників, які поповнюються з форми, але тип документа — це назва, чотири прапорці обов'язковості, маршрут статусів і завершальність (§5.2): це екран налаштувань обліку, а не модалка з одним полем. Порожній перелік типів дає речення без дії — той самий свідомий компроміс, що вже стоїть у майстрі майна для порожнього переліку типів надходження.

## Global Constraints

- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test` — усі три чисті.
- Кожен канал IPC: власний контракт, `z.strictObject`, перевірка відправника. Цей план **не додає й не змінює жодного каналу**: якщо здається, що канал потрібен, спершу перевір `src/shared/ipc/channels.ts` — імовірніше, він уже є.
- Рендерер не має привілейованого доступу: лише типізований preload API. `api`-сегмент фічі — єдине місце, що торкається `window.accountingApi`.
- Ключі кешу приватні для фічі. Жодна фіча не інвалідує чужого ключа; крос-фічевий імпорт лише через `index.ts`.
- Українська для кожного рядка, який бачить користувач; текст живе поруч із фічею, яка ним володіє.
- React Hook Form — єдиний рушій форм; валідація через `@hookform/resolvers/zod`. `rules` і `Form.List` Ant Design не використовуються.
- Невдале збереження ніколи не скидає введених значень (`docs/rules/renderer.md` §5).
- Порожній необов'язковий текст стає `null` перед перетином IPC, ніколи `''`.
- Маршрути пишуться літералами; `useSearch`/`useParams` — лише в `pages/` і `model/`.
- Жодного селектора на `.ant-*`; кольори — з токенів теми; стилі фічі — у колокованому CSS Module.
- Тести: мок рівно на одній межі — `window.accountingApi`; справжній роутер із `createMemoryHistory`; запит по ролі й доступній назві; один тест — одна поведінка, з коментарем `// Catches a production change that …`.
- Похідне значення не дзеркалиться у стан і не синхронізується ефектом (`docs/rules/renderer.md` §1, §8). У цьому плані це стосується насамперед ефективного статусу.

**Стан репозиторію на момент написання плану.** У робочому дереві лежить незакомічена правка `src/features/inventory/pages/InventoryPage.tsx`: перенос рядка й імпорт `Flex`, який ніде не використовується. Гейт вона не валить (перевірено: `eslint` і `tsc --noEmit` чисті), але потрапить у перший же `git add` цього плану. Прибрати або доробити її **до** Task 1, окремим комітом. Там само: `src/renderer/app/ApplicationShell.tsx` дає три попередження `no-unused-vars` (`Typography`, `Button`, `Header`) — вони з коміту `0be1ffb`, передують цьому планові й не є його справою.

**Три тести, що падають на `main`.** `document-card-page.test.tsx` і `documents-page.test.tsx` мають три відомі падіння, що передують цьому планові (комбобокси AntD під jsdom). Вони не є наслідком жодної задачі нижче й не «лагодяться мимохідь». Нові тести, що потребують вибору в `Select`, пишуться за зразком `tests/renderer/inventory-create-page.test.tsx`, де така взаємодія працює.

---

## Структура файлів

**Створюються:**

- `src/features/documents/model/document-status-route.ts` — чисті правила маршруту статусів.
- `src/features/documents/model/document-create-schema.ts` — схема форми створення й перетворювач у запит.
- `src/features/documents/model/useDocumentCreation.ts` — модель екрана створення.
- `src/features/documents/ui/DocumentRequisiteFields.tsx` — шість реквізитів, спільних для обох форм.
- `src/features/documents/ui/DocumentCreateForm.tsx` (+ `.module.css`, якщо знадобиться розкладка) — форма створення.
- `src/features/documents/pages/DocumentCreatePage.tsx` — екран `/documents/new`.

**Змінюються:**

- `src/features/documents/routes.tsx` — маршрут `/documents/new`.
- `src/features/documents/pages/DocumentsPage.tsx` — кнопка «Створити документ» і дія порожнього списку.
- `src/features/documents/pages/DocumentCardPage.tsx` — сортування маршруту статусів переїжджає в `model`.
- `src/features/documents/ui/DocumentForm.tsx` — переходить на спільний компонент полів.
- `src/features/documents/model/document-save-failure.ts` — мапінг відмов форми створення.
- `src/features/documents/ui/BasisDocumentSelect.tsx` — інлайн-створення документа-підстави.

**Тести:** `tests/unit/{document-status-route,document-create-schema}.test.ts`, доповнення в `tests/unit/document-save-failure.test.ts`, `tests/renderer/document-create-page.test.tsx` (новий), доповнення в `tests/renderer/{documents-page,basis-document-select}.test.tsx`.

**Не входить у цей пункт:** пошук за номером запису в журналі й `Drawer` із чіпами (пункт 6); створення типу документа й статусу з форми (пункт 9); зв'язування документів у мить створення — зв'язок додається на картці, як зараз (§8.4), бо заявка й накладна-вимога рідко заводяться одним заходом.

---

### Task 1: Маршрут статусів як чисте правило

**Files:**
- Create: `src/features/documents/model/document-status-route.ts`
- Modify: `src/features/documents/pages/DocumentCardPage.tsx` (інлайн-сортування → виклик модуля)
- Test: `tests/unit/document-status-route.test.ts`

**Interfaces:**
- Consumes: `DocumentTypeStatusDto` (`src/shared/contracts.ts`), який уже віддає `useDocumentTypeStatuses`.
- Produces: `sortedStatusRoute`, `selectableStatuses`, `initialStatusId`, `effectiveStatusId`. Використають Task 7 і Task 9.

- [ ] **Step 1: Написати падючі тести**

`tests/unit/document-status-route.test.ts`, без рендеру — це чисті функції:

```ts
import { describe, expect, it } from 'vitest';
import {
  effectiveStatusId, initialStatusId, selectableStatuses, sortedStatusRoute,
} from '../../src/features/documents/model/document-status-route';
import type { DocumentTypeStatusDto } from '../../src/shared/contracts';

function status(overrides: Partial<DocumentTypeStatusDto>): DocumentTypeStatusDto {
  return {
    documentTypeId: 'type-1', statusId: 'status-1', statusName: 'Оформлено',
    statusIsActive: true, sortOrder: 0, isFinal: false, ...overrides,
  };
}
```

Чотири поведінки, кожна окремим `it` із коментарем `// Catches a production change that …`:

1. `sortedStatusRoute` повертає маршрут за `sortOrder`, а не в порядку приходу з бази (перелік, поданий як `[sortOrder: 2, 0, 1]`, виходить `[0, 1, 2]`).
2. `selectableStatuses` прибирає деактивовані статуси: репозиторій приймає деактивований статус лише тоді, коли документ уже його має (§5.5), тож пропонувати його в новому документі означало б будувати форму, збереження якої буде відхилене.
3. `initialStatusId` повертає перший активний статус маршруту; для маршруту без жодного активного — `''`.
4. `effectiveStatusId('status-9', route)` повертає дефолт маршруту, коли обраний статус до цього маршруту не належить (сталося після зміни типу), і повертає сам обраний, коли належить.

- [ ] **Step 2: Прогнати тести й переконатися, що вони падають**

Run: `pnpm vitest run tests/unit/document-status-route.test.ts`
Expected: FAIL — модуля ще немає.

- [ ] **Step 3: Написати модуль**

```ts
import type { DocumentTypeStatusDto } from '../../../shared/contracts';

export function sortedStatusRoute(
  route: readonly DocumentTypeStatusDto[],
): readonly DocumentTypeStatusDto[] {
  return [...route].sort((first, second) => first.sortOrder - second.sortOrder);
}

/**
 * A new document may only enter an active status. `SqliteDocumentRepository.validateStatus`
 * accepts a deactivated one only for a document that already carries it (§5.5, decision 4), so a
 * field offering it here would build a form whose save is refused for a reason the user cannot see.
 */
export function selectableStatuses(
  route: readonly DocumentTypeStatusDto[],
): readonly DocumentTypeStatusDto[] {
  return sortedStatusRoute(route).filter((status) => status.statusIsActive);
}

// '' means "this route offers nothing" — the same sentinel every form schema here already uses.
export function initialStatusId(route: readonly DocumentTypeStatusDto[]): string {
  return selectableStatuses(route)[0]?.statusId ?? '';
}

/**
 * The form owns the user's explicit choice; the effective status is derived during render. That is
 * what keeps the route's default from becoming a second copy of a value the configuration already
 * decides (renderer rules §1) — and what makes changing the document type correct without an
 * effect: a status belonging to the previous type simply stops being selectable.
 */
export function effectiveStatusId(
  chosenStatusId: string,
  route: readonly DocumentTypeStatusDto[],
): string {
  const selectable = selectableStatuses(route);
  return selectable.some((status) => status.statusId === chosenStatusId)
    ? chosenStatusId
    : initialStatusId(route);
}
```

- [ ] **Step 4: Прибрати дубль у картці документа**

У `DocumentCardPage` замінити

```ts
const routeStatuses = [...(statuses.data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
```

на `const routeStatuses = sortedStatusRoute(statuses.data ?? []);`. Поведінка не змінюється: картка й далі показує **всі** статуси маршруту, включно з деактивованим, у якому документ може перебувати (§5.5). `selectableStatuses` тут навмисно не застосовується.

- [ ] **Step 5: Прогнати гейт**

Run: `pnpm typecheck && pnpm lint && pnpm vitest run tests/unit/document-status-route.test.ts tests/renderer/document-card-page.test.tsx`
Expected: PASS для нового файлу; `document-card-page.test.tsx` — без **нових** падінь понад три відомі.

- [ ] **Step 6: Коміт**

```bash
git add src/features/documents/model/document-status-route.ts src/features/documents/pages/DocumentCardPage.tsx tests/unit/document-status-route.test.ts
git commit -m "feat(documents): read the status route through one rule"
```

---

### Task 2: Схема форми створення й перетворювач у запит

**Files:**
- Create: `src/features/documents/model/document-create-schema.ts`
- Modify: `src/features/documents/model/document-form-schema.ts` (тип параметра)
- Test: `tests/unit/document-create-schema.test.ts`

**Interfaces:**
- Consumes: `buildDocumentFormSchema`, `documentFormDefaults`, `documentFormValuesToRequest` (`document-form-schema.ts`), `DocumentCreateRequest` (`src/shared/schemas.ts`).
- Modifies: `document-form-schema.ts` — параметр `buildDocumentFormSchema` звужується до нового експортованого типу `DocumentTypeRequisiteRequirements`.
- Produces: `buildDocumentCreateSchema`, `documentCreateDefaults`, `documentCreateValuesToRequest`, типи `DocumentCreateFormInput` / `DocumentCreateFormValues`. Використають Task 3, 5, 7.

- [ ] **Step 1: Написати падючі тести**

`tests/unit/document-create-schema.test.ts` — за зразком наявного `tests/unit/document-form-schema.test.ts` (той самий спосіб зібрати `DocumentTypeDto`-фікстуру). Поведінки:

1. Тип із `requiresNumber: true` відхиляє порожній номер повідомленням «Вкажіть номер документа», а тип із `requiresNumber: false` його приймає — успадковано від базової схеми, але перевіряється тут, бо саме ця схема доходить до форми створення.
2. Порожній необов'язковий текст стає `null`, а не `''` (§6.1: «не вказано», а не порожній текст).
3. Порожній `documentTypeId` відхиляється повідомленням «Оберіть тип документа».
4. `documentCreateValuesToRequest(values, 'status-2')` дає запит, у якому `statusId` — саме переданий, `isSigned` — `false`, а решта полів збігається з `documentFormValuesToRequest(values)`.
5. `documentCreateDefaults()` дає порожні поля й `statusId: ''` — форма стартує без свідомого вибору статусу.
6. `buildDocumentCreateSchema(null)` — стан «тип ще не обрано» — не вимагає жодного реквізиту, але відхиляє порожній `documentTypeId`. Форма не має права вимагати номер, поки не знає типу, який вирішує, чи він обов'язковий (§5.2).

- [ ] **Step 2: Прогнати тести й переконатися, що вони падають**

Run: `pnpm vitest run tests/unit/document-create-schema.test.ts`
Expected: FAIL — модуля ще немає.

- [ ] **Step 3: Написати модуль**

```ts
import { z } from 'zod';
import type { DocumentTypeDto } from '../../../shared/contracts';
import type { DocumentCreateRequest } from '../../../shared/schemas';
import {
  buildDocumentFormSchema, documentFormDefaults, documentFormValuesToRequest,
  type DocumentFormValues,
} from './document-form-schema';

/**
 * The creation form is the requisites form plus the one field the card owns elsewhere: the status.
 * Its validity is not checked here — an empty route is an obstacle visible before the save (§8.7),
 * so the form explains it and disables saving instead of letting the user press a button that the
 * repository would refuse with STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE.
 */
/**
 * `null` is the state before a type is chosen: requirements come from the type (§5.2), so nothing
 * else can be required yet, and the only refusal the schema can produce is "Оберіть тип документа".
 */
export function buildDocumentCreateSchema(documentType: DocumentTypeRequisiteRequirements | null) {
  return z.strictObject({
    ...buildDocumentFormSchema(documentType ?? noRequirements).shape,
    statusId: z.string(),
  });
}

const noRequirements: DocumentTypeRequisiteRequirements = {
  requiresNumber: false,
  requiresDocumentDate: false,
  requiresRegister: false,
  requiresRegisterEntryNumber: false,
};

export type DocumentCreateSchema = ReturnType<typeof buildDocumentCreateSchema>;
export type DocumentCreateFormInput = z.input<DocumentCreateSchema>;
export type DocumentCreateFormValues = z.output<DocumentCreateSchema>;

export function documentCreateDefaults(): DocumentCreateFormInput {
  return { ...documentFormDefaults(null, ''), statusId: '' };
}

/**
 * `statusId` arrives as an argument rather than off `values`, because what the form stores is the
 * user's explicit choice and what the document needs is the effective status — the route's default
 * until the user overrides it (`effectiveStatusId`). One resolution point, at the call site that
 * already holds the route.
 *
 * `isSigned` is always false: "усі підписи зібрано" is the card's own control (§5.3), and item 1 of
 * the checklist removed exactly this kind of second owner from the requisites form.
 */
export function documentCreateValuesToRequest(
  values: DocumentFormValues,
  statusId: string,
): DocumentCreateRequest {
  return { ...documentFormValuesToRequest(values), statusId, isSigned: false };
}
```

`DocumentTypeRequisiteRequirements` — це `Pick<DocumentTypeDto, 'requiresNumber' | 'requiresDocumentDate' | 'requiresRegister' | 'requiresRegisterEntryNumber'>`, оголошений і експортований у `document-form-schema.ts`, і тим самим кроком параметр `buildDocumentFormSchema` звужується з `DocumentTypeDto` до нього. Це чисте звуження вимог: чотири прапорці — рівно те, що функція читала й доти, `DocumentTypeDto` лишається присвоюваним, жоден виклик не змінюється.

Якщо `.shape` на `z.strictObject` виявиться незручним у поточній версії Zod — не обходити його `as`, а винести `documentDetailsFormShape(documentType)` із `document-form-schema.ts` і зібрати обидві схеми з нього. Дубльованої валідації в жодному разі не заводити.

- [ ] **Step 4: Прогнати тести**

Run: `pnpm vitest run tests/unit/document-create-schema.test.ts tests/unit/document-form-schema.test.ts`
Expected: PASS.

- [ ] **Step 5: Коміт**

```bash
git add src/features/documents/model tests/unit/document-create-schema.test.ts
git commit -m "feat(documents): add the creation form schema and its request builder"
```

---

### Task 3: Відмова створення знаходить своє поле

**Files:**
- Modify: `src/features/documents/model/document-save-failure.ts`
- Test: `tests/unit/document-save-failure.test.ts`

**Interfaces:**
- Consumes: коди `DocumentCatalogError` — `DOCUMENT_TYPE_NOT_FOUND` (`ManageDocuments.requirementsOf`), `DOCUMENT_STATUS_REQUIRED` (`domain/documents.ts`), `STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE` (`SqliteDocumentRepository.validateStatus`).
- Produces: `documentCreateSaveFailureField(code)`. Використає Task 7.

- [ ] **Step 1: Написати падючі тести**

Додати в наявний `tests/unit/document-save-failure.test.ts`:

1. `documentCreateSaveFailureField('STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE')` дає `'statusId'` — відмова називає місце виправлення (§9), і це поле статусу, а не футер.
2. `documentCreateSaveFailureField('DOCUMENT_TYPE_NOT_FOUND')` дає `'documentTypeId'`.
3. `documentCreateSaveFailureField('DOCUMENT_NUMBER_REQUIRED')` дає `'number'` — форма створення успадковує весь мапінг реквізитів, а не заводить власний.
4. `documentSaveFailureField('STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE')` лишається `null` — форма редагування статусу не несе, і показувати відмову там нема де; вона йде у футер.

- [ ] **Step 2: Прогнати тести й переконатися, що вони падають**

Run: `pnpm vitest run tests/unit/document-save-failure.test.ts`
Expected: FAIL — функції ще немає.

- [ ] **Step 3: Додати мапінг**

```ts
// The creation form carries two fields the requisites form does not — the type and the status —
// so it maps three more codes onto them. Everything else is the same catalog of refusals.
const fieldByCreateFailureCode: Readonly<Record<string, keyof DocumentCreateFormInput>> = {
  ...fieldByFailureCode,
  DOCUMENT_TYPE_REQUIRED: 'documentTypeId',
  DOCUMENT_TYPE_NOT_FOUND: 'documentTypeId',
  DOCUMENT_STATUS_REQUIRED: 'statusId',
  STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE: 'statusId',
};

export function documentCreateSaveFailureField(
  code: string,
): keyof DocumentCreateFormInput | null {
  return fieldByCreateFailureCode[code] ?? null;
}
```

Коментар про `CATALOG_RECORD_NOT_FOUND`, що вже стоїть у файлі, лишається чинним і для створення: код неоднозначний, тож іде у футер.

- [ ] **Step 4: Прогнати тести**

Run: `pnpm vitest run tests/unit/document-save-failure.test.ts`
Expected: PASS.

- [ ] **Step 5: Коміт**

```bash
git add src/features/documents/model/document-save-failure.ts tests/unit/document-save-failure.test.ts
git commit -m "feat(documents): map a creation refusal onto the field that fixes it"
```

---

### Task 4: Реквізити документа — один компонент для обох форм

**Files:**
- Create: `src/features/documents/ui/DocumentRequisiteFields.tsx`
- Modify: `src/features/documents/ui/DocumentForm.tsx`
- Test: наявні `tests/renderer/document-card-page.test.tsx` — рефакторинг без нових тестів.

**Interfaces:**
- Consumes: `documentSaveFailureField` (Task 3 не змінює цієї функції), `ReferenceSelect` із фічі `references`.
- Produces: `DocumentRequisiteFields<TValues extends DocumentFormInput>`. Використає Task 7.

- [ ] **Step 1: Переконатися, що наявні тести зелені перед рефакторингом**

Run: `pnpm vitest run tests/renderer/document-card-page.test.tsx`
Expected: три відомі падіння і нічого понад них. Записати їхні назви — після рефакторингу перелік має бути буквально тим самим.

- [ ] **Step 2: Створити компонент полів**

Шість реквізитів §6.1 — номер, дата документа, журнал реєстрації (через `ReferenceSelect`), номер запису в журналі, дата реєстрації, примітка — переносяться з `DocumentForm` дослівно, разом із розміткою `Form.Item`, `htmlFor`, `validateStatus` і `help`. Узагальнення за типом значень — точно як в `InventoryDetailsFields`, включно з поясненням, чому `Control<T>` інваріантний і навіщо `detailsFieldName`:

```tsx
function requisiteFieldName<TValues extends DocumentFormInput>(
  name: keyof DocumentFormInput,
): Path<TValues> {
  return name as Path<TValues>;
}

type DocumentRequisiteFieldsProps<TValues extends DocumentFormInput> = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly control: Control<TValues, any, FieldValues>;
  readonly errors: Partial<Record<keyof DocumentFormInput, { readonly message?: string }>>;
  readonly failedField: keyof DocumentFormInput | keyof DocumentCreateFormInput | null;
  readonly saveFailure: PublicError | null;
};
```

`failedField` приходить **пропсом**, а не обчислюється всередині: форма редагування й форма створення мають різні мапінги (Task 3), і компонент полів не має права вибирати між ними. Це доменне значення цього екрана, тож проп доречний (`docs/rules/renderer.md` §2).

- [ ] **Step 3: Перевести форму редагування на цей компонент**

`DocumentForm` лишає собі: `useForm`, ефект стеження за `updatedAt`, заблокований `Select` типу, футерний `Alert`, кнопку. Шість `Form.Item` замінюються одним `<DocumentRequisiteFields … />`. Кількість рядків у `DocumentForm` має впасти приблизно вдвічі; якщо ні — щось не перенесено.

- [ ] **Step 4: Прогнати тести редагування**

Run: `pnpm vitest run tests/renderer/document-card-page.test.tsx`
Expected: той самий перелік падінь, що й у Step 1 — три відомі, жодного нового. Доступні назви полів не змінюються, бо саме за ними шукають тести.

- [ ] **Step 5: Прогнати гейт і закомітити**

```bash
git add src/features/documents/ui
git commit -m "refactor(documents): extract the requisites into one field group"
```

---

### Task 5: Модель екрана створення

**Files:**
- Create: `src/features/documents/model/useDocumentCreation.ts`
- Test: покривається тестами Task 7 і Task 8 через екран — окремого тесту хука немає (правило: тестуємо те, що бачить користувач, і те, що перетнуло межу IPC).

**Interfaces:**
- Consumes: `useDocumentCreateMutation` (уже є в `api/document-api.ts`), `DocumentSaveDto`.
- Produces: `{ saved, saveFailure, isSaving, saveDocument }`. Використає Task 7.

- [ ] **Step 1: Написати модель**

```ts
import { useNavigate } from '@tanstack/react-router';
import type { DocumentSaveDto, PublicError } from '../../../shared/contracts';
import type { DocumentCreateRequest } from '../../../shared/schemas';
import { DocumentsRendererError, useDocumentCreateMutation } from '../api/document-api';

function publicErrorOf(error: Error | null): PublicError | null {
  if (!error) {
    return null;
  }
  return error instanceof DocumentsRendererError
    ? error.publicError
    : { code: 'INTERNAL_ERROR', message: 'Не вдалося створити документ' };
}

/**
 * The saved document is read from the mutation's own data, never mirrored into state — the same
 * structure decision 23 gave the inventory wizard. Two consequences fall out of it for free: a
 * second press cannot create a second document, and the phase the form renders is always the phase
 * the server actually produced.
 *
 * Navigation is the normal ending (§8.4: the created document opens as a card). A warning keeps the
 * user here instead: §9 says a possible duplicate is reported *after* saving and offers no
 * cancellation, so the report has to be somewhere the user is still standing.
 */
export function useDocumentCreation() {
  const navigate = useNavigate();
  const create = useDocumentCreateMutation();
  const saved: DocumentSaveDto | null = create.data ?? null;

  async function saveDocument(request: DocumentCreateRequest): Promise<void> {
    try {
      const result = saved ?? (await create.mutateAsync(request));
      if (result.warnings.length === 0) {
        navigate({ to: '/documents/$documentId', params: { documentId: result.document.id } });
      }
    } catch {
      // The refusal already lives in the mutation state, and the form reads it from there (§9).
      return;
    }
  }

  return {
    saved,
    saveFailure: publicErrorOf(create.error),
    isSaving: create.isPending,
    saveDocument,
  };
}
```

- [ ] **Step 2: Прогнати гейт**

Run: `pnpm typecheck && pnpm lint`
Expected: PASS. Тести хок отримає в Task 7.

- [ ] **Step 3: Коміт**

```bash
git add src/features/documents/model/useDocumentCreation.ts
git commit -m "feat(documents): add the creation model"
```

---

### Task 6: Маршрут `/documents/new` і два входи зі списку

**Files:**
- Create: `src/features/documents/pages/DocumentCreatePage.tsx` (каркас)
- Modify: `src/features/documents/routes.tsx`, `src/features/documents/pages/DocumentsPage.tsx`
- Test: `tests/renderer/documents-page.test.tsx`

**Interfaces:**
- Consumes: нічого нового.
- Produces: маршрут `/documents/new`; два `Link` на нього. Закриває борг «`emptyAction` на `DocumentTable` не має викликача» (`docs/status.md` §6).

- [ ] **Step 1: Написати падючі тести входу**

Додати в `tests/renderer/documents-page.test.tsx` дві поведінки:

1. Список документів має кнопку «Створити документ», що веде на `/documents/new`: рендер `App` із `createMemoryHistory({ initialEntries: ['/documents'] })`, клік по посиланню з доступною назвою «Створити документ», очікування заголовка «Створення документа». `// Catches a production change that leaves the only creation path unreachable from the list.`
2. Порожній список без застосованих фільтрів пропонує «Створити перший документ» (§8.7: порожній список — речення й дія). Фільтри не застосовані, `documents.list` повертає порожню сторінку. `// Catches a production change that turns the empty documents list back into a dead end.`

Порядок гілок у `DocumentTable` уже правильний: коли фільтри застосовані, показується «Скинути фільтри», а не дія створення. Окремим тестом це не покривається — гілка вже має свій тест.

- [ ] **Step 2: Прогнати тести й переконатися, що вони падають**

Run: `pnpm vitest run tests/renderer/documents-page.test.tsx`
Expected: FAIL на двох нових (плюс відомі падіння файлу).

- [ ] **Step 3: Додати сторінку-каркас**

```tsx
export function DocumentCreatePage() {
  return (
    <section aria-labelledby="document-create-title">
      <Typography.Title id="document-create-title" level={1}>
        Створення документа
      </Typography.Title>
    </section>
  );
}
```

Форма приїде в Task 7. Каркас потрібен зараз, щоб маршрут існував і тести входу могли пройти.

- [ ] **Step 4: Оголосити маршрут**

У `routes.tsx` — між списком і карткою, щоб `/documents/new` не з'їдався маршрутом `/documents/$documentId`:

```tsx
  const createRoute_ = createRoute({
    getParentRoute: () => parentRoute,
    path: '/documents/new',
    component: DocumentCreatePage,
  });

  return [listRoute, createRoute_, cardRoute] as const;
```

Назва локальної змінної не має конфліктувати з імпортованим `createRoute`; в інвентарі це `createCardRoute` — тут доречно `createDocumentRoute`. `validateSearch` немає: екран не має стану, що переживає навігацію.

- [ ] **Step 5: Додати входи у список**

У `DocumentsPage`, першим елементом `Space` (дзеркало `InventoryPage`):

```tsx
<Link to="/documents/new">
  <Button type="primary">Створити документ</Button>
</Link>
```

і в `DocumentTable`: `emptyAction={<Link to="/documents/new">Створити перший документ</Link>}`.

- [ ] **Step 6: Прогнати тести**

Run: `pnpm vitest run tests/renderer/documents-page.test.tsx`
Expected: два нові — PASS; перелік відомих падінь не змінився.

- [ ] **Step 7: Коміт**

```bash
git add src/features/documents tests/renderer/documents-page.test.tsx
git commit -m "feat(documents): open a creation screen from the list"
```

---

### Task 7: Форма створення — тип, статус, реквізити, збереження

**Files:**
- Create: `src/features/documents/ui/DocumentCreateForm.tsx`
- Modify: `src/features/documents/pages/DocumentCreatePage.tsx`
- Test: `tests/renderer/document-create-page.test.tsx` (новий)

**Interfaces:**
- Consumes: `buildDocumentCreateSchema`, `documentCreateDefaults`, `documentCreateValuesToRequest` (Task 2); `selectableStatuses`, `effectiveStatusId` (Task 1); `documentCreateSaveFailureField` (Task 3); `DocumentRequisiteFields` (Task 4); `useDocumentTypes`, `useDocumentTypeStatuses` із фічі `document-types`; `useDocumentCreation` (Task 5).
- Produces: `DocumentCreateForm` — форма, яку Task 9 змонтує ще й у модалці.

- [ ] **Step 1: Написати падючі тести**

Новий `tests/renderer/document-create-page.test.tsx`, jsdom-обгортки (`getComputedStyle`, `matchMedia`, `ResizeObserver`) копіюються з `tests/renderer/inventory-create-page.test.tsx` — саме там взаємодія з `Select` під jsdom працює. Поведінки:

1. **Обов'язковість приходить із типу.** Тип із `requiresNumber: true`: збереження з порожнім номером не викликає `documents.create` і показує «Вкажіть номер документа». `// Catches a production change that hard-codes which requisites are required instead of reading the type (§5.2).`
2. **Успішне збереження несе те, що обрав користувач.** Обрати тип, заповнити номер і дату, зберегти → `documents.create` викликано рівно один раз із об'єктом, у якому `documentTypeId`, `number`, `documentDate` — введені, `statusId` — перший активний статус маршруту, `isSigned: false`, порожні необов'язкові поля — `null`, а не `''`. Далі — перехід на `/documents/$documentId` (заголовок картки на екрані).
3. **Статус за замовчуванням — перший активний у маршруті, і його можна перевизначити.** Маршрут `[{sortOrder: 0, deactivated}, {sortOrder: 1, «оформлено»}, {sortOrder: 2, «передано»}]`: поле показує «оформлено», деактивованого в переліку немає, після вибору «передано» запит несе саме його. `// Catches a production change that hard-codes the first status of a route instead of the first selectable one (§5.5).`
4. **Зміна типу переобирає статус.** Обрати тип A, обрати другий статус його маршруту, перемкнути на тип B з іншим маршрутом → поле показує дефолт типу B, а не статус, якого в маршруті B немає. `// Catches a production change that lets a document be saved with a status from a foreign type (§5.5).`
5. **Тип без жодного активного статусу пояснює себе.** Речення «Для цього типу не налаштовано жодного активного статусу»; кнопка збереження недоступна; `documents.create` не викликано. §8.7: перешкода, видна наперед, показується в мить появи поля.
6. **Порожній перелік типів — речення без дії.** `documentTypes.list` повертає `[]` → «Типів документів ще немає», форма без полів, `documents.create` не викликано.
7. **Відмова стає біля свого поля й не скидає введеного.** `documents.create` повертає `STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE` → повідомлення біля поля статусу, введений номер лишається у формі (§9, `docs/rules/renderer.md` §5).

- [ ] **Step 2: Прогнати тести й переконатися, що вони падають**

Run: `pnpm vitest run tests/renderer/document-create-page.test.tsx`
Expected: FAIL — форми ще немає.

- [ ] **Step 3: Написати форму**

Каркас, який задає межі відповідальності (повний код пише виконавець):

```tsx
type DocumentCreateFormProps = {
  // undefined means "every active type"; a narrowed list is what the basis-document modal passes
  // (Task 9), where only the operation type's allowed types may be created.
  readonly allowedDocumentTypeIds?: readonly string[];
  readonly submitLabel: string;
  // Present only after the document exists. It carries both meanings at once: the phase (the form
  // locks, the submit button goes away) and what to show instead — the caller's own notice.
  readonly savedNotice?: ReactNode;
  readonly saveFailure: PublicError | null;
  readonly isSaving: boolean;
  readonly saveDocument: (request: DocumentCreateRequest) => Promise<void>;
};

export function DocumentCreateForm({ … }: DocumentCreateFormProps) {
  const documentTypes = useDocumentTypes();
  const availableTypes = (documentTypes.data ?? []).filter(
    (type) => allowedDocumentTypeIds === undefined || allowedDocumentTypeIds.includes(type.id),
  );

  const { control, formState: { errors }, handleSubmit } = useForm<
    DocumentCreateFormInput, undefined, DocumentCreateFormValues
  >({
    // The schema depends on a field of the form it validates (the type decides which requisites are
    // required, §5.2). Reading the type out of the values being validated is what keeps that from
    // becoming a circular declaration — and the resolver is read at validation time, so rebuilding
    // it every render costs nothing and needs no memoisation (`docs/rules/renderer.md` §7).
    resolver: (values, context, options) =>
      zodResolver(buildDocumentCreateSchema(
        availableTypes.find((type) => type.id === values.documentTypeId) ?? null,
      ))(values, context, options),
    defaultValues: documentCreateDefaults(),
  });

  const documentTypeId = useWatch({ control, name: 'documentTypeId' });
  const chosenStatusId = useWatch({ control, name: 'statusId' });
  const selectedType = availableTypes.find((type) => type.id === documentTypeId) ?? null;
  const statuses = useDocumentTypeStatuses(documentTypeId === '' ? null : documentTypeId);
  const statusOptions = selectableStatuses(statuses.data ?? []);
  // Derived during render, never mirrored into state: the route decides the default, the form
  // stores only the user's own choice (renderer rules §1).
  const statusId = effectiveStatusId(chosenStatusId, statuses.data ?? []);
  const failedField = saveFailure ? documentCreateSaveFailureField(saveFailure.code) : null;

  async function submitDocument(values: DocumentCreateFormValues): Promise<void> {
    await saveDocument(documentCreateValuesToRequest(values, statusId));
  }
  …
}
```

Правила, які має задовольняти розмітка:

- порядок полів: тип → статус → реквізити (`DocumentRequisiteFields`) — від того, що визначає обов'язковість, до того, що від неї залежить;
- статус показує завершальність тим самим `Tag`, що й картка («Завершальний»), — §5.5: позначено, але не заблоковано;
- `documentTypes.isError` дає `Alert` замість форми, як у `DocumentForm`;
- порожній `availableTypes` при успішному запиті — речення «Типів документів ще немає» (без дії: створення типу — пункт 9);
- `statusId === ''` при завантаженому маршруті — речення «Для цього типу не налаштовано жодного активного статусу», кнопка `disabled`;
- `savedNotice` присутній → усі поля `disabled`, кнопки збереження немає, під формою — сам `savedNotice`;
- футерний `Alert` — лише коли `saveFailure` є, а `failedField === null`.

- [ ] **Step 4: Підключити форму до сторінки**

```tsx
export function DocumentCreatePage() {
  const creation = useDocumentCreation();
  return (
    <section aria-labelledby="document-create-title">
      <Typography.Title id="document-create-title" level={1}>Створення документа</Typography.Title>
      <DocumentCreateForm
        submitLabel="Створити документ"
        saveFailure={creation.saveFailure}
        isSaving={creation.isSaving}
        saveDocument={creation.saveDocument}
      />
    </section>
  );
}
```

`savedNotice` сторінка почне передавати в Task 8 — доти успішне збереження завжди веде на картку.

- [ ] **Step 5: Прогнати тести**

Run: `pnpm vitest run tests/renderer/document-create-page.test.tsx`
Expected: PASS.

- [ ] **Step 6: Коміт**

```bash
git add src/features/documents tests/renderer/document-create-page.test.tsx
git commit -m "feat(documents): create a document from the creation screen"
```

---

### Task 8: Можливий дублікат утримує на екрані

**Files:**
- Modify: `src/features/documents/pages/DocumentCreatePage.tsx`
- Test: `tests/renderer/document-create-page.test.tsx`

**Interfaces:**
- Consumes: `creation.saved` (Task 5).
- Produces: блок «Документ створено» з попередженням і посиланням на картку.

- [ ] **Step 1: Написати падючі тести**

1. **Попередження показується після збереження й лишає користувача на екрані.** `documents.create` повертає `{ document, warnings: [{ code: 'POSSIBLE_DUPLICATE_DOCUMENT', message: 'Можливий дублікат документа' }] }` → на екрані «Створення документа» видно текст попередження, блок «Документ створено» з посиланням на картку; переходу не сталося. `// Catches a production change that navigates away from a duplicate warning the user never sees (§9).`
2. **Скасування не пропонується.** У блоці немає кнопки з назвою «Скасувати» / «Видалити» — §9 прямо каже, що попередження не пропонує скасування; документ уже збережено.
3. **Другий документ створити неможливо.** Після попередження кнопки збереження немає, а `documents.create` лишається викликаним рівно один раз. `// Catches a production change that lets one submit create two documents (decision 23's structure).`

- [ ] **Step 2: Прогнати тести й переконатися, що вони падають**

Run: `pnpm vitest run tests/renderer/document-create-page.test.tsx`
Expected: FAIL на трьох нових.

- [ ] **Step 3: Показати блок**

У `DocumentCreatePage`:

```tsx
      <DocumentCreateForm
        …
        savedNotice={creation.saved ? (
          <>
            <Alert
              type="success"
              showIcon
              title="Документ створено"
              description={(
                <Link to="/documents/$documentId" params={{ documentId: creation.saved.document.id }}>
                  Перейти до картки
                </Link>
              )}
            />
            {creation.saved.warnings.map((warning) => (
              <Alert key={warning.code} type="warning" showIcon title={warning.message} />
            ))}
          </>
        ) : undefined}
      />
```

Блок рендериться завжди, коли документ збережено, але побачити його можна лише при попередженні: без попереджень модель уже пішла на картку. Це не мертвий код — це та сама фаза, показана в єдиному випадку, коли вона видима.

- [ ] **Step 4: Прогнати тести**

Run: `pnpm vitest run tests/renderer/document-create-page.test.tsx`
Expected: PASS.

- [ ] **Step 5: Коміт**

```bash
git add src/features/documents tests/renderer/document-create-page.test.tsx
git commit -m "feat(documents): keep the user on screen for a duplicate warning"
```

---

### Task 9: Документ-підстава створюється, не виходячи з форми

**Files:**
- Modify: `src/features/documents/ui/BasisDocumentSelect.tsx` (+ `.module.css`)
- Test: `tests/renderer/basis-document-select.test.tsx`

**Interfaces:**
- Consumes: `DocumentCreateForm` (Task 7), `useDocumentCreateMutation`, `useDocumentSearchQuery` (обидва вже у `api/document-api.ts`).
- Produces: закриття §8.7 для документа-підстави й борг зі `status.md` §6. Публічний API фічі не змінюється: `BasisDocumentSelect` уже експортований.

- [ ] **Step 1: Написати падючі тести**

Додати в `tests/renderer/basis-document-select.test.tsx`:

1. **Створений документ одразу стає обраним значенням поля.** Відкрити майстер створення майна, обрати тип операції з допустимим типом документа, натиснути «Створити документ», заповнити модалку, зберегти → модалка закрилась, поле показує новий документ, `documents.create` викликано з `documentTypeId` із допустимого переліку. `// Catches a production change that makes the user leave an unsaved form to register a paper (§8.7).`
2. **Модалка пропонує лише допустимі типи.** Перелік типів у модалці дорівнює `allowedDocumentTypeIds`, а не всім активним типам. `// Catches a production change that offers a basis type the posting would then refuse (decision 22).`
3. **Порожній перелік допустимих типів не пропонує створення.** Наявне речення «Для цього типу операції не налаштовано допустимих типів документів» лишається, кнопки «Створити документ» немає: створювати нічого, бо жоден тип не підійде.
4. **Відмова лишає модалку відкритою з введеними значеннями** (§9, дзеркало `ReferenceSelect`).
5. **Попередження про дублікат у модалці не закриває її автоматично**: показується текст попередження й дія «Обрати цей документ», що закриває модалку й обирає створений документ. Те саме правило, що на екрані створення, — попередження утримує.

- [ ] **Step 2: Прогнати тести й переконатися, що вони падають**

Run: `pnpm vitest run tests/renderer/basis-document-select.test.tsx`
Expected: FAIL на п'яти нових.

- [ ] **Step 3: Додати створення в поле**

- дія «Створити документ» — за зразком `ReferenceSelect`: `popupRender` додає її під переліком, а при порожньому переліку документів вона стоїть поруч із реченням «Документів цього типу ще немає». Порожній `allowedDocumentTypeIds` дії не отримує;
- `Modal` (портал, тож жодного вкладеного `<form>` у формі майна) містить `DocumentCreateForm` із `allowedDocumentTypeIds` і `submitLabel="Створити документ"`;
- власна мутація створення через `useDocumentCreateMutation`; успіх без попереджень — `onChange(created.document.id)` і закриття; успіх із попередженням — `savedNotice` з текстом попередження й кнопкою «Обрати цей документ», що робить те саме;
- створений документ додається у власний перелік опцій за зразком `createdEntries` у `ReferenceSelect`: `invalidateDocument` інвалідує списки, але порядок `document_date DESC, created_at DESC` не гарантує, що документ заднім числом потрапить на першу сторінку з 50;
- `useState` тримає лише ефемерне: чи відкрита модалка й перелік створених документів (`docs/rules/renderer.md` §1).

- [ ] **Step 4: Прогнати тести**

Run: `pnpm vitest run tests/renderer/basis-document-select.test.tsx tests/renderer/inventory-create-page.test.tsx`
Expected: PASS — і майстер створення майна не зачеплено.

- [ ] **Step 5: Коміт**

```bash
git add src/features/documents tests/renderer/basis-document-select.test.tsx
git commit -m "feat(documents): create a basis document without leaving the form"
```

---

### Task 10: Документація і закриття пункту

**Files:**
- Modify: `docs/architecture.md`, `docs/status.md`
- Delete: `docs/superpowers/plans/2026-08-24-document-creation.md`

**Interfaces:**
- Consumes: усе виконане вище.
- Produces: закритий пункт 5 чек-ліста; чинні рішення живуть в `architecture.md`, а не в плані.

- [ ] **Step 1: Записати рішення в `docs/architecture.md` §5.1**

П'ять абзаців — рішення й причина, без переказу коду:

1. **Статус нового документа — похідний дефолт.** Форма зберігає лише свідомий вибір користувача; ефективний статус обчислюється з маршруту типу під час рендеру. Тому зміна типу не потребує ефекту, а дефолт не може розійтися з конфігурацією.
2. **`isSigned` при створенні — завжди `false`.** Ознакою володіє картка з власним каналом; форма, що несла б її, відновила б подвійне володіння, зняте пунктом 1.
3. **Попередження про дублікат утримує на екрані створення.** §9 забороняє пропонувати скасування, тож попередження має бути показане там, де користувач ще стоїть; без попереджень екран одразу відкриває картку.
4. **Одна форма створення на два місця.** `DocumentCreateForm` монтується і сторінкою, і модалкою поля документа-підстави; звуження до допустимих типів — проп, а не окремий компонент.
5. **Створення типу документа лишилося пункту 9.** §8.7 називає типи серед довідників, які поповнюються з форми, але тип — це назва, чотири прапорці, маршрут статусів і завершальність: екран налаштувань, а не модалка.

- [ ] **Step 2: Оновити `docs/status.md`**

- §1: рендерер має **два** шляхи створення; документ можна завести з двох місць;
- §3, рядок «§8.4 Документи — створення»: «Немає» → готово, з переліком входів;
- §3, рядок §8.7: додати, що документ-підстава тепер створюється не виходячи з форми, а порожній список документів має дію; лишити невиконаним створення типу документа з форми (пункт 9);
- §4: критерій §15.7 переходить у «виконано» (реквізити реєстрації створюються, ознака «підписано» ведеться на картці);
- §5: пункт 5 позначити `[x]` з одним абзацом «що зроблено» й посиланням на `architecture.md`;
- §6: прибрати два закриті борги — `emptyAction` на `DocumentTable` без викликача та інлайн-створення документа-підстави. Решту лишити.

- [ ] **Step 3: Прогнати повний гейт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS для typecheck і lint; у тестах — рівно три відомі падіння, що передували цьому планові, і жодного нового. Якщо їх стало більше — пункт не закритий.

- [ ] **Step 4: Пройти чекліст «Before marking a step complete» із CLAUDE.md**

Чотирнадцять питань, письмово. Особлива увага: 3 (жодного глибокого імпорту між фічами й жодного циклу — модалка створення живе у фічі документів, а не в майна), 9 і 10 (конфігурація не протікає в код: обов'язковість і маршрут статусів читаються з типу, а не зашиті; зміна конфігурації не змінює вже створених документів), 11 (жодного ефекту, що синхронізує статус), 12 (жодного пропа, що лише передає те, що вже дає хук), 13 (кожен новий файл виправданий цією задачею), 14 (після Task 4 у `DocumentForm` не лишилося копії полів).

- [ ] **Step 5: Видалити план і закомітити**

```bash
git rm docs/superpowers/plans/2026-08-24-document-creation.md
git add docs/status.md docs/architecture.md
git commit -m "docs: record item 5 done, delete executed plan"
```
