# Експлуатація по частках — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Експлуатація належить частці — рядку залишку (номер, місце, особа, запуск); її змінюють операції механізмів «Введення в експлуатацію» і «Повернення на зберігання», а картка, майстер, список, експорт і шаблони показують стан і строк по частках.

**Architecture:** Ключ `balances` і `BalanceDelta` отримують `serviceOperationId` — ідентифікатор проведеної операції введення, що запустила частку (`null` — на зберіганні). Механізм — правило побудови ключів джерела й отримувача в `domain/accounting.ts`; проєкція одна. «В експлуатації з» — дата операції запуску, тому окремої таблиці запусків немає. Шар §4.1.1 (період залишку, `inventory_item_service_starts`, ручний строк, запуск/скасування з картки, масовий запуск) видаляється. Міграцій немає: `SCHEMA_STAMP` 3 → 4.

**Tech Stack:** Electron, TypeScript, better-sqlite3, Zod, Vitest; React 19, Ant Design 6, TanStack Query/Router, React Hook Form.

**Spec:** `docs/superpowers/specs/2026-10-05-inventory-shares-design.md` (усі розділи).

## Global Constraints

- **Одна колонка замість двох.** Рядок операції несе лише `service_operation_id` — запуск **частки джерела**. Запуск отримувача виводиться з механізму: `INCOMING` — `null`; `TRANSFER` — той самий; `COMMISSION` — ідентифікатор цієї операції; `DECOMMISSION` — `null`. Це уточнення §2 спеки (там дві колонки); записати в `architecture.md`.
- **Ідентифікатор операції відомий до розрахунку дельт:** `PostOperation` створює його сам (`createId`) і передає в репозиторій; `PostedMovement` має `operationId`.
- **Назва в коді.** Тип лишається `MovementPrimitive` (`'INCOMING' | 'TRANSFER' | 'OUTGOING' | 'COMMISSION' | 'DECOMMISSION'`), колонка `operation_types.primitive`; в інтерфейсі — «Механізм».
- **Одна арифметика:** кожен механізм дає «− у джерела, + у отримувача» за повним ключем; механізми стану не змінюють кількість картки й тримача.
- Категорія лишається реквізитом картки — жодних змін у категоріях.
- Проведена операція незмінна; етап не додає шляхів редагування. Дата введення = дата операції введення; окремої зміни дати немає.
- Дата операції `COMMISSION` не пізніше сьогодні (`SERVICE_DATE_IN_FUTURE`); перевіряє `PostOperation` при проведенні, а не `calculateDeltas`, щоб перебудова журналу не залежала від «сьогодні».
- `SCHEMA_STAMP = 4`; стара база відхиляється наявним діалогом. Виняток `location_person_assignments` у `createSchema` видаляється з гілкою `stamp === SCHEMA_STAMP`.
- Видаляється без замін (немає інших споживачів — перевірити `grep` перед видаленням): канали `accounting:inventory:start-service`, `accounting:inventory:cancel-service`, `accounting:inventory:attach-document-to-many`; use cases `StartInventoryService`, `CancelInventoryService`; `sqlite-inventory-service-inputs.ts`; таблиця `inventory_item_service_starts`; `serviceTermChange` у запиті оновлення картки; `StartServiceModal`, `ServiceTermFields`, `InventoryBulkActions`, `useInventorySelection`, `service-start-schema.ts`, `service-term-fields.ts`; масове прикріплення документа в `inventory-api.ts`. Відповідні тести видаляються або переписуються.
- Тексти: «Механізм»; групи «Рух майна» / «Стан майна»; «Введення в експлуатацію» — «Переводить частку зі зберігання в експлуатацію з дати операції»; «Повернення на зберігання» — «Повертає частку з експлуатації на зберігання»; «Тримач»; «Частка»; «на зберіганні»; «з ДД.ММ.РРРР · <строк>»; «в експлуатації N з M»; «Додати всі частки на зберіганні»; «Ввести отримане в експлуатацію?»; підказка дати введення «Дата операції стане датою „в експлуатації з“»; відмови `'Частка вже в експлуатації'` (`SHARE_NOT_IN_STORAGE`), `'Частка не в експлуатації'` (`SHARE_NOT_IN_SERVICE`), `'Зміна стану майна відбувається в того самого тримача'` (`HOLDER_MISMATCH`), `'Дата введення в експлуатацію не може бути пізніше сьогодні'` (`SERVICE_DATE_IN_FUTURE`), `'Ця частка вже є в операції'` (`DUPLICATE_SHARE`, замінює `DUPLICATE_INVENTORY_ITEM`).
- Перед кодом у зоні прочитати `docs/rules/backend.md` (Task 1–6, 10) або `docs/rules/renderer.md` (Task 7–9).
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test`. Трейлери `Co-Authored-By` / `Claude-Session`. Task 1–4 змінюють спільні типи: якщо гейт між ними не проходить, комітити їх разом після Task 4.
- Наявні тести, що будують `OperationLine` чи `BalanceDelta`, механічно отримують `serviceOperationId: null`.

## Review Focus

1. **Перебудова журналу з запусками** — частка, введена, передана й частково списана, після `rebuildBalances` дає ті самі рядки й `wasConsistent: true` (Task 4, `rebuild restores launched shares`).
2. **Два введення в одного тримача** — дві окремі частки з різними датами; списання з однієї не зачіпає іншу (Task 4).
3. **Видалення проведеної операції введення, на запуск якої посилаються пізніші рядки** — бекенд `deletePosted` відмовляє типовою помилкою, а не падає на зовнішньому ключі (Task 4, `refuses deleting a commission that later lines rely on`).
4. **Майбутня дата введення в чернетці** — чернетка зберігається, проведення відмовляє `SERVICE_DATE_IN_FUTURE` (Task 3).
5. **Головна й розподіл за тримачами** — вартість тримача з кількома частками підсумовується без дублювання (Task 6, тест у `home-queries.test.ts`).

---

### Task 1: Domain — механізми стану і запуск у дельтах

**Files:**
- Modify: `src/domain/movement.ts`, `src/domain/operations.ts`, `src/domain/inventory.ts` (`BalanceDelta`), `src/domain/accounting.ts`
- Test: `tests/unit/accounting.test.ts`, `tests/unit/movement.test.ts`

**Interfaces:**
- Produces:
  - `type MovementPrimitive = 'INCOMING' | 'TRANSFER' | 'OUTGOING' | 'COMMISSION' | 'DECOMMISSION'`; коментар файла: «п'ять механізмів, одна арифметика, шостого немає».
  - `type OperationLine = { inventoryItemId: string; quantityMilli: number; serviceOperationId: string | null }` — запуск частки джерела.
  - `type PostedMovement = { operationId: string; primitive; operationDate; source; destination; lines }`.
  - `type BalanceDelta = { inventoryItemId: string; holder: Holder; serviceOperationId: string | null; quantityDeltaMilli: number }`.
  - `DomainError` codes додатково: `'SHARE_NOT_IN_STORAGE' | 'SHARE_NOT_IN_SERVICE' | 'HOLDER_MISMATCH' | 'DUPLICATE_SHARE'`; `'DUPLICATE_INVENTORY_ITEM'` видаляється.

- [x] **Step 1: Failing tests** (`accounting.test.ts`):

```ts
it('commissions a stored share under its own operation id', () => {
  const result = calculateDeltas(movement({ operationId: 'op-7', primitive: 'COMMISSION', source: petro, destination: petro,
    lines: [{ inventoryItemId: 'vest', quantityMilli: 10000, serviceOperationId: null }] }));
  expect(result).toEqual(ok([
    { inventoryItemId: 'vest', holder: petro, serviceOperationId: null, quantityDeltaMilli: -10000 },
    { inventoryItemId: 'vest', holder: petro, serviceOperationId: 'op-7', quantityDeltaMilli: 10000 },
  ]));
});
it('refuses commissioning a share already in service', /* serviceOperationId 'op-1' → SHARE_NOT_IN_STORAGE */);
it('decommissions a share back to storage', /* 'op-1' → дельти −op-1, +null */);
it('refuses decommissioning a stored share', /* null → SHARE_NOT_IN_SERVICE */);
it('refuses a state change across holders', /* COMMISSION petro→ivan → HOLDER_MISMATCH */);
it('carries the launch through a transfer', /* TRANSFER 'op-1': −(petro, op-1), +(ivan, op-1) */);
it('receives into storage', /* INCOMING, serviceOperationId null → +(dest, null) */);
it('refuses a launch on an incoming line', /* INCOMING з 'op-1' → SHARE_NOT_IN_STORAGE */);
it('writes off from a launched share', /* OUTGOING 'op-1' → −(source, op-1) */);
it('accepts two shares of one item in one operation', /* OUTGOING null 2000 + 'op-1' 1000 → ok */);
it('refuses the same share twice', /* два рядки vest/'op-1' → DUPLICATE_SHARE */);
```

`movement.test.ts`: `isMovementPrimitive('COMMISSION')` і `('DECOMMISSION')` — `true`; п'ять значень.

- [x] **Step 2:** `pnpm vitest run tests/unit/accounting.test.ts tests/unit/movement.test.ts` — FAIL.
- [x] **Step 3:** `accounting.ts`: унікальність пари `(inventoryItemId, serviceOperationId)`; `destinationLaunch(primitive, line, operationId)` за таблицею Global Constraints; `INCOMING` і `COMMISSION` з непорожнім запуском — `SHARE_NOT_IN_STORAGE`; `DECOMMISSION` з порожнім — `SHARE_NOT_IN_SERVICE`; механізми стану вимагають обох тримачів і їх рівності (`HOLDER_MISMATCH`); дебет — `(source, line.serviceOperationId)`, кредит — `(destination, destinationLaunch)`.
- [x] **Step 4:** PASS; механічно оновити решту unit-тестів.
- [x] **Step 5: Commit** `feat(domain): commission and decommission mechanisms with launch in balance deltas`

### Task 2: Domain — стан і строк із часток

**Files:**
- Modify: `src/domain/inventory-service-term.ts`
- Test: `tests/unit/inventory-service-term.test.ts`

**Interfaces:**
- Produces:
  - `type ServiceShare = { readonly quantityMilli: number; readonly servedSince: string | null }`
  - `type InventoryServiceState = { kind: 'NONE' } | { kind: 'STORED' } | { kind: 'IN_SERVICE'; since: string; term: CalendarDuration } | { kind: 'PARTIAL'; inServiceMilli: number; totalMilli: number; since: string; term: CalendarDuration }` — `since` — найдавніша дата серед додатних часток.
  - `type ServiceStateFilter = 'STORED' | 'PARTIAL' | 'IN_SERVICE'`
  - `summarizeService(input: { shares: readonly ServiceShare[]; today: string }): InventoryServiceState`
  - `formatShareService(servedSince: string | null, today: string): string` — `'на зберіганні'` або `'з 05.10.2026 · 7 днів'`.
  - `formatServiceState(state: InventoryServiceState, formatQuantity: (milli: number) => string): string`: `'—'`, `'на зберіганні'`, `'в експлуатації · 1 р. 7 міс.'`, `'20 з 25 · від 7 днів'`. У `domain` немає форматера кількості, тому його передає викликач (у бекенді — той, яким уже форматує кількість експорт; у тестах — `(m) => String(m / 1000)`).
  - Видаляються: `ServiceMovement`, `ServicePeriod`, `currentServicePeriod`, `ServiceTermInvalid`, `serviceTermInvalid`, `validateServiceTermParts`, `servedSinceDate`, `ServiceStart`, `describeServiceState`, `serviceStartRefusal`, `ServiceDateInvalid`, `validateServedSince`, стан `WITHDRAWN`. `calendarDifference` і `formatDuration` лишаються.

- [x] **Step 1: Failing tests:** `summarizes stored shares` (усі `null` → `STORED`); `summarizes a fully launched card with the oldest date`; `summarizes a partial card` (10 з 05.10 + 10 з 12.10 + 5 null, today 12.10 → `PARTIAL`, 20000/25000, since 05.10, term 7 днів); `ignores zero shares`; `returns NONE for no positive share`; `formats a share`; `formats each state`. Тести календарної різниці лишаються; тести видалених функцій видаляються.
- [x] **Step 2–4:** FAIL → реалізація → PASS.
- [x] **Step 5: Commit** `feat(domain): service state summarized from shares`

### Task 3: Application — ключ залишку з запуском; проведення

**Files:**
- Modify: `src/application/ports/operation-repository.ts`, `src/application/use-cases/operations/operation-balance-policy.ts`, `src/application/use-cases/operations/post-operation.ts`, `src/main/composition-root.ts`
- Test: `tests/unit/operation-balance-policy.test.ts` (створити), `tests/integration/operation-service.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `type BalanceKey = { inventoryItemId; holder; serviceOperationId: string | null }`; `INSUFFICIENT_BALANCE` і `BALANCE_QUANTITY_OUT_OF_RANGE` несуть `serviceOperationId`.
  - `AppError` додатково `{ code: 'SERVICE_DATE_IN_FUTURE'; message; operationTypeId }`.
  - `PersistOperationInput` отримує `readonly operationId: string`; `ReplaceOperationInput` використовує вже наявний `operationId`.
  - `new PostOperation(repository, operationTypes, documentTypes, clock: { createId: () => string; today: () => string })`.

- [x] **Step 1: Failing tests:** політика — `keeps shares with different launches apart`, `reports the launch of an insufficient share`; інтеграційні — `refuses posting a commission dated after today` (чернетка з тією ж датою зберігається), `posts a commission under the id it was given`.
- [x] **Step 2:** FAIL.
- [x] **Step 3:** `balanceIdentity`/`compareBalanceKeys`/`keyOf`/`groupDeltas` включають `serviceOperationId` (`null` першим). `PostOperation.execute` створює `operationId`, `update` бере наданий; `prepare` для `COMMISSION` у стані `POSTED` порівнює `operationDate > clock.today()` → `SERVICE_DATE_IN_FUTURE`; `movementOf` у політиці бере `operation.id`. Композиційний корінь передає `{ createId: randomUUID, today: localCalendarDate }`.
- [x] **Step 4:** PASS (разом із Task 4, якщо typecheck вимагає).
- [x] **Step 5: Commit** `feat(operations): balance key carries the share launch`

### Task 4: Infrastructure — схема 4, журнал, залишки

**Files:**
- Modify: `src/infrastructure/database/create-schema.ts`, `structure-check.ts`, `sqlite-operation-journal.ts`, `sqlite-balance-store.ts`, `sqlite-operation-repository.ts`, `sqlite-integrity-checks.ts` (якщо порівнює ключі)
- Test: `tests/integration/database-schema.test.ts`, `tests/integration/operation-service.test.ts`

**Interfaces:**
- Produces (схема):
  - `operation_types.primitive` CHECK з п'ятьма значеннями.
  - `operation_lines.service_operation_id TEXT REFERENCES operations(id)`; індекс `operation_lines_service_operation_idx ON operation_lines(service_operation_id) WHERE service_operation_id IS NOT NULL`.
  - `balances.service_operation_id TEXT REFERENCES operations(id)`; два наявні часткові унікальні індекси замінює `CREATE UNIQUE INDEX balance_share_unique ON balances(inventory_item_id, location_id, COALESCE(responsible_person_id, ''), COALESCE(service_operation_id, ''))`.
  - `inventory_item_service_starts` видаляється з DDL; `SCHEMA_STAMP = 4`; гілка `stamp === SCHEMA_STAMP` — лише `return`.
- Produces (репозиторій): `post` вставляє операцію з `input.operationId`.

- [x] **Step 1: Failing tests:**
  - `database-schema.test.ts`: нові колонки й індекси; немає `inventory_item_service_starts`; база зі штампом 3 відхиляється; повторне відкриття бази зі штампом 4 нічого не змінює.
  - `operation-service.test.ts`, `describe('service shares')` (фікстура: типи `commission` — `COMMISSION`, `decommission` — `DECOMMISSION`):
    - `commissions part of a stored share` — 20 у Петра, введення 10 → рядки (null, 10000), (op, 10000).
    - `keeps two commissions apart` — друге введення 10 іншою датою → дві частки з різними `service_operation_id`.
    - `transfers a launched share with its launch` — 3 шт. з частки op Івану → у Івана (op, 3000).
    - `decommissions a launched share` — повернення 7 → у Петра null +7.
    - `refuses commissioning more than stored` — `INSUFFICIENT_BALANCE` з `serviceOperationId: null`.
    - `rebuild restores launched shares` — після всіх кроків `RebuildBalances` → `wasConsistent: true`, ті самі рядки.
    - `refuses deleting a commission that later lines rely on` — `deletePosted` введення після переміщення його частки → типова помилка (`INSUFFICIENT_BALANCE` з перевірки або `INCONSISTENT_JOURNAL`), не `STORAGE_FAILURE`; база без змін.
- [x] **Step 2:** FAIL.
- [x] **Step 3:** Журнал пише/читає `service_operation_id` у рядках і для `COMMISSION`/`DECOMMISSION` зберігає тримача в обох сторонах; `SqliteBalanceStore` додає `AND service_operation_id IS ?` у кожен `WHERE`, колонку — в `INSERT`, тимчасову таблицю й `EXCEPT`; `validateReferences` — без змін для запуску (існування частки гарантує перевірка достатності). `deleteInTransaction`: перед видаленням перевіряє, що на операцію не посилаються інші рядки (`SELECT 1 FROM operation_lines WHERE service_operation_id = ?` або `balances`), і повертає `INCONSISTENT_JOURNAL`, а не ловить порушення ключа.
- [x] **Step 4:** PASS; механічно оновити інші інтеграційні тести; гейт.
- [x] **Step 5: Commit** `feat(database): schema 4 with launched shares in lines and balances`

### Task 5: Читання операцій і контракти IPC

**Files:**
- Modify: `src/shared/schemas.ts` (`operationLineSchema`, `movementPrimitiveSchema`), `src/shared/contracts.ts` (`AvailableBalanceDto`, `OperationCardLineDto`, `OperationLineDto`, `LinkedOperationLineDto`), `src/application/ports/operation-queries.ts`, `src/infrastructure/database/sqlite-operation-queries.ts`
- Test: `tests/integration/operation-queries.test.ts`, `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Produces:
  - `operationLineSchema = z.strictObject({ inventoryItemId, quantityMilli, serviceOperationId: identifierSchema.nullable() })`; `movementPrimitiveSchema` з п'ятьма значеннями.
  - `AvailableBalanceDto = { inventoryItemId: string; serviceOperationId: string | null; servedSince: string | null; quantityMilli: number }` — по рядку на додатну частку тримача; порядок: номер, `servedSince` (`null` першим).
  - Рядки операції в картці, журналі й історії картки: `sourceServedSince: string | null`, `destinationServedSince: string | null`.
  - Вплив «До → Зміна → Після» рахується по частці джерела й частці отримувача.

- [x] **Step 1: Failing tests:** `lists available shares per launch at a holder`; `shows the service route of a commission line` (`sourceServedSince: null`, `destinationServedSince: '2026-10-05'`, баланси саме цих часток); `ipc-handlers`: рядок без `serviceOperationId` відхиляється; тип з `COMMISSION` створюється.
- [x] **Step 2:** FAIL.
- [x] **Step 3:** `availableBalances` групує за `balances.service_operation_id` з `LEFT JOIN operations AS launch` (дата — `launch.operation_date`); CTE історичного впливу (`sqlite-operation-queries.ts` ~225–330) з'єднує частки за запуском сторони.
- [x] **Step 4:** PASS; гейт.
- [x] **Step 5: Commit** `feat(operations): read models and contracts per share`

### Task 6: Картка, список, експорт, шаблони — бекенд; видалення шару §4.1.1

**Files:**
- Modify: `src/application/ports/catalog-repositories.ts`, `src/application/ports/inventory-card-writer.ts`, `src/application/use-cases/inventory/manage-inventory.ts`, `inventory-filters.ts`, `src/application/use-cases/export/export-inventory-list.ts`, `src/infrastructure/database/sqlite-catalog-repositories.ts`, `sqlite-inventory-card-writer.ts`, `src/shared/schemas.ts`, `src/shared/contracts.ts`, `src/shared/ipc/channels.ts`, `src/main/register-ipc.ts`, `src/main/composition-root.ts`, `src/preload/accounting-api.ts`
- Delete: `start-inventory-service.ts`, `cancel-inventory-service.ts`, `sqlite-inventory-service-inputs.ts`, `tests/integration/inventory-service-start.test.ts`; сервісні тести `inventory-category-and-service-term.test.ts` переписуються на частки (категорійні лишаються)
- Test: `tests/integration/catalog-services.test.ts`, `tests/unit/export-inventory-list.test.ts`, `tests/integration/home-queries.test.ts`, `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: `summarizeService`, `formatShareService`, `formatServiceState` (Task 2).
- Produces:
  - `InventorySummaryDto.serviceState: InventoryServiceState` (нова форма), `serviceStateText: string`.
  - `holderDistribution[]` — по рядку на частку: додатково `serviceOperationId: string | null`, `servedSince: string | null`, `serviceText: string`; порядок: місце, особа, `servedSince` (`null` першим).
  - Фільтр `serviceState: 'STORED' | 'PARTIAL' | 'IN_SERVICE'` у `inventorySearchRequestSchema` і `inventoryExportListRequestSchema`.
  - Експорт: рядки часток з колонкою «Експлуатація» (`serviceText`); рядок позиції — `serviceStateText`.
  - `inventoryUpdateDetailsRequestSchema` без `serviceTermChange`; немає каналів запуску, скасування й масового прикріплення.

- [x] **Step 1: Failing tests:** `summarizes service from shares` (картка з прикладу спеки → `PARTIAL`, `'20 з 25 · від 7 днів'`); `filters partially launched cards`; `distributes the card by share`; експорт — рядки часток зі своїм текстом; `home-queries` — вартість Петра = сума його часток; `ipc-handlers` — `serviceTermChange` відхиляється.
- [x] **Step 2:** FAIL.
- [x] **Step 3:** Стан картки рахується одним пакетним запитом по сторінці (`balances` + `LEFT JOIN operations` за `service_operation_id`, `json_each` з ідентифікаторами) і `summarizeService`; фільтр — та сама функція над кандидатами, як нинішній `idsInServiceState`. Видалити use cases, канали, преload-методи, схеми запиту запуску, сервісну частину card writer.
- [x] **Step 4:** PASS; `grep -rn "start-service\|cancel-service\|attach-document-to-many\|inventory_item_service_starts\|currentServicePeriod" src tests` — порожньо; гейт.
- [x] **Step 5: Commit** `feat(inventory): service state derived from shares; remove card-level service`

### Task 7: Renderer — механізм у конструкторі типів

**Files:**
- Modify: `src/features/operation-types/lib/primitive-label.ts`, `ui/OperationTypeCreateModal/OperationTypeCreateModal.tsx`, `ui/OperationTypeSection/OperationTypeSection.tsx`

**Interfaces:**
- Produces: `primitiveLabel` для двох нових значень; `primitiveGroups: readonly { label: 'Рух майна' | 'Стан майна'; primitives: readonly MovementPrimitive[] }[]`; `primitiveHint(primitive): string`.

- [x] **Step 1:** Поле й колонка — «Механізм»; `Select` з двома групами й підказкою обраного механізму.
- [x] **Step 2:** Ручна перевірка: тип «Введення в експлуатацію (акт)» з механізмом «Введення в експлуатацію»; механізм заблокований після першої проведеної операції.
- [x] **Step 3:** Гейт; **Commit** `feat(operation-types): mechanism field with property state group`

### Task 8: Renderer — майстер операції по частках

**Files:**
- Modify: `src/features/operations/model/operation-form-schema.ts`, `operation-form-values.ts`, `operation-post-request.ts`, `posting-consequences.ts`, `operation-create-search-params.ts`, `useOperationEditor.ts`; `ui/OperationHolderFields/OperationHolderFields.tsx`, `ui/OperationLinesFields/OperationLinesFields.tsx`, `ui/OperationMovementTable/OperationMovementTable.tsx`, `ui/OperationForm/OperationForm.tsx`, `ui/OperationHeaderFields/OperationHeaderFields.tsx`; `pages/OperationCreatePage/OperationCreatePage.tsx`, `pages/OperationCardPage/OperationCardPage.tsx`

**Interfaces:**
- Consumes: `AvailableBalanceDto` по частках (Task 5); `primitiveLabel` (Task 7).
- Produces:
  - Рядок форми: `{ inventoryItemId: string; serviceOperationId: string; quantity: string }` (`''` = на зберіганні / не обрано).
  - `operationPostRequest` для механізмів стану пише одного тримача в `source` і `destination`.
  - `operationCreateSearchParamsSchema` додатково: `primitive`, `locationId`, `personId`, `inventoryItemId`, `serviceOperationId`, `quantityMilli` — необов'язкові, `.catch(undefined)`.

- [x] **Step 1:** Схема форми: механізми стану вимагають `sourceLocationId`; унікальність рядка — пара `(inventoryItemId, serviceOperationId)`.
- [x] **Step 2:** `OperationHolderFields`: для механізмів стану одна група «Тримач».
- [x] **Step 3:** `OperationLinesFields`: поле «Частка» з `AvailableBalanceDto` номера (`'з 05.10.2026 — 10 шт.'`, `'на зберіганні — 5 шт.'`); для `COMMISSION` — лише частки на зберіганні, для `DECOMMISSION` — лише в експлуатації; одна придатна частка — підставляється й показується текстом. Для `COMMISSION` — дія «Додати всі частки на зберіганні» (усі номери тримача з частками `null`) і підказка біля дати. `posting-consequences` ключує доступність парою (номер, запуск).
- [x] **Step 4:** Передзаповнення в `OperationCreatePage`: якщо задано `primitive` і активний тип цього механізму один — він обраний; жодного — підказка з посиланням на налаштування типів. Після проведення з `inventoryItemId` — перехід на `/inventory/$inventoryId`.
- [x] **Step 5:** Після проведення `TRANSFER` — повідомлення з дією «Ввести отримане в експлуатацію?», що відкриває `/operations/new` з `primitive: 'COMMISSION'`, тримачем-отримувачем і першим отриманим номером; решту частин отримувача додає «Додати всі частки на зберіганні».
- [x] **Step 6:** Картка операції й `OperationMovementTable`: «Петро · на зберіганні → в експлуатації з 05.10.2026»; для інших механізмів — стан частки.
- [x] **Step 7:** Ручна перевірка на сід-базі (Task 10): введення частини; друге введення іншою датою; переміщення частки в експлуатації; повернення; майбутня дата — відмова з текстом; чернетка відкривається з тими самими частками.
- [x] **Step 8:** Гейт; **Commit** `feat(operations): wizard selects shares and changes service state`

### Task 9: Renderer — картка й список майна

**Files:**
- Modify: `src/features/inventory/model/buildInventoryAllocationRows.ts`, `ui/InventoryCardTabs/InventoryAllocationTab.tsx`, `ui/InventorySummary/InventorySummary.tsx`, `ui/InventoryTable/InventoryTable.tsx`, `ui/InventoryForm/InventoryForm.tsx`, `ui/InventoryFilterDrawer/InventoryFilterDrawer.tsx`, `ui/InventoryFilterChips/InventoryFilterChips.tsx`, `model/inventory-form-schema.ts`, `model/inventory-form-request.ts`, `model/inventory-list-filters.ts`, `model/inventory-search-params.ts`, `model/inventory-save-failure.ts`, `pages/InventoryCardPage/InventoryCardPage.tsx`, `pages/InventoryPage/InventoryPage.tsx`, `api/inventory-api.ts`; `src/features/document-templates/model/template-field-kinds.ts`
- Delete: `ui/StartServiceModal/`, `ui/ServiceTermFields/`, `ui/InventoryBulkActions/`, `model/useInventorySelection.ts`, `model/service-start-schema.ts`, `model/service-term-fields.ts`
- Test: `tests/unit/build-inventory-allocation-rows.test.ts`

**Interfaces:**
- Consumes: `holderDistribution` по частках, `serviceState`/`serviceStateText` (Task 6).
- Produces: `buildInventoryAllocationRows` — рядок на частку з `serviceText`; `serviceSummary: string` (`'в експлуатації 20 з 25'`).

- [x] **Step 1: Failing tests:** `builds one row per share`, `summarizes the launched quantity`.
- [x] **Step 2:** FAIL; реалізувати; PASS.
- [x] **Step 3:** `InventoryAllocationTab`: колонка «Експлуатація», зведення над таблицею, меню «⋯» — «Перемістити…» (`TRANSFER`), «Ввести в експлуатацію…» (`COMMISSION`, частка на зберіганні) або «Повернути на зберігання…» (`DECOMMISSION`, частка в експлуатації), «Списати…» (`OUTGOING`); кожен пункт — перехід на `/operations/new` з параметрами Task 8 (`quantityMilli` — уся частка).
- [x] **Step 4:** Меню «Дії» картки без запуску/скасування; форма редагування без полів строку; список без чекбоксів і масових дій; фільтр «Експлуатація» — на зберіганні / частково / в експлуатації; шаблонне поле строку — `serviceStateText`.
- [x] **Step 5:** Ручна перевірка на сід-базі: картка бронежилета показує частки Петра; дії відкривають заповнений майстер і повертають на картку; фільтр «частково» знаходить картку.
- [x] **Step 6:** Гейт; **Commit** `feat(inventory): card shows service shares`

### Task 10: Тестова база для розробника

**Files:**
- Create: `tests/support/seed-demo-database.ts` — `seedDemoDatabase(input: { databasePath: string; today: string }): Promise<void>`
- Create: `tests/integration/seed-demo-database.test.ts`
- Create: `tests/seed/demo-database.seed.ts` — читає `process.env.SEED_DATABASE_PATH`, без нього кидає `'Вкажіть SEED_DATABASE_PATH'`, існуючий файл — `'Файл уже існує'`
- Modify: `package.json` — `"seed": "vitest run --dir tests seed"`

**Interfaces:**
- Consumes: `openDatabase` і use cases, як їх збирає `composition-root.ts`. Жодного сирого `INSERT` у дані.
- Produces: база з: місця «Склад», «Підрозділ А»; особи «Петро», «Іван», закріплені за підрозділом; категорії I, II, III; тип документа «Акт» (спричиняє рух); типи «Надходження», «Видача», «Списання», «Введення в експлуатацію», «Повернення на склад» — по одному на механізм, підстава необов'язкова; картки «Бронежилет» (кат. II, 1001), «Шолом» (кат. I, 1002), «Аптечка» (без категорії, 1003); операції: бронежилети — Петру 20, на склад 5; введення 10 Петра датою `today − 7 днів` і ще 10 датою `today`; шоломи — на склад 20; аптечки — Івану 12, введення 12.

- [x] **Step 1: Failing test:** у тимчасовий шлях; `checkBalances().wasConsistent`; у Петра дві частки бронежилета в експлуатації по 10000 з різними датами; картка бронежилета — `PARTIAL` 20 з 25; штамп 4.
- [x] **Step 2:** FAIL; реалізувати; PASS. Звичайний `pnpm test` не запускає `tests/seed`.
- [x] **Step 3:** `SEED_DATABASE_PATH=/tmp/demo.sqlite pnpm seed`; ручна перевірка: «Дані й резервні копії» → відновити з файла → дані видно.
- [x] **Step 4:** Гейт; **Commit** `chore(dev): demo database seed`

### Task 11: Документи

**Files:**
- Modify: `docs/spec.md` (§3, §3.1, §3.2, §4.1, §4.1.1 — замінюється описом часток, §4.4, §4.5, §5.1, §6.2, §8.2, §8.3, §8.5, §8.8, §9, §11, §12), `docs/architecture.md` (механізм як правило побудови ключів; запуск як ідентифікатор операції; одна колонка `service_operation_id`; заміна рішень 140 і 141; штамп 4 і видалення винятку `location_person_assignments`), `CLAUDE.md` (п. 7 Non-negotiable і перелік код-рев'ю: «five mechanisms, one arithmetic; never a sixth»), `docs/status.md`.

- [x] **Step 1:** Оновити документи в теперішньому часі.
- [x] **Step 2:** Ручний чек-лист «Before marking a step complete» з `CLAUDE.md`, особливо пункти 1, 2, 4, 5, 6.
- [x] **Step 3:** Гейт; **Commit** `docs: service per share`; після злиття видалити цей план (`docs/superpowers/plans/README.md`).

## Завершення

Усі 11 завдань реалізовано й перевірено. Фінальний гейт: TypeScript, ESLint, 889 тестів у 66 файлах. Незалежне фінальне рев’ю виконано; важливі зауваження виправлено з регресійними тестами. Ручне приймання — `docs/status.md`, пункт 19.

Уточнення за результатами приймання: `pnpm seed` поряд із SQLite-файлом створює `<SEED_DATABASE_PATH>.pabak`; саме цей контейнер обирають у відновленні. Vite використовує єдиний React для залежностей worktree. План видаляється після злиття.
