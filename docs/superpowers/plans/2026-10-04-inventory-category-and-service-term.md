# Категорія майна й строк експлуатації — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Картка майна дістає необов'язкову категорію з нового довідника (фільтр, колонки, експорт, поле шаблону) і строк експлуатації, похідний із журналу, з ручним значенням для поточного періоду.

**Architecture:** Строк — чисті функції `domain` над проведеними змінами залишку картки; читання (список, картка, експорт) обчислює його на `today` з годинника, нічого не зберігаючи. Категорія й ручне значення — нові таблиці за рішенням 106 (`SCHEMA_STAMP` = 2). Запис картки переходить на `TransactionRunner`: `ManageInventory` відкриває одну транзакцію на створення чи редагування, а новий порт `InventoryCardWriter` пише всі три таблиці.

**Tech Stack:** Electron, TypeScript, better-sqlite3, Zod, Vitest; React 19, Ant Design 6, TanStack Router/Query, React Hook Form.

**Spec:** `docs/superpowers/specs/2026-10-04-inventory-category-and-service-term-design.md` (далі «Д§N»).

## Global Constraints

- Гілка `feat/inventory-category-service-term`. Старий план `2026-10-02-template-roles.md` видаляється в коміті цього плану: код ролей готовий, ручне приймання вже стоїть пунктом у `docs/status.md`.
- Перед кодом у зоні — `docs/rules/backend.md` або `docs/rules/renderer.md` / скіл `renderer-ui`.
- Гейт після кожної задачі: `pnpm typecheck && pnpm lint && pnpm test`, усі три чисті.
- Тести бекенду — за наявною практикою репозиторію: `tests/unit/*.test.ts` і `tests/integration/*.test.ts`.
- Запис картки (`application/use-cases/inventory/*`) — рівень 1: одна транзакція на операцію, відкриває її use case, репозиторій приймає дескриптор.
- `SCHEMA_STAMP` не змінюється; нові таблиці — `CREATE TABLE IF NOT EXISTS`, додаються в обидві гілки `createSchema` (нова база і сумісне доповнення наявної).
- Дати — рядки `YYYY-MM-DD`; у `domain` жодного `Date`. «Сьогодні» — локальна дата: `new Intl.DateTimeFormat('sv-SE').format(new Date())`, як `todayIsoDate` рендерера.
- Тексти (дослівно): «не в експлуатації»; «0 днів»; форми — рік/роки/років, місяць/місяці/місяців, день/дні/днів через `Intl.PluralRules('uk-UA')`; `INVENTORY_NOT_IN_SERVICE` «Майно не в експлуатації: строк можна змінити, лише коли залишок більший за нуль»; `INVENTORY_SERVICE_TERM_INVALID` «Строк має бути цілим: років 0–100, місяців 0–11, днів 0–30»; категорія — «Категорію майна не знайдено» / «Категорію майна деактивовано»; вимкнені поля строку — «Майно не в експлуатації: залишок нульовий».
- Межі ручного строку: роки 0–100, місяці 0–11, дні 0–30, цілі.
- Рендерер без автотестів: TypeScript, ESLint, ручна перевірка через `pnpm start`.

## Review Focus

1. **Ручне значення пережило зсув початку періоду.** Операцію-надходження відредагували на іншу дату → значення має перестати діяти, строк рахується від нової дати. Тест — Задача 2 (`ignores an override bound to another period start`) і Задача 6 (`drops the manual term once the receipt date changes`).
2. **Ручне значення з днями біля короткого місяця.** 31.03 мінус «1 місяць» дає 28.02 і має показатися як «1 місяць», а не «1 місяць 3 дні». Тест — Задача 1 (`round-trips every term with at most 27 days`).
3. **Деактивована категорія на картці.** Редагування іншого реквізиту не повинно падати з `REFERENCE_INACTIVE`. Тест — Задача 6 (`keeps a deactivated category already stored on the card`).
4. **Переміщення і кілька операцій в один день.** Переміщення не перериває період; обнулення й надходження в ту саму дату починають новий період із цієї дати. Тести — Задача 2.
5. **Картка на кількох залишках в експорті.** Категорія й строк стоять лише в рядку позиції, рядки залишків під ним порожні. Тест — Задача 5 (`writes category and term on the position row only`).

---

### Task 1: Календарна арифметика

**Files:**
- Modify: `src/domain/calendar-date.ts`
- Test: `tests/unit/calendar-date.test.ts` (новий)

**Interfaces:**
- Produces:
  - `export type CalendarDuration = { readonly years: number; readonly months: number; readonly days: number }`
  - `addCalendarDays(date: string, days: number): string` — `days` може бути від'ємним.
  - `subtractCalendarMonths(date: string, months: number): string` — день обрізається до останнього дня цільового місяця.
  - `calendarDifference(from: string, to: string): CalendarDuration` — рахує назад від `to` (Д§3.3); `from > to` → нульова тривалість.

- [ ] **Step 1: Write the failing tests**

```ts
describe('calendar arithmetic', () => {
  it('adds and subtracts days across months and leap years', () => {
    expect(addCalendarDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addCalendarDays('2025-03-01', -1)).toBe('2025-02-28');
    expect(addCalendarDays('2025-12-31', 1)).toBe('2026-01-01');
  });
  it('clamps the day when subtracting months', () => {
    expect(subtractCalendarMonths('2026-03-31', 1)).toBe('2026-02-28');
    expect(subtractCalendarMonths('2024-03-31', 1)).toBe('2024-02-29');
    expect(subtractCalendarMonths('2026-01-15', 13)).toBe('2024-12-15');
  });
  it('measures the spec example backwards from the end date', () => {
    expect(calendarDifference('2025-06-01', '2026-10-04')).toEqual({ years: 1, months: 4, days: 3 });
  });
  it('gives zero for equal dates and for a start after the end', () => {
    expect(calendarDifference('2026-10-04', '2026-10-04')).toEqual({ years: 0, months: 0, days: 0 });
    expect(calendarDifference('2026-10-05', '2026-10-04')).toEqual({ years: 0, months: 0, days: 0 });
  });
  it('reads 28.02 → 31.03 as exactly one month', () => {
    expect(calendarDifference('2026-02-28', '2026-03-31')).toEqual({ years: 0, months: 1, days: 0 });
  });
  it('round-trips every term with at most 27 days', () => {
    for (const today of ['2026-03-31', '2024-02-29', '2026-10-04', '2026-01-31']) {
      for (const term of [{ years: 0, months: 1, days: 0 }, { years: 2, months: 11, days: 27 }, { years: 0, months: 0, days: 5 }]) {
        const since = addCalendarDays(subtractCalendarMonths(today, term.years * 12 + term.months), -term.days);
        expect(calendarDifference(since, today)).toEqual(term);
      }
    }
  });
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/unit/calendar-date.test.ts` — Expected: FAIL, functions not exported.

- [ ] **Step 3: Implement the three functions in `src/domain/calendar-date.ts`**

Дні — через приватні `toDayNumber`/`fromDayNumber` (алгоритм days-from-civil), без `Date`. `calendarDifference`: найбільше `n ≥ 0`, за якого `subtractCalendarMonths(to, n) >= from` (рядкове порівняння ISO), тоді `days = toDayNumber(subtractCalendarMonths(to, n)) − toDayNumber(from)`.

- [ ] **Step 4: Run** the test again — Expected: PASS.

- [ ] **Step 5: Commit** — `feat(domain): calendar difference and month arithmetic`

---

### Task 2: Правило строку експлуатації

**Files:**
- Create: `src/domain/inventory-service-term.ts`
- Test: `tests/unit/inventory-service-term.test.ts`

**Interfaces:**
- Consumes: Task 1 — `CalendarDuration`, `addCalendarDays`, `subtractCalendarMonths`, `calendarDifference`.
- Produces:
  - `type ServiceMovement = { readonly operationId: string; readonly operationDate: string; readonly postedAt: string; readonly deltaMilli: number }` — сумарна зміна загального залишку картки однією проведеною операцією.
  - `type ServicePeriod = { readonly start: string; readonly end: string | null }`
  - `type ServiceOverride = { readonly periodStart: string; readonly servedSince: string }`
  - `type InventoryServiceTerm = CalendarDuration & { readonly since: string; readonly until: string | null; readonly isManual: boolean }`
  - `currentServicePeriod(movements: readonly ServiceMovement[]): ServicePeriod | null`
  - `describeServiceTerm(input: { readonly movements: readonly ServiceMovement[]; readonly override: ServiceOverride | null; readonly today: string }): InventoryServiceTerm | null`
  - `validateServiceTermParts(parts: CalendarDuration): Result<CalendarDuration, { readonly code: 'INVENTORY_SERVICE_TERM_INVALID'; readonly message: string }>`
  - `servedSinceDate(today: string, parts: CalendarDuration): string` — `addCalendarDays(subtractCalendarMonths(today, years*12 + months), -days)`.
  - `formatServiceTerm(term: InventoryServiceTerm | null): string`

- [ ] **Step 1: Write the failing tests** (рух `m(date, delta, postedAt?)` — локальний конструктор у тесті)

```ts
it('has no period without posted movements', () => expect(currentServicePeriod([])).toBeNull());
it('starts the period at the first receipt and keeps it open', () =>
  expect(currentServicePeriod([m('2024-01-01', 5000)])).toEqual({ start: '2024-01-01', end: null }));
it('freezes the period when the balance returns to zero', () =>
  expect(currentServicePeriod([m('2024-01-01', 5000), m('2025-01-01', -5000)])).toEqual({ start: '2024-01-01', end: '2025-01-01' }));
it('restarts after a new receipt (spec example)', () => {
  const term = describeServiceTerm({ movements: [m('2024-01-01', 1000), m('2025-01-01', -1000), m('2025-06-01', 1000)], override: null, today: '2026-10-04' });
  expect(term).toMatchObject({ years: 1, months: 4, days: 3, since: '2025-06-01', until: null, isManual: false });
});
it('ignores a transfer (zero delta)', () =>
  expect(currentServicePeriod([m('2024-01-01', 1000), m('2024-05-01', 0)])).toEqual({ start: '2024-01-01', end: null }));
it('orders by date, then postedAt, then id; zero and receipt on one day start a new period that day', () =>
  expect(currentServicePeriod([m('2025-01-01', 1000, 'T2'), m('2024-01-01', 1000, 'T0'), m('2025-01-01', -1000, 'T1')]))
    .toEqual({ start: '2025-01-01', end: null }));
it('treats a balance below zero as zero', () =>
  expect(currentServicePeriod([m('2024-01-01', -1000), m('2024-02-01', 2000)])).toEqual({ start: '2024-02-01', end: null }));
it('measures from servedSince while the override belongs to the period', () =>
  expect(describeServiceTerm({ movements: [m('2026-01-01', 1)], override: { periodStart: '2026-01-01', servedSince: '2024-10-04' }, today: '2026-10-04' }))
    .toMatchObject({ years: 2, months: 0, days: 0, since: '2024-10-04', isManual: true }));
it('ignores an override bound to another period start', () =>
  expect(describeServiceTerm({ movements: [m('2026-02-01', 1)], override: { periodStart: '2026-01-01', servedSince: '2024-10-04' }, today: '2026-10-04' }))
    .toMatchObject({ since: '2026-02-01', isManual: false }));
it('counts a frozen term up to the end date', () =>
  expect(describeServiceTerm({ movements: [m('2024-01-01', 1), m('2025-01-01', -1)], override: null, today: '2026-10-04' }))
    .toMatchObject({ years: 1, months: 0, days: 0, until: '2025-01-01' }));
it('validates the bounds', () => {
  expect(validateServiceTermParts({ years: 101, months: 0, days: 0 }).ok).toBe(false);
  expect(validateServiceTermParts({ years: 0, months: 12, days: 0 }).ok).toBe(false);
  expect(validateServiceTermParts({ years: 0, months: 0, days: 31 }).ok).toBe(false);
  expect(validateServiceTermParts({ years: 0, months: 0, days: 1.5 }).ok).toBe(false);
  expect(validateServiceTermParts({ years: 100, months: 11, days: 30 }).ok).toBe(true);
});
it.each([
  [{ years: 1, months: 5, days: 23 }, '1 рік 5 місяців 23 дні'],
  [{ years: 2, months: 2, days: 2 }, '2 роки 2 місяці 2 дні'],
  [{ years: 11, months: 0, days: 21 }, '11 років 21 день'],
  [{ years: 22, months: 1, days: 0 }, '22 роки 1 місяць'],
  [{ years: 0, months: 0, days: 0 }, '0 днів'],
])('formats %o as %s', (parts, text) =>
  expect(formatServiceTerm({ ...parts, since: '2020-01-01', until: null, isManual: false })).toBe(text));
it('formats a missing term', () => expect(formatServiceTerm(null)).toBe('не в експлуатації'));
```

- [ ] **Step 2: Run** `pnpm vitest run tests/unit/inventory-service-term.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement `src/domain/inventory-service-term.ts`**

`currentServicePeriod` сортує копію за `(operationDate, postedAt, operationId)`, веде несклеєну суму; «додатний» = сума `> 0`. Перехід не-додатний → додатний встановлює `start` і скидає `end`; перехід додатний → не-додатний встановлює `end`. `describeServiceTerm`: період `null` → `null`; `since` = `override.servedSince`, якщо `override.periodStart === period.start`, інакше `period.start`; тривалість — `calendarDifference(since, period.end ?? today)`.

- [ ] **Step 4: Run** the test again — Expected: PASS.

- [ ] **Step 5: Commit** — `feat(domain): inventory service term rule`

---

### Task 3: Схема, довідник категорій і вкладка налаштувань

**Files:**
- Modify: `src/infrastructure/database/create-schema.ts` — новий блок `inventoryAttributeTables` у `CREATE TABLE IF NOT EXISTS`, підключений поряд з `inventoryDocumentLinkTables` в обох гілках.
- Modify: `src/application/ports/catalog-repositories.ts` (`ReferenceKind`), `src/shared/schemas.ts` (`referenceKindSchema`), `src/infrastructure/database/sqlite-catalog-repositories.ts` (`referenceTables`).
- Modify: `src/features/references/lib/reference-copy.ts`, `src/features/settings/model/settings-sections.ts`.
- Test: `tests/integration/database-schema.test.ts`, `tests/integration/catalog-services.test.ts`.

**Interfaces:**
- Produces: `ReferenceKind` містить `'INVENTORY_CATEGORY'`; таблиці `inventory_categories`, `inventory_item_categories`, `inventory_item_service_overrides` (стовпці — Д§4.1; `inventory_categories` — та сама форма, що `accounting_books`, включно з `name_folded` і унікальністю, яких вимагає `ReferenceRepository`; дати в overrides — `TEXT NOT NULL`).

- [ ] **Step 1: Write the failing tests**
  - `database-schema`: `adds the inventory attribute tables to an existing stamp-2 database` — відкрити базу, створену до доповнення (наявний у файлі прийом для попередніх доповнень), перевірити наявність трьох таблиць і що `app_metadata.schema_stamp` = `'2'`.
  - `catalog-services`: `manages inventory categories like any reference` — `ManageReferences` створює «Меблі», відмовляє дубліката «меблі», деактивує, `list('INVENTORY_CATEGORY', true)` повертає запис із `isActive: false`.

- [ ] **Step 2: Run** both files — Expected: FAIL.

- [ ] **Step 3: Implement** таблиці, вид довідника й мапу таблиць. `referenceCopy.INVENTORY_CATEGORY`: `tabLabel` «Категорії майна», `sectionTitle` «Категорії майна», `createLabel` «Додати категорію», `renameLabel` «Перейменувати категорію», `emptyMessage` «Категорій майна ще немає», `hint` «Категорія групує картки майна: за нею фільтрують список і експорт.». Секція налаштувань — `{ tab: 'categories', kind: 'INVENTORY_CATEGORY' }` одразу після `books`.

- [ ] **Step 4: Run** the gate — Expected: PASS. Вручну: вкладка «Категорії майна» на екрані налаштувань створює й деактивує запис.

- [ ] **Step 5: Commit** — `feat(inventory): inventory category reference and attribute tables`

---

### Task 4: Читання — категорія і строк у списку та картці

**Files:**
- Create: `src/infrastructure/database/sqlite-inventory-service-inputs.ts`
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts` (`CatalogSystem`, `inventoryRowSelect`, `readInventoryRow`, `inventorySummary`, `buildInventoryFilter`, `search`, `listForExport`, `getCard`)
- Modify: `src/application/ports/catalog-repositories.ts` (`InventorySummaryDto`, `InventorySearch`), `src/shared/contracts.ts` (`InventorySummaryDto`), `src/shared/schemas.ts` (`inventorySearchRequestSchema`, `inventoryExportListRequestSchema`), `src/application/use-cases/inventory/manage-inventory.ts` (`normalizeSearch` / `listForExport` пропускають `categoryId`)
- Test: `tests/integration/inventory-category-and-service-term.test.ts` (новий); оновити фікстури `InventorySummaryDto` у наявних тестах.

**Interfaces:**
- Consumes: Task 2 — `ServiceMovement`, `ServiceOverride`, `describeServiceTerm`, `formatServiceTerm`.
- Produces:
  - `readServiceMovements(database: BetterSqlite3.Database, inventoryIds: readonly string[]): Map<string, ServiceMovement[]>` — одним запитом з `json_each(?)`: проведені операції, групування за `(inventory_item_id, operations.id)`, `deltaMilli = SUM(CASE operation_types.primitive WHEN 'INCOMING' THEN quantity_milli WHEN 'OUTGOING' THEN -quantity_milli ELSE 0 END)`.
  - `readServiceOverrides(database, inventoryIds): Map<string, ServiceOverride>`
  - `InventorySummaryDto` (і в портах, і в `shared/contracts.ts`) дістає `categoryId: string | null`, `categoryName: string | null`, `serviceTerm: InventoryServiceTermDto | null`, `serviceTermText: string`; `InventoryServiceTermDto = { years; months; days; since: string; until: string | null; isManual: boolean }`.
  - `InventorySearch.categoryId?: string`; `categoryId: identifierSchema.optional()` в обох схемах запиту.
  - `CatalogSystem.today: () => string` (за замовчуванням — локальна дата, Global Constraints).

- [ ] **Step 1: Write the failing integration tests** (база з `seedConfiguration`, проведення через `PostOperation`, `today` фіксоване `'2026-10-04'` через `CatalogSystem`)
  - `shows no term for a card without balance` → `serviceTerm: null`, `serviceTermText: 'не в експлуатації'`.
  - `counts from the receipt date` — надходження 2025-06-01 → `serviceTermText: '1 рік 4 місяці 3 дні'` і в `search`, і в `getCard`.
  - `freezes on full write-off and restarts on a new receipt`.
  - `ignores draft operations`.
  - `reads the category name and filters by category` — дві картки, одна з категорією (рядок `inventory_item_categories` вставлено SQL), `search({ query: '', categoryId })` повертає лише її; `listForExport` теж.
  - `applies a stored override of the current period` — рядок `inventory_item_service_overrides` → `isManual: true`.

- [ ] **Step 2: Run** `pnpm vitest run tests/integration/inventory-category-and-service-term.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement** читальний шлях: `LEFT JOIN inventory_item_categories` + `inventory_categories` у обох SELECT; фільтр `inventory_items.id IN (SELECT inventory_item_id FROM inventory_item_categories WHERE category_id = ?)`; після вибірки рядків — пакетно `readServiceMovements`/`readServiceOverrides` для їхніх id і `describeServiceTerm` з `this.system.today()`.

- [ ] **Step 4: Run** the gate — Expected: PASS.

- [ ] **Step 5: Commit** — `feat(inventory): read category and service term`

---

### Task 5: Експорт

**Files:**
- Modify: `src/application/use-cases/export/export-inventory-list.ts`
- Test: `tests/unit/export-inventory-list.test.ts`

**Interfaces:**
- Consumes: Task 4 — `InventoryExportRow.categoryId|categoryName|serviceTermText`, `InventoryFilters.categoryId`.

- [ ] **Step 1: Write the failing tests**
  - `adds category and term columns after the book column` — `columns[4].title === 'Категорія'`, `columns[5].title === 'Строк експлуатації'`.
  - `writes category and term on the position row only` — картка на двох залишках: рядок `GROUP` має `categoryName` і `serviceTermText`, обидва рядки залишків — `''`; картка без категорії дає `'—'`.
  - `names the category filter in the heading` — `references.get('INVENTORY_CATEGORY', id)` → рядок `Категорія: Меблі`.

- [ ] **Step 2: Run** `pnpm vitest run tests/unit/export-inventory-list.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement** дві колонки (ширини 20 і 22), клітинки в `buildPositionRow`, порожні в `buildHolderRow` і в рядку `TOTAL`, рядок шапки після «Аркуш».

- [ ] **Step 4: Run** the gate — Expected: PASS.

- [ ] **Step 5: Commit** — `feat(export): category and service term columns`

---

### Task 6: Транзакційний запис картки, категорія у формах

**Files:**
- Create: `src/application/ports/inventory-card-writer.ts`, `src/infrastructure/database/sqlite-inventory-card-writer.ts`
- Modify: `src/application/use-cases/inventory/manage-inventory.ts`, `src/application/ports/catalog-repositories.ts` (прибрати `create`/`update` з `InventoryRepository`, вхідні типи, `InventoryError`), `src/infrastructure/database/sqlite-catalog-repositories.ts` (прибрати `create`/`update` і їхні допоміжні функції, що стають мертвими), `src/shared/schemas.ts`, `src/shared/contracts.ts` (`PublicErrorCode`, `inventory.update` приймає `InventoryUpdateRequest['request']`), `src/main/composition-root.ts`, `tools/excel-migration/migration-services.ts`, `src/preload/*` (тип аргументу `update`)
- Modify (renderer): `src/features/inventory/model/inventory-form-schema.ts`, `inventory-form-request.ts`, `inventory-save-failure.ts`, `ui/InventoryDetailsFields/InventoryDetailsFields.tsx`, `ui/InventorySummary/InventorySummary.tsx`, `ui/InventoryCreateForm/InventoryCreateForm.tsx` / `model/useInventoryCreation.ts` (там, де будується запит створення)
- Test: `tests/integration/inventory-category-and-service-term.test.ts`, `tests/integration/catalog-services.test.ts` (конструктор), `tests/unit/manage-inventory-search.test.ts` (фейк репозиторію без `create`/`update`)

**Interfaces:**
- Consumes: Task 2 — `currentServicePeriod`, `servedSinceDate`, `validateServiceTermParts`, `ServiceOverride`; Task 4 — `readServiceMovements`.
- Produces:
  - `src/application/ports/inventory-card-writer.ts`:

    ```ts
    export type InventoryCardRecord = InventoryDetailsInput & { readonly categoryId: string | null };
    export interface InventoryCardWriter<Transaction> {
      inventoryNumberTaken(transaction: Transaction, input: { readonly inventoryNumber: string; readonly exceptId: string | null }): boolean;
      insert(transaction: Transaction, input: { readonly id: string; readonly card: InventoryCardRecord; readonly timestamp: string }): void;
      update(transaction: Transaction, input: { readonly id: string; readonly card: InventoryCardRecord; readonly timestamp: string }): boolean; // false — картки немає
      readServiceMovements(transaction: Transaction, id: string): readonly ServiceMovement[];
      saveServiceOverride(transaction: Transaction, input: { readonly id: string; readonly override: ServiceOverride | null }): void;
    }
    ```
  - Входи use case (порти):
    - `CreateInventoryInput = InventoryDetailsInput & { categoryId: string | null; initialServiceTerm: { parts: CalendarDuration; periodStart: string } | null }`
    - `UpdateInventoryInput = InventoryDetailsInput & { categoryId: string | null; serviceTermChange: ServiceTermChange }`
    - `ServiceTermChange = { kind: 'KEEP' } | { kind: 'SET'; parts: CalendarDuration } | { kind: 'RESET' }`
  - `new ManageInventory(transactions: TransactionRunner<T>, writer: InventoryCardWriter<T>, repository: InventoryRepository, references: ReferenceQuery, clock: { createId(): string; now(): string; today(): string })`; `create`/`update` повертають той самий `Result<InventorySummaryDto, InventoryError>`. Після коміту підсумок читається через `repository.search({ query: '', ids: [id], state: 'ALL', limit: 1, offset: 0 })`.
  - Нові коди `InventoryError` / `PublicErrorCode`: `INVENTORY_NOT_IN_SERVICE`, `INVENTORY_SERVICE_TERM_INVALID`; `RecordNotFoundError<'INVENTORY_CATEGORY'>`.
  - Zod: `serviceTermPartsSchema = z.strictObject({ years: z.int().min(0).max(100), months: z.int().min(0).max(11), days: z.int().min(0).max(30) })`; створення — деталі + `categoryId: identifierSchema.nullable()` + `initialServiceTerm: z.strictObject({ parts: serviceTermPartsSchema, periodStart: z.string() }).nullable()`; редагування — деталі + `categoryId` + `serviceTermChange: z.discriminatedUnion('kind', [...])`.

- [ ] **Step 1: Write the failing integration tests** (через `ManageInventory` на справжній базі, `today` = `'2026-10-04'`)
  - `creates a card with a category in one transaction` і `refuses an unknown category` (`CATALOG_RECORD_NOT_FOUND`, `recordType: 'INVENTORY_CATEGORY'`, нічого не створено).
  - `refuses a deactivated category newly chosen` (`REFERENCE_INACTIVE`) і `keeps a deactivated category already stored on the card` (зміна назви проходить).
  - `refuses a taken inventory number` — та сама відмова `ACTIVE_INVENTORY_NUMBER_EXISTS`, що й до задачі, у т.ч. для номера архівної картки.
  - `stores an initial manual term bound to the initial operation date` — `initialServiceTerm: { parts: {2,0,0}, periodStart: '2026-10-01' }`, потім проведене надходження 2026-10-01 → `since: '2024-10-04'`, `isManual: true`.
  - `sets a manual term while in service`; `refuses a manual term at zero balance` (`INVENTORY_NOT_IN_SERVICE`, інші реквізити теж не збережено); `RESET removes the manual term`; `KEEP leaves it`.
  - `drops the manual term once the receipt date changes` — відредагувати дату надходження через наявний шлях редагування операції → `isManual: false`.
  - `refuses parts out of range` (`INVENTORY_SERVICE_TERM_INVALID`).

- [ ] **Step 2: Run** the file — Expected: FAIL.

- [ ] **Step 3: Implement** порт, адаптер (`readServiceMovements` делегує модулю з Task 4) і `ManageInventory`. Перевірки довідників (`assertReferenceSelectable(kind, id, storedId)` — узагальнений `assertBookSelectable` з правилом «збережене значення не перевіряється») — до транзакції, як і зараз. У транзакції: зайнятість номера → запис → строк. `SET`: період із `writer.readServiceMovements`; немає періоду чи `end !== null` → `INVENTORY_NOT_IN_SERVICE`; інакше `{ periodStart: period.start, servedSince: servedSinceDate(today, parts) }`. Кожна відмова всередині `work` повертає `err`, і транзакція не фіксує нічого.

- [ ] **Step 4: Implement the renderer side**
  - `inventoryFormSchema` + `categoryId` (`blankTextToNull`), дефолти з картки; поле «Категорія» — `ReferenceSelect kind="INVENTORY_CATEGORY"` поряд із «Книга обліку» в секції «Облік і вартість» (`createLabel` «Створити категорію», `emptyMessage` «Категорій майна ще немає»).
  - Запити: редагування — `serviceTermChange: { kind: 'KEEP' }`, створення — `initialServiceTerm: null` (Task 8 дає полям значення).
  - `inventory-save-failure.ts`: `CATALOG_RECORD_NOT_FOUND` з `recordType` `INVENTORY_CATEGORY` і `REFERENCE_INACTIVE` для категорії → поле `categoryId`.
  - `InventorySummary`: рядок «Категорія» (`categoryName ?? '—'`).

- [ ] **Step 5: Run** the gate — Expected: PASS. Вручну: створити картку з категорією, змінити категорію, зняти її.

- [ ] **Step 6: Commit** — `feat(inventory): transactional card writes with category`

---

### Task 7: Список майна — фільтр і колонки

**Files:**
- Modify: `src/features/inventory/model/inventory-search-params.ts`, `inventory-list-filters.ts`, `ui/InventoryFilterDrawer/InventoryFilterDrawer.tsx`, `ui/InventoryFilterChips/InventoryFilterChips.tsx`, `ui/InventoryTable/InventoryTable.tsx`, `pages/InventoryPage/InventoryPage.tsx` (якщо там збирається `InventoryFilterChipNames`)

**Interfaces:**
- Consumes: Task 4 — `categoryId` у запитах пошуку й експорту, `categoryName`, `serviceTermText`.
- Produces: `InventorySearchParams.categoryId?: string`; `InventoryFilterValues.categoryId: string | null`; `InventoryFilterChipNames.categoryName(categoryId) → string | undefined`.

- [ ] **Step 1: Implement** фільтр «Категорія» за зразком «Книга обліку»: параметр маршруту, перетворення в обидва запити (`inventorySearchRequestFrom` і запит експорту), селект у шухляді, чіп «Категорія: <назва>», скидання — разом з усіма, зміна фільтра повертає на першу сторінку.
- [ ] **Step 2: Implement** колонки «Категорія» (`categoryName ?? '—'`) і «Строк експлуатації» (`serviceTermText`) після колонки книги.
- [ ] **Step 3: Run** the gate — Expected: PASS. Вручну: фільтр звужує список і експорт, чіп знімається, порожній результат показує «За застосованими фільтрами майна немає».
- [ ] **Step 4: Commit** — `feat(inventory): category filter and list columns`

---

### Task 8: Строк експлуатації в картці та формах

**Files:**
- Create: `src/features/inventory/model/service-term-fields.ts` (схема полів і дата-підказка), `src/features/inventory/ui/ServiceTermFields/ServiceTermFields.tsx` + `index.ts`
- Modify: `model/inventory-form-schema.ts`, `inventory-form-request.ts`, `inventory-create-schema.ts`, `inventory-create-request.ts` (або місце, де будується запит створення), `inventory-save-failure.ts`, `ui/InventoryForm/InventoryForm.tsx`, `ui/InitialBalanceFields/InitialBalanceFields.tsx`, `ui/InventorySummary/InventorySummary.tsx`

**Interfaces:**
- Consumes: Task 4 — `serviceTerm`, `serviceTermText`, `totalQuantityMilli`; Task 6 — `serviceTermChange`, `initialServiceTerm`.
- Produces:
  - `serviceTermFieldsSchema` — три текстові поля `serviceYears`, `serviceMonths`, `serviceDays`, ціле в межах Global Constraints, порожнє = 0.
  - `servedSinceHint(today: string, parts): string` — **лише для показу**: дзеркалить `servedSinceDate` домену (UI може повторювати правило для швидкого відгуку; авторитетне обчислення — бекенд); повертає `ДД.ММ.РРРР`.
  - `ServiceTermFields` — props `control`, `errors`, `disabledReason: string | null`.

- [ ] **Step 1: Card view.** `InventorySummary`: «Строк експлуатації» — `serviceTermText`; за наявності строку — «в експлуатації з ДД.ММ.РРРР», за `until` — «по ДД.ММ.РРРР», за `isManual` — позначка «вказано вручну».
- [ ] **Step 2: Edit form.** Поля заповнені з `serviceTerm` (або нулями). Вимкнені з `disabledReason` «Майно не в експлуатації: залишок нульовий», коли `totalQuantityMilli === 0`. Запит: значення не змінено (`dirtyFields`) → `KEEP`, змінено → `SET`. Кнопка «Рахувати від початку періоду» видима лише за `serviceTerm?.isManual` і зберігає з `RESET`. Під полями — підказка `servedSinceHint(todayIsoDate(), parts)`.
- [ ] **Step 3: Create form.** `ServiceTermFields` у блоці «З початковим залишком» після дати операції, нулі за замовчуванням; ненульове значення → `initialServiceTerm: { parts, periodStart: values.operationDate }`, нулі або «Поки лише картка» → `null`.
- [ ] **Step 4: Failures.** `INVENTORY_SERVICE_TERM_INVALID` і `INVENTORY_NOT_IN_SERVICE` → поле `serviceYears` з текстом відмови.
- [ ] **Step 5: Run** the gate — Expected: PASS. Вручну за Д§3: створення з початковим залишком і «2 роки» → картка показує «2 роки» і дату; редагування строку; повне списання → поля вимкнені, строк заморожений з «по …»; нове надходження → строк з нуля; «Рахувати від початку періоду».
- [ ] **Step 6: Commit** — `feat(inventory): service term on the card and in forms`

---

### Task 9: Поля шаблонів «Майно: категорія» і «Майно: строк експлуатації»

**Files:**
- Modify: `src/domain/document-templates/field-kind.ts`, `src/shared/schemas.ts` (`templateFieldKindSchema`), `src/infrastructure/database/create-schema.ts` (`documentTemplateTables`), `src/infrastructure/database/sqlite-document-template-repository.ts` (`listFieldKinds`, `saveFieldKind`)
- Modify (renderer): `src/features/document-templates/model/template-field-kinds.ts`, `model/template-setup.ts`, `ui/GenerationForm/GenerationListTable.tsx`; `src/shared/document-template-documentation.ts`, якщо перелічує майнові типи
- Test: `tests/integration/document-template-repositories.test.ts`

**Interfaces:**
- Consumes: Task 4 — `categoryName`, `serviceTermText` у `InventorySummaryDto`.
- Produces: `TemplateFieldKind` містить `'INVENTORY_CATEGORY'` і `'INVENTORY_SERVICE_TERM'`; таблиця `document_template_inventory_attribute_fields` (Д§4.1; `attribute` = `CATEGORY` | `SERVICE_TERM`).

- [ ] **Step 1: Write the failing tests**
  - `round-trips the inventory category and service term kinds` — `saveFieldKind` обох типів (поза списком і в списку) → `listFieldKinds` повертає їх.
  - `switching a field away from an inventory attribute kind removes its row` — `TEXT`, потім `INVENTORY_NAME` → лише відповідний рядок.
  - `accepts the new kinds in a database with the old field-kind CHECK` — та сама наявна база, що в Task 3.
- [ ] **Step 2: Run** the file — Expected: FAIL.
- [ ] **Step 3: Implement** таблицю, `UNION ALL` у `listFieldKinds` (мапа `CATEGORY` → `INVENTORY_CATEGORY`, `SERVICE_TERM` → `INVENTORY_SERVICE_TERM`) і видалення з трьох таблиць у `saveFieldKind` перед вставкою.
- [ ] **Step 4: Renderer.** Підписи «Майно: категорія», «Майно: строк експлуатації»; додати в групу майна й `inventorySubstituteKinds` («Категорія», «Строк експлуатації»); `inventoryValue`: `item.categoryName ?? ''` і `item.serviceTermText`; ширина колонки в `GenerationListTable` — 180 (наявне значення за замовчуванням).
- [ ] **Step 5: Run** the gate — Expected: PASS. Вручну: шаблон зі `{Категорія}` і `{Строк}` налаштовується, вибір майна заповнює обидва поля, сформований файл містить текст.
- [ ] **Step 6: Commit** — `feat(document-templates): inventory category and service term fields`

---

### Task 10: Документація і фінальна перевірка

**Files:**
- Modify: `docs/spec.md`, `docs/architecture.md`, `docs/status.md`
- Delete: `docs/superpowers/plans/2026-10-04-inventory-category-and-service-term.md` (виконаний план видаляється)

- [ ] **Step 1: `docs/spec.md`** за Д§6: §4.1 (два реквізити), §5.6 (шість довідників, категорія), §7.1 (перевірки категорії й строку), §8.2 і §8.2.1 (фільтр, колонки, експорт, поля форм), §8.5 (вкладка), опис типів полів шаблонів, новий підрозділ «Строк експлуатації» з Д§3 — у теперішньому часі, без історії.
- [ ] **Step 2: `docs/architecture.md`** — новий підрозділ §5.1 з рішеннями: строк похідний із журналу, а не збережене число; ручне значення прив'язане до початку періоду; різниця рахується назад від кінцевої дати; запис картки на `TransactionRunner` і порт `InventoryCardWriter`; нові таблиці за рішенням 106, а типи полів шаблону — окремою таблицею через `CHECK`. Наступні вільні номери рішень.
- [ ] **Step 3: `docs/status.md`** — рядки §8.2 (список, картка, створення, експорт) і §8.8 доповнити; новий пункт у переліку сесій.
- [ ] **Step 4: Ревізія за чек-листом CLAUDE.md** («Before marking a step complete», пункти 1–14), виправити знайдене.
- [ ] **Step 5: Run** the gate — Expected: PASS.
- [ ] **Step 6: Commit** — `docs: inventory category and service term`
