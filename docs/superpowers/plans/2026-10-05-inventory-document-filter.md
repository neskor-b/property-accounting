# Фільтр майна за документом — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Список майна фільтрується за одним документом; у полі фільтра доступні лише документи, пов'язані хоча б з однією карткою; з картки документа дія «Майно за документом» відкриває вже відфільтрований список.

**Architecture:** «Пов'язаний» означає рівно те, що показує вкладка «Документи» картки (`readDocuments` у `SqliteInventoryRepository`): підстава операції будь-якого стану з рядком картки, або ручне прикріплення (`inventory_document_links`). Одне SQL-визначення зв'язку живе в `sqlite-catalog-repositories.ts` і використовується трьома запитами: фільтром майна, фільтром переліку документів і лічильником на картці документа. Новий параметр `documentId` проходить звичним шляхом: route search → `InventoryFilterValues` → IPC-схема → `InventorySearch`/`InventoryFilters` → `buildInventoryFilter`.

**Tech Stack:** Electron, TypeScript, better-sqlite3, Zod, Vitest; React 19, Ant Design 6, TanStack Router/Query, React Hook Form.

**Spec:** `docs/spec.md` §8.2 (фільтри списку, абзац про зв'язок документа з карткою, експорт), §8.4 (дія «Майно за документом»), §12 рішення 54.

## Global Constraints

- Зв'язок документа з карткою: `operations.document_id` з рядком `operation_lines` цієї картки (чернетка або проведена) **або** рядок `inventory_document_links`. Спосіб зв'язку не впливає на результат.
- Фільтр поєднується з рештою фільтрів через «і», не змінює `holderScope`, скидає сторінку на 1 і вибір карток (вибір уже ключується `inventoryListFilterRequestFrom`).
- Підпис документа скрізь (поле, чип, шапка експорту): `${documentTypeName} · ${number ?? 'Без номера'}` + ` · ${documentDate}`, якщо дата є — той самий формат, що вже в `DocumentAttachPanel`.
- Чип: `Документ: <підпис>`; документ, якого вже немає: `Документ: не знайдено` (чип лишається, щоб фільтр можна було зняти — §8.7).
- Шапка експорту: рядок `Документ: <підпис>` після рядка категорії/тримача, до рядка «Стан».
- Усі рядки інтерфейсу українською. IPC-вхід — `z.strictObject`, `identifierSchema`.
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test`.

## Review Focus

1. Документ пов'язаний із карткою лише через **чернетку** операції — картка має потрапити у вибірку, а документ — у перелік поля (вкладка «Документи» його показує).
2. Документ пов'язаний з тією самою карткою **і вручну, і через операцію** (або через дві операції) — картка в списку один раз, `total` не подвоюється.
3. `documentId` в адресі вказує на **видалений** документ — порожня вибірка, але чип видно й його можна зняти.
4. «Вибрати всі M за фільтром» → «Почати експлуатацію» з фільтром документа — запускаються лише картки цього документа.
5. Фільтр документа разом із фільтром місця/особи — колонки показують частку тримача, як і без документа.

---

### Task 1: Бекенд — фільтр майна за документом

**Files:**
- Modify: `src/shared/schemas.ts` (`inventorySearchRequestSchema`, `inventoryExportListRequestSchema`)
- Modify: `src/application/ports/catalog-repositories.ts` (`InventorySearch`, `InventoryFilters`)
- Modify: `src/application/use-cases/inventory/inventory-filters.ts` (`normalizeInventoryFilters`)
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts` (`buildInventoryFilter` та `Pick<…>` у його сигнатурі й у `serviceState`-обгортці біля рядка 338)
- Test: `tests/integration/inventory-document-filter.test.ts` (новий; фікстура за зразком `tests/integration/inventory-document-links.test.ts`)

**Interfaces:**
- Produces: `InventorySearch.documentId?: string`; `InventoryFilters` успадковує його; IPC-поле `documentId: identifierSchema.optional()` в обох схемах (а отже й у `FILTER`-цілі запуску експлуатації).
- Produces: приватна константа в `sqlite-catalog-repositories.ts`
  `inventoryDocumentLinkPairs` — SQL-підзапит `SELECT operation_lines.inventory_item_id, operations.document_id … UNION SELECT inventory_item_id, document_id FROM inventory_document_links`, з колонками `inventory_item_id`, `document_id`. Task 2 використовує її ж.

- [ ] **Step 1: Написати тести, що падають** (`describe('inventory document filter')`), фікстура: картки A, B, C; документи D1, D2, D3.
  - `it('selects cards linked by a posted operation, a draft operation or by hand')` — D1 підстава проведеної операції з рядком A, D1 підстава чернетки з рядком B, D1 прикріплено вручну до C → `search({ query: '', documentId: 'D1', state: 'ALL' })` дає `['A','B','C']`.
  - `it('lists a card once when it is linked twice')` — D2 і вручну, і через операцію до A → `items.map(id)` = `['A']`, `total` = 1.
  - `it('returns nothing for a document without inventory or an unknown id')` — D3 без зв'язків і `'missing'` → `total` 0.
  - `it('combines the document filter with a holder filter')` — `documentId: 'D1', locationId: <місце A>` дає лише A.
  - `it('starts service only for cards of the filtered document')` — `StartInventoryService` з `target: { kind: 'FILTER', filters: { query: '', documentId: 'D1' } }` запускає A, B, C і не чіпає інші картки (за зразком `tests/integration/inventory-service-start.test.ts`).
- [ ] **Step 2:** `pnpm vitest run tests/integration/inventory-document-filter.test.ts` → FAIL (`documentId` ігнорується / помилка типу).
- [ ] **Step 3: Реалізувати.** У `buildInventoryFilter`: `if (query.documentId) clauses.push('inventory_items.id IN (SELECT inventory_item_id FROM (${inventoryDocumentLinkPairs}) WHERE document_id = ?)')` + параметр. `normalizeInventoryFilters` переносить `documentId`. Додати поле в обидві Zod-схеми й в обидва `Pick<…>`.
- [ ] **Step 4:** той самий тест → PASS; `pnpm typecheck && pnpm lint && pnpm test` чисто.
- [ ] **Step 5: Commit** `feat(inventory): filter inventory by linked document`.

### Task 2: Бекенд — документи, пов'язані з майном

**Files:**
- Modify: `src/shared/schemas.ts` (`documentSearchRequestSchema`)
- Modify: `src/application/ports/catalog-repositories.ts` (`DocumentSearch`)
- Modify: `src/shared/contracts.ts` (`DocumentCardDto`)
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts` (`SqliteDocumentRepository.list`, `getCard`)
- Test: `tests/integration/inventory-document-filter.test.ts`

**Interfaces:**
- Consumes: `inventoryDocumentLinkPairs` (Task 1).
- Produces: `DocumentSearch.linkedToInventory?: true`; IPC `linkedToInventory: z.literal(true).optional()`.
- Produces: `DocumentCardDto.linkedInventoryCount: number` — кількість різних карток, пов'язаних із документом.

- [ ] **Step 1: Тести, що падають:**
  - `it('lists only documents linked to some inventory')` — з фікстури Task 1: `documents.list({ query: '', linkedToInventory: true })` повертає D1, D2 і не повертає D3; поєднується з `query` (пошук за номером).
  - `it('counts distinct linked cards on the document card')` — `getCard('D1').linkedInventoryCount` = 3, `getCard('D2')` = 1, `getCard('D3')` = 0.
- [ ] **Step 2:** запуск → FAIL.
- [ ] **Step 3: Реалізувати.** У `list`: `documents.id IN (SELECT document_id FROM (${inventoryDocumentLinkPairs}))`. У `getCard`: `SELECT COUNT(DISTINCT inventory_item_id) … WHERE document_id = ?`. `normalizeSearch` у `manage-documents.ts` уже пропускає поле через `...query` — не змінювати.
- [ ] **Step 4:** PASS; гейт чистий.
- [ ] **Step 5: Commit** `feat(documents): list documents linked to inventory`.

### Task 3: Шапка експорту називає документ

**Files:**
- Modify: `src/application/use-cases/export/export-inventory-list.ts` (конструктор, `buildHeading`)
- Modify: `src/main/composition-root.ts:160` (передати `SqliteDocumentRepository`, вже створений біля рядка 222 — підняти створення вище, без другого екземпляра)
- Test: `tests/unit/export-inventory-list.test.ts`

**Interfaces:**
- Produces: новий параметр конструктора перед `now`: `documents: Pick<DocumentRepository, 'list'>`; документ читається `list({ query: '', ids: [documentId], limit: 1, offset: 0 })`.

- [ ] **Step 1: Тести, що падають** (фейк `FakeDocumentQuery`):
  - `it('names the filtered document in the heading')` — фільтр `documentId: 'D1'`, документ `{ documentTypeName: 'Накладна', number: '12', documentDate: '2026-10-01' }` → у шапці рядок `Документ: Накладна · 12 · 2026-10-01` перед `Стан: …`.
  - `it('names a document without number or date')` → `Документ: Накладна · Без номера`.
  - `it('omits the line for a missing document')` — порожня сторінка → рядка `Документ:` немає (так само мовчать відсутні книга/категорія).
- [ ] **Step 2:** `pnpm vitest run tests/unit/export-inventory-list.test.ts` → FAIL.
- [ ] **Step 3:** Реалізувати; підпис — локальна функція `documentHeadingLabel` у цьому ж файлі.
- [ ] **Step 4:** PASS; гейт.
- [ ] **Step 5: Commit** `feat(export): name the document filter in the inventory export heading`.

### Task 4: Рендерер — поле й чип фільтра

Перед роботою прочитати `docs/rules/renderer.md`.

**Files:**
- Modify: `src/features/documents/api/document-api.ts` — `useDocumentOptionSource` отримує `linkedToInventory?: true` (входить у `optionsQueryKey` і в запит); новий `useDocumentLabel(documentId: string | null): { label: string | undefined; isMissing: boolean }` поверх `documentKeys.summary` / `fetchDocumentSummary`.
- Create: `src/features/documents/lib/format-document-label.ts` — `formatDocumentLabel(document: Pick<DocumentDto, 'documentTypeName' | 'number' | 'documentDate'>): string`; `DocumentAttachPanel` переходить на нього через індекс (прибрати дубль рядка 49).
- Modify: `src/features/documents/index.ts` — експорт `useDocumentLabel`, `formatDocumentLabel` з коментарем, хто імпортує.
- Modify: `src/features/inventory/model/inventory-search-params.ts` — `documentId: z.string().optional().catch(undefined)`.
- Modify: `src/features/inventory/model/inventory-list-filters.ts` — `InventoryFilterValues.documentId: string | null`; `InventoryFilterPatch` + `'documentId'`; `inventoryFiltersFromParams`, `inventorySearchRequestFrom`, `inventoryListFilterRequestFrom`, `inventoryFilterPatch`; `InventoryFilterChipNames.documentName(documentId): string | undefined`; чип з ключем `'documentId'` останнім.
- Modify: `src/features/inventory/model/useInventorySearch.ts` — деструктуризація, `params`, `unsetFilterValues.documentId = null`, `hasAppliedFilters`.
- Modify: `src/features/inventory/ui/InventoryFilterDrawer/InventoryFilterDrawer.tsx` — `SearchSelect` «Документ» останнім полем, `useDocumentOptionSource({ selectedValue: draft.documentId ?? '', toOption: formatDocumentLabel…, linkedToInventory: true })`, `emptyNotice` «Немає документів, пов'язаних з майном», `popupAction={null}`.
- Modify: `src/features/inventory/ui/InventoryFilterChips/InventoryFilterChips.tsx` — `documentName` з `useDocumentLabel(filters.documentId)`; `isMissing` → `'не знайдено'`.

**Interfaces:**
- Consumes: IPC-поля Task 1 і Task 2.

- [ ] **Step 1:** Реалізувати; `pnpm typecheck && pnpm lint` чисто (рендерер без автотестів — CLAUDE.md).
- [ ] **Step 2: Ручна перевірка `pnpm start`:** поле показує лише пов'язані документи, пошук за номером і номером запису працює; застосування дає чип і правильну вибірку; зняття чипа повертає повний список; Review Focus 3 — вручну вписати в адресу неіснуючий `documentId`: чип «Документ: не знайдено», зняття працює; Review Focus 5; експорт із фільтром.
- [ ] **Step 3: Commit** `feat(inventory): document filter in the inventory list`.

### Task 5: «Майно за документом» на картці документа і документація

**Files:**
- Modify: `src/features/documents/pages/DocumentCardPage/DocumentCardPage.tsx` — кнопка-посилання `<Link to="/inventory" search={{ query: '', documentId, state: 'ALL' }}>` біля `DocumentSummary`; при `linkedInventoryCount === 0` неактивна з підказкою «Документ не пов'язаний з жодним майном». Текст кнопки: `Майно за документом (N)`.
- Modify: `docs/status.md` — рядок §8.2/§8.4 про фільтр і дію, з посиланням на рішення 54.
- Modify: `docs/architecture.md` — лише якщо додається нове рішення поза спекою (очікувано — ні).

`state: 'ALL'` — бо архівна картка теж має документи на своїй вкладці; без цього кількість N на кнопці і вибірка могли б розійтися.

- [ ] **Step 1:** Реалізувати; `pnpm typecheck && pnpm lint && pnpm test`.
- [ ] **Step 2: Ручна перевірка:** документ із майном → кнопка веде на список з чипом документа й N картками (Review Focus 1, 2 — документ через чернетку і подвійний зв'язок); документ без майна → кнопка неактивна; стрілка історії «назад» повертає на картку документа.
- [ ] **Step 3:** Ручний прохід Review Focus 4 (масовий запуск за фільтром документа).
- [ ] **Step 4: Commit** `feat(documents): open inventory filtered by the document` + оновлені docs. Після злиття цей план видаляється.
