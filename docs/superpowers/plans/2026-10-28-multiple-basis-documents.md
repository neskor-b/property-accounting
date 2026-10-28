# Кілька документів-підстав в операції — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Тип операції задає перелік типів документів-підстав з позначкою «обовʼязковий / за бажанням» для кожного; операція має до одного документа кожного типу з переліку; проведення перевіряє обовʼязкові підстави й автоматично повʼязує підстави між собою; налаштування типу операції зібране в картку типу.

**Architecture:** Дві нові кроки міграції: 10→11 переносить обовʼязковість у `operation_type_document_types.is_required` і прибирає `operation_types.basis_document_required`; 11→12 створює `operation_basis_documents`, переносить у неї `operations.document_id` і прибирає колонку. Правило підстав — чиста функція `domain/operations/basis-documents.ts`, яку викликає `OperationCommands.prepare`; зв'язки підстав пише новий порт `BasisDocumentLinks` у транзакції проведення. Усі читачі отримують підстави одним модулем `selectBasisDocuments` в одному порядку (`basisDocumentOrderBy`). Рендерер: спільний редактор правил у `operation-types`, нова картка `/operation-types/$operationTypeId`, спільні поля `BasisDocumentFields` і підсумок `BasisDocumentsSummary` у `documents`.

**Tech Stack:** Electron, TypeScript, React 19, Ant Design 6, TanStack Router/Query, React Hook Form, Zod, better-sqlite3, Vitest (лише бекенд).

**Spec:** `docs/superpowers/specs/2026-10-28-multiple-basis-documents-design.md`. Перед кожною задачею виконавець читає `CLAUDE.md` і правила зони: `docs/rules/backend.md` + `.claude/skills/backend-feature/SKILL.md` або `docs/rules/renderer.md` + `.claude/skills/renderer-ui/SKILL.md`.

## Global Constraints

- Одна операція — не більше одного документа кожного типу; кілька документів одного типу не буває. Варіанту «хоча б один із» немає.
- Перевірки підстав (обовʼязкові, допустимість, «може бути підставою») — лише під час проведення (рішення 22); чернетка перевіряє тільки форму даних: документи існують, не більше одного на тип.
- Автоматичні зв'язки: кожна пара підстав проведеної операції, без дублів у будь-якому напрямку, у транзакції проведення; при збереженні чернетки — ні; автоматично не знімаються ніколи (ні при видаленні операції, ні при зміні підстав).
- Порядок підстав усюди: типи з переліку — спершу обовʼязкові, далі за бажанням, усередині — за назвою типу; підстави, тип яких уже не в переліку, — у кінці за назвою типу. «Перша підстава + N» — перша за цим порядком.
- Перехід даних: прапорець «обовʼязковий» і рівно один допустимий тип → цей тип обовʼязковий; інакше всі — за бажанням. Кожне непорожнє `operations.document_id` стає рядком `operation_basis_documents`.
- Додати до переліку можна лише активний тип, що може бути підставою; тип, що вже є в переліку й став неактивним, лишається дозволеним при збереженні переліку. Обовʼязковий неактивний тип лишається обовʼязковим; у полі пропонуються наявні документи, «Створити документ» недоступне.
- Проведену операцію в інтерфейсі не редагують; бекендний `update` проведеної операції перевіряє підстави за поточними налаштуваннями.
- Канал `operations.setBasisDocument` прибирається (виклику з рендерера немає).
- Жодних нових залежностей. Схема — два нові кроки міграції + та сама зміна базового DDL; застосований крок не редагується.
- Тексти для користувача — українською, поруч із фічею-власницею; коментарі — англійською; кожен новий експортований модуль має інтерфейсний коментар. Апостроф у нових текстах — `ʼ`, як у наявних «обовʼязковий».
- Жодних селекторів на `.ant-*`; кольори — лише токени теми; компонент — не більше семи пропсів.
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test` — усі три чисті.
- Коміти — від імені користувача (`git -c user.name="bohdan" -c user.email="bogdaneskor@gmail.com" commit …`, якщо ідентичність не налаштована), без `Co-Authored-By`, `Claude-Session` чи будь-якої згадки AI (`CLAUDE.md`, «Commit authorship»).
- Робота — у гілці `feat/multiple-basis-documents` від `main`. Git на комп'ютері користувача потребує дозволу на видалення в теці проєкту; виконавець просить його один раз перед першим комітом, якщо його ще не надано.

## Review Focus

1. **Документ, повʼязаний із іншою підставою вручну раніше (у будь-якому напрямку), стає підставою тієї самої операції** — проведення не падає на первинному ключі `document_links` і не створює другого рядка. Тест `does not duplicate a link that exists in either direction` у Task 4.
2. **Чернетка з підставою, тип якої потім прибрали з переліку, проводиться** — відмова `BASIS_DOCUMENT_TYPE_NOT_ALLOWED` з `documentTypeId` цієї підстави, нічого не записано, поле історичної підстави підсвічене. Тест `refuses posting a draft whose basis type left the list` у Task 4; ручна перевірка в Task 6.
3. **Документ видалено між вибором і проведенням** — `REFERENCE_NOT_FOUND`, ні операції, ні зв'язків. Тест `writes nothing when a basis document disappeared` у Task 4.
4. **Зміна типу операції у формі після вибору документів** — документ типу, що є і в новому переліку, лишається; решта зникає з форми й із запиту. Ручна перевірка в Task 6 (рендерер без автотестів).
5. **Відновлення старої резервної копії** (stamp 10) з операціями з підставою і типами з прапорцем — після міграції підстави й обовʼязковість на місці, схема дорівнює базовій. Тести в Task 3 і Task 4.

---

### Task 1: Документи — специфікація, архітектура, гілка

**Files:**
- Modify: `docs/spec.md` — §5.1 (таблиця полів: «допустимі типи документа-підстави» → «документи-підстави: тип документа + обовʼязковий/за бажанням», рядок «чи документ-підстава обовʼязковий» прибрати; правила; приклад — колонка обовʼязковості), §6.2 (операція містить «документи-підстави — до одного кожного типу з переліку типу операції»; речення «конкретна операція посилається на той документ, що спричиняє зміну залишків» замінити правилами п. 3–4 і 7 дизайну; перевірки при проведенні; автоматичні зв'язки), §6.x видалення документа (без змін за суттю, «підставою хоча б однієї операції»), §8.2.1 п. 2 (блок полів підстав), §8.3 (журнал, картка операції — блок «Документи-підстави», майстер п. 2), §8.4 (зв'язки документа — автоматичні), картка типу операції (новий підрозділ поруч із карткою типу документа), імпорт з Excel (блоки підстав), перелік відмов §9 («не додано обовʼязковий документ-підставу» з назвою типу; «в операції може бути лише один документ кожного типу»), таблиця рішень — нове рішення наступним номером.
- Modify: `docs/architecture.md` — новий підрозділ «Кілька документів-підстав»: таблиця `operation_basis_documents` без колонки типу (правило «один на тип» — у `domain`), порядок `basisDocumentOrderBy` і його двійник `compareBasisRules` у редакторі, порт `BasisDocumentLinks`, два кроки міграції; оновити абзаци, що згадують `setBasisDocument`, один канал на прапорець обовʼязковості (рядок 575) і `BasisDocumentSelect` з посиланням на вкладку (рядки 599, 707).
- Add: `docs/superpowers/plans/2026-10-28-multiple-basis-documents.md` (цей план).

- [ ] **Step 1: Гілка** `git switch -c feat/multiple-basis-documents` від `main`.
- [ ] **Step 2: Специфікація** — правки вище; специфікація лишається в теперішньому часі без історії й дат.
- [ ] **Step 3: Архітектура** — підрозділ вище.
- [ ] **Step 4: Перевірка залишків старої моделі в документах:** `grep -n "чи документ-підстава обов'язковий\|посилається на той документ" docs/spec.md` — нуль рядків.
- [ ] **Step 5: Гейт і коміт** `docs: several basis documents per operation`.

---

### Task 2: Правило підстав у домені

**Files:**
- Create: `src/domain/operations/basis-documents.ts`
- Test: `tests/unit/basis-documents.test.ts`

**Interfaces:**
- Produces:
  ```ts
  /** One entry of an operation type's basis list. */
  export type BasisRequirement = { readonly documentTypeId: string; readonly required: boolean };
  /** A document chosen as a basis, with what the rule needs to know about its type. */
  export type ChosenBasisDocument = {
    readonly documentId: string;
    readonly documentTypeId: string;
    readonly documentTypeCanBeBasis: boolean;
  };
  export type BasisDocumentsError =
    | { readonly code: 'BASIS_DOCUMENT_TYPE_DUPLICATE'; readonly message: string; readonly documentTypeId: string }
    | { readonly code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT'; readonly message: string; readonly documentTypeId: string }
    | { readonly code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED'; readonly message: string; readonly documentTypeId: string }
    | { readonly code: 'BASIS_DOCUMENT_REQUIRED'; readonly message: string; readonly documentTypeIds: readonly string[] };
  /** Any save, draft included: at most one document of each type. */
  export function checkBasisDocumentShape(documents: readonly ChosenBasisDocument[]): Result<void, Extract<BasisDocumentsError, { code: 'BASIS_DOCUMENT_TYPE_DUPLICATE' }>>;
  /** Posting: shape, then each document in input order (can be a basis, then allowed), then every missing required type at once. */
  export function checkBasisDocumentsForPosting(input: {
    readonly requirements: readonly BasisRequirement[];
    readonly documents: readonly ChosenBasisDocument[];
  }): Result<void, BasisDocumentsError>;
  ```
  Повідомлення: дублікат — `'В операції може бути лише один документ кожного типу'`; не може бути підставою — `'Для цього типу документа вимкнено можливість бути підставою операції'` (як зараз); поза переліком — `'Цей тип документа не є допустимою підставою для цього типу операції'` (як зараз); обовʼязкові — `'Не додано обовʼязковий документ-підставу'`, `documentTypeIds` — у порядку `requirements`.

- [ ] **Step 1: Тести** у `tests/unit/basis-documents.test.ts`:
  - `'accepts no documents when nothing is required'`;
  - `'refuses two documents of one type, also for a draft'` — `checkBasisDocumentShape` → `BASIS_DOCUMENT_TYPE_DUPLICATE` з цим `documentTypeId`;
  - `'lists every missing required type in requirement order'` — вимоги A (обовʼязк.), B (за бажанням), C (обовʼязк.), документ лише B → `documentTypeIds: ['A', 'C']`;
  - `'refuses a document whose type cannot be a basis before checking the list'`;
  - `'refuses a document of a type outside the list'` → `BASIS_DOCUMENT_TYPE_NOT_ALLOWED` з `documentTypeId`;
  - `'accepts required and optional documents together'`.
- [ ] **Step 2: Запустити** `pnpm vitest run tests/unit/basis-documents.test.ts` — FAIL (модуля немає).
- [ ] **Step 3: Реалізувати** обидві функції в `src/domain/operations/basis-documents.ts` (імпортує лише `../result`).
- [ ] **Step 4: Запустити** — PASS.
- [ ] **Step 5: Гейт і коміт** `feat(operations): basis documents rule`.

---

### Task 3: Обовʼязковість у переліку типу операції (міграція 10→11, бекенд типів операцій)

**Files:**
- Modify: `src/infrastructure/database/schema-migrations.ts` (крок `from: 10`), `src/infrastructure/database/create-schema.ts` (`SCHEMA_STAMP = 11`, DDL `operation_types`, `operation_type_document_types`)
- Create: `src/infrastructure/database/operation-types/basis-document-order.ts`
- Modify: `src/shared/operation-types/contract.ts`, `src/application/operation-types/{operation-type-commands,ports,failures}.ts`, `src/infrastructure/database/operation-types/{select-operation-types,sqlite-operation-type-writer}.ts`, `src/main/modules/operation-types.ts`, `src/shared/ipc/result.ts` (`DOCUMENT_TYPE_INACTIVE`), `src/application/operations/operation-commands.ts` (лише перехідне читання вимог, див. Step 5)
- Modify tests: `tests/integration/operation-types.test.ts`, `tests/integration/schema-migrations.test.ts`, `tests/support/seed-demo-database.ts`, `tests/support/operation-type-commands.ts`, `tests/integration/ipc-handlers.test.ts` і кожен тест, що створює тип операції з `basisDocumentRequired` або викликає `setAllowedDocumentTypes`.

**Interfaces:**
- Produces (у `shared/operation-types/contract.ts`):
  ```ts
  /** One entry of a type's basis list, in basis order (spec «Порядок підстав»). */
  export type OperationTypeBasisDocumentDto = {
    readonly documentTypeId: string;
    readonly documentTypeName: string;
    readonly documentTypeIsActive: boolean;
    readonly required: boolean;
  };
  export type OperationTypeDto = {
    readonly id: string; readonly name: string; readonly primitive: MovementPrimitive;
    readonly basisDocuments: readonly OperationTypeBasisDocumentDto[];
    readonly isActive: boolean; readonly updatedAt: string;
  };
  // basisDocumentRulesSchema: z.array(z.strictObject({ documentTypeId: identifierSchema, required: z.boolean() })).max(50)
  //   .refine(no repeated documentTypeId, 'Тип документа повторюється')
  export type BasisDocumentRule = { readonly documentTypeId: string; readonly required: boolean };
  // create request: { name, primitive, basisDocuments: basisDocumentRulesSchema }
  export type OperationTypeBasisDocumentsRequest = { readonly operationTypeId: string; readonly basisDocuments: readonly BasisDocumentRule[] };
  // channel: setBasisDocuments — name 'accounting:operation-types:set-basis-documents', returns OperationTypeDto
  ```
  Канали `setBasisDocumentRequired` і `setAllowedDocumentTypes` та тип `OperationTypeAllowedDocumentTypesRequest` прибираються.
- Produces (application): `OperationTypeCommands.create(request)` і `OperationTypeCommands.setBasisDocuments(request: OperationTypeBasisDocumentsRequest): Promise<Result<OperationTypeDto, OperationTypeFailure>>`; обидва перевіряють кожне правило до першого запису: тип існує (`DOCUMENT_TYPE_NOT_FOUND`), може бути підставою (`DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT`), активний або вже є в поточному переліку (`DOCUMENT_TYPE_INACTIVE`, повідомлення `'Тип документа деактивовано'`, з `documentTypeId`). `OperationTypeFailure` отримує цей варіант.
- Produces (port `OperationTypeWriter`): `listDocumentTypeStates` повертає `{ id, causesMovement, isActive }`; `insert(transaction, { id, name, primitive })`; `replaceBasisDocuments(transaction, { id, basisDocuments: readonly BasisDocumentRule[] })`. Методи `setBasisDocumentRequired` і `replaceAllowedDocumentTypes` прибираються.
- Produces (`basis-document-order.ts`):
  ```ts
  /** ORDER BY terms of the basis order. The query aliases the list row `requirement` (LEFT JOIN for an
   * operation's documents, so a type outside the list has NULLs) and the type `document_types`. */
  export const basisDocumentOrderBy: string; // 'requirement.document_type_id IS NULL, requirement.is_required DESC, document_types.name, document_types.id'
  ```

- [ ] **Step 1: Тест міграції** у `tests/integration/schema-migrations.test.ts`: `'moves the basis requirement onto the list of a stamp-10 database'` — база stamp 5 (`createSchema5Database`), `migrateSchema(sqlite, schemaMigrations.filter((step) => step.from < 10))`, вставити: тип А з `basis_document_required = 1` і одним допустимим типом, тип Б з прапорцем і двома, тип В без прапорця з одним; далі `migrateSchema(sqlite, schemaMigrations)` → `is_required` = 1 лише для рядка А; колонки `operation_types.basis_document_required` немає (`pragma_table_info`). Наявний тест рівності ланцюга й базового DDL лишається і має пройти.
- [ ] **Step 2: Тести типів** у `tests/integration/operation-types.test.ts`:
  - `'creates a type with its basis documents in basis order'` — правила [Б за бажанням, А обовʼязк., В за бажанням] з назвами «Акт», «Накладна», «Відомість» → `basisDocuments` = обовʼязкові першими, далі за назвою; з `documentTypeName` і `documentTypeIsActive`;
  - `'replaces the whole list with setBasisDocuments'`;
  - `'refuses an inactive document type that is not on the list yet'` → `DOCUMENT_TYPE_INACTIVE`, перелік не змінився;
  - `'keeps an inactive document type that is already on the list'`;
  - `'refuses a document type that cannot be a basis'` і `'refuses an unknown document type'` — база не змінена;
  - IPC (`tests/integration/ipc-handlers.test.ts`): повторений `documentTypeId` у запиті → `INVALID_REQUEST`.
- [ ] **Step 3: Запустити** обидва файли — FAIL.
- [ ] **Step 4: Міграція й базовий DDL.** Крок `from: 10`:
  ```sql
  ALTER TABLE operation_type_document_types ADD COLUMN is_required INTEGER NOT NULL DEFAULT 0
    CONSTRAINT operation_type_document_type_required_boolean CHECK (is_required IN (0, 1));
  UPDATE operation_type_document_types SET is_required = 1
  WHERE operation_type_id IN (
    SELECT operation_types.id FROM operation_types
    WHERE operation_types.basis_document_required = 1
      AND (SELECT COUNT(*) FROM operation_type_document_types AS allowed
           WHERE allowed.operation_type_id = operation_types.id) = 1);
  ALTER TABLE operation_types DROP COLUMN basis_document_required;
  ```
  Базовий DDL мусить збігтися з текстом, який SQLite лишає в `sqlite_master` після `ADD`/`DROP COLUMN` (тест порівнює нормалізований текст): виконавець бере точний текст із мігрованої бази, а не пише його з голови.
- [ ] **Step 5: Бекенд типів** — контракт, команди, порт, writer, select (рядки переліку з `JOIN document_types` і `ORDER BY ${basisDocumentOrderBy}` з аліасом `requirement`), main-модуль (два старі `handle` замінює один для `setBasisDocuments`), `DOCUMENT_TYPE_INACTIVE` у `PublicErrorCode`. `OperationCommands.prepare` до Task 4 читає вимоги так: `required` — є хоч одне обовʼязкове правило, допустимі — `basisDocuments.map((rule) => rule.documentTypeId)`; Task 4 замінює це правилом домену.
- [ ] **Step 6: Оновити тести-споживачі** (`seed-demo-database.ts` — `basisDocuments: []`; допоміжні функції створення типу; тести, що вмикали обовʼязковість, — тепер правило з `required: true`).
- [ ] **Step 7: Запустити** `pnpm test` — PASS.
- [ ] **Step 8: Гейт і коміт** `feat(operation-types): required flag per basis document type`.

---

### Task 4: Підстави операції (міграція 11→12, запис, зв'язки, усі бекендні читання)

Одна задача, бо після зникнення `operations.document_id` кожен запис і кожне читання мусять перейти на нову таблицю в тому самому коміті.

**Files:**
- Modify: `schema-migrations.ts` (крок `from: 11`), `create-schema.ts` (`SCHEMA_STAMP = 12`, `operations` без `document_id`, нова таблиця)
- Modify: `src/domain/operations/operations.ts`, `src/application/operations/{ports,failures,operation-commands,operation-references}.ts`, `src/shared/operations/contract.ts`, `src/shared/ipc/result.ts`, `src/main/ipc/secure-handler.ts`, `src/main/modules/operations.ts`, `src/main/composition-root.ts` (якщо там збирається `OperationCommands`)
- Create: `src/infrastructure/database/operations/sqlite-basis-document-links.ts`, `src/infrastructure/database/operations/select-basis-documents.ts`
- Modify (запис): `src/infrastructure/database/operations/sqlite-operation-journal.ts`
- Modify (читання): `sqlite-operation-reader.ts`, `home/sqlite-home-reader.ts`, `inventory/sqlite-inventory-reader.ts`, `inventory/inventory-document-link-pairs.ts`, `documents/select-documents.ts`, `documents/sqlite-document-writer.ts` (`countReferencingOperations`), `documents/document-attention-predicate.ts`, `document-types/sqlite-document-type-writer.ts` (`hasPostedBasisOperations`), `document-templates/sqlite-template-autofill-reader.ts`, `document-templates/sqlite-template-autofill-writer.ts`; `src/application/document-templates/{ports,generate-document}.ts`; `src/shared/{home,inventory}/contract.ts`
- Modify (імпорт): `src/shared/excel-import/contract.ts`, `src/application/excel-import/excel-import-commands.ts`
- Tests: `tests/unit/operation-references.test.ts`, `tests/integration/{operation-service,operation-commands,operation-queries,ipc-handlers,template-autofill-queries,document-templates-flow,inventory-document-filter,inventory-document-links,document-delete,home-queries,home-document-drilldown,excel-import-commit,schema-migrations}.test.ts` і решта файлів із `documentId` у чернетці (заміна механічна: `documentId: null` → `basisDocumentIds: []`, `documentId: x` → `basisDocumentIds: [x]`).

**Interfaces:**
- Consumes: Task 2 (`checkBasisDocumentShape`, `checkBasisDocumentsForPosting`), Task 3 (`OperationTypeDto.basisDocuments`, `basisDocumentOrderBy`).
- Produces (domain/application):
  - `OperationDraft.basisDocumentIds: readonly string[]` замість `documentId`; те саме в `OperationRecord`, `PostedOperationDto`. Порядок у записі — як прийшов у запиті.
  - `OperationFailure` отримує `BasisDocumentsError` замість старих `BASIS_DOCUMENT_REQUIRED` (тепер з `documentTypeIds`), `BASIS_DOCUMENT_TYPE_NOT_ALLOWED`, `DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT`, плюс `BASIS_DOCUMENT_TYPE_DUPLICATE`.
  - Port:
    ```ts
    /** Links every pair of an operation's basis documents not yet linked in either direction. */
    export interface BasisDocumentLinks<Transaction> {
      linkAll(transaction: Transaction, input: { readonly documentIds: readonly string[]; readonly at: string }): void;
    }
    ```
    Пара (i < j) пишеться як `source = documentIds[i]`, `target = documentIds[j]`.
- Produces (shared, `shared/operations/contract.ts`):
  ```ts
  /** One basis document of an operation, as every screen shows it; lists come in basis order. */
  export type OperationBasisDocumentDto = {
    readonly documentId: string; readonly documentTypeId: string; readonly documentTypeName: string;
    readonly number: string | null; readonly documentDate: string | null; readonly statusName: string;
  };
  // operationPostRequestSchema: documentId → basisDocumentIds: z.array(identifierSchema).max(20).refine(unique, 'Документ повторюється')
  ```
  `OperationJournalRowDto`, `OperationCardDto`, `InventoryOperationDto`, `HomeRecentOperationDto`, `HomeOperationReminderDto`: поля `documentId`, `documentNumber`, `documentTypeName` (і `documentTypeId` у картці) замінює `basisDocuments: readonly OperationBasisDocumentDto[]`. Канал `setBasisDocument`, `operationBasisDocumentRequestSchema` і `OperationCommands.setBasisDocument` прибираються.
- Produces (infra):
  ```ts
  /** Basis documents of the given operations in basis order; an operation without any is absent. */
  export function selectBasisDocuments(sqlite: BetterSqlite3.Database, operationIds: readonly string[]): ReadonlyMap<string, readonly OperationBasisDocumentDto[]>;
  ```
  Один запит: `operation_basis_documents` → `documents` → `document_types` → `statuses`, `LEFT JOIN operation_type_document_types AS requirement ON requirement.operation_type_id = operations.operation_type_id AND requirement.document_type_id = documents.document_type_id`, `ORDER BY operation_basis_documents.operation_id, ${basisDocumentOrderBy}`; ідентифікатори — через `json_each(?)`, як у `sqlite-operation-reader.ts`.
- Produces (шаблони): `TemplateAutofillWriter.findOperation` повертає `{ operationTypeId: string; basisDocumentIds: readonly string[] } | null`; `GenerateDocument` перевіряє `sourceOperation.basisDocumentIds.includes(input.documentId)`.
- Produces (імпорт): параметри `basisDocumentIds: z.array(identifierSchema).max(20)`, `writeOffBasisDocumentIds: z.array(identifierSchema).max(20)` замість `basisDocumentId`/`writeOffBasisDocumentId`.
- Produces (IPC): `PublicError` передає `documentTypeIds` для `BASIS_DOCUMENT_REQUIRED` і `documentTypeId` для `BASIS_DOCUMENT_TYPE_NOT_ALLOWED`, `DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT`, `BASIS_DOCUMENT_TYPE_DUPLICATE` (так само, як `links` для `CATALOG_RECORD_IN_USE`); `BASIS_DOCUMENT_TYPE_DUPLICATE` додається в `PublicErrorCode`.

- [ ] **Step 1: Тест міграції** `'moves operation basis documents into their own table'` — база доведена до stamp 11, дві операції (з документом і без), повна міграція → один рядок `operation_basis_documents`, колонки `operations.document_id` немає, лічильники рядків `operations`/`operation_lines` не змінилися, схема дорівнює базовій.
- [ ] **Step 2: Тести команд** (`tests/integration/operation-service.test.ts` або новий `tests/integration/operation-basis-documents.test.ts`):
  - `'posts with a required and an optional basis and returns both'`;
  - `'refuses posting without a required basis and names every missing type'` — `documentTypeIds` у порядку переліку, нічого не записано;
  - `'saves a draft without the required basis'`;
  - `'refuses two documents of one type, also for a draft'`;
  - `'refuses posting a draft whose basis type left the list'` → `BASIS_DOCUMENT_TYPE_NOT_ALLOWED` з `documentTypeId`;
  - `'writes nothing when a basis document disappeared'` → `REFERENCE_NOT_FOUND`, немає ні операції, ні рядків `document_links`;
  - `'links every pair of basis documents on posting'` — три підстави → три зв'язки;
  - `'does not link basis documents of a draft'`, а `update` цієї чернетки в `POSTED` — зв'язує;
  - `'does not duplicate a link that exists in either direction'` — ручний зв'язок B→A до проведення операції з [A, B] → рівно один рядок, проведення успішне;
  - `'keeps links after the posted operation is deleted'`;
  - `'keeps a deactivated required type required'` — тип документа деактивовано після налаштування → без документа відмова, з наявним документом цього типу — проведено.
- [ ] **Step 3: Тести читань:** картка операції й рядок журналу повертають підстави в порядку правила (обовʼязкова перша, історична остання); `getCard` другої підстави на картці документа показує операцію; вкладка «Документи» картки майна містить обидві підстави, фільтр майна за другою підставою знаходить картку; видалення другої підстави → `DOCUMENT_HAS_OPERATIONS`; нагадування «підписані без проведеної операції» зникає для обох після проведення; `documentSources` автозаповнення для другої підстави містить операцію, а генерація з нею як джерелом приймається; `hasPostedBasisOperations` типу другої підстави — `true`; імпорт з Excel з двома підставами надходження проводить операції з обома й зв'язує їх.
- [ ] **Step 4: Запустити** нові тести — FAIL.
- [ ] **Step 5: Міграція й DDL.** Крок `from: 11`:
  ```sql
  CREATE TABLE operation_basis_documents (
    operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
    document_id TEXT NOT NULL REFERENCES documents(id),
    PRIMARY KEY (operation_id, document_id)
  );
  CREATE INDEX operation_basis_documents_document_idx ON operation_basis_documents(document_id);
  INSERT INTO operation_basis_documents (operation_id, document_id)
    SELECT id, document_id FROM operations WHERE document_id IS NOT NULL;
  ALTER TABLE operations DROP COLUMN document_id;
  ```
  Базовий DDL — знову з тексту мігрованої бази.
- [ ] **Step 6: Запис.** `SqliteOperationJournal.insert`/`replace` пишуть рядки `operation_basis_documents` (replace — видалити й вставити), `find` і `readPostedChronologically` їх читають. `checkOperationReferences` перевіряє кожну підставу на `MISSING` (у відсортованому порядку ідентифікаторів, після тримачів). `OperationCommands.prepare` для кожної підстави бере тип через `documentTypes.findByDocument`, викликає `checkBasisDocumentShape` для будь-якого стану, а для `POSTED` — `checkBasisDocumentsForPosting` з `operationType.value.basisDocuments`. `postInTransaction` і `updateInTransaction` для `POSTED` викликають `basisLinks.linkAll(transaction, { documentIds: draft.basisDocumentIds, at: <часова мітка операції> })` після запису журналу. `SqliteBasisDocumentLinks` пише `INSERT … SELECT … WHERE NOT EXISTS` для обох напрямків.
- [ ] **Step 7: Читання** — кожен файл зі списку вище переходить з `operations.document_id` на `operation_basis_documents`; списки операцій заповнюють `basisDocuments` через `selectBasisDocuments` (один додатковий запит на сторінку, не на рядок).
- [ ] **Step 8: Оновити тести-споживачі** механічною заміною поля й нових форм DTO.
- [ ] **Step 9: Перевірка**, що старої моделі не лишилось: `grep -rn "document_id" src/infrastructure src/application | grep -i "operations\."` — нуль; `grep -rn "setBasisDocument\b\|basisDocumentRequired\|allowedDocumentTypeIds" src tests` — нуль.
- [ ] **Step 10: Гейт і коміт** `feat(operations): several basis documents per operation`.

---

### Task 5: Рендерер — налаштування типу операції

**Files:**
- Create: `src/features/operation-types/lib/basis-document-order.ts`, `ui/BasisDocumentRulesEditor/{BasisDocumentRulesEditor.tsx,BasisDocumentRulesEditor.module.css,index.ts}`, `ui/BasisDocumentsCell/{BasisDocumentsCell.tsx,index.ts}`, `ui/OperationTypeNameForm/…`, `ui/OperationTypeMechanism/…`, `ui/OperationTypeBasisDocumentsForm/…`, `ui/OperationTypeUsage/…`, `pages/OperationTypeCardPage/{OperationTypeCardPage.tsx,index.ts}`, `routes.tsx`, `model/operation-type-create-schema.ts`
- Create: `src/features/document-types/ui/DocumentTypeQuickCreate/{DocumentTypeQuickCreate.tsx,index.ts}`
- Modify: `src/features/operation-types/{index.ts,api/operation-type-api.ts}`, `ui/OperationTypeCreateModal/OperationTypeCreateModal.tsx`, `ui/OperationTypeSection/{OperationTypeSection.tsx,operation-type-columns.tsx,OperationTypeActions.tsx}`, `ui/OperationTypeQuickCreate/OperationTypeQuickCreate.tsx`; `src/features/document-types/index.ts`; `src/features/references/index.ts` (експорт `useReferenceUsage`); `src/renderer/app/router.tsx`
- Delete: `ui/OperationTypeSection/BasisRequiredSwitch.tsx`, `ui/OperationTypeSection/AllowedDocumentTypesCell.tsx`, `ui/AllowedDocumentTypesModal/`

**Interfaces:**
- Consumes: Task 3 (`OperationTypeDto`, `BasisDocumentRule`, `OperationTypeBasisDocumentsRequest`, канал `setBasisDocuments`).
- Produces:
  - `compareBasisRules(left, right, documentTypeName: (id: string) => string): number` — обовʼязкові першими, далі за назвою, далі за id; двійник `basisDocumentOrderBy` (коментар указує на `docs/architecture.md`).
  - `BasisDocumentRulesEditor({ value, onChange, disabled? }: { value: readonly BasisDocumentRule[]; onChange: (next: readonly BasisDocumentRule[]) => void; disabled?: boolean })` — контрольований; назви й стани типів читає з `useDocumentTypes(true)`.
  - `useSetBasisDocuments()` замість `useSetBasisDocumentRequired` і `useSetAllowedDocumentTypes`; інвалідує списки типів операцій і головну.
  - `createOperationTypeRoutes(parentRoute)` — шлях `/operation-types/$operationTypeId`, `staticData: { screenLabel: 'Тип операції', sectionKey: 'settings' }`.
  - `DocumentTypeQuickCreate({ onCreated }: { onCreated: (type: DocumentTypeDto) => void })` — кнопка «Створити тип документа» з наявним `DocumentTypeCreateModal` і мутацією фічі.

Копія (точно): секція «Документи-підстави», опис «Поля, які зʼявляться в майстрі операції цього типу»; перемикач «Обовʼязковий» / «За бажанням»; дія прибрати — кнопка-іконка з `aria-label` «Прибрати «<назва>»»; вибір «Додати тип документа»; порожньо — «Операції цього типу проводяться без документа-підстави»; без доступних типів — «Немає активних типів документів, які можуть бути підставою операції»; неактивний рядок — тег «Неактивний» і текст «Нові документи цього типу не створюються»; перегляд — «Так виглядатиме в майстрі»; створений тип, що не може бути підставою, — сповіщення «Тип документа створено, але він не може бути підставою операції»; механізм — «Механізм не змінюється після створення»; використання — «Проведено N операцій, M чернеток» (числівники через наявний `format-ukrainian-count`), дія «Відкрити журнал операцій», примітка «Зміни діють на наступні проведення; проведені операції не змінюються»; підзаголовок картки — «Картка типу операції, механізм і документи-підстави»; попередження при виході — «Зміни в документах-підставах не збережено. Вийти без збереження?».

- [ ] **Step 1: Редактор** — рядки впорядковані `compareBasisRules`; «Додати» пропонує активні типи з `causesMovement`, ще не додані; під списком `DocumentTypeQuickCreate` (створений тип з `causesMovement` додається за бажанням); перегляд — неактивні поля з підписами типів і `*` для обовʼязкових.
- [ ] **Step 2: Вікно створення** — три `FormSection`: «Назва», «Механізм» (`Radio.Group` двома групами з `primitiveGroups`, під кожним варіантом `primitiveHint`; `fixedPrimitive` блокує вибір), «Документи-підстави» (редактор через `Controller`). Схема `{ name, primitive, basisDocuments }`. Після створення зі списку — перехід на картку створеного типу; `OperationTypeQuickCreate` лише повертає створений тип, як зараз.
- [ ] **Step 3: Картка** — `Page` з `backTo="/settings"` і `backSearch={{ tab: 'operation-types' }}`, дії «Деактивувати» (Popconfirm з поточним текстом `OperationTypeActions`) і `ReferenceDeleteButton kind="OPERATION_TYPE"`; секції: назва (`ReferenceNameModal` не потрібен — поле з «Зберегти», відмова `OPERATION_TYPE_NAME_TAKEN` на полі), механізм (лише читання, `LockOutlined`), документи-підстави (RHF над редактором, «Зберегти»/«Скасувати», `useBlocker` TanStack Router на `isDirty` з `Modal.confirm`), використання (`useReferenceUsage('OPERATION_TYPE')`, перехід `/operations?operationTypeId=<id>`).
- [ ] **Step 4: Список** — колонки «Назва» (`Link` на картку), «Механізм» («Рух · Переміщення» / «Стан · …»), «Документи-підстави» (`BasisDocumentsCell`: теги; обовʼязковий — жирна назва й текст «обовʼязк.»; понад три — «+N» з `Tooltip` усіх; порожньо — «Без підстав»), «Стан», меню «⋯» з «Відкрити», «Деактивувати», «Видалити». Перемикач і модалка прибрані.
- [ ] **Step 5: Ручна перевірка** (`pnpm start`): створити тип із двома підставами з вікна; на картці змінити обовʼязковість, «Скасувати» повертає збережене, вихід із незбереженими змінами питає; додати неактивний тип не можна, наявний неактивний лишається з позначкою; швидке створення з майстра й імпорту з наперед заданим механізмом; таблиця на мінімальній ширині вікна без горизонтальної прокрутки сторінки.
- [ ] **Step 6: Гейт і коміт** `feat(operation-types): type card and basis documents editor`.

---

### Task 6: Рендерер — поля підстав у формах

**Files:**
- Create: `src/features/documents/ui/BasisDocumentFields/{BasisDocumentFields.tsx,BasisDocumentFields.module.css,index.ts}`, `src/features/documents/lib/basis-document-choice.ts`
- Modify: `src/features/documents/{index.ts,ui/BasisDocumentSelect/BasisDocumentSelect.tsx}`, `src/renderer/lib/notifications/use-save-failure.ts` і його виклики (`OperationForm`, `InventoryCreateForm`, `DocumentForm`)
- Modify (операції): `src/features/operations/model/{operation-form-schema,operation-form-values,operation-post-request,operation-save-failure}.ts`, `ui/OperationHeaderFields/OperationHeaderFields.tsx`
- Modify (майно): `src/features/inventory/model/{inventory-create-schema,inventory-create-request,initial-balance-policy,operation-save-failure}.ts`, `ui/InitialBalanceFields/InitialBalanceFields.tsx`, `ui/InventoryCreateForm/InventoryCreateForm.tsx`
- Modify (імпорт): `src/features/excel-import/model/import-form.ts`, `ui/ImportSettings/ImportSettings.tsx`, `pages/ImportPage/ImportPage.tsx`
- Modify (довідка): `src/features/help/model/chapters/daily-work.ts` (рядки про «Документ-підстава» і «Налаштувати допустимі підстави»)

**Interfaces:**
- Consumes: Task 3 (`OperationTypeBasisDocumentDto`), Task 4 (`basisDocumentIds`, payload `documentTypeIds`/`documentTypeId` у `PublicError`).
- Produces (`documents/lib/basis-document-choice.ts`, експорт з `documents/index.ts`):
  ```ts
  /** Form value of the basis block: document type id → chosen document id ('' — none). */
  export type BasisDocumentChoice = Readonly<Record<string, string>>;
  export function basisDocumentIdsOf(choice: BasisDocumentChoice): string[];          // non-empty values
  export function hasRequiredBasisDocuments(requirements: readonly OperationTypeBasisDocumentDto[], choice: BasisDocumentChoice): boolean;
  export function keepAllowedChoices(choice: BasisDocumentChoice, requirements: readonly OperationTypeBasisDocumentDto[]): BasisDocumentChoice; // on type change
  /** Document type ids a posting refusal points at; null — the refusal is not about a basis. */
  export function basisFailureDocumentTypeIds(failure: PublicError): readonly string[] | null;
  ```
- Produces (`BasisDocumentFields`):
  ```ts
  BasisDocumentFields(props: {
    readonly idPrefix: string;
    readonly operationTypeId: string;
    readonly requirements: readonly OperationTypeBasisDocumentDto[];
    readonly value: BasisDocumentChoice;
    readonly onChange: (next: BasisDocumentChoice) => void;
    readonly onBlur: () => void;
    readonly errors: Readonly<Record<string, { readonly message?: string } | undefined>> | undefined;
  })
  ```
  Рядок на кожну вимогу в порядку `requirements` (`Form.Item` з підписом назви типу, `required`, `help` з `errors[documentTypeId]`), далі рядки ключів `value`, яких немає у вимогах (історичні; назва з `useDocumentTypes(true)`; лише перегляд і «Прибрати»). Порожні вимоги — «Операції цього типу проводяться без документа-підстави» і посилання «Налаштувати підстави» на `/operation-types/$operationTypeId`.
- Produces (`BasisDocumentSelect`): проп `allowedDocumentTypeIds` замінює `documentTypeId: string` і `canCreate: boolean`; при `canCreate === false` замість «Створити документ» — текст «Тип неактивний: нові документи цього типу не створюються». Посилання на налаштування з цього компонента прибирається (тепер у `BasisDocumentFields`).
- Produces (`useSaveFailure`): `fieldFor: (failure: PublicError) => FieldPath<Input> | readonly FieldPath<Input>[] | null`; масив — помилка на кожне поле, фокус на перше.
- Форми: поле `basisDocuments: BasisDocumentChoice` (Zod `z.record(z.string(), z.string())`, за замовчуванням `{}`) замість `documentId`; шлях помилки — `basisDocuments.<documentTypeId>` (ідентифікатори без крапок — `createId` генерує UUID). Імпорт: `parameters.basisDocuments`, `parameters.writeOffBasisDocuments`.

- [ ] **Step 1: `basis-document-choice.ts` і `BasisDocumentFields`**, зміна `BasisDocumentSelect`.
- [ ] **Step 2: `useSaveFailure`** і три виклики; `operationSaveFailureField` обох фіч приймає `PublicError` і для підстав повертає `basisFailureDocumentTypeIds(failure)?.map((id) => \`basisDocuments.${id}\`)`.
- [ ] **Step 3: Майстер операції** — `OperationHeaderFields` рендерить `BasisDocumentFields` для обраного типу; зміна типу — `setValue('basisDocuments', keepAllowedChoices(current, nextRequirements))`; картка → форма через `Object.fromEntries(card.basisDocuments.map(…))`; запит — `basisDocumentIds: basisDocumentIdsOf(values.basisDocuments)`.
- [ ] **Step 4: Створення майна** — те саме в `InitialBalanceFields`; `canPostInitialBalance({ operationType, basisDocuments })` через `hasRequiredBasisDocuments`.
- [ ] **Step 5: Імпорт** — два блоки `BasisDocumentFields` (надходження, списання), лише коли перегляд планує відповідні операції, як зараз; готовність у `ImportPage` — `hasRequiredBasisDocuments`; запит — `basisDocumentIds`, `writeOffBasisDocumentIds`.
- [ ] **Step 6: Довідка** — тексти `daily-work.ts` описують блок полів «Документи-підстави» й посилання «Налаштувати підстави».
- [ ] **Step 7: Ручна перевірка** (`pnpm start`): операція з обовʼязковою й необовʼязковою підставою — «Провести» без обовʼязкової підсвічує саме її поле з «Не додано обовʼязковий документ-підставу»; «Створити документ» у полі створює документ свого типу й вибирає його; зміна типу операції зберігає документ спільного типу й прибирає інші (Review Focus 4); чернетка з підставою, тип якої прибрали з переліку, — історичний рядок видно, проведення підсвічує його (Review Focus 2); неактивний обовʼязковий тип — є наявні документи, створення недоступне з поясненням; початковий залишок і імпорт з двома підставами.
- [ ] **Step 8: Гейт і коміт** `feat(operations): basis document fields in operation forms`.

---

### Task 7: Рендерер — показ підстав

**Files:**
- Create: `src/features/documents/ui/BasisDocumentsSummary/{BasisDocumentsSummary.tsx,index.ts}`, `src/features/operations/ui/OperationBasisDocumentsList/{OperationBasisDocumentsList.tsx,index.ts}`
- Modify: `src/features/documents/index.ts`, `src/features/operations/{ui/OperationTable/OperationTable.tsx,pages/OperationCardPage/OperationCardPage.tsx}`, `src/features/inventory/ui/InventoryCardTabs/InventoryOperationHistoryTab.tsx`, `src/features/home/ui/{RecentOperations/RecentOperations.tsx,AttentionPanel/AttentionPanel.tsx}`

**Interfaces:**
- Consumes: Task 4 (`OperationBasisDocumentDto`, `basisDocuments` у DTO).
- Produces:
  - `BasisDocumentsSummary({ documents }: { documents: readonly OperationBasisDocumentDto[] })` — «Без документа»; інакше `Link` на першу «<тип> · <номер або «Без номера»>» і, коли їх більше, тег «+N» з `Tooltip`, що перелічує всі через `formatDocumentLabel`; тег доступний з клавіатури.
  - `OperationBasisDocumentsList({ documents })` — блок «Документи-підстави» картки операції: рядок на документ «<тип> · <номер або «Без номера»> · <дата або «Не зазначено»> · <статус>», кожен — `Link` на `/documents/$documentId`; порожньо — «Без документа».

- [ ] **Step 1: Компоненти** вище.
- [ ] **Step 2: Підключити** — колонка «Документ-підстава» журналу (заголовок колонки — «Документи-підстави»), історія операцій картки майна, «Останні внесені операції» й нагадування чернеток на головній, блок картки операції.
- [ ] **Step 3: Ручна перевірка** (`pnpm start`): операція з двома підставами — у журналі, на головній і на вкладці «Операції» картки майна перша обовʼязкова й «+1» з підказкою; картка операції показує обидві з переходами; на картках обох документів — операція й автоматичний взаємний зв'язок; вкладка «Документи» картки майна — обидва документи без дублів; «Сформувати з шаблону» з другого документа пропонує цю операцію джерелом.
- [ ] **Step 4: Гейт і коміт** `feat(operations): show every basis document`.

---

### Task 8: Статус і фінальна перевірка

**Files:**
- Modify: `docs/status.md` (рядки §5.1, §6.2, §8.3, §8.2.1, імпорт — «Готово»; нова картка типу операції)
- Delete: цей план (`docs/superpowers/plans/README.md`: виконаний план видаляється)

- [ ] **Step 1: Ручний прогін** чек-листа «Before marking a step complete» з `CLAUDE.md`, зокрема: `domain`/`application` без React/Electron/SQLite; нові канали з `z.strictObject` і перевіркою відправника; `balances` пише лише проєкція; транзакцію відкриває use case один раз (зв'язки — у тій самій); немає мертвого коду старої моделі (`grep` із Task 4 Step 9 і `grep -rn "documentId" src/features/operations src/features/inventory/model src/features/excel-import` — лише поля, що не стосуються підстав).
- [ ] **Step 2: Резервна копія.** Відновити копію бази зі stamp 10 (створену до гілки) — застосунок мігрує її, підстави й обовʼязковість на місці.
- [ ] **Step 3: Статус** і видалення плану.
- [ ] **Step 4: Гейт і коміт** `docs: several basis documents are done`.
