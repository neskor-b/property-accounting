# Звуження варіантів у фільтрах майна — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** П'ять полів-довідників спільної панелі фільтрів майна показують, які значення є в поточній вибірці (з кількістю карток), а решту довідника — приглушеною групою «Немає в поточній вибірці»; однаково в списку майна, виборі кількох карток, «Залишках на дату» й «Оборотній відомості».

**Architecture:** Бекенд рахує варіанти тим самим кодом умови, що й таблиця: `SqliteInventoryReader` групує вибірку `selectInventory` без умови поточного поля (над `balances` або `balances_as_of`), оборотка групує власні рядки тримачів. Три канали — `filterOptions`, `filterOptionsAsOf`, `filterOptionsTurnover` — дзеркала наявних `search*`. Рендерер: хук у `features/inventory/model` з затримкою і `keepPreviousData`, одна чиста функція групування, панель отримує проп `selection` замість `withServiceState`.

**Tech Stack:** TypeScript, Electron, React 19, Ant Design 6, TanStack Query, Zod, better-sqlite3, Vitest (лише backend).

**Spec:** `docs/superpowers/specs/2026-10-24-inventory-filter-facets-design.md`; `docs/spec.md` §8.2, §8.8; `CLAUDE.md`; `docs/rules/backend.md`; `docs/rules/renderer.md`.

## Global Constraints

- Ядро не змінюється: жодного запису в `balances`, журнал і механізми не зачіпаються; це лише читання рівня 2.
- Кожен канал — власний `z.strictObject`, перевірка відправника через наявний `handle`; правило відбору лише в бекенді.
- Кількість біля варіанта = `total` пошуку екрана з цим значенням у чернетці. Друга реалізація умови відбору заборонена.
- Значення довідника ніколи не зникає з поля; зміна поля не скидає вибране значення іншого.
- Відмова/очікування підрахунку → поле з повним довідником без груп, як зараз.
- Поле «Документ», «Стан», «Експлуатація», «Стан частки залишку», «Лише позитивний залишок», «Аркуш» не звужуються.
- Цілі числа; кількість карток — ціле.
- Український текст поруч із фічею; коментарі англійською; інтерфейсний коментар на кожному новому експортованому модулі.
- Без нових залежностей; без селекторів на `.ant-*`.
- Backend: регресійний тест спершу (red → green). Renderer: TypeScript, ESLint, ручна перевірка, без автоматизованих UI-тестів.
- Перед кожним commit: `pnpm typecheck && pnpm lint && pnpm test` — усі три чисті.
- Коміти лише від імені користувача: жодних `Co-Authored-By`, `Claude-Session`, «Generated with …» чи згадок AI (`CLAUDE.md`, «Commit authorship»).
- Після виконання план видаляється, факти переносяться в `docs/status.md` / `docs/architecture.md`.

## Review Focus

1. **Фільтр «Експлуатація» разом зі звуженням.** Він застосовується в `selectInventory` поза SQL; число мусить збігтися з таблицею. → тест інваріанту в Task 1 з `serviceState`.
2. **Оборотка: рядок тримача без особи.** Екран не має «Не закріплено», тож `null` не повертається жодним полем оборотки. → тест у Task 2.
3. **Картка з частками в кількох місцях і різними особами.** Рахується в кожному місці, але пара «місце + особа» — на рівні однієї частки. → тести в Task 1.
4. **Вибране значення в групі «Немає в поточній вибірці»** лишається вибраним і показується зі своєю назвою; результат порожній із наявним поясненням. → ручна перевірка в Task 5.
5. **Невалідна дата/період під час відкритої панелі** (`AS_OF_DATE_*`, `TURNOVER_PERIOD_*`) не ламає панель: поле з повним довідником. → тести відмов у Task 3, ручна перевірка в Task 5.

---

### Task 0: Зафіксувати дизайн і закрити попередній план

План головної `docs/superpowers/plans/2026-10-23-home-dashboard.md` уже видалено з робочого дерева (`git rm`) за рішенням користувача 24.10.2026; ручне UI-приймання головної лишається незавершеним і записане в `docs/status.md`.

- [ ] **Step 1:** У `docs/status.md` речення «План `docs/superpowers/plans/2026-10-23-home-dashboard.md` збережено до виконання цих критеріїв.» замінити на «План головної закрито 24.10.2026 за рішенням користувача; перелічені критерії приймання лишаються невиконаними.»
- [ ] **Step 2: Gate and commit**
  Run: `pnpm typecheck && pnpm lint && pnpm test` — clean.
  ```bash
  git add docs/status.md docs/superpowers/specs/2026-10-24-inventory-filter-facets-design.md docs/superpowers/plans/2026-10-24-inventory-filter-facets.md
  git commit -m "docs: plan inventory filter option narrowing, close the home dashboard plan"
  ```

### Task 1: Підрахунок варіантів за поточними залишками й на дату

**Files:**
- Modify: `src/shared/inventory/contract.ts` (DTO)
- Modify: `src/application/inventory/ports.ts` (`InventoryReader`, `InventoryAsOfReader`)
- Modify: `src/infrastructure/database/inventory/sqlite-inventory-reader.ts`
- Modify: `src/infrastructure/database/inventory/sqlite-inventory-as-of-reader.ts`
- Test: `tests/integration/inventory-filter-options.test.ts` (create)

**Interfaces:**
- Produces (in `contract.ts`):
  ```ts
  /** The five reference-backed fields of the inventory filter panel. */
  export type InventoryFilterDimension = 'BOOK' | 'CATEGORY' | 'SOURCE' | 'LOCATION' | 'PERSON';
  /** `referenceId: null` — «Не зазначено» / «Не закріплено»; only values with cards are sent. */
  export type InventoryFilterOptionDto = { readonly referenceId: string | null; readonly cardCount: number };
  export type InventoryFilterOptionsDto = Readonly<Record<InventoryFilterDimension, readonly InventoryFilterOptionDto[]>>;
  ```
- Produces (ports): `InventoryReader.filterOptions(filters: InventoryFilters): Result<InventoryFilterOptionsDto, InventoryReadFailure>`; `InventoryAsOfReader.filterOptions(filters: InventoryFilters, asOf: string): Result<InventoryFilterOptionsDto, InventoryAsOfReadFailure>`.
- Produces (reader, public, throws storage errors like `cardsMatching`): `cardCountsByAttribute(input: { readonly dimension: 'BOOK' | 'CATEGORY' | 'SOURCE'; readonly inventoryItemIds: readonly string[] }): InventoryFilterOptionDto[]` — used by Task 2.

Семантика (з дизайну): для поля X — `selectInventory(filters без X)`; для BOOK прибирається й `sheet` (рішення 36). BOOK/CATEGORY/SOURCE групують картки за реквізитом (`LEFT JOIN` таблиць зв'язку, `null` — без значення). LOCATION/PERSON — `JOIN ${this.balances}` з `quantity_milli > 0` і умовами частки без умови X, `COUNT(DISTINCT inventory_items.id)` за `location_id` / `responsible_person_id`. Параметри `JOIN` ідуть перед параметрами `WHERE`.

- [ ] **Step 1: Write the failing tests** у `tests/integration/inventory-filter-options.test.ts`. Фікстура: `openDatabase(':memory:')`, прямі `INSERT` у `locations`, `responsible_people`, `accounting_books`, `inventory_categories`, `inventory_sources`, `inventory_items`, `inventory_item_categories`, `inventory_item_sources`, `balances` (так само як `tests/integration/home-inventory-drilldown.test.ts`); `createInventory(sqlite)` з `tests/support/create-inventory.ts`. Картки (інвентарні номери `N-A`…`N-E`):
  - `A`: книга `b1`, категорія `c1`; частки `(loc-1, p-1, 1000)`, `(loc-2, p-2, 1000)`;
  - `B`: книга `b1`, без категорії; частка `(loc-1, NULL, 1000)`, `served_since = '2026-10-01'`;
  - `C`: книга `b2`, категорія `c1`, джерело `s1`; частка `(loc-2, p-1, 1000)`;
  - `D`: без книги; без часток; `E`: архівна (`is_active = 0`), книга `b1`, частка `(loc-1, p-1, 1000)`.

  Тести (назви й твердження; `options(filters)` = `inventory.reader.filterOptions(filters)` з `ok`, `count(dim, id)` = `cardCount` або 0):
  - `'a field is not narrowed by its own filter'`: `{ query: '', locationId: 'loc-1' }` → `LOCATION` містить `loc-1: 2` (A, B) і `loc-2: 2` (A, C).
  - `'holder conditions meet on one share'`: `{ query: '', locationId: 'loc-1' }` → `PERSON` = `[{p-1: 1}, {null: 1}]` (A, B), без `p-2`; `{ query: '', personId: 'p-2' }` → `LOCATION` = `[{loc-2: 1}]`.
  - `'a card with shares in two places counts in both'`: `{ query: '' }` → `LOCATION` `loc-1: 2`, `loc-2: 2`.
  - `'missing reference values are counted'`: `{ query: '' }` → `BOOK` має `null: 1` (D), `CATEGORY` має `null: 2` (B, D).
  - `'search, state and document narrow every field'`: `{ query: 'N-C' }` → кожне поле рахує лише C; `{ query: '', state: 'ALL' }` → `BOOK b1: 3`.
  - `'a sheet does not narrow the book field'`: картка `A` з `sheet = '7'`; `{ query: '', bookId: 'b1', sheet: '7' }` → `BOOK` `b1: 2`, `b2: 1`, `null: 1`; `CATEGORY` рахує лише A.
  - `'every option count equals the search total'`: для фільтрів `[{}, {locationId:'loc-1'}, {personId:null}, {serviceState:'IN_SERVICE'}, {balanceServiceState:'STORED'}, {positiveBalanceOnly:true}, {state:'ALL', categoryId:null}]` (кожен з `query: ''`): для кожного поля й кожного варіанта `searchInventory(inventory, { ...filters, [field]: referenceId, limit: 200, offset: 0 }).total === cardCount`, де `field` — `{ BOOK: 'bookId', CATEGORY: 'categoryId', SOURCE: 'sourceId', LOCATION: 'locationId', PERSON: 'personId' }[dim]`; і жодне значення з `cardCount === 0` не повертається.
  - `'as of a date, options follow the balance on that date'`: окрема фікстура за зразком `tests/integration/inventory-as-of.test.ts` (рядки журналу напряму): картку надійшло в `loc-1` 2026-10-01, переміщено в `loc-2` 2026-10-04 → `SqliteInventoryAsOfReader.filterOptions({ query: '' }, '2026-10-02')` дає `LOCATION` `[{loc-1: 1}]`, на `'2026-10-05'` — `[{loc-2: 1}]`.

- [ ] **Step 2: Run, verify they fail**
  Run: `pnpm vitest run tests/integration/inventory-filter-options.test.ts`
  Expected: FAIL — `filterOptions is not a function` (і TypeScript-помилки в тесті до появи типів).

- [ ] **Step 3: Implement.** У `SqliteInventoryReader`: витягти з `buildInventoryFilter` приватний `holderShareConditions(query): { readonly conditions: readonly string[]; readonly parameters: readonly unknown[] }` (умови `location_id`, `responsible_person_id`, `served_since` над аліасом `balances`, без `inventory_item_id` і `quantity_milli`) і використати його і в `EXISTS`, і в підрахунку; розширити `Pick` у `selectInventory` полями `positiveBalanceOnly` і `balanceServiceState`. Публічний `filterOptions` загорнути в `readCatalogOrFailure`; приватний метод на кожен вимір через один `Record<InventoryFilterDimension, …>` (що прибрати з фільтрів, який SQL групування). `cardCountsByAttribute` — те саме групування реквізиту над `inventory_items.id IN (SELECT value FROM json_each(?))`. У `SqliteInventoryAsOfReader`: `filterOptions(filters, asOf)` = `this.readAsOf(asOf, ({ reader }) => reader.filterOptions(filters))`. Інтерфейсні коментарі на нових публічних методах і портах.

- [ ] **Step 4: Run, verify they pass**
  Run: `pnpm vitest run tests/integration/inventory-filter-options.test.ts`
  Expected: PASS. Потім `pnpm vitest run tests/integration/inventory-as-of.test.ts tests/integration/home-inventory-drilldown.test.ts tests/integration/inventory-document-filter.test.ts` — PASS (рефакторинг `buildInventoryFilter` нічого не змінив).

- [ ] **Step 5: Gate and commit**
  Run: `pnpm typecheck && pnpm lint && pnpm test` — clean.
  ```bash
  git add src/shared/inventory/contract.ts src/application/inventory/ports.ts src/infrastructure/database/inventory/sqlite-inventory-reader.ts src/infrastructure/database/inventory/sqlite-inventory-as-of-reader.ts tests/integration/inventory-filter-options.test.ts
  git commit -m "feat(inventory): count filter options by the list's own selection"
  ```

### Task 2: Підрахунок варіантів для оборотної відомості

**Files:**
- Modify: `src/application/inventory/ports.ts` (`InventoryTurnoverReader`)
- Modify: `src/infrastructure/database/inventory/sqlite-inventory-turnover-reader.ts`
- Test: `tests/integration/inventory-turnover.test.ts` (додати `describe('filter options', …)`)

**Interfaces:**
- Consumes: `InventoryFilterOptionsDto`, `SqliteInventoryReader.cardsMatching`, `SqliteInventoryReader.cardCountsByAttribute` (Task 1).
- Produces: `InventoryTurnoverReader.filterOptions(input: { readonly filters: InventoryTurnoverFilters; readonly period: InventoryTurnoverPeriod }): Result<InventoryFilterOptionsDto, InventoryAsOfReadFailure>`.

Семантика: виписка `turnoverOf` будується один раз. Предикат рядка тримача з `itemOf` виноситься в модульну функцію `holderRowMatches(row, filters: Pick<InventoryTurnoverFilters, 'locationId' | 'personId'>): boolean`, і нею користуються і `itemOf`, і підрахунок. BOOK/CATEGORY/SOURCE: картки `cardsMatching(filters без X)`, що мають хоч один рядок, який задовольняє `holderRowMatches(row, filters)` → `cardCountsByAttribute`. LOCATION: картки `cardsMatching(filters)`; рядки з `holderRowMatches(row, { personId: filters.personId })`; різні картки за `locationId`. PERSON — дзеркально з `{ locationId: filters.locationId }`. Значення `referenceId === null` у відповіді оборотки не передаються жодним полем.

- [ ] **Step 1: Write the failing tests** у наявній фікстурі файла (рядки журналу напряму, як у файлі):
  - `'a holder that moved only within the period is counted'`: надходження в `loc-1` до періоду, переміщення `loc-1 → loc-2` всередині → `LOCATION` містить `loc-1` і `loc-2` з 1 карткою.
  - `'a holder untouched before and after the period with zero balance is not counted'`: картка повністю вибула до початку періоду → її місця немає.
  - `'turnover never offers a missing value'`: рядок тримача з `personId: null` → у `PERSON` немає `null`; картка без книги → у `BOOK` немає `null`.
  - `'every option count equals the statement position count'`: для кожного поля й варіанта `reader.statement({ filters: { ...filters, [field]: referenceId }, period }).value.totals.positionCount === cardCount`, для `filters` ∈ `[{query:''}, {query:'', locationId:'loc-2'}]`.

- [ ] **Step 2: Run, verify they fail**
  Run: `pnpm vitest run tests/integration/inventory-turnover.test.ts`
  Expected: FAIL — `filterOptions is not a function`.

- [ ] **Step 3: Implement** `filterOptions` у `SqliteInventoryTurnoverReader` (загорнути в `readCatalogOrFailure`, як `statement`), `holderRowMatches`, рядки виписки згрупувати за `inventoryItemId` один раз (`Map`), а не фільтрувати масив на кожну картку.

- [ ] **Step 4: Run, verify they pass**
  Run: `pnpm vitest run tests/integration/inventory-turnover.test.ts tests/unit/inventory-turnover.test.ts`
  Expected: PASS.

- [ ] **Step 5: Gate and commit**
  Run: `pnpm typecheck && pnpm lint && pnpm test` — clean.
  ```bash
  git add src/application/inventory/ports.ts src/infrastructure/database/inventory/sqlite-inventory-turnover-reader.ts tests/integration/inventory-turnover.test.ts
  git commit -m "feat(inventory): count turnover filter options from holder rows"
  ```

### Task 3: Запити застосунку й три канали

**Files:**
- Modify: `src/shared/inventory/contract.ts` (схеми, типи запитів, канали)
- Modify: `src/application/inventory/inventory-queries.ts`, `inventory-as-of.ts`, `inventory-turnover.ts`
- Modify: `src/main/modules/inventory.ts`
- Test: `tests/integration/ipc-handlers.test.ts` (схеми), `tests/integration/inventory-filter-options.test.ts` (відмови дати), `tests/integration/inventory-turnover.test.ts` (відмови періоду)

**Interfaces:**
- Consumes: порти з Task 1–2.
- Produces (contract):
  - `inventoryFilterOptionsRequestSchema = inventoryExportListRequestSchema.omit({ holderScope: true })`; `inventoryFilterOptionsAsOfRequestSchema = inventoryFilterOptionsRequestSchema.extend({ asOf: asOfDateSchema })`; для оборотки — наявна `inventoryTurnoverRequestSchema`.
  - Типи `InventoryFilterOptionsRequest`, `InventoryFilterOptionsAsOfRequest`.
  - `inventoryChannels.filterOptions` — `'accounting:inventory:filter-options'`; `filterOptionsAsOf` — `'accounting:inventory:filter-options-as-of'`; `filterOptionsTurnover` — `'accounting:inventory:filter-options-turnover'`; усі `defineChannel<InventoryFilterOptionsDto>()`.
- Produces (application): `InventoryQueries.filterOptions(request: InventoryFilterOptionsRequest): Promise<Result<InventoryFilterOptionsDto, InventoryReadFailure>>` (через `normalizeInventoryFilters`); `InventoryAsOfQueries.filterOptions(request: InventoryFilterOptionsAsOfRequest): Promise<Result<InventoryFilterOptionsDto, InventoryFailure>>` (спершу `checkAsOfDate`); `InventoryTurnoverQueries.filterOptions(request: InventoryTurnoverRequest): Promise<Result<InventoryFilterOptionsDto, InventoryFailure>>` (спершу `checkPeriod`, потім `filtersOf`).
- Produces (main): `InventoryModule.queries` / `asOfQueries` / `turnoverQueries` дістають `'filterOptions'` у `Pick`; `registerInventoryIpc` реєструє три канали. Preload генерується з реєстру — змін не потребує.

- [ ] **Step 1: Write the failing tests**
  - `ipc-handlers.test.ts`, поруч із тестом схем `searchTurnover`: `filterOptions.request` приймає `{ query: '', locationId: 'loc-1', personId: null }`, відхиляє `{ query: '', limit: 20 }` і `{ query: '', holderScope: 'HOLDER' }`; `filterOptionsAsOf.request` відхиляє `{ query: '' }` (без `asOf`) і `{ query: '', asOf: '01.10.2026' }`; `filterOptionsTurnover.request` відхиляє `{ query: '', from: '2026-03-01', to: '2026-03-31', serviceState: 'STORED' }`.
  - `inventory-filter-options.test.ts`: `'an as-of request with a future date fails before any read'` — `new InventoryAsOfQueries(reader, () => '2026-10-05').filterOptions({ query: '', asOf: '2026-10-06' })` → `err` з `code: 'AS_OF_DATE_IN_FUTURE'`; `'2026-02-30'` → `'AS_OF_DATE_INVALID'`.
  - `inventory-turnover.test.ts`: `InventoryTurnoverQueries.filterOptions` з `from > to` → `'TURNOVER_PERIOD_REVERSED'`.

- [ ] **Step 2: Run, verify they fail**
  Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts tests/integration/inventory-filter-options.test.ts tests/integration/inventory-turnover.test.ts`
  Expected: FAIL — `filterOptions` is undefined.

- [ ] **Step 3: Implement** схеми, канали, три методи запитів і реєстрацію в `main`.

- [ ] **Step 4: Run, verify they pass**
  Run: та сама команда. Expected: PASS.

- [ ] **Step 5: Gate and commit**
  Run: `pnpm typecheck && pnpm lint && pnpm test` — clean.
  ```bash
  git add src/shared/inventory/contract.ts src/application/inventory/inventory-queries.ts src/application/inventory/inventory-as-of.ts src/application/inventory/inventory-turnover.ts src/main/modules/inventory.ts tests/integration/ipc-handlers.test.ts tests/integration/inventory-filter-options.test.ts tests/integration/inventory-turnover.test.ts
  git commit -m "feat(inventory): expose filter options over IPC for list, date and period"
  ```

### Task 4: Рендерер — запит, хук і групування варіантів

**Files:**
- Modify: `src/features/inventory/api/inventory-api.ts`
- Create: `src/features/inventory/model/inventory-filter-selection.ts` — тип вибірки, з якою працює панель
- Create: `src/features/inventory/model/inventory-filter-option-groups.ts` — чисте групування довідника за кількостями
- Create: `src/features/inventory/model/useInventoryFilterOptions.ts` — хук панелі

**Interfaces:**
- Consumes: канали з Task 3; `inventoryFilterRequestFields`, `InventoryFilterValues` (`inventory-list-filters.ts`); `inventoryTurnoverRequestFrom` (`inventory-turnover-request.ts`); `useDebouncedCallback` (`renderer/lib/hooks`); `ReferenceDto`.
- Produces:
  ```ts
  // inventory-filter-selection.ts
  /** What a filter panel narrows besides its own draft: the screen's search text and balances. */
  export type InventoryFilterSelection = {
    readonly query: string;
    readonly context:
      | { readonly kind: 'CURRENT' }
      | { readonly kind: 'AS_OF'; readonly asOf: string }
      | { readonly kind: 'TURNOVER'; readonly from: string; readonly to: string };
  };

  // inventory-filter-option-groups.ts
  export function groupFilterOptions(input: {
    readonly references: readonly ReferenceDto[];
    readonly counts: readonly InventoryFilterOptionDto[] | undefined;
    readonly missingLabel: string | null; // «Не зазначено» / «Не закріплено»; null — немає пункту
  }): FilterSelectOptions;

  // useInventoryFilterOptions.ts
  export function useInventoryFilterOptions(input: {
    readonly selection: InventoryFilterSelection;
    readonly draft: InventoryFilterValues;
    readonly isOpen: boolean;
  }): { readonly counts: InventoryFilterOptionsDto | undefined; readonly error: unknown };

  // inventory-api.ts
  export function useInventoryFilterOptionsQuery(
    request: InventoryFilterOptionsQueryRequest | null,
  ): UseQueryResult<InventoryFilterOptionsDto>;
  ```
  `FilterSelectOptions` — масив опцій Ant Design `Select`. Коли `counts === undefined` — плоский перелік як зараз (пункт «Не зазначено», якщо `missingLabel !== null`, потім довідник). Інакше — дві групи: без заголовка — значення з `cardCount > 0` у порядку `references` (пункт `null` першим), підпис `` `${name} (${cardCount})` ``; `{ label: 'Немає в поточній вибірці', options: … }` — решта, приглушена (підпис — `Typography.Text type="secondary"`), без числа. Порожня група не виводиться. Кожна опція несе текстове поле з назвою для пошуку (`showSearch` фільтрує за ним, а не за `label`-вузлом).
  `InventoryFilterOptionsQueryRequest` = `{ kind: 'CURRENT'; request: InventoryFilterOptionsRequest } | { kind: 'AS_OF'; request: InventoryFilterOptionsAsOfRequest } | { kind: 'TURNOVER'; request: InventoryTurnoverRequest }`; ключ `[...inventoryKeys.lists(), 'filter-options', request]` (під `lists()`, щоб наявні інвалідації його оновлювали); `enabled: request !== null`; `placeholderData: keepPreviousData`; повідомлення відмови «Не вдалося порахувати варіанти фільтрів».
  Хук: поки `isOpen === false` — `request = null`. Затримка 250 мс від зміни `draft` до запиту (`useDebouncedCallback` пише чернетку в локальний стан хука). Запит будується: `CURRENT` / `AS_OF` — `{ query, ...inventoryFilterRequestFields(draft) }` (+ `asOf`); `TURNOVER` — `inventoryTurnoverRequestFrom({ query, filters: draft, from, to })`.

- [ ] **Step 1: Implement** чотири модулі з інтерфейсними коментарями.
- [ ] **Step 2: Verify**
  Run: `pnpm typecheck && pnpm lint` — clean.
- [ ] **Step 3: Commit**
  ```bash
  git add src/features/inventory/api/inventory-api.ts src/features/inventory/model/inventory-filter-selection.ts src/features/inventory/model/inventory-filter-option-groups.ts src/features/inventory/model/useInventoryFilterOptions.ts
  git commit -m "feat(inventory): query and group filter options in the renderer"
  ```

### Task 5: Панель фільтрів і чотири екрани

**Files:**
- Modify: `src/features/inventory/ui/InventoryFilterDrawer/InventoryFilterDrawer.tsx`
- Modify: `src/features/inventory/pages/InventoryPage/InventoryPage.tsx`, `pages/InventoryAsOfPage/InventoryAsOfPage.tsx`, `pages/InventoryTurnoverPage/InventoryTurnoverPage.tsx`
- Modify: `src/features/inventory/ui/InventoryItemsPicker/InventoryItemsPicker.tsx`

**Interfaces:**
- Consumes: `InventoryFilterSelection`, `useInventoryFilterOptions`, `groupFilterOptions` (Task 4).
- Produces: `InventoryFilterDrawer` props `{ filters; onApply; selection: InventoryFilterSelection }`; проп `withServiceState` видаляється — панель виводить його як `selection.context.kind !== 'TURNOVER'` (одне рішення в одному місці).

- [ ] **Step 1: Implement the drawer.** Стан `isOpen` у панелі: `true` у `handleOpen`, `false` в `handleApply` / `handleCancel` (`FilterDrawer` не змінюється). П'ять `Select` беруть `options` з `groupFilterOptions` для свого виміру; відповідність «вимір → поле чернетки, довідник, `missingLabel`» — один `Record<InventoryFilterDimension, …>` у панелі; особливий `onChange` книги (скидання аркуша) лишається. `missingLabel`: книга, категорія, джерело — «Не зазначено», особа — «Не закріплено», місце — `null`; для `TURNOVER` усі `null`. `useQueryFailureNotice(options.error, { key: 'inventory-filter-options-error', message: 'Не вдалося порахувати варіанти фільтрів' })`.
- [ ] **Step 2: Implement the call sites.** `InventoryPage` і `InventoryItemsPicker`: `selection={{ query, context: { kind: 'CURRENT' } }}`; `InventoryAsOfPage`: `{ query, context: { kind: 'AS_OF', asOf } }`; `InventoryTurnoverPage`: `{ query, context: { kind: 'TURNOVER', from, to } }`, без `withServiceState`.
- [ ] **Step 3: Verify**
  Run: `pnpm typecheck && pnpm lint` — clean.
- [ ] **Step 4: Manual check** через `pnpm start` на копії бази (не робочій), кожен пункт на всіх чотирьох екранах, де він застосовний:
  - вибір місця в панелі звужує осіб у тій самій панелі до «Застосувати»; поле «Місце» далі показує інші місця;
  - число біля варіанта дорівнює підпису «За пошуком і фільтрами» після застосування (список, вибір кількох карток), кількості позицій (на дату, оборотка);
  - сіра група «Немає в поточній вибірці» видна й вибирається; вибране сіре значення лишається з назвою, таблиця порожня з наявним поясненням і «скинути»;
  - пошук у полі знаходить значення в обох групах;
  - деактивований запис із майном — у верхній групі;
  - на оборотці немає «Не зазначено»/«Не закріплено»;
  - зміна дати на «Залишках на дату» змінює варіанти; під час підрахунку списки не блимають; при відмові (наприклад, дата в майбутньому) поля показують повний довідник.
- [ ] **Step 5: Gate and commit**
  Run: `pnpm typecheck && pnpm lint && pnpm test` — clean.
  ```bash
  git add src/features/inventory/ui/InventoryFilterDrawer/InventoryFilterDrawer.tsx src/features/inventory/pages src/features/inventory/ui/InventoryItemsPicker/InventoryItemsPicker.tsx
  git commit -m "feat(inventory): narrow filter panel options on every inventory screen"
  ```

### Task 6: Специфікація, архітектура, довідка, вимір і стан

**Files:**
- Modify: `docs/spec.md` (§8.2 після абзацу «Фільтри місця й відповідальної особи відбирають за **залишком**…»; §8.8 «Залишки на дату», «Оборотна відомість», «Додати кілька»; §12 рядок 73)
- Modify: `docs/architecture.md`, `docs/status.md`
- Modify: `src/features/help/model/chapters/daily-work.ts` (розділ про фільтри списку майна)
- Delete: `docs/superpowers/plans/2026-10-24-inventory-filter-facets.md` (цей план) — останнім кроком

- [ ] **Step 1: Spec §8.2** — новий абзац дослівно:
  > **Поля-довідники панелі фільтрів показують, що є у вибірці.** У полях «Книга обліку», «Категорія», «Джерело», «Місце зберігання» й «Відповідальна особа» зверху стоять значення, які трапляються у вибірці за пошуком і всіма іншими умовами панелі, з кількістю карток: «Назва (N)». Решта довідника, зокрема деактивовані записи, стоїть нижче під підписом «Немає в поточній вибірці», приглушено, і її можна вибрати. Поле не звужує саме себе: вибране значення завжди можна замінити іншим. Місце й особа рахуються за тією самою часткою, що й фільтр: за вибраного місця особи — лише ті, хто має частку саме в ньому. Кількість дорівнює кількості карток у таблиці після застосування цього значення. Варіанти перераховуються під час редагування панелі, до застосування. Зміна одного поля не скидає вибраного значення іншого: якщо воно опинилося серед «Немає в поточній вибірці», порожній результат пояснюється за §8.7. Поки варіанти не пораховані або підрахунок не вдався, поле показує весь довідник. «Документ», «Стан», «Експлуатація», «Стан частки залишку», «Лише позитивний залишок» і «Аркуш» не звужуються.
- [ ] **Step 2: Spec §8.8** — у «Залишках на дату» до речення про фільтри: «варіанти полів-довідників рахуються за залишками на обрану дату (§8.2)»; в «Оборотній відомості»: «варіанти полів-довідників рахуються за рядками тримачів за період; пунктів „Не зазначено“ й „Не закріплено“ немає (§8.2)»; у «Додати кілька»: фільтри звужуються так само, як у списку.
- [ ] **Step 3: Spec §12** — рядок `| 73 | Звуження варіантів фільтрів майна | П'ять полів-довідників показують значення вибірки з кількістю карток і решту довідника приглушено; підрахунок — тим самим кодом умови, що й таблиця, на кожному екрані за його правилом залишків | Користувач бачить реальні комбінації, не перебираючи значення, і не плутає порожню комбінацію зі зламаним фільтром; інша реалізація умови дала б числа, що розходяться з таблицею |`.
- [ ] **Step 4: Architecture** — підрозділ у §5.1: три канали варіантів (по одному на контекст, бо один `z.strictObject` на канал і перевикористання наявних перевірок дати й періоду); підрахунок через `selectInventory`/`holderShareConditions` і через `holderRowMatches` для оборотки — одне правило відбору; чому числа в полі можуть у сумі перевищувати кількість карток.
- [ ] **Step 5: Help** — одне речення в розділі про фільтри майна: «У полях фільтрів зверху — значення, які є в поточній вибірці, з кількістю карток; решта довідника — нижче, під „Немає в поточній вибірці“, і її теж можна вибрати.»
- [ ] **Step 6: Measure.** Тимчасовим (не закоміченим) Vitest-файлом: база в пам'яті з 10 000 карток, 30 000 часток, 300 особами, 50 місцями, кількома книгами/категоріями/джерелами й журналом, що дає ці частки; виміряти `InventoryQueries.filterOptions`, `InventoryAsOfQueries.filterOptions` і `InventoryTurnoverQueries.filterOptions` (медіана з 10). Якщо дата чи оборотка понад 300 мс — зупинитися й повідомити користувача, не оптимізуючи мовчки. Файл видалити.
- [ ] **Step 7: Status** — `docs/status.md`: рядок §8.2 доповнити звуженням варіантів на чотирьох екранах, результати вимірювання, ручну перевірку Task 5.
- [ ] **Step 8: Gate and commit**
  Run: `pnpm typecheck && pnpm lint && pnpm test` — clean.
  ```bash
  git rm docs/superpowers/plans/2026-10-24-inventory-filter-facets.md
  git add docs/spec.md docs/architecture.md docs/status.md src/features/help/model/chapters/daily-work.ts
  git commit -m "docs(inventory): record filter option narrowing in spec, architecture and status"
  ```
