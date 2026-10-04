# Запуск експлуатації, масові дії й документи до майна — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Строк експлуатації починається дією «Почати експлуатацію» (на картці або масово зі списку) замість надходження; картка має стани на зберіганні / в експлуатації / знято; після запуску пропонується прикріпити документ (наявний або новий); на вкладці «Документи» картки поряд із «Прикріпити» з'являється «Створити документ».

**Architecture:** Зміна поверх злитої реалізації категорії й строку. Доменне правило `describeServiceTerm` замінюється на `describeServiceState` над тим самим періодом залишку і записом запуску; таблиця ручних значень переноситься в `inventory_item_service_starts`. Запуск, скасування й прикріплення до переліку карток — use cases рівня 1 на наявних `TransactionRunner` і `InventoryCardWriter`.

**Tech Stack:** Electron, TypeScript, better-sqlite3, Zod, Vitest; React 19, Ant Design 6, TanStack Router/Query, React Hook Form.

**Spec:** `docs/superpowers/specs/2026-10-04-inventory-service-start-design.md` (далі «Д§N»); попередній дизайн — `docs/superpowers/specs/2026-10-04-inventory-category-and-service-term-design.md`.

## Стан виконання 04.10.2026

Задачі 1–7 реалізовані, документація задачі 8 оновлена, фінальна ревізія виконана. Гейт чистий: TypeScript, ESLint, 67 файлів / 1058 тестів. Фінальна правка: прикріплення до понад 1000 запущених карток пакетами до 1000; атомарність на пакет, повторення ідемпотентне (рішення 146).

Залишається ручне приймання UI із задач 4–7: Computer Use не отримав доступу до AssetLedger. План збережено до цього приймання; після нього видалити план згідно із задачею 8.

## Global Constraints

- Гілка `feat/inventory-service-start` від `main` після злиття категорії й строку.
- Перед кодом у зоні — `docs/rules/backend.md` або `docs/rules/renderer.md` / скіл `renderer-ui`.
- Гейт після кожної задачі: `pnpm typecheck && pnpm lint && pnpm test`, усі три чисті.
- Тести — `tests/unit/*.test.ts`, `tests/integration/*.test.ts`; допоміжне — `tests/support/create-manage-inventory.ts`.
- **Відмова — до першого запису.** `TransactionRunner.run` фіксує транзакцію й тоді, коли `work` повертає `err` (так уже прокоментовано в `ManageInventory.update`), тож кожен use case спершу перевіряє все, потім пише.
- `SCHEMA_STAMP` = 2; нова таблиця — `CREATE TABLE IF NOT EXISTS` в обох гілках `createSchema`.
- Кожен новий канал: ім'я в `src/shared/ipc/channels.ts`, контракт у `shared`, `z.strictObject`, перевірка відправника через наявний `register`, метод у preload.
- Тексти — дослівно з Д§3.3, Д§3.4, Д§4.3; формат дати в текстах — `ДД.ММ.РРРР`.
- Масовий запуск за переліком — до 1000 ідентифікаторів; більше — режим «за фільтром». Прикріплення до переліку — до 1000.
- Рендерер без автотестів: TypeScript, ESLint, ручна перевірка через `pnpm start`.
- Не лишати старих назв: `serviceTerm`, `serviceTermText`, `ServiceOverride`, `describeServiceTerm`, `formatServiceTerm`, `saveServiceOverride`, `readServiceOverrides`, `initialServiceTerm`, `RESET`, `ServiceTermAction` після Задачі 2 не існують ніде, включно з тестами й `tools/`.

## Review Focus

1. **Запуск пережив новий період або зсув дати надходження.** Картка має повернутися «на зберіганні». Тести — Задача 1 (`a start of another period does not apply`), Задача 3 (`returns to storage after write-off and a new receipt`).
2. **Масовий запуск «за фільтром» розходиться зі списком.** Тест — Задача 3 (`starts exactly the filtered selection`).
3. **Невідома картка в переліку після часткових записів.** Через фіксацію при `err` перевірки мають іти до записів. Тест — Задача 3 (`refuses an unknown id without starting any card`), Задача 5 (`refuses an unknown card without attaching the others`).
4. **Пагінація з фільтром стану.** Тест — Задача 4 (`paginates after the service state filter`).
5. **Перенесення старої таблиці на справжній базі.** Рядки ручних значень мають стати запусками, повторне відкриття нічого не дублює. Тест — Задача 2 (`moves manual terms into service starts once`).

---

### Task 1: Доменне правило стану

**Files:**
- Modify: `src/domain/inventory-service-term.ts`
- Test: `tests/unit/inventory-service-term.test.ts`

**Interfaces:**
- Consumes: наявні `currentServicePeriod`, `ServiceMovement`, `servedSinceDate`, `validateServiceTermParts`, `calendarDifference`.
- Produces (додаються; старі `ServiceOverride`, `InventoryServiceTerm`, `describeServiceTerm`, `formatServiceTerm` лишаються до Задачі 2 і там видаляються):
  - `type ServiceStart = { readonly periodStart: string; readonly servedSince: string }`
  - `type InventoryServiceState = { readonly kind: 'NONE' } | { readonly kind: 'STORED' } | { readonly kind: 'IN_SERVICE'; readonly term: CalendarDuration; readonly since: string } | { readonly kind: 'WITHDRAWN'; readonly term: CalendarDuration; readonly since: string; readonly withdrawnOn: string }`
  - `describeServiceState(input: { readonly movements: readonly ServiceMovement[]; readonly start: ServiceStart | null; readonly today: string }): InventoryServiceState`
  - `serviceStartRefusal(state: InventoryServiceState): 'ZERO_BALANCE' | 'ALREADY_IN_SERVICE' | null`
  - `validateServedSince(input: { readonly servedSince: string; readonly today: string }): Result<string, { readonly code: 'INVENTORY_SERVICE_DATE_INVALID'; readonly message: string }>`
  - `formatServiceState(state: InventoryServiceState): string` — строк тим самим форматом, що нині `formatServiceTerm` (винести спільне в приватну функцію).

- [ ] **Step 1: Write the failing tests** (наявний конструктор руху `m(...)` у файлі)

```ts
const open = [m('2025-06-01', 1000)];
const closed = [m('2024-01-01', 1), m('2025-01-01', -1)];
it('is NONE without a period', () =>
  expect(describeServiceState({ movements: [], start: null, today: '2026-10-04' })).toEqual({ kind: 'NONE' }));
it('is STORED in an open period without a start', () =>
  expect(describeServiceState({ movements: open, start: null, today: '2026-10-04' })).toEqual({ kind: 'STORED' }));
it('is IN_SERVICE from servedSince (spec example)', () =>
  expect(describeServiceState({ movements: open, start: { periodStart: '2025-06-01', servedSince: '2025-06-01' }, today: '2026-10-04' }))
    .toEqual({ kind: 'IN_SERVICE', term: { years: 1, months: 4, days: 3 }, since: '2025-06-01' }));
it('counts a servedSince before the period (used property)', () =>
  expect(describeServiceState({ movements: open, start: { periodStart: '2025-06-01', servedSince: '2024-10-04' }, today: '2026-10-04' }))
    .toMatchObject({ kind: 'IN_SERVICE', term: { years: 2, months: 0, days: 0 } }));
it('is WITHDRAWN with the term frozen at the period end', () =>
  expect(describeServiceState({ movements: closed, start: { periodStart: '2024-01-01', servedSince: '2024-01-01' }, today: '2026-10-04' }))
    .toEqual({ kind: 'WITHDRAWN', term: { years: 1, months: 0, days: 0 }, since: '2024-01-01', withdrawnOn: '2025-01-01' }));
it('is NONE in a closed period without a start', () =>
  expect(describeServiceState({ movements: closed, start: null, today: '2026-10-04' })).toEqual({ kind: 'NONE' }));
it('a start of another period does not apply', () =>
  expect(describeServiceState({ movements: [...closed, m('2025-06-01', 1)], start: { periodStart: '2024-01-01', servedSince: '2024-01-01' }, today: '2026-10-04' }))
    .toEqual({ kind: 'STORED' }));
it('refuses to start anything but STORED', () => {
  expect(serviceStartRefusal({ kind: 'STORED' })).toBeNull();
  expect(serviceStartRefusal({ kind: 'NONE' })).toBe('ZERO_BALANCE');
  expect(serviceStartRefusal({ kind: 'WITHDRAWN', term: { years: 0, months: 0, days: 1 }, since: '2026-01-01', withdrawnOn: '2026-01-02' })).toBe('ZERO_BALANCE');
  expect(serviceStartRefusal({ kind: 'IN_SERVICE', term: { years: 0, months: 0, days: 0 }, since: '2026-10-04' })).toBe('ALREADY_IN_SERVICE');
});
it('validates the start date', () => {
  expect(validateServedSince({ servedSince: '2026-10-05', today: '2026-10-04' }).ok).toBe(false);
  expect(validateServedSince({ servedSince: '2026-02-30', today: '2026-10-04' }).ok).toBe(false);
  expect(validateServedSince({ servedSince: '2026-10-04', today: '2026-10-04' }).ok).toBe(true);
});
it('formats every state', () => {
  expect(formatServiceState({ kind: 'NONE' })).toBe('—');
  expect(formatServiceState({ kind: 'STORED' })).toBe('на зберіганні');
  expect(formatServiceState({ kind: 'IN_SERVICE', term: { years: 1, months: 5, days: 23 }, since: '2020-01-01' })).toBe('1 рік 5 місяців 23 дні');
  expect(formatServiceState({ kind: 'IN_SERVICE', term: { years: 0, months: 0, days: 0 }, since: '2026-10-04' })).toBe('0 днів');
  expect(formatServiceState({ kind: 'WITHDRAWN', term: { years: 1, months: 0, days: 0 }, since: '2024-01-01', withdrawnOn: '2025-03-01' }))
    .toBe('1 рік, знято 01.03.2025');
});
```

- [ ] **Step 2: Run** `pnpm vitest run tests/unit/inventory-service-term.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** — запуск діє лише за `start.periodStart === period.start`; строк — `calendarDifference(since, period.end ?? today)`; повідомлення `INVENTORY_SERVICE_DATE_INVALID` — Д§4.3.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `feat(domain): inventory service state`

---

### Task 2: Перемикання моделі — запуск замість автоматичного строку

**Files:**
- Modify: `src/infrastructure/database/create-schema.ts`, `sqlite-inventory-service-inputs.ts` (`readServiceOverrides` → `readServiceStarts`), `sqlite-catalog-repositories.ts` (`summaries`, `inventorySummary`), `sqlite-inventory-card-writer.ts`
- Modify: `src/domain/inventory-service-term.ts` (видалити старе з Задачі 1)
- Modify: `src/application/ports/inventory-card-writer.ts`, `src/application/ports/catalog-repositories.ts`, `src/application/use-cases/inventory/manage-inventory.ts`, `src/application/use-cases/export/export-inventory-list.ts`
- Modify: `src/shared/contracts.ts`, `src/shared/schemas.ts`, `tools/excel-migration/build-database.ts`
- Modify (renderer): `src/features/inventory/model/inventory-form-request.ts`, `inventory-create-schema.ts`, `inventory-form-schema.ts`, `useInventoryCreation.ts`, `ui/InitialBalanceFields/InitialBalanceFields.tsx`, `ui/InventoryForm/InventoryForm.tsx`, `ui/InventorySummary/InventorySummary.tsx`, `ui/InventoryTable/InventoryTable.tsx`, `src/features/document-templates/model/template-field-kinds.ts`
- Test: `tests/integration/database-schema.test.ts`, `tests/integration/inventory-category-and-service-term.test.ts`, `tests/integration/catalog-services.test.ts`, `tests/integration/ipc-handlers.test.ts`, `tests/integration/operation-queries.test.ts`, `tests/unit/export-inventory-list.test.ts`, `tests/unit/format-inventory-item-label.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - Таблиця `inventory_item_service_starts` (Д§4.1) і перенесення з `inventory_item_service_overrides` у сумісній гілці.
  - `readServiceStarts(database, inventoryIds): Map<string, ServiceStart>`.
  - `InventoryCardWriter`: `readServiceStart(transaction, id): ServiceStart | null`, `saveServiceStart(transaction, input: { id; start: ServiceStart }): void`, `deleteServiceStart(transaction, id): boolean`, `readInventoryNumber(transaction, id): string | null`; `saveServiceOverride` видаляється.
  - `InventorySummaryDto` (порти й `shared/contracts.ts`): `serviceState: InventoryServiceStateDto`, `serviceStateText: string` замість `serviceTerm`/`serviceTermText`; `InventoryServiceStateDto` — серіалізовна форма `InventoryServiceState`.
  - `CreateInventoryInput` без `initialServiceTerm`; `ServiceTermChange = { kind: 'KEEP' } | { kind: 'SET'; parts: CalendarDuration }`; відповідно Zod-схеми.
  - `INVENTORY_NOT_IN_SERVICE` з текстом Д§4.3.

- [ ] **Step 1: Write the failing tests**
  - `database-schema`: `moves manual terms into service starts once` — база зі старою таблицею й рядком → після відкриття рядок у `inventory_item_service_starts`, старої таблиці немає; друге відкриття не змінює нічого.
  - Інтеграційні тести строку переписати під стани: `a received card is stored`; `a started card counts from servedSince`; `freezes on full write-off as withdrawn`; `returns to storage after a new receipt`; `ignores draft operations`; `sets the term only in service` (`SET` на картці на зберіганні → `INVENTORY_NOT_IN_SERVICE`, назву не збережено); `creates a card without a start`. Тести `RESET`, `initialServiceTerm` і «скидання при зміні дати» видаляються або переписуються на стани.
- [ ] **Step 2: Run** `pnpm vitest run tests/integration/database-schema.test.ts tests/integration/inventory-category-and-service-term.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement backend.** Читання — `describeServiceState` + `formatServiceState`; `ManageInventory.update` для `SET`: `describeServiceState` з `readServiceMovements`/`readServiceStart` у транзакції, не `IN_SERVICE` → відмова **до** `writer.update`; інакше `saveServiceStart({ periodStart: <збережений>, servedSince: servedSinceDate(today, parts) })`. Експорт і шапка беруть `serviceStateText`. Міграційний скрипт перестає передавати `initialServiceTerm`.
- [ ] **Step 4: Renderer.**
  - Форма створення: прибрати `ServiceTermFields` з `InitialBalanceFields` і поля строку зі схеми й дефолтів створення; `inventoryCreateRequestFrom` без строку.
  - Форма редагування: `SET`, коли змінено поля й `serviceState.kind === 'IN_SERVICE'`, інакше `KEEP`; поля вимкнені з «Строк можна змінити, лише коли майно в експлуатації» в іншому стані; кнопку «Рахувати від початку періоду» й `ServiceTermAction` прибрати; опис секції «Експлуатація» — «Строк іде від дати «в експлуатації з»; змінити його можна, поки майно в експлуатації.».
  - `InventorySummary`: «Строк експлуатації» → `serviceStateText` і, для `IN_SERVICE`/`WITHDRAWN`, «(в експлуатації з ДД.ММ.РРРР)».
  - Колонка таблиці й `inventoryValue` шаблонів → `serviceStateText`.
- [ ] **Step 5: Run** the gate — Expected: PASS; `grep -rn "serviceTermText\|ServiceOverride\|initialServiceTerm\|ServiceTermAction" src tests tools` — порожньо.
- [ ] **Step 6: Commit** — `refactor(inventory): service starts instead of the automatic term`

---

### Task 3: Запуск і скасування експлуатації

**Files:**
- Create: `src/application/use-cases/inventory/start-inventory-service.ts`, `cancel-inventory-service.ts`
- Modify: `src/application/ports/catalog-repositories.ts` (коди помилок), `src/shared/schemas.ts`, `src/shared/contracts.ts`, `src/shared/ipc/channels.ts`, `src/main/register-ipc.ts`, `src/main/composition-root.ts`, `src/preload/*`
- Test: `tests/integration/inventory-service-start.test.ts` (новий), `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: Task 1; Task 2 — `InventoryCardWriter`; наявний `InventoryRepository.listForExport`.
- Produces:
  - `StartInventoryService.execute(input: { readonly target: { readonly kind: 'IDS'; readonly ids: readonly string[] } | { readonly kind: 'FILTER'; readonly filters: InventoryFilters }; readonly servedSince: string }): Promise<Result<ServiceStartReport, InventoryError>>`
  - `ServiceStartReport = { readonly startedIds: readonly string[]; readonly skipped: readonly { readonly inventoryItemId: string; readonly inventoryNumber: string; readonly reason: 'ZERO_BALANCE' | 'ALREADY_IN_SERVICE' }[] }`
  - `CancelInventoryService.execute(id: string): Promise<Result<void, InventoryError>>`
  - Коди `INVENTORY_SERVICE_DATE_INVALID`, `INVENTORY_SERVICE_NOT_STARTED` (тексти — Д§4.3).
  - Канали `accounting:inventory:start-service` (`z.strictObject({ target: z.discriminatedUnion('kind', [z.strictObject({ kind: z.literal('IDS'), ids: z.array(identifierSchema).min(1).max(1000) }), z.strictObject({ kind: z.literal('FILTER'), filters: <поля inventoryExportListRequestSchema без holderScope> })]), servedSince: z.string() })`) і `accounting:inventory:cancel-service` (`identifierRequestSchema`); preload `inventory.startService(request)`, `inventory.cancelService(id)`.

- [ ] **Step 1: Write the failing tests**
  - `starts stored cards and skips the rest with reasons` — на зберіганні / в експлуатації / без залишку → одна у `startedIds`, два пропуски з номерами.
  - `starts exactly the filtered selection` — `FILTER` з категорією запускає рівно картки, що дає `search` з тим самим фільтром.
  - `refuses a future date` — `INVENTORY_SERVICE_DATE_INVALID`, нічого не записано.
  - `refuses an unknown id without starting any card`.
  - `returns to storage after write-off and a new receipt`.
  - `cancels a start`; `refuses to cancel without a start`.
  - IPC: обидва канали відкидають зайве поле й чужого відправника.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.** `FILTER` → id з `repository.listForExport(filters)` до транзакції; дата — `validateServedSince` з `clock.today()`. У `work`: **перший прохід** — для кожного id номер (немає → `err` до будь-якого запису), стан, `serviceStartRefusal`; **другий прохід** — `saveServiceStart` для придатних з `periodStart` поточного періоду.
- [ ] **Step 4: Run** the gate — Expected: PASS.
- [ ] **Step 5: Commit** — `feat(inventory): start and cancel inventory service`

---

### Task 4: Фільтр стану експлуатації

**Files:**
- Modify: `src/application/ports/catalog-repositories.ts` (`InventorySearch.serviceState`), `src/shared/schemas.ts` (обидві схеми запиту), `src/infrastructure/database/sqlite-catalog-repositories.ts` (`search`, `listForExport`), `src/application/use-cases/inventory/manage-inventory.ts` (`listForExport` пропускає поле), `src/application/use-cases/export/export-inventory-list.ts` (шапка)
- Modify (renderer): `src/features/inventory/model/inventory-search-params.ts`, `inventory-list-filters.ts`, `useInventorySearch.ts`, `ui/InventoryFilterDrawer/InventoryFilterDrawer.tsx`, `ui/InventoryFilterChips/InventoryFilterChips.tsx`
- Test: `tests/integration/inventory-category-and-service-term.test.ts`, `tests/unit/export-inventory-list.test.ts`

**Interfaces:**
- Produces: `serviceState?: 'STORED' | 'IN_SERVICE' | 'WITHDRAWN'` у `InventorySearch`, обох схемах запиту, `InventorySearchParams`; `InventoryFilterValues.serviceState: … | null`.

- [ ] **Step 1: Write the failing tests** — `filters by service state` (по картці в кожному стані); `paginates after the service state filter` (3 на зберіганні з 5, `limit: 2` → `total: 3`, друга сторінка — 1); `names the service state filter in the export heading` (`Експлуатація: на зберіганні`).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** за Д§4.2: без `serviceState` — як зараз; з ним — впорядковані id за рештою фільтрів, пакетний стан, відбір, `total`, зріз `offset/limit`, рядки за `ids`. Підписи стану — «на зберіганні», «в експлуатації», «знято з експлуатації».
- [ ] **Step 4: Renderer** — Select «Експлуатація» в шухляді, чип «Експлуатація: <стан>», скидання, повернення на першу сторінку, передача в пошук і експорт.
- [ ] **Step 5: Run** the gate — Expected: PASS. Вручну: фільтр звужує список і експорт.
- [ ] **Step 6: Commit** — `feat(inventory): service state filter`

---

### Task 5: «Створити документ» поряд із «Прикріпити»

**Files:**
- Create: `src/features/documents/ui/DocumentCreateModal/DocumentCreateModal.tsx` + `index.ts`
- Modify: `src/features/documents/ui/BasisDocumentSelect/BasisDocumentSelect.tsx`, `ui/DocumentCreateForm/DocumentCreateForm.tsx` (необов'язкова початкова дата), `src/features/documents/index.ts`
- Modify: `src/application/use-cases/documents/manage-inventory-documents.ts`, `src/application/ports/inventory-document-repository.ts` (якщо потрібна перевірка кількох карток), `src/shared/schemas.ts`, `src/shared/contracts.ts`, `src/shared/ipc/channels.ts`, `src/main/register-ipc.ts`, `src/preload/*`
- Create: `src/features/inventory/ui/DocumentAttachPanel/DocumentAttachPanel.tsx` + `index.ts`
- Modify: `src/features/inventory/api/inventory-api.ts`, `ui/InventoryCardTabs/InventoryDocumentsTab.tsx`; Delete: `ui/InventoryCardTabs/InventoryDocumentAttachForm.tsx` (поглинає панель)
- Test: `tests/integration/inventory-document-links.test.ts`, `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Produces:
  - `ManageInventoryDocuments.attachMany(input: { readonly documentId: string; readonly inventoryItemIds: readonly string[] }): Promise<Result<void, InventoryDocumentLinkError>>` — усі перевірки до запису; наявна пара пропускається (адаптер уже має `ON CONFLICT DO NOTHING`).
  - Канал `accounting:inventory:attach-document-many` — `z.strictObject({ documentId: identifierSchema, inventoryItemIds: z.array(identifierSchema).min(1).max(1000) })`; preload `inventory.attachDocumentToMany(request)`.
  - `DocumentCreateModal` (публічний з `documents/index.ts`) — props `open`, `onClose`, `onCreated(document: DocumentDto): void`, `allowedDocumentTypeIds?`, `initialDocumentDate?: string`; переносить із `BasisDocumentSelect` форму, мутацію й сповіщення про дублікат без зміни поведінки.
  - `DocumentAttachPanel` — props `inventoryItemIds: readonly string[]`, `initialDocumentDate?: string`, `onAttached?(): void`; наявний рядок вкладки (пошуковий вибір документа + «Прикріпити») і поряд кнопка «Створити документ», що відкриває `DocumentCreateModal` і прикріплює створений документ. Одна картка — наявний канал, кілька — `attachDocumentToMany`.

- [ ] **Step 1: Write the failing tests** — `attaches one document to many cards`; `skips an already attached pair`; `refuses an unknown card without attaching the others`; `refuses an unknown document`; IPC — строга схема й відправник.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `attachMany` і канал.
- [ ] **Step 4: Renderer.** Винести `DocumentCreateModal`, щоб поле документа-підстави і вкладка «Документи» відкривали одну форму; `BasisDocumentSelect` працює як раніше. `DocumentAttachPanel` замінює `InventoryDocumentAttachForm`: той самий вибір і «Прикріпити», плюс кнопка «Створити документ» поряд. Після створення — прикріплення; невдача → сповіщення «Документ створено, але не прикріплено» з дією «Повторити прикріплення», що повторює лише прикріплення (Д§3.7).
- [ ] **Step 5: Run** the gate — Expected: PASS. Вручну: «Створити документ» на вкладці «Документи» → документ з'являється в переліку картки; дублікат; поле документа-підстави в майстрі створення майна.
- [ ] **Step 6: Commit** — `feat(inventory): create a document from the card documents tab`

---

### Task 6: Експлуатація на картці

**Files:**
- Create: `src/features/inventory/ui/StartServiceModal/StartServiceModal.tsx` + `index.ts`
- Modify: `src/features/inventory/api/inventory-api.ts` (мутації запуску й скасування, інвалідація списку й картки), `pages/InventoryCardPage/InventoryCardPage.tsx`, `ui/InventorySummary/InventorySummary.tsx`

**Interfaces:**
- Consumes: Task 3 (канали, `ServiceStartReport`), Task 5 (`DocumentAttachPanel`).
- Produces: `StartServiceModal` — props `target: InventoryStartServiceRequest['target']`, `cardCount: number`, `open: boolean`, `onClose(): void`, `onStarted?(): void`. Крок 1: дата (`DatePicker`, за замовчуванням `todayIsoDate()`, майбутні дати вимкнені) і «Почати». Крок 2 (Д§3.6): звіт і заголовок «Прикріпити документ» з `DocumentAttachPanel` для `startedIds` (вибір наявного + «Прикріпити» або «Створити документ»), `initialDocumentDate` = обрана дата; кнопки «Пропустити» / «Готово». Порожній `startedIds` — лише звіт.

- [ ] **Step 1: Implement** модалку.
- [ ] **Step 2: Implement** дії картки: «Почати експлуатацію» (лише `STORED`, `target = { kind: 'IDS', ids: [id] }`); «Скасувати експлуатацію» (лише `IN_SERVICE`/`WITHDRAWN`, `Popconfirm` «Картка повернеться на зберігання, ніби експлуатацію не починали»).
- [ ] **Step 3: Run** the gate — Expected: PASS. Вручну за Д§3: запуск сьогодні й заднім числом; майбутня дата недоступна; документ після запуску — вибрати наявний і створити новий; «Пропустити»; редагування строку; повне списання → «знято»; нове надходження → «на зберіганні»; скасування.
- [ ] **Step 4: Commit** — `feat(inventory): start service from the card and offer a document`

---

### Task 7: Масові дії в списку майна

**Files:**
- Create: `src/features/inventory/model/useInventorySelection.ts`, `src/features/inventory/ui/InventoryBulkActions/InventoryBulkActions.tsx` + `index.ts`
- Modify: `ui/InventoryTable/InventoryTable.tsx`, `pages/InventoryPage/InventoryPage.tsx`

**Interfaces:**
- Consumes: Task 4 (параметри фільтрів), Task 6 (`StartServiceModal`).
- Produces:
  - `useInventorySelection(params: InventorySearchParams)` → `{ selectedIds: readonly string[]; allMatching: boolean; select(ids: readonly string[]): void; selectAllMatching(): void; clear(): void }`; вибір знімається, щойно змінюється пошук або будь-який фільтр (не `page` і не `holderScope`).
  - `InventoryBulkActions` — props `selectedCount: number`, `onStartService(): void`; `Dropdown` з кнопкою «Дії з вибраними (N)» і пунктом «Почати експлуатацію…»; рендериться лише за `selectedCount > 0`.

- [ ] **Step 1: Implement** чекбокси (`rowSelection`, `preserveSelectedRowKeys`) і `useInventorySelection`.
- [ ] **Step 2: Implement** рядок «Вибрано N на сторінці. Вибрати всі M за фільтром» → `allMatching`, тоді «Дії з вибраними (M)» і «Скасувати вибір».
- [ ] **Step 3: Implement** «Почати експлуатацію…» → `StartServiceModal` з `{ kind: 'IDS', ids }` або `{ kind: 'FILTER', filters }` (ті самі фільтри, що йдуть у пошук); після дії — `clear()`.
- [ ] **Step 4: Run** the gate — Expected: PASS. Вручну: фільтр «на зберіганні» → «Вибрати всі за фільтром» → запуск → звіт → документ до всіх запущених (видно на вкладці «Документи» кожної, не пропущених); вибір на різних сторінках; зміна фільтра знімає вибір.
- [ ] **Step 5: Commit** — `feat(inventory): bulk actions with start service`

---

### Task 8: Документація і фінальна перевірка

**Files:**
- Modify: `docs/spec.md`, `docs/architecture.md`, `docs/status.md`
- Delete: `docs/superpowers/plans/2026-10-04-inventory-service-start.md`

- [ ] **Step 1: `docs/spec.md`** за Д§6 — у теперішньому часі; описи автоматичного строку й ручного значення переписати, не лишати поряд.
- [ ] **Step 2: `docs/architecture.md`** за Д§6; рішення про автоматичний строк переписати під запуск.
- [ ] **Step 3: `docs/status.md`** — рядки §8.2 і новий пункт сесії.
- [ ] **Step 4: Ревізія** за чек-листом CLAUDE.md «Before marking a step complete» (1–14).
- [ ] **Step 5: Run** the gate — Expected: PASS.
- [ ] **Step 6: Commit** — `docs: inventory service start, bulk actions, documents`
