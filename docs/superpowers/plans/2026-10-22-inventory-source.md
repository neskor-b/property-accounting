# Джерело надходження майна — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Додати сьомий довідник «Джерела надходження» та необов'язковий реквізит картки «Джерело надходження» — у формі, картці, списку, фільтрах, експорті й імпорті з Excel.

**Architecture:** Дзеркало шляху категорії майна: таблиця довідника `inventory_sources` і таблиця зв'язку `inventory_item_sources` (рядок відсутній — «без джерела»), `ReferenceKind` `INVENTORY_SOURCE`, третій `CardReferenceKind` з тим самим правилом «вже збережене не перевіряється». Структурний крок схеми 7 → 8 без даних. Фільтр додається в спільний `buildInventoryFilter`, тож діє у списку, зрізі «на дату» й обороті.

**Tech Stack:** TypeScript, SQLite / better-sqlite3, Electron typed IPC, React 19, Ant Design 6, React Hook Form, TanStack Query/Router, Zod, Vitest. Нові залежності не потрібні.

**Spec:** `docs/superpowers/specs/2026-10-22-inventory-source-design.md` (дизайн цієї фічі); `docs/spec.md` §4.1, §5.6, §8.2, §8.2.1, §8.5, §8.8 «Імпорт з Excel», §10.

## Global Constraints

- Перед кодом прочитати `CLAUDE.md`, `docs/rules/backend.md` (backend-задачі), `docs/rules/renderer.md` (renderer-задачі).
- Копія: довідник — «Джерела надходження»; реквізит картки, поле форми, перегляд картки, колонка експорту, поле імпорту — «Джерело надходження»; колонка списку й плейсхолдер фільтра — «Джерело»; чип і рядок шапки експорту — `Джерело: <назва>`; відсутнє значення — `—`.
- Ідентифікатори: `ReferenceKind` `'INVENTORY_SOURCE'`; поле DTO й запитів `sourceId` / `sourceName`; поле імпорту `'SOURCE'`; вкладка налаштувань `'sources'`.
- Без стартових записів довідника; крок 7 → 8 не вставляє й не змінює даних.
- Джерело не входить до ядра: `balances`, механізми, журнал про нього не знають.
- Нові/змінені канали — лише розширення наявних `z.strictObject`; нових каналів немає.
- Без renderer/DOM/E2E тестів: backend — Vitest, renderer — `pnpm typecheck`, `pnpm lint` і ручна перевірка.
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test`.
- Коміти — від імені користувача: `git -c user.name=bohdan -c user.email=bogdaneskor@gmail.com commit …`; жодних `Co-Authored-By`, `Claude-Session` чи згадок AI.
- Робота — у гілці `feat/inventory-source`, створеній від поточного HEAD.

## Review Focus

1. Деактивоване джерело, вже збережене на картці, не блокує редагування інших полів — тест у задачі 2 (`keeps a deactivated source already stored on the card`).
2. Помилка `REFERENCE_INACTIVE` при трьох довідниках прив'язується до поля лише тоді, коли наново обрано рівно один — `inventory-save-failure.ts`, задача 5 (ручна перевірка: деактивувати книгу й джерело в іншій вкладці, обрати обидва).
3. Стара база й резервна копія зі штампом 7 відкриваються й мігрують до схеми, ідентичної новій — тест у задачі 1.
4. Імпорт з одним значенням джерела на весь файл, якого немає в довіднику, дає одну проблему «невідома назва», а не по проблемі на рядок — тест у задачі 4 (`plans one unknown source for a fixed value`).
5. Фільтр джерела не пропускає картки без джерела й поєднується з категорією через «і» — тест у задачі 3.

---

### Task 1: Довідник і структура бази

**Files:**
- Modify: `src/infrastructure/database/create-schema.ts` (`SCHEMA_STAMP` 7 → 8; DDL у `inventoryAttributeTables`)
- Modify: `src/infrastructure/database/schema-migrations.ts` (крок `from: 7`)
- Modify: `src/shared/references/contract.ts` (`'INVENTORY_SOURCE'` у `referenceKindSchema`)
- Modify: `src/infrastructure/database/references/sqlite-reference-store.ts` (`INVENTORY_SOURCE: 'inventory_sources'`)
- Modify: `src/features/references/lib/reference-copy.ts`, `src/features/settings/model/settings-tab.ts`, `src/features/settings/model/settings-sections.ts`
- Test: `tests/integration/schema-migrations.test.ts`, `tests/integration/catalog-services.test.ts`

**Interfaces:**
- Produces: таблиці `inventory_sources (id, name, is_active, created_at, updated_at)` тієї самої форми, що `inventory_categories`; `inventory_item_sources (inventory_item_id TEXT PRIMARY KEY NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE, source_id TEXT NOT NULL REFERENCES inventory_sources(id))`; індекс `inventory_item_sources_source_idx ON inventory_item_sources(source_id)`; `ReferenceKind` містить `'INVENTORY_SOURCE'`; вкладка `'sources'`.

- [ ] **Step 1: Write the failing tests**

У `schema-migrations.test.ts`:

```ts
it('migrates a stamp-7 database adding empty source tables and keeping every card', () => {
  createSchema5Database(sqlite);
  migrateSchema(sqlite, schemaMigrations.filter((step) => step.from < 7));
  expect(readSchemaStamp(sqlite)).toBe(7);
  sqlite.exec(`INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor,
    is_active, created_at, updated_at) VALUES ('item-1', 'INV-1', 'Шафа', 'шт', 100, 1, 'x', 'x');`);
  migrateSchema(sqlite, schemaMigrations);
  expect(readSchemaStamp(sqlite)).toBe(8);
  expect(sqlite.prepare('SELECT COUNT(*) AS c FROM inventory_sources').get()).toEqual({ c: 0 });
  expect(sqlite.prepare('SELECT COUNT(*) AS c FROM inventory_item_sources').get()).toEqual({ c: 0 });
  expect(sqlite.prepare('SELECT COUNT(*) AS c FROM inventory_items').get()).toEqual({ c: 1 });
});
```

(Колонки вставки підлаштувати під фактичний `inventory_items`.) Наявний `migrates a stamp-5 database to the current baseline schema` уже перевіряє ідентичність схеми після кроку.

У `catalog-services.test.ts` — `creates, renames and deactivates an inventory source` за зразком тесту категорії/книги: `create({ kind: 'INVENTORY_SOURCE', name: 'Гуманітарна допомога' })`, перейменування, деактивація, `list` з `includeInactive`.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm vitest run tests/integration/schema-migrations.test.ts tests/integration/catalog-services.test.ts`
Expected: FAIL (немає кроку з `from: 7`, невідомий kind).

- [ ] **Step 3: Implement**

Крок 7 — той самий DDL, що в `inventoryAttributeTables` (без `IF NOT EXISTS`), нічого не вставляє. `SCHEMA_STAMP = 8`. Копія довідника в `reference-copy.ts`:
`tabLabel` / `sectionTitle` «Джерела надходження», `createLabel` «Додати джерело», `renameLabel` «Перейменувати джерело», `emptyMessage` «Джерел надходження ще немає», `hint` «Джерело надходження показує, звідки майно прийшло в облік: за ним фільтрують список і експорт.». Вкладка `'sources'` стоїть після `'categories'` в обох списках; коментарі «six catalogs» → «seven catalogs».

- [ ] **Step 4: Run to verify they pass** — та сама команда; PASS. Потім гейт.

- [ ] **Step 5: Manual check** — `pnpm start` на копії робочої бази: запуск без діалогу несумісності, поряд з'явилась копія `property-accounting-before-schema-8-*.sqlite`, вкладка «Джерела надходження» додає, перейменовує, деактивує запис.

- [ ] **Step 6: Commit** — `feat(references): add inventory source catalog and schema step 8`

### Task 2: Джерело на картці — запис і читання

**Files:**
- Modify: `src/shared/inventory/contract.ts` (`InventorySummaryDto`; `inventoryCreateRequestSchema`, `inventoryUpdateDetailsRequestSchema`)
- Modify: `src/application/inventory/ports.ts`, `src/application/inventory/inventory-commands.ts`, `src/application/inventory/failures.ts`
- Modify: `src/infrastructure/database/inventory/sqlite-inventory-card-writer.ts`, `src/infrastructure/database/inventory/sqlite-inventory-reader.ts` (обидва SELECT карток)
- Modify: усі місця, що будують `InventoryCreateRequest` або `InventorySummaryDto` (`excel-import-commands.ts` — поки `sourceId: null`; `tests/support/seed-demo-database.ts`, тестові фікстури)
- Test: `tests/integration/inventory-category-and-service-term.test.ts`

**Interfaces:**
- Produces: `InventorySummaryDto.sourceId: string | null`, `.sourceName: string | null` (одразу після `categoryName`); запити create/update — `sourceId: identifierSchema.nullable()`; `CardReferenceKind = 'ACCOUNTING_BOOK' | 'INVENTORY_CATEGORY' | 'INVENTORY_SOURCE'`; `InventoryCardRecord` і `StoredInventoryCard` отримують `sourceId: string | null`; `InventoryFailure` — `RecordNotFound<'INVENTORY_SOURCE'>`.

- [ ] **Step 1: Write the failing tests** — новий `describe('card writes with source')` поряд із `card writes with category`, з тими самими `createWriteServices`/`create`/`update` (фікстура додає `inventory_sources`: `src-1` «Гуманітарна допомога», `src-off` неактивне; `create()`/`update()` за замовчуванням `sourceId: null`):
  - `creates a card with a source` → `{ ok: true, value: { sourceId: 'src-1', sourceName: 'Гуманітарна допомога' } }`
  - `refuses an unknown source` → `CATALOG_RECORD_NOT_FOUND`, `recordType: 'INVENTORY_SOURCE'`, `recordId: 'missing'`, карток 0
  - `refuses a deactivated source newly chosen` → `REFERENCE_INACTIVE`, `referenceType: 'INVENTORY_SOURCE'`
  - `keeps a deactivated source already stored on the card` → перейменування з тим самим `sourceId` проходить
  - `removes the source when the card is saved without one` → `sourceId: null`, `sourceName: null`
  - `reads no source for a card without one` → `sourceId: null` у `search`

- [ ] **Step 2: Run to verify they fail** — `pnpm vitest run tests/integration/inventory-category-and-service-term.test.ts`; FAIL.

- [ ] **Step 3: Implement** — `inventorySource: SelectableReference` з повідомленнями «Джерело надходження не знайдено» / «Джерело надходження деактивовано»; `checkSelectable` перевіряє третій довідник тим самим `checkReference`; коментар над ним згадує всі три. У writer `writeCategory` і новий запис джерела — одна функція з параметром таблиці не потрібна: додати `writeSource` поряд (дві таблиці, два рядки коду), викликати в `insert`/`update`; `findCard` читає `sourceId` підзапитом. Reader — `LEFT JOIN inventory_item_sources … LEFT JOIN inventory_sources` у тих самих двох місцях, що категорія.

- [ ] **Step 4: Run to verify they pass**, далі гейт (typecheck покаже всі фікстури без `sourceId`/`sourceName` — доповнити `null`).

- [ ] **Step 5: Commit** — `feat(inventory): store an optional source on the card`

### Task 3: Фільтр і експорт

**Files:**
- Modify: `src/shared/inventory/contract.ts` (`sourceId: identifierSchema.optional()` у search, export-list і turnover запитах)
- Modify: `src/application/inventory/inventory-filters.ts`, `src/application/inventory/inventory-turnover.ts` (`filtersOf`), `src/application/inventory/inventory-export-heading.ts`, `src/application/inventory/inventory-export.ts`
- Modify: `src/infrastructure/database/inventory/sqlite-inventory-reader.ts` (`buildInventoryFilter`, `cardsMatching`)
- Test: `tests/integration/inventory-category-and-service-term.test.ts`, `tests/integration/inventory-turnover.test.ts`, `tests/unit/inventory-export.test.ts`

**Interfaces:**
- Consumes: `sourceId`/`sourceName` з задачі 2.
- Produces: `InventoryFilters.sourceId?: string` (через `InventorySearchRequest`); фільтр `inventory_items.id IN (SELECT inventory_item_id FROM inventory_item_sources WHERE source_id = ?)`.

- [ ] **Step 1: Write the failing tests**
  - `filters by source and combines it with the category` (інтеграційний): три картки — з джерелом і категорією, лише з джерелом, без нічого; `sourceId: 'src-1'` → дві перші; `sourceId: 'src-1', categoryId: 'cat-1'` → лише перша; `inventoryExportRows` з `sourceId` → ті самі.
  - `filters the statement by source` у `inventory-turnover.test.ts`: картка без джерела не потрапляє у звіт.
  - `adds the source column after the category column` у `inventory-export.test.ts`: заголовок колонки `'Джерело надходження'` з індексом на 1 більшим за `'Категорія'`, рядок позиції — назва, рядок частки — `''`, картка без джерела — `'—'`.
  - `names the source filter in the heading`: рядок шапки `'Джерело: Гуманітарна допомога'`.

- [ ] **Step 2: Run to verify they fail** — `pnpm vitest run tests/integration/inventory-category-and-service-term.test.ts tests/integration/inventory-turnover.test.ts tests/unit/inventory-export.test.ts`; FAIL.

- [ ] **Step 3: Implement** — `sourceId` проходить через нормалізацію й `filtersOf`; шапка бере назву через `references.get('INVENTORY_SOURCE', id)` одразу після рядка категорії; колонка `{ title: 'Джерело надходження', width: 20 }` після «Категорія» у `columns` і в трьох побудовах рядка.

- [ ] **Step 4: Run to verify they pass**, гейт.

- [ ] **Step 5: Commit** — `feat(inventory): filter and export by source`

### Task 4: Імпорт з Excel

**Files:**
- Modify: `src/domain/excel-import/import-fields.ts` (`importFields`, `referenceFields`, `emptyMapping`, `fixedValueFields`, `headingSynonyms`, `suggestMapping`)
- Modify: `src/domain/excel-import/resolve-import.ts`, `src/domain/excel-import/import-problems.ts` (`NewCard.source`)
- Modify: `src/shared/excel-import/contract.ts` (`importFieldTitles`, `mappingShape`)
- Modify: `src/application/excel-import/excel-import-commands.ts`, `src/application/excel-import/excel-import-preview.ts`
- Modify: `src/infrastructure/database/excel-import/sqlite-excel-import.ts`
- Modify: `src/features/excel-import/lib/excel-import-copy.ts`, `src/features/excel-import/api/excel-import-api.ts`
- Test: `tests/unit/excel-import-mapping.test.ts`, `tests/unit/excel-import-contract.test.ts`, `tests/unit/excel-import-resolve.test.ts`, `tests/integration/excel-import-commit.test.ts`

**Interfaces:**
- Consumes: `InventoryCreateRequest.sourceId` (задача 2), `ReferenceKind` `'INVENTORY_SOURCE'` (задача 1).
- Produces: `ImportField`/`ReferenceField` містять `'SOURCE'`; `NewCard.source: PlannedRef | null`; `fixedValueFields = ['LOCATION', 'PERSON', 'SOURCE']`.

- [ ] **Step 1: Write the failing tests**
  - mapping: `recognizes a source column` — заголовки `['Найменування', 'Джерело надходження']` → `SOURCE: { kind: 'COLUMN', column: 1 }`; так само для `'Джерело'` і `'source'`.
  - contract: `accepts one fixed source for the whole file` — `SOURCE: { kind: 'FIXED', value: 'Гуманітарна допомога' }` проходить; `FIXED` для `CATEGORY` і далі відхиляється.
  - resolve: `plans a card with a known source` → `newCards[0].source` = `{ kind: 'EXISTING', id }`; `plans one unknown source for a fixed value` — три рядки з фіксованим невідомим джерелом → рівно одна проблема невідомої назви поля `SOURCE`, після «Створити» — один `NewReference { field: 'SOURCE' }`.
  - commit: `writes the source onto created cards and creates an unknown source` — після `commit` картки мають `sourceName`, у `inventory_sources` з'явився запис.

- [ ] **Step 2: Run to verify they fail** — `pnpm vitest run tests/unit/excel-import-mapping.test.ts tests/unit/excel-import-contract.test.ts tests/unit/excel-import-resolve.test.ts tests/integration/excel-import-commit.test.ts`; FAIL.

- [ ] **Step 3: Implement** — `SOURCE` останнім у переліках; синоніми `['джерело надходження', 'джерело', 'source']`; назва поля `'Джерело надходження'` у `importFieldTitles` і `referenceFieldCopy`; `createCard` читає `referenceOf(row, 'SOURCE')` як категорію; commit передає `sourceId: optionalIdOf(card.source, referenceIds)`; SQLite-таблиця `inventory_sources`, kind `INVENTORY_SOURCE`; підказка `INACTIVE_REFERENCE` — «Місце, особа, книга, категорія чи джерело вимкнені; такий рядок пропускається.»; після імпорту інвалідувати `INVENTORY_SOURCE`. Звірка й наявні картки джерела не змінюють.

- [ ] **Step 4: Run to verify they pass**, гейт.

- [ ] **Step 5: Manual check** — файл без колонки джерела імпортується як раніше; файл з колонкою «Джерело» й невідомою назвою показує її в «Невідомі назви»; варіант «одне значення на весь файл» доступний для джерела.

- [ ] **Step 6: Commit** — `feat(excel-import): import an optional inventory source`

### Task 5: Renderer — форма, картка, список, фільтри

**Files:**
- Modify: `src/features/inventory/model/inventory-form-schema.ts`, `inventory-create-schema.ts`, `inventory-form-request.ts`, `inventory-save-failure.ts`
- Modify: `src/features/inventory/ui/InventoryDetailsFields/InventoryDetailsFields.tsx`, `InventoryCreateForm/InventoryCreateForm.tsx`, `InventoryForm/InventoryForm.tsx`, `InventorySummary/InventorySummary.tsx`, `InventoryTable/InventoryTable.tsx`
- Modify: `src/features/inventory/model/inventory-search-params.ts`, `inventory-turnover-search-params.ts`, `inventory-list-filters.ts`, `inventory-turnover-request.ts`, `useInventorySearch.ts`, `useInventoryAsOfSearch.ts`, `useInventoryTurnoverSearch.ts`
- Modify: `src/features/inventory/ui/InventoryFilterDrawer/InventoryFilterDrawer.tsx`, `InventoryFilterChips/InventoryFilterChips.tsx`

**Interfaces:**
- Consumes: `sourceId`/`sourceName` (задача 2), `sourceId` у запитах (задача 3), `ReferenceSelect kind="INVENTORY_SOURCE"`.
- Produces: `NewlyChosenReferences = { bookId; categoryId; sourceId }`; `inventoryDetailsFailureField` прив'язує `REFERENCE_INACTIVE` до поля, лише коли `true` рівно одне з трьох.

- [ ] **Step 1: Implement form** — поле `sourceId` (`z.string().transform(blankTextToNull)`, за замовчуванням `''`); у `InventoryDetailsFields` рядок категорії стає двома `Col span={12}`: «Категорія» і «Джерело надходження» (`createLabel` «Створити джерело», `emptyMessage` «Джерел надходження ще немає»); `newlyChosen.sourceId` у формах створення й редагування за зразком категорії.
- [ ] **Step 2: Implement card and list** — `InventorySummary`: пункт «Джерело надходження» після «Категорія», `sourceName ?? '—'`. `InventoryTable`: колонка «Джерело» після «Книга», без сортування, `sourceName || '—'`.
- [ ] **Step 3: Implement filters** — `sourceId` в адресі списку й обороту, у `InventoryListFilters`, чернетці панелі, `hasAppliedFilters` трьох hook-ів, запитах; `Select` «Джерело» в панелі після «Категорія» з деактивованими записами, як категорія; чип `Джерело: <назва>`.
- [ ] **Step 4: Gate** — `pnpm typecheck && pnpm lint && pnpm test`; чисто.
- [ ] **Step 5: Manual check** — створити картку з джерелом і без; змінити джерело в картці; відфільтрувати список, «на дату» й оборот за джерелом; чип знімає фільтр; експорт має колонку й рядок шапки; деактивоване джерело на картці не блокує збереження.
- [ ] **Step 6: Commit** — `feat(inventory): source field, column and filter in the renderer`

### Task 6: Документація й довідка

**Files:**
- Modify: `docs/spec.md` — §4.1 (рядок таблиці «джерело надходження | ні | із довідника джерел (§5.6)» після категорії й правило «не належить до ядра» разом із категорією), §5.6 (сім довідників), §8.2 (колонка, фільтр, шапка й колонка експорту, перегляд), §8.2.1 (поле поряд із категорією), §8.5 (пункт «джерела надходження»), §8.8 «Імпорт з Excel» (необов'язкове джерело, одне значення на файл, невідома назва), §10 (штамп 8), §12 — рішення 72 «Джерело надходження: реквізит картки з довідника, як категорія; без стартових записів».
- Modify: `docs/architecture.md` — рішення 150: таблиця зв'язку `inventory_item_sources`, третій `CardReferenceKind`, структурний крок 7 → 8 без даних (облік починається з нової бази), фільтр у спільному `buildInventoryFilter`.
- Modify: `docs/status.md` — рядки §8.2, §8.5, §8.8 і схема 8.
- Modify: `src/features/help/model/chapters/accounting-setup.ts` (довідники: пункт «Джерела надходження: вкладка «Джерела надходження», кнопка «Додати джерело».»), `daily-work.ts` («Книга обліку», «Аркуш», «Категорія» і «Джерело надходження»), `excel.ts` (невідомі назви включають джерело), `getting-started.ts` і `tools.ts` (перелік фільтрів).
- Delete: `docs/superpowers/plans/2026-10-22-template-share-service-fields.md` (виконаний план, повернувся злиттям).

- [ ] **Step 1: Update docs and help** — як вище; spec у теперішньому часі без історії.
- [ ] **Step 2: Gate** — `pnpm typecheck && pnpm lint && pnpm test`.
- [ ] **Step 3: Review checklist** — 16 пунктів `CLAUDE.md` «Before marking a step complete».
- [ ] **Step 4: Commit** — `docs: specify inventory source and record its status`; після злиття гілки цей план видаляється.
