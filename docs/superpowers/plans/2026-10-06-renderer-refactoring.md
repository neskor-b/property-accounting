# Рефакторинг renderer — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Зменшити когнітивне навантаження renderer без зміни поведінки. Повторювані вручну патерни замінюються кількома глибокими модулями, широкі інтерфейси майстра операції звужуються, ефекти, що реагують на події, переїжджають в обробники, а прямі порушення `docs/rules/renderer.md` усуваються.

**Architecture:** Нові спільні модулі з'являються в `src/renderer/lib`:
- `FormField` і `QueryState`;
- сповіщення про відмови;
- `useRouteSearchText`, `useFollowSavedRecord`, `useModalTarget`;
- `format-date`.

Знання, що належить фічі, переїжджає в її `model/`: тексти механізму, прев'ю залишків, дії над частками. Форми отримують стан через `FormProvider`/`useFormContext`, а не через протягнуті `control`/`errors`. Інвалідація чужих карток після операції переїжджає з екранів у `onSuccess` мутацій. Коментарі приводяться до політики Ousterhout і перекладаються англійською, а англійську мову коментарів стереже юніт-тест. Поведінка для користувача не змінюється. Єдина видима зміна: попередження про зміну номера чи ціни показується inline, а не toast-ом (Task 5).

**Tech Stack:** React 19, Ant Design 6.6, TanStack Query 5 / Router 1, React Hook Form 7.85, Zod, Vitest (лише `tests/unit`, `tests/integration`).

**Spec:** `refactoring-report-renderer.md` (корінь репозиторію; розділи P1-1…P3-2 і §5). Правила: `CLAUDE.md`, `docs/rules/renderer.md`, `docs/rules/backend.md` (лише Task 14).

## Global Constraints

- Поведінка, тексти й доступні імена не змінюються, якщо задача прямо не каже інакше. Рядки копіюються **дослівно** з місця, звідки переїжджають.
- Перед кодом прочитати `docs/rules/renderer.md`. Для Task 14 прочитати ще й `docs/rules/backend.md`.
- Нових залежностей немає. Ліцензії не змінюються.
- Renderer-компоненти й хуки не отримують автоматичних тестів (DOM, snapshot, E2E). Чисті функції `model/` і `renderer/lib` тестуються в `tests/unit/<name>.test.ts` за зразком `tests/unit/posting-consequences.test.ts`.
- Кожна задача закінчується гейтом `pnpm typecheck && pnpm lint && pnpm test` і ручною перевіркою з її власного списку в `pnpm start`.
- Коміти з трейлерами:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01DMJ6SSEhcgzWWEd7EPsghA
  ```
- Переміщення або перейменування оновлює всі імпорти в тому ж коміті й прибирає старий шлях. Жодних реекспортів-сумісників.
- Новий файл у `renderer/lib` отримує назву за призначенням. Тек `utils`/`helpers`/`common` не створювати.
- Наявний цикл фіч `inventory ↔ operations` (`useInventoryCreation` → `operations`; `useOperationEditor` → `inventory`) не розширюється новими напрямками. Розв'язувати його — поза цим планом.
- **Коментарі в коді — лише англійською**, з Task 1. Кожен новий або змінений коментар пишеться англійською. Наявні українські коментарі перекладає Task 18. Рядки для користувача лишаються українськими (`CLAUDE.md`, правило 8). Назви тестів (`it('…')`) — це рядки, а не коментарі, і в цьому плані не змінюються.
- **Коментарі за Ousterhout** (*A Philosophy of Software Design*, розд. 12–16). Повна політика наведена в розділі «Comment Policy» нижче й обов'язкова для кожної задачі.
- `eslint-disable` можна додавати лише разом з однорядковим поясненням і лише в `renderer/lib`.

## Comment Policy

Політика спирається на Ousterhout, *A Philosophy of Software Design*:
- розд. 12 — «Why Write Comments? The Four Excuses»;
- розд. 13 — «Comments Should Describe Things that Aren't Obvious from the Code»;
- розд. 15 — «Write the Comments First»;
- розд. 16 — «Modifying Existing Code».

Де Ousterhout розходиться з Martin («коментар — це провал коду»), перевагу має Ousterhout. Коментар — частина абстракції, а не латка.

1. **Інтерфейсний коментар обов'язковий** для кожного нового експортованого модуля (`renderer/lib/**`, хуки й чисті функції в `model/`, нові компоненти з власною поведінкою). Він описує *що* модуль робить і що з ним має знати викликач, а не *як* модуль це робить:
   - значення `null` чи порожнього рядка;
   - побічні ефекти (toast, навігація, `setError`);
   - чи кидає помилку і яку;
   - коли повторюється дія.

   Якщо коментар важко написати коротко, інтерфейс поганий, і задачу треба переглянути, а не коментар подовжити.
2. **Коментар пишеться першим** (розд. 15). У задачах, що створюють модуль, крок «Реалізувати» починається з інтерфейсного коментаря над сигнатурою, а вже потім пишеться тіло.
3. **Коментар не повторює код.** Він пише або *нижчий* рівень деталізації (одиниці, межі, точність: «`version` — `updatedAt`, порівнюється як рядок»), або *вищий* (намір: «why the form keeps dirty edits on a background refetch»). Те, що видно з імені й типу, не пишеться.
4. **Коментар у реалізації — лише для неочевидного** *що* або *чому*: обмеження бібліотеки, порядок, від якого залежить коректність, свідомий компроміс. Переказ рядків нижче видаляється.
5. **Рішення, що зачіпає кілька модулів, живе в `docs/architecture.md`.** Коментар у коді може на нього *вказати* одним рядком («See architecture.md, "Inventory shares"»). Коментар, що виправдовується перед рецензентом («not a prop that forwards… (docs/rules/renderer.md §2)», «a sanctioned §8 effect»), видаляється: правила обов'язкові й без нього.
6. **Коментар змінюється разом із кодом** (розд. 16). Задача, що змінює поведінку модуля, перевіряє й оновлює його коментарі в тому ж коміті. Застарілий коментар вважається дефектом рев'ю.

## Review Focus

1. **Збереження відхилене бекендом.** Введені значення лишаються, помилка стоїть біля поля, що її виправляє, решта йде toast-ом. Перевіряється вручну в Task 4, 5, 7, 10.
2. **Фонове оновлення картки, поки форма брудна.** Незбережені правки не зникають. Після власного успішного збереження форма показує збережене й «Змін немає». Перевіряється в Task 7.
3. **Стрілки історії вікна на списку з пошуком.** Поле пошуку повертає текст із маршруту. Набір тексту не ставить окремий запис історії на кожну літеру. Перевіряється в Task 6.
4. **Майстер операції при зміні типу, при єдиній придатній частці, при чернетці зі збереженою часткою:**
   - поля, яких новий механізм не має, очищаються;
   - єдина частка підставляється сама;
   - збережена частка не перезаписується.

   Перевіряється в Task 9, 10.
5. **Повтор після відмови проведення початкового залишку.** Картка не створюється вдруге, toast «Картку створено» показується один раз. Перевіряється в Task 5.

---

## File Structure

| Файл | Відповідальність | Задача |
|---|---|---|
| `src/renderer/lib/format-date.ts` | `formatDate`, `formatDateTime` для ISO-рядків | 2 |
| `src/renderer/lib/{format-quantity,parse-quantity,format-hryvnia,generate-accounting-number,match-name-query,tag-color}.ts` | переїзд з `renderer/lib/utils/` без змін | 2 |
| `src/features/operations/model/mechanism-copy.ts` | усі тексти майстра й картки, що залежать від механізму | 3 |
| `src/renderer/lib/notifications/use-failure-toast.ts` | `useFailureToast` — toast відмови, каррі для `.catch` | 4 |
| `src/renderer/lib/notifications/use-query-failure-notice.ts` | `useQueryFailureNotice` — toast на помилку запиту, один ефект на весь renderer | 4 |
| `src/renderer/lib/notifications/use-save-failure.ts` | `useSaveFailure` — помилка біля поля або toast | 4 |
| `src/renderer/lib/use-route-search-text.ts` | текст пошуку, що дебаунситься в маршрут і слідує за ним | 6 |
| `src/renderer/lib/use-follow-saved-record.ts` | форма слідує за новішою версією запису | 7 |
| `src/renderer/lib/components/FormField/FormField.tsx` | `Form.Item` + `useController` + помилка + відступ | 8 |
| `src/features/operations/model/balance-preview.ts` | чисті правила прев'ю: стан боку, частки рядка | 10 |
| `src/features/operations/model/useBalancePreview.ts` | обидва запити залишків, підсумки майна, наслідки | 10 |
| `src/renderer/lib/components/QueryState/QueryState.tsx` | завантаження / помилка / не знайдено / дані | 11 |
| `src/renderer/lib/components/DangerZone/DangerZone.tsx` | блок незворотної дії на картці | 12 |
| `src/renderer/lib/use-modal-target.ts` | ціль модалки + сесія для перемонтування | 13 |
| `src/features/operation-types/ui/OperationTypeSection/{BasisRequiredSwitch,AllowedDocumentTypesCell,OperationTypeActions}.tsx`, `operation-type-columns.tsx` | клітинки й колонки таблиці типів операцій | 13 |
| `src/features/inventory/model/allocation-share-actions.ts` | які дії доступні рядку розподілу | 14 |
| `src/features/home/ui/{DistributionTable,AttentionPanel,KpiStrip,CreateOperationMenu}/` | частини головної | 15 |
| `tests/unit/comment-language.test.ts` | жоден коментар у коді не українською, крім цитат | 18 |

---

### Task 1: Прибирання документів і шуму `retry: false`

**Files:**
- Delete: `docs/superpowers/plans/2026-10-05-location-card.md`, `docs/superpowers/plans/2026-10-05-location-person-assignments.md`, `docs/superpowers/plans/2026-10-06-inventory-service-shares.md`. Усі три виконані: гілки `feat/location-person-assignments` і `feat/bulk-location-assignment` змерджені, у плані часток немає відкритих пунктів.
- Add: `docs/superpowers/plans/2026-10-06-renderer-refactoring.md` (цей план), `refactoring-report-renderer.md`. Звіт видаляється в Task 18.
- Modify: усі `src/features/**/api/*.ts`, де є `retry: false`

- [ ] **Step 1:** Видалити три виконані плани (`git rm`). У `docs/superpowers/plans/` лишається лише цей план.
- [ ] **Step 2:** Прибрати кожне `retry: false` з `src/features/**`. Типові значення вже задає `createRendererQueryClient` у `src/renderer/app/App/App.tsx:11-17`.
- [ ] **Step 3:** Перевірити, що `grep -rn "retry: false" src/features` нічого не знаходить, а `src/renderer/app/App/App.tsx` не змінено.
- [ ] **Step 4:** Гейт `pnpm typecheck && pnpm lint && pnpm test`: усе зелене.
- [ ] **Step 5:** Commit `chore: drop executed plans and redundant retry options`.

### Task 2: Форматери дат і розформування `renderer/lib/utils`

**Files:**
- Create: `src/renderer/lib/format-date.ts`, `tests/unit/format-date.test.ts`
- Move: кожен файл `src/renderer/lib/utils/*.ts` → `src/renderer/lib/<той самий файл>.ts`. Видалити `src/renderer/lib/utils/index.ts` і теку.
- Modify: 16 файлів з `format('DD.MM.YYYY…')` (список дає `grep -rln "format('DD.MM.YYYY" src`). Також `src/features/operations/pages/OperationCardPage/OperationCardPage.tsx:40-58` і `src/features/operations/ui/OperationTable/OperationTable.tsx` (`Intl.PluralRules`).

**Interfaces:**
- Produces:
  - `formatDate(isoDate: string): string` — `'DD.MM.YYYY'`;
  - `formatDateTime(isoTimestamp: string): string` — `'DD.MM.YYYY HH:mm'`;
  - імпорти виду `../../../../renderer/lib/format-quantity` замість `…/renderer/lib/utils`.

- [ ] **Step 1: Написати тест, що падає**
  ```ts
  describe('formatDate', () => {
    it('formats a calendar date', () => expect(formatDate('2026-10-06')).toBe('06.10.2026'));
  });
  describe('formatDateTime', () => {
    it('formats a timestamp', () => expect(formatDateTime('2026-10-06T09:05:00')).toBe('06.10.2026 09:05'));
  });
  ```
- [ ] **Step 2:** `pnpm vitest run tests/unit/format-date.test.ts` падає (модуля немає).
- [ ] **Step 3:** Реалізувати обидві функції через `dayjs`, як зараз у викликачів.
- [ ] **Step 4:** Тест зелений.
- [ ] **Step 5:** Замінити кожен `dayjs(x).format('DD.MM.YYYY')` на `formatDate(x)`, а `…'DD.MM.YYYY HH:mm'` на `formatDateTime(x)`. `timestampLabel` в `OperationCardPage` стає `(t) => (t === null ? '—' : formatDateTime(t))`. `format-share.ts` теж переходить на `formatDate`.
- [ ] **Step 6:** Замінити `positionCountLabel` в `OperationCardPage` і копію `PluralRules` в `OperationTable` на `formatUkrainianCount` з тими самими формами (`one: 'позиція', few: 'позиції', many: 'позицій', other: 'позиції'`).
- [ ] **Step 7:** Перенести файли з `utils/` на рівень вище й оновити імпорти. `grep -rn "renderer/lib/utils" src tests` нічого не знаходить. Рішення щодо `generate-accounting-number.ts`: модуль лишається в renderer. Це пропозиція значення для поля, яке користувач може змінити, а унікальність номера перевіряє бекенд, тож бізнес-правила тут немає.
- [ ] **Step 8:** Гейт зелений. Вручну: дати в журналі операцій, на картці операції, в історії майна й на головній мають той самий вигляд, що до зміни.
- [ ] **Step 9:** Commit `refactor(renderer): one date formatter, no utils folder`.

### Task 3: Тексти механізму в одній таблиці

**Files:**
- Create: `src/features/operations/model/mechanism-copy.ts`, `tests/unit/mechanism-copy.test.ts`
- Modify: `operations/ui/OperationForm/OperationForm.tsx`, `operations/ui/OperationLinesFields/OperationLinesFields.tsx` (`balanceSidesOf` і тернарники видаляються), `operations/ui/OperationHeaderFields/OperationHeaderFields.tsx:109-115`, `operations/ui/OperationHolderFields/OperationHolderFields.tsx:29-35`, `operations/ui/OperationMovementTable/OperationMovementTable.tsx:157-180`, `operations/pages/OperationCardPage/OperationCardPage.tsx:177,213`, `home/pages/HomePage/HomePage.tsx:47-53,201-218`

**Interfaces:**
- Produces:
  ```ts
  export type BalanceSide = { readonly holder: 'SOURCE' | 'DESTINATION'; readonly columnTitle: string; readonly cellLabel: string };
  export type MechanismCopy = {
    readonly dateLabel: string; readonly holderCardTitle: string; readonly holderHint: string;
    readonly sourceHeading: string; readonly destinationHeading: string;
    readonly linesTitle: string; readonly quantityColumn: string; readonly quantityAriaLabel: string;
    readonly balanceSides: readonly BalanceSide[];
    readonly postAction: string; readonly draftHint: string;
    readonly postConfirm: string; readonly cardMovementTitle: string;
    readonly sourceSideLabel: string; readonly destinationSideLabel: string;
  };
  export function mechanismCopy(primitive: MovementPrimitive | null): MechanismCopy;
  ```
  Вичерпний `Record<MovementPrimitive, MechanismCopy>` плюс окремий запис для `null`. `null` має тексти руху й `balanceSides: []`.

- [ ] **Step 1: Написати тест, що падає**
  ```ts
  it('names the posting action per mechanism', () => {
    expect(mechanismCopy('COMMISSION').postAction).toBe('Провести введення в експлуатацію');
    expect(mechanismCopy('DECOMMISSION').postAction).toBe('Провести повернення на зберігання');
    expect(mechanismCopy('TRANSFER').postAction).toBe('Провести операцію');
  });
  it('shows balance sides that the mechanism has', () => {
    expect(mechanismCopy('TRANSFER').balanceSides.map((s) => s.holder)).toEqual(['SOURCE', 'DESTINATION']);
    expect(mechanismCopy('OUTGOING').balanceSides.map((s) => s.holder)).toEqual(['SOURCE']);
    expect(mechanismCopy('INCOMING').balanceSides.map((s) => s.holder)).toEqual(['DESTINATION']);
    expect(mechanismCopy(null).balanceSides).toEqual([]);
  });
  it('labels the date field of state mechanisms', () => {
    expect(mechanismCopy('COMMISSION').dateLabel).toBe('Дата введення в експлуатацію');
    expect(mechanismCopy('INCOMING').dateLabel).toBe('Дата операції');
  });
  ```
- [ ] **Step 2:** Тест падає.
- [ ] **Step 3:** Реалізувати таблицю. Кожен рядок береться дослівно з поточних місць, указаних у **Files**:
  - `balanceSides` — з `balanceSidesOf`;
  - `holderHint`/`draftHint` — з двох `InfoHint` в `OperationForm`;
  - `postConfirm` — з `Popconfirm` в `OperationCardPage`;
  - `cardMovementTitle` — з заголовка картки руху (`'Зміна стану майна' | 'Рух майна'`);
  - `sourceSideLabel`/`destinationSideLabel` — з `OperationMovementTable`;
  - `sourceHeading`/`destinationHeading` — з `OperationHolderFields`.
- [ ] **Step 4:** Тест зелений.
- [ ] **Step 5:** Замінити тернарники й `primitive === 'COMMISSION' || primitive === 'DECOMMISSION'` у файлах із **Files** на `mechanismCopy(primitive).<поле>`. `grep -rn "=== 'COMMISSION'" src/features/operations/ui src/features/operations/pages` нічого не знаходить.
- [ ] **Step 6:** У `HomePage` видалити `primitiveLabels`. Порядок груп брати з `movementPrimitiveSchema.options` (`shared/schemas`), підпис — з `primitiveLabel` (`../../../operation-types`).
- [ ] **Step 7:** Гейт зелений. Вручну: для кожного з п'яти механізмів майстер показує ті самі заголовки, підпис дати, колонки залишків, кнопку «Провести…» й підказки. Картка проведеної та чернеткової операції показує ті самі тексти. Меню «Створити операцію» на головній має ті самі групи в тому самому порядку.
- [ ] **Step 8:** Commit `refactor(operations): mechanism copy in one table`.

### Task 4: Сповіщення про відмови — три глибокі хуки

**Files:**
- Create: `src/renderer/lib/notifications/use-failure-toast.ts`, `use-query-failure-notice.ts`, `use-save-failure.ts`, `index.ts`
- Modify:
  - ефекти «помилка запиту → toast»: `OperationFilterDrawer.tsx:35-44`, `InventoryFilterDrawer.tsx:50-…`, `DocumentFilterDrawer.tsx:36-…`, `DocumentTypeStatusRoute.tsx:47-54`, `IntegrityReportSection.tsx:57-66`;
  - кожен `.catch((error: unknown) => notification.error(failureNotification(error, …)))` (`grep -rn "\.catch((error: unknown)" src/features`, 15 місць);
  - `OperationForm.submit` (`OperationForm.tsx:195-210`).

**Interfaces:**
- Produces:
  ```ts
  /** Returns a curried failure handler for `.catch` and `catch` blocks; it shows one error toast built by `failureNotification`. */
  export function useFailureToast(): (message: string, key?: string) => (error: unknown) => void;
  /** Shows an error toast when `error` becomes non-null; a toast with the same `key` replaces the previous one, so a refetch that fails again does not stack toasts. */
  export function useQueryFailureNotice(error: Error | null, notice: { readonly key: string; readonly message: string }): void;
  /** Puts a public refusal on the field `fieldFor` maps its code to and focuses it; any other failure becomes a toast. Entered values are never reset. */
  export function useSaveFailure<Input extends FieldValues>(options: {
    readonly setError: UseFormSetError<Input>;
    readonly message: string;
  }): (error: unknown, fieldFor: (code: string) => FieldPath<Input> | null) => void;
  ```
- Consumes: `publicErrorOf`, `failureNotification` з `renderer/lib/invoke-accounting-api.ts`; `AntdApp.useApp()` усередині хуків.
- Імена у викликачів, однакові в усіх задачах: `const toastFailure = useFailureToast();` і `const applySaveFailure = useSaveFailure({ setError, message });`. Коли форма має дві відмови, як у Task 5, імена такі: `applyCardFailure`, `applyPostingFailure`.

- [ ] **Step 1:** Реалізувати три хуки. `useQueryFailureNotice` — єдиний ефект, що синхронізує помилку із зовнішньою системою сповіщень (`[error, key, message]`). `useSaveFailure` викликає `setError(field, { type: 'server', message }, { shouldFocus: true })` або toast. Це тіло `OperationForm.submit`, винесене назовні.
- [ ] **Step 2:** Замінити п'ять ефектів з **Files** на `useQueryFailureNotice` з тими самими `key` і повідомленнями. У дроверах із масивом відмов (`InventoryFilterDrawer`, `DocumentFilterDrawer`) — по одному виклику на запит.
- [ ] **Step 3:** Замінити 15 `.catch(...)` на `.catch(toastFailure('<те саме повідомлення>'))`.
- [ ] **Step 4:** `OperationForm.submit` → `catch (error) { applySaveFailure(error, operationSaveFailureField) }`.
- [ ] **Step 5:** Перевірити, що `grep -rn "useEffect" src/features/*/ui/*FilterDrawer src/features/document-types/ui/DocumentTypeStatusRoute src/features/data/ui/IntegrityReportSection` нічого не знаходить.
- [ ] **Step 6:** Гейт зелений. Вручну:
  - у майстрі вибрати тип, якого вимагає документ-підставу, і зберегти без підстави — помилка стоїть під полем «Документ-підстава»;
  - перейменувати тип операції на наявну назву — з'являється toast «Не вдалося…» з причиною.
- [ ] **Step 7:** Commit `refactor(renderer): failure notices in one place`.

### Task 5: Ефекти, що реагують на події, переїжджають в обробники

**Files:**
- Modify: `inventory/model/useInventoryCreation.ts`, `inventory/ui/InventoryCreateForm/InventoryCreateForm.tsx:44-132`, `inventory/pages/InventoryCreatePage/InventoryCreatePage.tsx`
- Modify: `data/ui/BackupSection/BackupSection.tsx:22-41,64-77`, `data/ui/FreshDatabaseSection/FreshDatabaseSection.tsx:18-49`
- Modify: `inventory/ui/InventoryForm/InventoryForm.tsx:39-55`

**Interfaces:**
- Produces:
  ```ts
  // inventory/model/useInventoryCreation.ts
  export class InventoryCreationError extends Error {
    constructor(readonly step: 'CARD' | 'POSTING', readonly failure: unknown);
  }
  export function useInventoryCreation(): {
    readonly isSaving: boolean;
    saveCardOnly(values: InventoryCreateFormValues): Promise<void>;                  // throws InventoryCreationError
    saveWithInitialBalance(values: InventoryCreateFormValues, state: OperationPostRequest['state']): Promise<void>;
  };
  ```
  Пропси `InventoryCreateForm`: `{ isSaving, saveCardOnly, saveWithInitialBalance }`. Пропсів `createdInventory`, `cardError` і `postingError` більше немає.
- Consumes: `useSaveFailure` (Task 4).

- [ ] **Step 1:** У `useInventoryCreation` прибрати порожні `catch { return; }` і кидати `InventoryCreationError` з кроком, на якому сталася відмова. Toast «Картку створено» (`${inventoryNumber} · ${name}`, `key: 'inventory-card-created'`) показувати в `ensureCard` одразу після `createInventory.mutateAsync`, лише коли картку щойно створено. Тип помилки й контракт повтору (картка вже існує → крок CARD пропускається) описує коментар класу.
- [ ] **Step 2:** В `InventoryCreateForm` видалити три `useEffect`. Обробники кнопок роблять `try { await save… } catch (error)`. Для `step === 'CARD'` викликається `applyCardFailure(error.failure, (code) => inventoryCreateFailureField(code, { bookId: values.bookId !== '', categoryId: values.categoryId !== '' }))`, для `'POSTING'` — `applyPostingFailure(error.failure, operationSaveFailureField)`. Два `useSaveFailure` з повідомленнями `'Не вдалося створити картку майна'` і `'Не вдалося зберегти операцію'`.
- [ ] **Step 3:** У `BackupSection` і `FreshDatabaseSection` видалити `useMemo` + `useEffect`. Після `await restore.mutateAsync()` / `await createDatabase.mutateAsync(...)` викликати `replacementOutcomeOf({ value: result, error: null })`. У `catch` викликати `replacementOutcomeOf({ value: undefined, error: publicErrorOf(error, …) })`. Непорожній результат передається в `onReplacementFinished`. Існуюча гілка «`REPLACEMENT_INTERRUPTED` → не показувати toast» лишається.
- [ ] **Step 4:** В `InventoryForm` прибрати ефект з `notification.warning`. Коли `hasPriceOrNumberChange`, над `FormActions` показати `<Alert type="warning" showIcon title="Історичні зв’язки та кількість не зміняться" description="Зміна номера оновить реквізит картки; зміна ціни перераховує її поточну вартість." />`.
- [ ] **Step 5:** Гейт зелений. Вручну:
  - створити картку з початковим залишком на неактивне місце: картка створена, помилка стоїть біля поля, toast «Картку створено» показано один раз;
  - виправити поле й зберегти ще раз: друга картка не з'являється, відкривається створена (Review Focus 5);
  - змінити ціну на вкладці редагування: попередження видно inline;
  - на «Дані й резервні копії» скасувати діалог відновлення: нічого не відбувається; виконати відновлення: з'являється блокувальне вікно перезапуску.
- [ ] **Step 6:** Commit `refactor(renderer): react to saves in handlers, not effects`.

### Task 6: `useRouteSearchText` замість чотирьох копій

**Files:**
- Create: `src/renderer/lib/use-route-search-text.ts`
- Modify: `inventory/model/useInventorySearch.ts:15-52`, `documents/model/useDocumentSearch.ts`, `document-templates/model/useGeneratedDocumentSearch.ts:10-24`, `settings/model/useSettingsSearch.ts:10-23`

**Interfaces:**
- Produces:
  ```ts
  export function useRouteSearchText(options: {
    readonly routeText: string;
    readonly commit: (text: string) => void;
  }): { readonly text: string; readonly setText: (text: string) => void };
  ```
  Затримка 300 мс — константа всередині модуля. Обидві фічі зараз використовують саме 300, тому `inventorySearchDelayMilliseconds` і `documentSearchDelayMilliseconds` видаляються.
- Consumes: `useDebouncedCallback` з `renderer/lib/hooks`.

- [ ] **Step 1:** Реалізувати хук. Слідування за маршрутом робиться **без ефекту**, патерном «зберегти попереднє значення пропса»:
  ```ts
  const [text, setText] = useState(routeText);
  const [followedRouteText, setFollowedRouteText] = useState(routeText);
  if (routeText !== followedRouteText) { setFollowedRouteText(routeText); setText(routeText); }
  ```
  Дебаунс викликає `commit(text)`, лише коли `text !== routeText`.
- [ ] **Step 2:** Перевести чотири хуки на `useRouteSearchText`. Публічні поля `enteredQuery`/`setEnteredQuery` лишаються з тими самими іменами (`enteredQuery: text`, `setEnteredQuery: setText`), тож сторінки не змінюються. У `useGeneratedDocumentSearch` `commit` перевіряє `tab === 'generated'` на момент спрацювання. У `useSettingsSearch.selectTab` лишається `setEnteredQuery('')`.
- [ ] **Step 3:** `grep -rn "set-state-in-effect" src` нічого не знаходить.
- [ ] **Step 4:** Гейт зелений. Вручну, на «Майно», «Документи», «Інструменти → Сформовані» і «Налаштування»:
  - ввести текст: список фільтрується через ~0,3 с, сторінка скидається на 1;
  - перейти на картку й повернутись стрілкою «назад»: поле знову містить текст;
  - стрілка «назад» після набору повертає до стану до пошуку, а не на попередню літеру (Review Focus 3).
- [ ] **Step 5:** Commit `refactor(renderer): one route-backed search input hook`.

### Task 7: `useFollowSavedRecord` для двох карток

**Files:**
- Create: `src/renderer/lib/use-follow-saved-record.ts`
- Modify: `inventory/ui/InventoryForm/InventoryForm.tsx:38-90`, `documents/ui/DocumentForm/DocumentForm.tsx:50-…`

**Interfaces:**
- Produces:
  ```ts
  /** Returns a wrapper for the form's save. A newer `version` resets the form to `defaults` when the
   *  form is clean or when the wrapped save produced that version; a background refetch never
   *  discards unsaved edits. A failed save is rethrown unchanged. */
  export function useFollowSavedRecord<Input extends FieldValues>(record: {
    readonly version: string;          // updatedAt
    readonly defaults: Input;
    readonly isDirty: boolean;
    readonly reset: UseFormReset<Input>;
  }): (save: () => Promise<void>) => Promise<void>;
  ```
- Consumes: `useSaveFailure` (Task 4).

Рішення: варіант звіту `useForm({ values, resetOptions: { keepDirtyValues: true } })` відхилено. Бекенд нормалізує частину полів (порожнє → `null`), і тоді брудне поле після власного збереження лишилося б брудним. Хук зберігає нинішню семантику дослівно.

- [ ] **Step 1:** Перенести два `useRef` і ефект з `InventoryForm` у хук без зміни логіки. Ефект — єдине місце з коментарем про «авторитетне значення, що надходить пізніше».
- [ ] **Step 2:** `InventoryForm.submitInventoryDetails`: `try { await followSave(() => saveInventoryDetails(values)) } catch (error) { applySaveFailure(error, (code) => inventoryDetailsFailureField(code, {...})) }`.
- [ ] **Step 3:** Те саме для `DocumentForm` з `documentFormDefaults(document, document.documentTypeId)` і `documentSaveFailureField`.
- [ ] **Step 4:** Гейт зелений. Вручну (Review Focus 2):
  - змінити назву на картці майна, не зберігаючи. В іншому вікні нічого не міняти, але перейти на вкладку «Розподіл» і назад: правка лишилась;
  - зберегти: «Змін немає», поле показує збережене;
  - повторити на картці документа.
- [ ] **Step 5:** Commit `refactor(renderer): one hook for forms that follow a saved record`.

### Task 8: `FormField` і `FormProvider` у формах майна й документа

**Files:**
- Create: `src/renderer/lib/components/FormField/FormField.tsx`, `index.ts`. Додати export у `src/renderer/lib/components/index.ts`.
- Modify: `inventory/ui/InventoryDetailsFields/InventoryDetailsFields.tsx`, `inventory/ui/InitialBalanceFields/InitialBalanceFields.tsx`, `inventory/ui/AttachedDocumentField/AttachedDocumentField.tsx`, `inventory/ui/InventoryCreateForm/InventoryCreateForm.tsx`, `inventory/ui/InventoryForm/InventoryForm.tsx`, `documents/ui/DocumentRequisiteFields/DocumentRequisiteFields.tsx`, `documents/ui/DocumentForm/DocumentForm.tsx`, `documents/ui/DocumentCreateForm/DocumentCreateForm.tsx`

**Interfaces:**
- Produces:
  ```ts
  type FormFieldProps<Values extends FieldValues, Name extends FieldPath<Values>> = {
    readonly name: Name;
    readonly id: string;                         // htmlFor of the label and id of the control
    readonly label?: ReactNode;
    readonly required?: boolean;                 // the visual mark only; the schema stays the rule
    readonly extraError?: string;                // a screen rule's message, shown only when the schema has none
    readonly spacing?: 'default' | 'none';       // 'none' = marginBottom: 0
    readonly className?: string;
    readonly children: (field: ControllerRenderProps<Values, Name>) => ReactNode;
  };
  export function FormField<Values extends FieldValues, Name extends FieldPath<Values>>(props: FormFieldProps<Values, Name>): ReactElement;
  /** Binds `FormField` to one form's values so `name` autocompletes: `const Field = formFieldFor<InventoryCreateFormInput>();` at module level. */
  export function formFieldFor<Values extends FieldValues>(): <Name extends FieldPath<Values>>(props: FormFieldProps<Values, Name>) => ReactElement;
  ```
  Помилка поля — `fieldState.error?.message ?? extraError`. `validateStatus` дорівнює `'error'`, коли помилка є.
- Пропси наборів полів після зміни:
  - `InventoryDetailsFields`: `{ onGenerateInventoryNumber? }`;
  - `InitialBalanceFields`: `{}`;
  - `AttachedDocumentField`: `{}`;
  - `DocumentRequisiteFields`: `{ onGenerateDocumentNumber?, requirements, typeFields }`.

  Стан вони беруть з `useFormContext<InventoryDetailsFormInput | InventoryCreateFormInput | DocumentFormInput>()`. Спільні набори (`InventoryDetailsFields`, `DocumentRequisiteFields`) читають контекст як базову форму. Звуження типу робиться в одному місці з однорядковим коментарем.

- [ ] **Step 1:** Реалізувати `FormField` і `formFieldFor` через `useController({ name })` з контексту.
- [ ] **Step 2:** Кожна форма загортає свій `<Form>` у `<FormProvider {...form}>`. Набори полів перестають приймати `control`/`errors`/`setValue`: беруть їх з `useFormContext`, кожну пару `Form.Item` + `Controller` замінює `<Field …>`.
- [ ] **Step 3:** `grep -rn "no-explicit-any" src/features/inventory src/features/documents` нічого не знаходить. Довгі коментарі над `control` зникли разом із пропсом.
- [ ] **Step 4:** Гейт зелений. Вручну:
  - «Створення майна»: порожнє збереження показує помилки під обов'язковими полями, «Згенерувати» заповнює номер, режим «З початковим залишком» показує й валідує свої поля, зміна типу операції очищає документ;
  - картка майна → «Редагування» поводиться так само;
  - «Створення документа» і картка документа: обов'язкові реквізити типу позначені й валідуються.
- [ ] **Step 5:** Commit `refactor(renderer): FormField over form context`.

### Task 9: Майстер операції на `FormProvider` і `FormField`

**Files:**
- Modify: `operations/ui/OperationForm/OperationForm.tsx`, `OperationHeaderFields/OperationHeaderFields.tsx`, `OperationHolderFields/OperationHolderFields.tsx`, `OperationLinesFields/OperationLinesFields.tsx`

**Interfaces:**
- Consumes: `formFieldFor` (Task 8), `mechanismCopy` (Task 3).
- Produces:
  - `OperationHeaderFields({ primitiveScope })`;
  - `OperationHolderFields({ primitive })`;
  - `OperationLinesFields` поки зберігає свої пропси прев'ю (їх прибирає Task 10), але без `control`/`errors`.

- [ ] **Step 1:** `OperationForm` загортає форму в `<FormProvider>`. `OperationHeaderFields` бере `setValue` з контексту. Логіка очищення полів при зміні типу (`OperationHeaderFields.tsx:71-100`) не змінюється.
- [ ] **Step 2:** Замінити `Form.Item` + `Controller` у трьох наборах на `<Field>`, додати `spacing="none"` там, де зараз `style={{ marginBottom: 0 }}`. Помилку «Недостатньо доступного майна» передати через `extraError`.
- [ ] **Step 3:** `grep -rn "no-explicit-any" src/features/operations` нічого не знаходить.
- [ ] **Step 4:** Гейт зелений. Вручну, для кожного механізму: усі поля валідуються, як раніше. Зміна типу з `TRANSFER` на `INCOMING` очищає поля джерела, а з `TRANSFER` на `COMMISSION` — поля отримувача (Review Focus 4).
- [ ] **Step 5:** Commit `refactor(operations): wizard fields read the form context`.

### Task 10: Прев'ю залишків — один хук, вузькі рядки

**Files:**
- Create: `src/features/operations/model/balance-preview.ts`, `src/features/operations/model/useBalancePreview.ts`, `tests/unit/balance-preview.test.ts`
- Modify: `operations/model/operation-type-scope.ts` (+ `tests/unit/operation-type-scope.test.ts`), `operations/ui/OperationForm/OperationForm.tsx`, `operations/ui/OperationLinesFields/OperationLinesFields.tsx`, `operations/pages/OperationCreatePage/OperationCreatePage.tsx`, `operations/pages/OperationEditPage/OperationEditPage.tsx`

**Interfaces:**
- Produces:
  ```ts
  // balance-preview.ts — pure rules
  export type PreviewSide =
    | { readonly status: 'off' }
    | { readonly status: 'loading' }
    | { readonly status: 'failed' }
    | { readonly status: 'ready'; readonly balances: readonly AvailableBalanceDto[] };
  export function previewSide(query: { readonly enabled: boolean; readonly data: readonly AvailableBalanceDto[] | undefined; readonly isError: boolean }): PreviewSide;
  /** The item's shares at the source holder; `null` until the side is `ready`, `[]` when the holder has none. */
  export function lineShares(side: PreviewSide, inventoryItemId: string): readonly AvailableBalanceDto[] | null;

  // useBalancePreview.ts
  export type BalancePreview = {
    readonly source: PreviewSide;
    readonly destination: PreviewSide;
    readonly consequences: readonly PostingConsequence[];
    readonly summaries: ReadonlyMap<string, InventorySummaryDto>;
    readonly summariesError: Error | null;
  };
  export function useBalancePreview(primitive: MovementPrimitive | null): BalancePreview;

  // operation-type-scope.ts
  export function resolveOperationPrimitive(input: {
    readonly types: readonly OperationTypeDto[];
    readonly operationTypeId: string;
    readonly scope: MovementPrimitive | null;
    readonly currentType: { readonly id: string; readonly primitive: MovementPrimitive } | null;
  }): MovementPrimitive | null;
  ```
- Пропси після зміни:
  - `OperationForm`: `{ mode, primitiveScope?, currentType?, defaultValues, isSaving, onSaveDraft(values, primitive), onSaveAndPost(values, primitive) }`;
  - `OperationLinesFields({ primitive, preview })`;
  - `OperationLineRow({ index, primitive, preview, canRemove, onRemove })`.
- Consumes: `useInventorySummariesQuery`, `formatInventoryItemLabel` (з `../../inventory`); `useAvailableBalancesQuery`; `postingConsequences`; `useQueryFailureNotice` (Task 4).

- [ ] **Step 1: Написати тести, що падають**
  ```ts
  it('is off while the side is not asked for', () =>
    expect(previewSide({ enabled: false, data: undefined, isError: false })).toEqual({ status: 'off' }));
  it('is loading until balances arrive', () =>
    expect(previewSide({ enabled: true, data: undefined, isError: false })).toEqual({ status: 'loading' }));
  it('fails without data on error', () =>
    expect(previewSide({ enabled: true, data: undefined, isError: true })).toEqual({ status: 'failed' }));
  it('gives the shares of one item when ready', () => {
    const side = previewSide({ enabled: true, data: [share('a'), share('b')], isError: false });
    expect(lineShares(side, 'a')).toEqual([share('a')]);
    expect(lineShares({ status: 'loading' }, 'a')).toBeNull();
  });
  it('falls back to the operation’s own deactivated type', () =>
    expect(resolveOperationPrimitive({ types: [], operationTypeId: 't1', scope: null, currentType: { id: 't1', primitive: 'OUTGOING' } })).toBe('OUTGOING'));
  it('uses the scope when no type is chosen', () =>
    expect(resolveOperationPrimitive({ types: [], operationTypeId: '', scope: 'COMMISSION', currentType: null })).toBe('COMMISSION'));
  ```
  `share(id)` — фікстура `AvailableBalanceDto` з `inventoryItemId: id` у тому ж файлі тесту.
- [ ] **Step 2:** Тести падають.
- [ ] **Step 3:** Реалізувати `previewSide`, `lineShares`, `resolveOperationPrimitive`. `previewSide` повертає `failed`, якщо `isError`, навіть коли `data` уже є (як нинішнє `!isError` у `sourcePreviewReady`).
- [ ] **Step 4:** Тести зелені.
- [ ] **Step 5:** Реалізувати `useBalancePreview`:
  - читає `sourceLocationId`, `sourcePersonId`, `destinationLocationId`, `destinationPersonId` і `lines` через `useWatch` з контексту;
  - викликає обидва `useAvailableBalancesQuery` з поточними умовами (`OperationForm.tsx:114-133`) і `useInventorySummariesQuery(inventoryItemIds)` (той самий ключ, що в рядках, — один IPC-запит);
  - рахує `consequences` з підписом `formatInventoryItemLabel(summary)` або `inventoryItemId`;
  - сповіщає про відмови через `useQueryFailureNotice` з ключами `'operation-source-balance-preview-error'` / `'operation-destination-balance-preview-error'`.
- [ ] **Step 6:** В `OperationForm` видалити:
  - обидва `useAvailableBalancesQuery`;
  - два ефекти;
  - `resolvedLabels` + `handleResolveLabel` + `useCallback`;
  - обчислення `consequences`.

  Резолвер і `selectedPrimitive` йдуть через `resolveOperationPrimitive`. Кнопки передають `selectedPrimitive` у `onSaveDraft`/`onSaveAndPost`; `null` тут неможливий, бо резолвер не пропускає форму без типу.
- [ ] **Step 7:** В `OperationLinesFields` видалити `onResolveLabel`, ефект у рядку й чотири булеві пропси прев'ю. Рядок бере:
  - `summary` з `preview.summaries.get(id)`;
  - `itemShares` як `takesFromSource(primitive) ? lineShares(preview.source, id) : null`;
  - наслідки свого `index` з `preview.consequences`;
  - стан комірки балансу як `preview.source` або `preview.destination` за правилом нинішнього `isSource`.
- [ ] **Step 8:** `OperationCreatePage` і `OperationEditPage`: видалити `useOperationTypes` і `primitiveFor`, обробники приймають `(values, primitive)`. `OperationEditPage` передає `currentType={{ id: operation.operationTypeId, primitive: operation.primitive }}`.
- [ ] **Step 9:** Рішення щодо `OperationShareField`: ефект автопідстановки єдиної частки **лишається**. Значення приходить запитом уже після вибору номера й мусить бути в стані форми для відправки, а це саме випадок «авторитетного значення, що надходить пізніше». Коментар над ним скоротити до одного речення.
- [ ] **Step 10:** Гейт зелений. Вручну (Review Focus 4):
  - TRANSFER з двома рядками показує «було → стане» з обох боків і червоне при нестачі;
  - COMMISSION з єдиною часткою на зберіганні підставляє її сама;
  - відкрита для редагування чернетка DECOMMISSION з обраною часткою її зберігає;
  - чернетку, тип якої з тих пір деактивовано, можна зберегти;
  - вимкнений бекенд залишків (розірвати місце в чернетці) показує toast відмови прев'ю один раз.
- [ ] **Step 11:** Commit `refactor(operations): one balance preview hook, narrow line rows`.

### Task 11: `QueryState` на екранах із запитом

**Files:**
- Create: `src/renderer/lib/components/QueryState/QueryState.tsx`, `index.ts`. Додати export в `components/index.ts`.
- Modify: кожен файл, що зараз будує трійку `isLoading`/`isError`/`!data` (`grep -rln "LoadingState" src/features`, 17 файлів), плюс `OperationEditPage.tsx`, де трійку зібрано з `Spin`/`Alert`/`Empty`. `HomePage` — свідомий виняток (`renderer.md` §6d), його не чіпати.

**Interfaces:**
- Produces:
  ```ts
  type QueryStateProps<Data> = {
    readonly query: { readonly data: Data | undefined; readonly isLoading: boolean; readonly isError: boolean };
    readonly loading: string;
    readonly failed: string;
    readonly missing?: string;                       // shown for `data === null`; defaults to «Не знайдено»
    readonly children: (data: NonNullable<Data>) => ReactNode;
  };
  export function QueryState<Data>(props: QueryStateProps<Data>): ReactElement;
  ```
  Рендерить `LoadingState` / `AlertState` / `EmptyState` / `children(data)`.

- [ ] **Step 1:** Реалізувати `QueryState`.
- [ ] **Step 2:** Сторінки-картки рендерять **один** `Page` з `title={card.data ? <назва> : '<загальна назва>'}` і `actions` лише за наявності даних, а тіло загорнуте в `<QueryState>`. Тексти завантаження, помилки й «не знайдено» лишаються дослівно ті самі.
- [ ] **Step 3:** `OperationEditPage` будує один `Page`. Гілку `POSTED` лишити всередині `children`. У трьох вкладках картки документа (`DocumentDetailsTab`, `DocumentLinksTab`, `DocumentOperationsTab`) замінити `type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>` на тип DTO картки з `shared/contracts`. Це той тип, що повертає `useDocumentCardQuery`. `import type { useDocumentCardQuery }` у вкладках зникає.
- [ ] **Step 4:** Перевірити, що `grep -rn "card.isLoading || card.isError" src/features` нічого не знаходить.
- [ ] **Step 5:** Гейт зелений. Вручну: кожна картка (майно, документ, операція, редагування операції, тип документа, особа, місце) показує заголовок і стрілку «назад» під час завантаження. Неіснуючий id в адресі (`#/operations/xyz`) дає «Операцію не знайдено».
- [ ] **Step 6:** Commit `refactor(renderer): QueryState for screens backed by one query`.

### Task 12: Наслідки операції — у мутаціях. Спільна небезпечна зона

**Files:**
- Modify: `operations/api/operation-api.ts:140-202`, `operations/model/useOperationEditor.ts:1-…`, `operations/pages/OperationCardPage/OperationCardPage.tsx`, `inventory/model/useInventoryCreation.ts`, `documents/pages/DocumentCardPage/DocumentCardPage.tsx`
- Create: `src/renderer/lib/components/DangerZone/DangerZone.tsx`, `DangerZone.module.css`, `index.ts`
- Delete: правила `.dangerZone`/`.dangerCopy` з `OperationCardPage.module.css` і `DocumentCardPage.module.css` (модулі видаляються, якщо в них більше нічого не лишилось)

**Interfaces:**
- Produces:
  ```ts
  // operation-api.ts (private)
  type AffectedRecords = { readonly lines: readonly { readonly inventoryItemId: string }[]; readonly documentId: string | null };
  async function invalidateAffectedRecords(queryClient: QueryClient, current: AffectedRecords, previous: AffectedRecords | null): Promise<void>;
  // public
  usePostOperationMutation(): mutateAsync(request: OperationPostRequest) → PostedOperationDto;
  useUpdateOperationMutation(operationId): mutateAsync({ request, previous }: { request: OperationPostRequest; previous: OperationCardDto }) → PostedOperationDto;
  useDeleteDraftOperationMutation(operationId): mutateAsync(operation: OperationCardDto) → void;

  // DangerZone
  export function DangerZone(props: { readonly title: string; readonly description: ReactNode; readonly action: ReactNode }): ReactElement;
  ```
- Consumes: `invalidateInventory` з `../../inventory`, `invalidateDocument` з `../../documents` (ці імпорти вже є в `useOperationEditor`).

- [ ] **Step 1:** Перенести `invalidateAffectedCards` з `useOperationEditor.ts` в `operation-api.ts` як `invalidateAffectedRecords` (об'єднання інвентарю й документів поточного й попереднього стану, без зміни логіки). Викликати його в `onSuccess` трьох мутацій після наявних інвалідацій. Порядок у `useOperationEditor` («інвалідувати → перейти») лишається, бо `mutateAsync` чекає на `onSuccess`.
- [ ] **Step 2:** `useOperationEditor` втрачає `useQueryClient` і `invalidateAffectedCards`, `save` передає `{ request, previous }`. `useInventoryCreation` втрачає `invalidateInventory` після проведення. `OperationCardPage` втрачає `useQueryClient`, `invalidateAffectedCards` і імпорти `invalidateDocument`/`invalidateInventory`: `deleteDraft.mutateAsync(operation)`, `postDraft.mutateAsync({ request, previous: operation })`.
- [ ] **Step 3:** Реалізувати `DangerZone` з розміткою й стилями нинішнього `.dangerZone` (CSS переноситься дослівно). Обидві картки використовують його. Позначки на обох картках: `.catch(toastFailure('Не вдалося зберегти позначки'))` (Task 4).
- [ ] **Step 4:** Перевірити, що `grep -rn "useQueryClient" src/features --include=*.tsx` нічого не знаходить.
- [ ] **Step 5:** Гейт зелений. Вручну:
  - провести чернетку з її картки, потім відкрити картку майна з рядка: історія вже містить операцію без перезавантаження;
  - видалити чернетку з документом-підставою: картка документа більше її не показує;
  - створити майно з початковим залишком: «Розподіл» показує залишок;
  - небезпечна зона на картках документа й операції має той самий вигляд.
- [ ] **Step 6:** Commit `refactor(operations): mutations own the records they affect`.

### Task 13: Розділи налаштувань — `useModalTarget` і розкладена таблиця типів

**Files:**
- Create: `src/renderer/lib/use-modal-target.ts`
- Create: `operation-types/ui/OperationTypeSection/BasisRequiredSwitch.tsx`, `AllowedDocumentTypesCell.tsx`, `OperationTypeActions.tsx`, `operation-type-columns.tsx`
- Modify: `operation-types/ui/OperationTypeSection/OperationTypeSection.tsx`, `references/ui/ReferenceSection/ReferenceSection.tsx:54-59`, `document-types/ui/DocumentTypeSection/DocumentTypeSection.tsx:42-44,175`, `references/ui/ReferenceSelect/ReferenceSelect.tsx:44-49`, `responsible-people/ui/PersonAttributesModal/PersonAttributesModal.tsx:41-43`

**Interfaces:**
- Produces:
  ```ts
  export function useModalTarget<Target>(): {
    readonly target: Target | null;
    readonly session: number;            // grows on every `open`; give the modal `key={session}` so it remounts empty
    open(target: Target): void;
    close(): void;
  };
  // operation-types
  export function BasisRequiredSwitch(props: { readonly operationType: OperationTypeDto }): ReactElement;        // owns its mutation
  export function AllowedDocumentTypesCell(props: { readonly operationType: OperationTypeDto; readonly onEdit: () => void }): ReactElement;
  export function OperationTypeActions(props: { readonly operationType: OperationTypeDto; readonly onRename: () => void }): ReactElement; // owns deactivation and its confirmation
  export function operationTypeColumns(handlers: { readonly onEditAllowed: (type: OperationTypeDto) => void; readonly onRename: (type: OperationTypeDto) => void }): ColumnsType<OperationTypeDto>;
  ```

- [ ] **Step 1:** Реалізувати `useModalTarget`. Для модалки створення ціль — `true` (`useModalTarget<true>()`).
- [ ] **Step 2:** Розкласти `OperationTypeSection`:
  - `Switch` з `basisRequired` → `BasisRequiredSwitch`, де `loading` — власний `isPending`, без `variables?.operationTypeId`;
  - колонка допустимих підстав → `AllowedDocumentTypesCell`;
  - колонка дій з `deactivationTarget` → `OperationTypeActions` з власним `useState<boolean>` для `Popconfirm`;
  - масив колонок → `operationTypeColumns`.

  Секція тримає три `useModalTarget` (створення, перейменування, допустимі підстави) і викликає `mutation.reset()` перед `open`.
- [ ] **Step 3:** Замінити пари `useState` + лічильник сесії в чотирьох інших файлах на `useModalTarget`. `grep -rn "Session, set" src/features` нічого не знаходить.
- [ ] **Step 4:** Гейт зелений. Вручну, на вкладках «Типи операцій», «Типи документів», кожному довіднику й у модалці атрибутів особи:
  - відкрити модалку, ввести текст, скасувати й відкрити знову — поле порожнє;
  - перемикач «Підстава обовʼязкова» показує завантаження лише у своєму рядку;
  - деактивація питає підтвердження й працює.
- [ ] **Step 5:** Commit `refactor(settings): modal target hook, operation type cells own their mutations`.

### Task 14: Таблиця розподілу — без домену, без глобальної змінної, правила в `model`

**Files:**
- Modify (бекенд, спершу прочитати `docs/rules/backend.md`): `src/shared/contracts.ts:228-241` (`InventoryCardDto.holderDistribution[]` + `servicePeriodText: string | null`), `src/infrastructure/database/sqlite-catalog-repositories.ts:550-555`, `tests/integration/inventory-category-and-service-term.test.ts`, фікстура `share()` у `tests/unit/build-inventory-allocation-rows.test.ts` і `tests/unit/inventory-allocation-tree.test.ts`
- Create: `src/features/inventory/model/allocation-share-actions.ts`, `tests/unit/allocation-share-actions.test.ts`
- Modify: `inventory/model/buildAllocationTree.ts` (+ `visibleRowCount`, `responsibleCount`, `initialExpandedKeys`), `inventory/model/inventory-card-search-params.ts`, `inventory/pages/InventoryCardPage/InventoryCardPage.tsx`, `inventory/ui/InventoryCardTabs/InventoryCardTabs.tsx`, `InventoryAllocationTab.tsx`, `InventoryAllocationTable.tsx`

**Interfaces:**
- Produces:
  ```ts
  // allocation-share-actions.ts
  export type ShareActionEntry = { readonly action: ShareAction; readonly label: string; readonly share: InventoryAllocationRow };
  /** Entries of a row's «Операції» menu: the first eligible share per action, ordered TRANSFER, OUTGOING, COMMISSION, DECOMMISSION; empty for a location row. */
  export function shareActionsFor(row: AllocationTreeRow): readonly ShareActionEntry[];
  // buildAllocationTree.ts
  export function visibleRowCount(rows: readonly AllocationTreeRow[], expandedKeys: readonly string[]): number;
  export function responsibleCount(location: AllocationTreeRow): number;
  export function initialExpandedKeys(locations: readonly InventoryAllocationLocation[], stored: readonly string[] | null): readonly string[];
  // inventory-card-search-params.ts
  holdersExpanded: z.array(z.string()).nullable().catch(null).default(null)   // null: the user has not expanded anything yet
  // InventoryCardTabs / InventoryAllocationTab / InventoryAllocationTable
  readonly allocationView: { readonly expandedKeys: readonly string[]; readonly onExpandedKeysChange: (keys: readonly string[]) => void };
  ```

- [ ] **Step 1: Написати тести, що падають**
  - integration `'card share carries its service period text'`: картка з часткою, введеною `2026-01-06`, при `today = 2026-10-06` має `servicePeriodText` таким, як `formatServicePeriod('2026-01-06', '2026-10-06')`, а частка на зберіганні — `null`;
  - unit:
    ```ts
    it('offers commission only for stored shares', () =>
      expect(shareActionsFor(personRow({ stored: true, served: 0 })).map((a) => a.action)).toEqual(['TRANSFER', 'OUTGOING', 'COMMISSION']));
    it('offers decommission only for served shares', () =>
      expect(shareActionsFor(serviceRow()).map((a) => a.action)).toEqual(['TRANSFER', 'OUTGOING', 'DECOMMISSION']));
    it('offers nothing on a location row', () => expect(shareActionsFor(locationRow())).toEqual([]));
    it('counts rows of expanded branches only', () =>
      expect(visibleRowCount(tree /* 1 місце, 2 особи, у першої 3 введення */, ['loc', 'person-1'])).toBe(6));
    it('expands the only location before the user chooses', () =>
      expect(initialExpandedKeys([location('loc')], null)).toEqual(['loc']));
    it('keeps what the user chose', () => expect(initialExpandedKeys([location('loc')], [])).toEqual([]));
    ```
  Фікстури `personRow`, `serviceRow`, `locationRow`, `location`, `tree` описати в тестовому файлі через `buildAllocationTree(buildInventoryAllocationRows([...]))`.
- [ ] **Step 2:** Тести падають.
- [ ] **Step 3:** Бекенд: поле `servicePeriodText` заповнюється в `allocateHolderValues` через `formatServicePeriod(holder.servedSince, today)`, а для `servedSince === null` дорівнює `null`. Фікстури тестів отримують `servicePeriodText: null`.
- [ ] **Step 4:** Реалізувати `shareActionsFor` (логіка з колонки «Дії», `InventoryAllocationTable.tsx:154-185`, без JSX), `visibleRowCount` (нинішній `reduce`), `responsibleCount` (вираз «Відповідальних: …», рядок 106) і `initialExpandedKeys`.
- [ ] **Step 5:** Тести зелені.
- [ ] **Step 6:** Renderer:
  - `InventoryAllocationTable` видаляє імпорт `domain/inventory-service-term` (показує `row.share?.servicePeriodText`), модульну `expandedByInventory` і `useState` розгорнутих ключів;
  - ключі приходять через `allocationView`. `InventoryCardPage` читає `holdersExpanded` і пише `navigate({ search: (c) => ({ ...c, holdersExpanded: keys }), replace: true })`;
  - колонка «Дії» рендерить меню з `shareActionsFor(row)`, а тултіп недоступності лишається в компоненті.
- [ ] **Step 7:** `grep -rn "domain/" src/features src/renderer` нічого не знаходить.
- [ ] **Step 8:** Гейт зелений. Вручну:
  - картка з одним місцем відкривається розгорнутою;
  - розгорнути особу, піти в операцію з меню «Операції» і повернутися стрілкою: розгорнуте збережене;
  - розгортання не додає записів в історію вікна;
  - меню рядка на зберіганні не має «Повернути…», меню введення не має «Ввести…»;
  - період «(N міс., M днів)» біля дати введення такий самий, як до зміни.
- [ ] **Step 9:** Commit `refactor(inventory): allocation rules in model, expansion in the route`.

### Task 15: Головна з компонентів

**Files:**
- Create: `home/ui/DistributionTable/{DistributionTable.tsx,DistributionTable.module.css,index.ts}`, `home/ui/AttentionPanel/{AttentionPanel.tsx,AttentionPanel.module.css,index.ts}`, `home/ui/KpiStrip/{KpiStrip.tsx,KpiStrip.module.css,index.ts}`, `home/ui/CreateOperationMenu/{CreateOperationMenu.tsx,index.ts}`
- Modify: `home/pages/HomePage/HomePage.tsx`, `HomePage.module.css`

**Interfaces:**
- Produces:
  - `DistributionTable({ rows, totalValueMinor })`;
  - `AttentionPanel({ reminders })`;
  - `KpiStrip({ summary })`;
  - `CreateOperationMenu({ quickActions })` (сам викликає `useNavigate`).

- [ ] **Step 1:** Перетворити `distributionTable()`, `reminderRow()`/`reminderContent()`/`attentionPanel()`, смугу KPI й `Dropdown` на компоненти. Розмітка й тексти без змін. Кожне CSS-правило переїжджає в модуль свого компонента (`tests/unit/style-colocation.test.ts` це перевіряє).
- [ ] **Step 2:** Під час переносу замінити `:global(.ant-*)`:
  - `Statistic` — через `styles={{ content: … }}`;
  - `Collapse` — через `classNames={{ header, body }}`;
  - `Table` — через `classNames`/`styles` семантичних слотів Ant Design 6, а де слоту немає — селектором на власний клас рядка й елемент (`.parentRow > td`).
- [ ] **Step 3:** `HomePage.tsx` ≤ 100 рядків, у ньому немає функцій, що повертають JSX. `grep -n ":global(.ant-" src/features/home -r` нічого не знаходить.
- [ ] **Step 4:** Гейт зелений. Вручну: головна з даними й з порожньою базою виглядає як до зміни (KPI, розподіл з розгортанням, «Потребує уваги», «Усе опрацьовано», меню «Створити операцію»). Попередження про невідповідність залишків і кнопка «Відновити залишки» працюють.
- [ ] **Step 5:** Commit `refactor(home): dashboard parts as components`.

### Task 16: Стилі без `.ant-*`, hex і класів фіч у глобальному аркуші

**Files:**
- Modify: `src/renderer/styles/app.css:26-45`, `responsible-people/ui/PersonAttributesModal/PersonAttributesModal.tsx:118,143`, `inventory/ui/InventoryCardTabs/InventoryAllocation.module.css:7-28`, `renderer/app/ApplicationShell/ApplicationShell.module.css:13-17` (+ `ApplicationShell.tsx`), `tests/unit/style-colocation.test.ts`

- [ ] **Step 1: Написати тести, що падають** (у тому ж `describe` поруч із наявною перевіркою, у тому ж стилі):
  ```ts
  it('never selects Ant Design internal classes', () => expect(cssFilesMatching(/\.ant-[a-z]/)).toEqual([]));
  it('keeps colours in the theme', () => expect(cssFilesMatching(/#[0-9a-fA-F]{3,8}\b/)).toEqual([]));
  ```
  `cssFilesMatching(pattern)` — локальна функція тесту: шляхи `src/**/*.css`, вміст яких відповідає шаблону.
- [ ] **Step 2:** Тести падають і перелічують чотири файли.
- [ ] **Step 3:** Виправити:
  - пункт меню деактивації атрибута — `danger: true`;
  - кнопка підтвердження — `okButtonProps: { danger: true }`, а якщо потрібен саме жовтий, `style` з токенів `colorWarning*` через `theme.useToken()`;
  - правила з `app.css` видалити;
  - таблиця розподілу — семантичні `classNames`/`styles` таблиці й селектори `.locationRow > td`;
  - бічна панель — власна обгортка `<div className={styles.sidebarContent}>` усередині `Layout.Sider` замість `:global(.ant-layout-sider-children)`.
- [ ] **Step 4:** Тести зелені. `app.css` містить лише reset, мінімуми вікна й `:focus-visible`.
- [ ] **Step 5:** Гейт зелений. Вручну: модалка атрибутів особи (пункт і підтвердження деактивації помітні як небезпечна дія), таблиця розподілу (заголовки, відступи, фон рядків місць і введень), бічна панель (меню на всю висоту, прокрутка).
- [ ] **Step 6:** Commit `fix(styles): no Ant Design internals or literal colours`.

### Task 17: Коментарі за Ousterhout і документація renderer

**Files:**
- Modify: файли з `grep -rln "docs/rules\|CLAUDE.md\|decision [0-9]\|[Рр]ішення [0-9]" src/features src/renderer`
- Modify: `docs/rules/renderer.md`: нові спільні модулі в §5 (форми: `FormField`, `FormProvider`, `useSaveFailure`, `useFollowSavedRecord`), §4 (`QueryState`), §6b (`useRouteSearchText`), §6 (`useModalTarget`, `DangerZone`). Розв'язати конфлікт «теки `components`/`hooks` у `renderer/lib` проти заборони в `CLAUDE.md`» одним реченням у `renderer.md` §3a: це іменовані ролі зони `renderer/lib`, а не грабові теки.
- Modify: `docs/status.md` — один рядок про рефакторинг renderer у розділі renderer.

- [ ] **Step 1:** Кожен знайдений коментар віднести до одного з класів «Comment Policy»:
  - виправдання перед рецензентом (п. 5) — видалити;
  - переказ коду (п. 3) — видалити;
  - неочевидне *що*/*чому* (п. 4) — лишити одним-двома реченнями;
  - міжмодульне рішення (п. 5) — переконатися, що воно є в `docs/architecture.md` (якщо немає, перенести туди) і лишити в коді вказівник одним рядком.
- [ ] **Step 2:** Пройти всі модулі, створені в Task 2–16, і перевірити наявність інтерфейсного коментаря за п. 1. Те саме для наявних експортованих модулів `src/renderer/lib`: `Page`, `FilterDrawer`, `SearchSelect`, `invoke-accounting-api`.
- [ ] **Step 3:** `grep -rn "docs/rules\|CLAUDE.md" src/features src/renderer | wc -l` дорівнює `0`. Кожне наступне посилання `decision N`/`рішення N` має бути вказівником на розділ `docs/architecture.md`, а не голим номером.
- [ ] **Step 4:** Оновити `docs/rules/renderer.md` і `docs/status.md`.
- [ ] **Step 5:** Підсумкова перевірка:
  - `grep -rn "eslint-disable" src/features | wc -l` дорівнює `0`;
  - жоден `*.tsx` у `src/features` не має типу пропсів з більш ніж 7 полями (перевірити командою зі звіту §2);
  - `wc -l src/features/operations/ui/OperationForm/OperationForm.tsx` ≤ 150.
- [ ] **Step 6:** Гейт зелений. Commit `docs: renderer rules for the new shared modules; comments describe what code cannot`.

### Task 18: Усі коментарі в коді — англійською

Зараз 413 із 1128 коментарів у `src` і `tests` українські, у 142 файлах. Розподіл: `src/features` 285, `src/application` 42, `src/renderer` 37, `src/shared` 24, `src/infrastructure` 12, `src/main` 7, `src/domain` 3, `tests` 3. Задача йде після Task 17, щоб не перекладати коментарі, які там видаляються.

**Files:**
- Create: `tests/unit/comment-language.test.ts`
- Modify: кожен файл `src/**/*.{ts,tsx}` і `tests/**/*.ts`, який знаходить новий тест
- Modify: `CLAUDE.md`, розділ «Clean code»: пункт про коментарі
- Delete: `refactoring-report-renderer.md`, цей план

**Interfaces:**
- Produces: тест `'writes every code comment in English'`. Коментарі шукаються сканером TypeScript (`ts.createScanner`, `SingleLineCommentTrivia` / `MultiLineCommentTrivia`), а не регулярним виразом по тексту, бо `//` трапляється в рядках і URL. Перед перевіркою з коментаря вирізаються цитати `«…»`, `'…'`, `"…"` і `` `…` ``: коментар може дослівно цитувати український текст інтерфейсу чи код відмови. Решта тексту не може містити кирилицю (`/[\u0400-\u04FF]/`). Повідомлення про провал перелічує `файл:рядок`.

- [ ] **Step 1: Написати тест, що падає**
  ```ts
  it('writes every code comment in English', () => {
    expect(nonEnglishComments(['src', 'tests'])).toEqual([]);
  });
  ```
  `nonEnglishComments(roots): string[]` — локальна функція тесту, що повертає `'<path>:<line>'`.
- [ ] **Step 2:** Тест падає й перелічує ~413 місць.
- [ ] **Step 3:** Перекласти коментарі по зонах, по одному коміту на зону: `shared` + `domain`, `application`, `infrastructure` + `main` + `preload`, `renderer`, `features`, `tests`.
  - Переклад зберігає зміст.
  - Цитати інтерфейсних рядків лишаються українськими в лапках «…».
  - Посилання на розділи спеки (`§8.2.1`) лишаються.
  - Бекенд-коментарі лише перекладаються. Правити їхній зміст за «Comment Policy» — поза цим планом, окрім очевидно застарілих: їх видаляти з поясненням у повідомленні коміту.
  - Після кожної зони `pnpm vitest run tests/unit/comment-language.test.ts` показує менший список.
- [ ] **Step 4:** Тест зелений.
- [ ] **Step 5:** `CLAUDE.md`, «Clean code», пункт про коментарі замінити на:
  ```
  - Comments are written in English; user-facing copy they quote stays in «…». An exported module carries an interface comment: what it does and what a caller must know (null meaning, side effects, failures), not how. Implementation comments state only what the code cannot: a constraint, an ordering, a trade-off. A decision spanning modules lives in `docs/architecture.md`; a comment may point there in one line. Never narrate code or justify compliance with these rules. A comment changes in the same commit as its code.
  ```
- [ ] **Step 6:** Видалити звіт і цей план (виконаний план видаляється).
- [ ] **Step 7:** Гейт `pnpm typecheck && pnpm lint && pnpm test` зелений. Commit `docs: code comments in English, guarded by a unit test`.
