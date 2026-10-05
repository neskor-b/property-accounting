# Частки майна, етап 1: категорія по тримачах — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Категорія належить частці — рядку залишку (номер, місце, особа, категорія); її змінює операція механізму «Зміна категорії», а майстер, картка, список, експорт і шаблони показують категорію по частках.

**Architecture:** Ключ `balances` і `BalanceDelta` отримують `categoryId`; рядок операції несе `sourceCategoryId` і `destinationCategoryId`. Механізм — правило побудови ключів джерела й отримувача в `domain/accounting.ts`; проєкція й перевірка достатності одні для всіх механізмів. Реквізит картки «категорія» видаляється; зведення картки виводиться з додатних часток. Міграцій немає: `SCHEMA_STAMP` 3 → 4.

**Tech Stack:** Electron, TypeScript, better-sqlite3, Zod, Vitest; React 19, Ant Design 6, TanStack Query/Router, React Hook Form.

**Spec:** `docs/superpowers/specs/2026-10-05-inventory-shares-design.md`, §1–§3, §4 (лише категорія), §5.1–§5.4 (лише категорія), §6 (`CATEGORY_UNCHANGED`, `HOLDER_MISMATCH`), §7, §8, §9 п. 1, §10, §11.

## Global Constraints

- **Межа етапу.** Етап 1 додає лише категорію. Складова «запуск» ключа, механізми `COMMISSION`/`DECOMMISSION` і видалення шару §4.1.1 — етап 2. Чинна експлуатація картки (запуск, строк, масовий запуск, пропозиція документа) працює без змін; механізм `RECATEGORIZE` не змінює загальну кількість картки, тому період залишку §4.1.1 його не бачить (`ELSE 0` у `sqlite-inventory-service-inputs.ts`). Відступ від §9 спеки («п'ятискладовий ключ» в етапі 1) — колонка запуску з'являється там, де вперше використовується; записати в `architecture.md` разом із рішенням.
- **Назва в коді.** Тип лишається `MovementPrimitive` (значення `'INCOMING' | 'TRANSFER' | 'OUTGOING' | 'RECATEGORIZE'`), колонка `operation_types.primitive`; в інтерфейсі поле називається «Механізм». Перейменування в коді не робиться.
- **Одна арифметика:** кожен механізм дає дельти «− у джерела, + у отримувача» за повним ключем. Жодної окремої гілки проєкції.
- Категорія `null` — «без категорії», законна складова ключа; у тексті показується «—».
- Нова категорія (отримувач надходження чи зміни категорії) має бути активною; категорія джерела й категорія, яку переносить переміщення, можуть бути деактивовані.
- Проведена операція незмінна (status §6) — етап нічого не додає до шляхів редагування.
- `SCHEMA_STAMP = 4`; стара база й копія відхиляються наявним діалогом. Виняток `location_person_assignments` у `createSchema` видаляється разом із гілкою `stamp === SCHEMA_STAMP`, що його виконувала (тепер це мертвий код).
- IPC: кожне нове поле — у `z.strictObject` наявного контракту; нових каналів немає.
- Тексти: «Механізм»; групи «Рух майна» / «Стан майна»; «Зміна категорії» з поясненням «Змінює категорію частки в того самого тримача»; «Тримач»; «Частка»; «Нова категорія»; «Без категорії» → «—»; відмови `'Нова категорія має відрізнятися від поточної'` (`CATEGORY_UNCHANGED`), `'Зміна стану майна відбувається в того самого тримача'` (`HOLDER_MISMATCH`), `'Ця частка вже є в операції'` (`DUPLICATE_INVENTORY_ITEM`), `'Категорію не знайдено'`, `'Категорію деактивовано'`.
- Перед кодом у зоні прочитати `docs/rules/backend.md` (Task 1–5, 9) або `docs/rules/renderer.md` (Task 6–8).
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test`. Трейлери `Co-Authored-By` / `Claude-Session`.
- Наявні тести, що будують `OperationLine` чи `BalanceDelta`, механічно отримують `sourceCategoryId: null, destinationCategoryId: null` / `categoryId: null`; поведінка цих тестів не змінюється.

## Review Focus

1. **Зміна категорії не зачіпає експлуатацію картки** — картка «в експлуатації» лишається з тим самим строком після `RECATEGORIZE` (Task 3, тест `recategorize keeps the card service period`).
2. **Частка з деактивованою категорією** — її можна перемістити й списати; переміщення переносить деактивовану категорію (Task 3, тест `moves and writes off a share whose category was deactivated`).
3. **Дві частки одного номера в одній операції** — списання 2 шт. кат. I і 1 шт. кат. II одним документом проходить; та сама частка двічі — `DUPLICATE_INVENTORY_ITEM` (Task 1).
4. **Перебудова й перевірка залишків** — після зміни категорії `checkBalances`/`rebuildBalances` кажуть «узгоджено» і не зливають частки різних категорій (Task 3, тест `rebuild keeps shares of different categories apart`).
5. **Головна й розподіл за тримачами** — вартість тримача з двома частками різних категорій підсумовується, не дублюється й не губиться (Task 5, тест у `home-queries.test.ts`).

---

### Task 1: Domain — механізм «Зміна категорії» і категорія в дельтах

**Files:**
- Modify: `src/domain/movement.ts`, `src/domain/operations.ts`, `src/domain/inventory.ts` (`BalanceDelta`), `src/domain/accounting.ts`
- Test: `tests/unit/accounting.test.ts`, `tests/unit/movement.test.ts`

**Interfaces:**
- Produces:
  - `type MovementPrimitive = 'INCOMING' | 'TRANSFER' | 'OUTGOING' | 'RECATEGORIZE'`; `movementPrimitives` у цьому порядку; коментар файла: «шість механізмів, одна арифметика» (етап 1 реалізує чотири).
  - `type OperationLine = { inventoryItemId: string; quantityMilli: number; sourceCategoryId: string | null; destinationCategoryId: string | null }`
  - `type BalanceDelta = { inventoryItemId: string; holder: Holder; categoryId: string | null; quantityDeltaMilli: number }`
  - `DomainError` codes додатково: `'CATEGORY_UNCHANGED' | 'HOLDER_MISMATCH' | 'LINE_CATEGORY_INVALID'`.

- [ ] **Step 1: Failing tests** у `accounting.test.ts` (опис `calculateDeltas`):

```ts
it('recategorizes a share at the same holder', () => {
  const result = calculateDeltas(movement({ primitive: 'RECATEGORIZE', source: petro, destination: petro,
    lines: [{ inventoryItemId: 'vest', quantityMilli: 3000, sourceCategoryId: 'cat-1', destinationCategoryId: 'cat-2' }] }));
  expect(result).toEqual(ok([
    { inventoryItemId: 'vest', holder: petro, categoryId: 'cat-1', quantityDeltaMilli: -3000 },
    { inventoryItemId: 'vest', holder: petro, categoryId: 'cat-2', quantityDeltaMilli: 3000 },
  ]));
});
it('assigns a category to an uncategorized share', /* sourceCategoryId: null → 'cat-1' дає дві дельти */);
it('refuses an unchanged category', /* 'cat-1' → 'cat-1' → err CATEGORY_UNCHANGED */);
it('refuses recategorizing to no category', /* 'cat-1' → null → err LINE_CATEGORY_INVALID */);
it('refuses recategorizing across holders', /* source petro, destination ivan → err HOLDER_MISMATCH */);
it('carries the category through a transfer', /* TRANSFER cat-2→cat-2: −cat-2 у джерела, +cat-2 в отримувача */);
it('refuses a transfer that changes the category', /* cat-1 → cat-2 → err LINE_CATEGORY_INVALID */);
it('credits an incoming line to its destination category', /* INCOMING, source null, destination 'cat-1' */);
it('refuses a source category on an incoming line', /* sourceCategoryId 'cat-1' → LINE_CATEGORY_INVALID */);
it('refuses a destination category on an outgoing line', /* → LINE_CATEGORY_INVALID */);
it('accepts two shares of one item in one operation', /* OUTGOING cat-1 2000 + cat-2 1000 → ok, 2 дельти */);
it('refuses the same share twice', /* два рядки vest/cat-1 → DUPLICATE_INVENTORY_ITEM */);
```

У `movement.test.ts`: `isMovementPrimitive('RECATEGORIZE') === true`, `movementPrimitives` має 4 значення.

- [ ] **Step 2:** `pnpm vitest run tests/unit/accounting.test.ts tests/unit/movement.test.ts` — FAIL.
- [ ] **Step 3:** Реалізація в `accounting.ts`:
  - `validateLines` перевіряє унікальність трійки `(inventoryItemId, sourceCategoryId, destinationCategoryId)`; повідомлення `DUPLICATE_INVENTORY_ITEM` — `'Ця частка вже є в операції'`.
  - Нова `validateLineCategories(primitive, lines)`: `INCOMING` — `sourceCategoryId === null`; `OUTGOING` — `destinationCategoryId === null`; `TRANSFER` — `destinationCategoryId === sourceCategoryId`; `RECATEGORIZE` — `destinationCategoryId !== null` (інакше `LINE_CATEGORY_INVALID`) і `!== sourceCategoryId` (інакше `CATEGORY_UNCHANGED`). Повідомлення `LINE_CATEGORY_INVALID`: `'Категорія рядка не відповідає механізму операції'`.
  - `debitDeltas` бере `line.sourceCategoryId`, `creditDeltas` — `line.destinationCategoryId`.
  - `case 'RECATEGORIZE'`: потрібні обидва тримачі (`SOURCE_REQUIRED` / `DESTINATION_REQUIRED`), `holdersAreEqual` інакше `HOLDER_MISMATCH`; дельти — debit + credit.
- [ ] **Step 4:** Ті самі тести — PASS; механічно оновити решту unit-тестів; гейт.
- [ ] **Step 5: Commit** `feat(domain): recategorize mechanism and share category in balance deltas`

### Task 2: Application — ключ залишку з категорією

**Files:**
- Modify: `src/application/ports/operation-repository.ts`, `src/application/use-cases/operations/operation-balance-policy.ts`
- Test: `tests/unit/balance-health.test.ts` або новий `tests/unit/operation-balance-policy.test.ts` (якщо політику ще ніхто не покриває напряму — створити)

**Interfaces:**
- Consumes: `BalanceDelta` з Task 1.
- Produces:
  - `type BalanceKey = { inventoryItemId: string; holder: Holder; categoryId: string | null }`
  - `INSUFFICIENT_BALANCE` і `BALANCE_QUANTITY_OUT_OF_RANGE` отримують `readonly categoryId: string | null`.
  - `REFERENCE_NOT_FOUND`/`REFERENCE_INACTIVE` — `referenceType` додатково `'INVENTORY_CATEGORY'`.

- [ ] **Step 1: Failing tests:**

```ts
it('keeps balances of different categories at one holder apart', () => {
  const result = applyBalanceStages([], [[
    delta('vest', petro, 'cat-1', 10000), delta('vest', petro, 'cat-2', 5000)]]);
  expect(result.ok && result.value).toEqual([
    { inventoryItemId: 'vest', holder: petro, categoryId: 'cat-1', quantityMilli: 10000 },
    { inventoryItemId: 'vest', holder: petro, categoryId: 'cat-2', quantityMilli: 5000 },
  ]);
});
it('reports the category of an insufficient share', /* cat-2 має 5000, списання 6000 → INSUFFICIENT_BALANCE з categoryId 'cat-2', available 5000 */);
it('treats a null category as its own share', /* null і 'cat-1' — два рядки */);
```

- [ ] **Step 2:** запустити — FAIL.
- [ ] **Step 3:** `balanceIdentity` і `compareBalanceKeys` включають `categoryId` (`null` сортується першим, як `personId`); `keyOf`, `groupDeltas`, `insufficientBalance`, `balanceQuantityOutOfRange` переносять `categoryId`.
- [ ] **Step 4:** PASS; гейт (typecheck покаже місця в infrastructure — їх закриває Task 3, тому комітити разом із Task 3, якщо гейт інакше не проходить).
- [ ] **Step 5: Commit** `feat(operations): balance key carries the share category`

### Task 3: Infrastructure — схема 4, журнал, залишки, посилання

**Files:**
- Modify: `src/infrastructure/database/create-schema.ts`, `structure-check.ts`, `sqlite-operation-journal.ts`, `sqlite-balance-store.ts`, `sqlite-operation-repository.ts` (`validateReferences`, `ReferenceTable`), `sqlite-operation-type-repository.ts` (якщо перевіряє примітив), `sqlite-integrity-checks.ts` (якщо порівнює ключі залишку)
- Test: `tests/integration/database-schema.test.ts`, `tests/integration/operation-service.test.ts`, `tests/integration/inventory-service-start.test.ts`

**Interfaces:**
- Consumes: Task 1–2.
- Produces (схема):
  - `operation_types.primitive` CHECK `IN ('INCOMING','TRANSFER','OUTGOING','RECATEGORIZE')`.
  - `operation_lines`: `source_category_id TEXT REFERENCES inventory_categories(id)`, `destination_category_id TEXT REFERENCES inventory_categories(id)`.
  - `balances`: `category_id TEXT REFERENCES inventory_categories(id)`; два наявні часткові унікальні індекси замінює один `CREATE UNIQUE INDEX balance_share_unique ON balances(inventory_item_id, location_id, COALESCE(responsible_person_id, ''), COALESCE(category_id, ''))`.
  - `inventory_item_categories` і її індекс видаляються з DDL; `inventory_categories` лишається. `inventoryAttributeTables` переноситься до `baseline` без `IF NOT EXISTS`-винятків.
  - `SCHEMA_STAMP = 4`; гілка `stamp === SCHEMA_STAMP` повертає без додаткових `exec`.

- [ ] **Step 1: Failing tests:**
  - `database-schema.test.ts`: очікувані колонки й індекс вище; `inventory_item_categories` відсутня; база зі штампом `3` відхиляється з наявним повідомленням; повторне відкриття бази зі штампом 4 нічого не змінює.
  - `operation-service.test.ts` (нова група `describe('shares by category')`, фікстура: категорії `cat-1`, `cat-2`, тип `recategorize` з `primitive 'RECATEGORIZE'`):
    - `posts a receipt into a category and recategorizes part of it` — надходження 15 шт. у `cat-1` Петру, зміна 5 шт. `cat-1 → cat-2`; `balances` має рядки (`cat-1`, 10000) і (`cat-2`, 5000).
    - `refuses recategorizing more than the share holds` — `INSUFFICIENT_BALANCE` з `categoryId`.
    - `refuses an inactive destination category` — `REFERENCE_INACTIVE` / `'INVENTORY_CATEGORY'`.
    - `moves and writes off a share whose category was deactivated` — деактивувати `cat-2` після надходження; переміщення й списання проходять.
    - `rebuild keeps shares of different categories apart` — після операцій `RebuildBalances` дає `wasConsistent: true` і ті самі рядки.
  - `inventory-service-start.test.ts`: `recategorize keeps the card service period` — картка в експлуатації, `RECATEGORIZE` частини, стан і строк ті самі.
- [ ] **Step 2:** запустити три файли — FAIL.
- [ ] **Step 3:** Реалізація:
  - Журнал: `insertLines` пише обидві категорії; `find` читає їх у `OperationLine`.
  - `SqliteBalanceStore`: кожен `WHERE` додає `AND category_id IS ?`; `INSERT`, тимчасова таблиця перебудови й `EXCEPT`-порівняння включають `category_id`.
  - `validateReferences`: для кожної непорожньої категорії рядка — `referenceExists('inventory_categories')`, інакше `REFERENCE_NOT_FOUND`; для `destinationCategoryId` механізмів `INCOMING` і `RECATEGORIZE` — активність, якщо пара (`inventoryItemId`, категорія) не збережена в попередній версії операції (той самий принцип «retained», що для місць). Механізм бере `resolvePrimitive`.
  - `structure-check.ts` — очікувана структура під нову схему.
- [ ] **Step 4:** PASS; механічно оновити інші інтеграційні тести з рядками операцій; гейт.
- [ ] **Step 5: Commit** `feat(database): schema 4 with share categories in lines and balances`

### Task 4: Читання операцій і контракти IPC

**Files:**
- Modify: `src/shared/schemas.ts` (`operationLineSchema`, `movementPrimitiveSchema`), `src/shared/contracts.ts` (`AvailableBalanceDto`, `OperationCardLineDto`, `OperationLineDto`, `LinkedOperationLineDto`), `src/application/ports/operation-queries.ts`, `src/infrastructure/database/sqlite-operation-queries.ts`, `src/main/register-ipc.ts` (лише якщо мапінг відмов перелічує коди)
- Test: `tests/integration/operation-queries.test.ts`, `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Produces:
  - `operationLineSchema = z.strictObject({ inventoryItemId, quantityMilli, sourceCategoryId: identifierSchema.nullable(), destinationCategoryId: identifierSchema.nullable() })`; `movementPrimitiveSchema` з `'RECATEGORIZE'`.
  - `AvailableBalanceDto = { inventoryItemId: string; categoryId: string | null; categoryName: string | null; quantityMilli: number }` — **по рядку на частку** з додатним залишком у тримача; порядок: номер, потім назва категорії (`null` першим).
  - Рядки `OperationCardDto`, журналу й історії картки отримують `sourceCategoryId`, `sourceCategoryName`, `destinationCategoryId`, `destinationCategoryName` (`string | null`).
  - Вплив «До → Зміна → Після» рахується по частці джерела й частці отримувача (ключ із категорією).

- [ ] **Step 1: Failing tests** (`operation-queries.test.ts`):
  - `lists available shares per category at a holder` — Петро: `cat-1` 10, `cat-2` 5 → два `AvailableBalanceDto`.
  - `shows the category route of a recategorize line` — картка операції: `sourceCategoryName 'I'`, `destinationCategoryName 'II'`, `sourceBalanceMilli`/`destinationBalanceMilli` — залишки саме цих часток.
  - `ipc-handlers.test.ts`: запит без `sourceCategoryId` відхиляється схемою; `RECATEGORIZE` приймається в `operationTypeCreateRequestSchema`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** SQL `availableBalances` групує за `balances.category_id` з `LEFT JOIN inventory_categories`; CTE історичного впливу (`sqlite-operation-queries.ts` ~225–330) з'єднує `balances`/`historical_balances` також за категорією сторони.
- [ ] **Step 4:** PASS; гейт.
- [ ] **Step 5: Commit** `feat(operations): read models and contracts per share`

### Task 5: Картка майна без категорії; зведення, фільтр, експорт, шаблони

**Files:**
- Modify: `src/application/ports/inventory-card-writer.ts`, `src/application/ports/catalog-repositories.ts`, `src/application/use-cases/inventory/manage-inventory.ts`, `src/application/use-cases/inventory/inventory-filters.ts`, `src/application/use-cases/export/export-inventory-list.ts`, `src/infrastructure/database/sqlite-inventory-card-writer.ts`, `sqlite-catalog-repositories.ts`, `src/shared/schemas.ts` (`inventoryCreateRequestSchema`, `inventoryUpdateDetailsRequestSchema` — без `categoryId`), `src/shared/contracts.ts` (`InventorySummaryDto`, `InventoryCardDto.holderDistribution`, рядки експорту)
- Test: `tests/integration/inventory-category-and-service-term.test.ts` (категорійні тести переписуються), `tests/unit/export-inventory-list.test.ts`, `tests/integration/catalog-services.test.ts`, `tests/integration/home-queries.test.ts`

**Interfaces:**
- Produces:
  - `InventorySummaryDto.categories: readonly { readonly id: string; readonly name: string }[]` замість `categoryId`/`categoryName` — різні категорії додатних часток, у порядку довідника категорій (той самий `ORDER BY`, що в переліку довідника).
  - `holderDistribution[]` — по рядку на частку: додатково `categoryId: string | null`, `categoryName: string | null`; порядок: місце, особа, назва категорії.
  - Фільтр `categoryId`: `EXISTS (SELECT 1 FROM balances WHERE balances.inventory_item_id = inventory_items.id AND balances.category_id = ? AND balances.quantity_milli > 0)`.
  - Експорт: рядки залишків під позицією — по частці з колонкою «Категорія»; рядок позиції — `categories` через `', '`; заголовок фільтра як зараз.

- [ ] **Step 1: Failing tests:**
  - `summarizes the categories of positive shares` — Петро `cat-1` 10, `cat-2` 5, Іван `cat-1` 0 → `categories` = [I, II]; після списання всієї `cat-2` → [I].
  - `filters the catalog by a share category` — картка з часткою `cat-2` знаходиться, картка з нульовою часткою `cat-2` — ні.
  - `distributes the card by share` — два рядки Петра з різними категоріями.
  - `export-inventory-list.test.ts`: рядок позиції `'I, II'`; рядки часток з власною категорією.
  - `home-queries.test.ts`: вартість Петра = сума обох часток.
  - Створення/редагування картки з полем `categoryId` у запиті відхиляється схемою IPC.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Видалити категорію з `ManageInventory`, card writer і його порту; `inventoryRowSelect` бере категорії окремим пакетним запитом по сторінці (`json_each` з ідентифікаторами, як для holder totals), а не `LEFT JOIN` на одну категорію.
- [ ] **Step 4:** PASS; гейт.
- [ ] **Step 5: Commit** `feat(inventory): categories derived from shares`

### Task 6: Renderer — механізм у конструкторі типів

**Files:**
- Modify: `src/features/operation-types/lib/primitive-label.ts`, `ui/OperationTypeCreateModal/OperationTypeCreateModal.tsx`, `ui/OperationTypeSection/OperationTypeSection.tsx`

**Interfaces:**
- Produces: `primitiveLabel(primitive)` для `'RECATEGORIZE'` → `'Зміна категорії'`; `primitiveGroups: readonly { label: 'Рух майна' | 'Стан майна'; primitives: readonly MovementPrimitive[] }[]`; `primitiveHint(primitive): string` (для `RECATEGORIZE` — `'Змінює категорію частки в того самого тримача'`).

- [ ] **Step 1:** Поле форми й колонка таблиці перейменовуються на «Механізм»; `Select` показує дві групи (`options` з `label` групи) і підказку обраного механізму під полем.
- [ ] **Step 2:** Ручна перевірка (`pnpm start`): створити тип «Перекатегорування» з механізмом «Зміна категорії»; механізм не редагується після першої проведеної операції (наявна поведінка).
- [ ] **Step 3:** Гейт; **Commit** `feat(operation-types): mechanism field with property state group`

### Task 7: Renderer — майстер операції по частках

**Files:**
- Modify: `src/features/operations/model/operation-form-schema.ts`, `operation-form-values.ts`, `operation-post-request.ts`, `posting-consequences.ts`, `operation-create-search-params.ts`, `useOperationEditor.ts`; `ui/OperationHolderFields/OperationHolderFields.tsx`, `ui/OperationLinesFields/OperationLinesFields.tsx`, `ui/OperationMovementTable/OperationMovementTable.tsx`, `ui/OperationForm/OperationForm.tsx`; `pages/OperationCreatePage/OperationCreatePage.tsx`, `pages/OperationCardPage/OperationCardPage.tsx`

**Interfaces:**
- Consumes: `AvailableBalanceDto` по частках (Task 4); `primitiveLabel` (Task 6).
- Produces:
  - Рядок форми: `{ inventoryItemId: string; categoryId: string; newCategoryId: string; quantity: string }` (`''` = порожньо). `categoryId` — категорія частки джерела, а для надходження — категорія отримувача; `newCategoryId` — лише для `RECATEGORIZE`.
  - `operationPostRequest` будує `sourceCategoryId`/`destinationCategoryId` за таблицею Task 1 і для `RECATEGORIZE` пише один тримач у `source` і `destination`.
  - `operationCreateSearchParamsSchema` додатково: `primitive`, `locationId`, `personId`, `inventoryItemId`, `categoryId`, `quantityMilli` — усі `.catch(undefined)` необов'язкові, як наявний `operationTypeId`.

- [ ] **Step 1:** Схема форми: для `RECATEGORIZE` вимагати `sourceLocationId` і `newCategoryId`, `newCategoryId !== categoryId` (швидкий відгук; авторитет — бекенд); унікальність рядка — пара `(inventoryItemId, categoryId)`.
- [ ] **Step 2:** `OperationHolderFields`: для `RECATEGORIZE` одна група полів «Тримач» (пише `source*`).
- [ ] **Step 3:** `OperationLinesFields`: якщо механізм має джерело — поле «Частка» з `AvailableBalanceDto` номера (`'II · 5 шт.'`, `'— · 3 шт.'` для без категорії); одна частка — підставляється сама й показується текстом; для `INCOMING` — колонка «Категорія» (`ReferenceSelect` категорій, новий рядок копіює попередній); для `RECATEGORIZE` — «Нова категорія» (лише активні). `posting-consequences` ключує доступність парою (номер, категорія).
- [ ] **Step 4:** Передзаповнення: `OperationCreatePage` читає нові параметри й передає початкові значення форми; якщо задано `primitive` — тип обирається автоматично, коли активний тип цього механізму один; якщо жодного — підказка з посиланням на налаштування типів (наявний шаблон §8.7). Після проведення з заданим `inventoryItemId` — перехід на `/inventory/$inventoryId`.
- [ ] **Step 5:** Картка операції й `OperationMovementTable` показують категорію сторони: `'Петро · I → II'` для зміни категорії, категорію частки — для інших механізмів.
- [ ] **Step 6:** Ручна перевірка на сід-базі (Task 9): надходження з категорією; списання з частки II; зміна категорії 3 шт. I → II; помилка `INSUFFICIENT_BALANCE` показує категорію; чернетка відкривається на редагування з тими самими частками.
- [ ] **Step 7:** Гейт; **Commit** `feat(operations): wizard selects shares and changes categories`

### Task 8: Renderer — картка, форми й список майна

**Files:**
- Modify: `src/features/inventory/model/buildInventoryAllocationRows.ts`, `ui/InventoryCardTabs/InventoryAllocationTab.tsx`, `ui/InventorySummary/InventorySummary.tsx`, `ui/InventoryTable/InventoryTable.tsx`, `ui/InventoryDetailsFields/InventoryDetailsFields.tsx`, `ui/InventoryForm/InventoryForm.tsx`, `ui/InventoryCreateForm/InventoryCreateForm.tsx`, `ui/InitialBalanceFields/InitialBalanceFields.tsx`, `model/inventory-form-schema.ts`, `model/inventory-form-request.ts`, `model/inventory-create-schema.ts`, `model/inventory-create-request.ts`, `model/inventory-save-failure.ts`; `src/features/document-templates/model/template-field-kinds.ts`
- Test: `tests/unit/build-inventory-allocation-rows.test.ts`

**Interfaces:**
- Consumes: `InventorySummaryDto.categories`, `holderDistribution` з категорією (Task 5).
- Produces: `buildInventoryAllocationRows` повертає рядок на частку з `categoryLabel` (`'—'` для `null`) і `shareSummary: string` (`'кат. I — 10, II — 5'`; частки без категорії — `'без категорії — 3'`).

- [ ] **Step 1: Failing test** у `build-inventory-allocation-rows.test.ts`: `builds one row per share with its category` і `summarizes quantities by category`.
- [ ] **Step 2:** FAIL; реалізувати; PASS.
- [ ] **Step 3:** `InventoryAllocationTab`: колонка «Категорія», зведення над таблицею, меню «⋯» рядка — «Перемістити…» (`TRANSFER`), «Змінити категорію…» (`RECATEGORIZE`), «Списати…» (`OUTGOING`); кожен пункт — `Link`/`navigate` на `/operations/new` з параметрами Task 7 (`quantityMilli` — уся частка).
- [ ] **Step 4:** Поле «Категорія» прибирається з `InventoryDetailsFields`/форми редагування; у створенні переїжджає в `InitialBalanceFields` і йде в `destinationCategoryId` рядка надходження. Колонка списку «Категорія» — `categories` через `', '`; фільтр категорії не змінюється в UI. Шаблонне поле `INVENTORY_CATEGORY` — `categories.map(name).join(', ')`.
- [ ] **Step 5:** Ручна перевірка на сід-базі: картка бронежилета показує дві частки Петра (I — 10, II — 5); дії рядка відкривають заповнений майстер і повертають на картку; фільтр «II» знаходить картку.
- [ ] **Step 6:** Гейт; **Commit** `feat(inventory): card shows shares by category`

### Task 9: Тестова база для розробника

**Files:**
- Create: `tests/support/seed-demo-database.ts` — `seedDemoDatabase(databasePath: string): Promise<void>`
- Create: `tests/integration/seed-demo-database.test.ts`
- Create: `tests/seed/demo-database.seed.ts` — читає `process.env.SEED_DATABASE_PATH`, кидає зрозумілу помилку без нього, викликає `seedDemoDatabase`
- Modify: `package.json` — `"seed": "vitest run --dir tests seed"`

**Interfaces:**
- Consumes: `openDatabase`, `ManageReferences`/каталожні use cases, `ManageOperationTypes`, `PostOperation`, `ManageInventory` — ті самі, що збирає `composition-root.ts`. Жодного сирого `INSERT` у дані.
- Produces: база з: місця «Склад», «Підрозділ А»; особи «Петро», «Іван», закріплені за «Підрозділ А»; категорії I, II, III; тип документа «Акт» (спричиняє рух); типи «Надходження» (`INCOMING`), «Видача» (`TRANSFER`), «Списання» (`OUTGOING`), «Перекатегорування» (`RECATEGORIZE`), підстава необов'язкова; картки «Бронежилет» (інв. 1001), «Шолом» (1002), «Аптечка» (1003); надходження: Петро — 10 бронежилетів кат. I і 5 кат. II, Склад — 20 шоломів кат. I, Іван — 12 аптечок без категорії.

- [ ] **Step 1: Failing test** `seed-demo-database.test.ts`: у тимчасовий шлях; `checkBalances().wasConsistent === true`; у Петра дві частки бронежилета (`cat I` 10000, `cat II` 5000); у базі штамп 4.
- [ ] **Step 2:** FAIL; реалізувати; PASS.
- [ ] **Step 3:** `SEED_DATABASE_PATH=/tmp/demo.sqlite pnpm seed` створює файл; повторний запуск на наявний файл відмовляє `'Файл уже існує'`. Звичайний `pnpm test` не запускає `tests/seed`.
- [ ] **Step 4:** Ручна перевірка: «Дані й резервні копії» → відновити з `/tmp/demo.sqlite` → після перезапуску дані видно.
- [ ] **Step 5:** Гейт; **Commit** `chore(dev): demo database seed`

### Task 10: Документи

**Files:**
- Modify: `docs/spec.md` (§3, §3.1, §3.2, §4.1, §4.4, §4.5, §5.1, §6.2, §8.2, §8.2.1, §8.3, §8.5, §8.8, §9, §11, §12), `docs/architecture.md` (рішення про механізм як правило побудови ключів; ключ залишку з категорією; відступ «колонка запуску в етапі 2»; заміна рішень про категорію картки; штамп 4 і видалення винятку `location_person_assignments`), `CLAUDE.md` (п. 7 Non-negotiable і перелік код-рев'ю: «six mechanisms, one arithmetic; never a seventh»), `docs/status.md`.

- [ ] **Step 1:** Оновити документи в теперішньому часі; §4.1.1 поки описує експлуатацію картки (етап 2 її замінить).
- [ ] **Step 2:** Ручний чек-лист «Before marking a step complete» з `CLAUDE.md` (14 пунктів) — особливо 1, 2, 4, 5, 6.
- [ ] **Step 3:** Гейт; **Commit** `docs: inventory shares stage 1`
