# Обʼєднання резервних копій — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Дія «Обʼєднати копії» на `/data`: N файлів `.pabak` вносяться в робочу базу, конфлікти показуються й вирішуються користувачем, усе застосовується однією транзакцією.

**Architecture:** Чисте планування й вирішення в `domain/data-merge` над рядками джерел і дескрипторами агрегатів; реєстр дескрипторів, читання копій і запис — в `infrastructure`; use cases `AnalyzeBackupMerge` і `MergeBackups` в `application/data-merge`; два канали IPC; екран — секція в `features/data`.

**Tech Stack:** TypeScript, better-sqlite3 (raw SQL), Zod, Vitest (лише backend), React 19, Ant Design 6, TanStack Query, React Hook Form.

**Spec:** `docs/superpowers/specs/2026-11-18-backup-merge-design.md`

## Global Constraints

- Цілі числа для кількості й грошей; жодного float у `domain`, `application`, `infrastructure`.
- `balances` пишеться лише проєкцією; після обʼєднання вона перебудовується з журналу в тій самій транзакції.
- Транзакцію відкриває use case через `TransactionRunner.run`; порти запису без `catch` і без транзакцій.
- Кожен канал: власний контракт у `shared/data-merge/contract.ts`, `z.strictObject` на вході (або `z.undefined()`), перевірка відправника через наявний `Handle`.
- Шлях до файлів обирає лише нативний діалог у `main`; renderer шляхів сам не вигадує (він повертає шляхи з аналізу разом із контрольними сумами).
- Усі тексти для користувача українською, у feature, що ними володіє. Коментарі англійською; кожен експортований модуль починається з interface-коментаря.
- Нових залежностей не додавати. Renderer без автоматичних тестів.
- Backend-код feature лежить у папці `data-merge` у кожній зоні. `domain` нічого не імпортує поза собою; `application` імпортує лише `domain` та типи з `shared`.
- Кожен коміт авторизує лише користувач: без `Co-Authored-By` та згадок AI.
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test`.

## Review Focus

1. Одну й ту саму копію вибрано двічі, або копія ідентична робочій базі → «нічого нового», жодного запису, транзакція не змінює файл бази (Task 3, 9).
2. Файл копії замінили між аналізом і застосуванням → `MERGE_SOURCE_CHANGED`, база незмінна (Task 7).
3. Копія зі старішим підтримуваним штампом схеми обробляється в тимчасовому місці, а сам файл не змінюється; новіший штамп → `MERGE_SCHEMA_UNSUPPORTED` (Task 5).
4. Обʼєднаний журнал дає відʼємний залишок → `MERGE_RESULT_INVALID`, усі таблиці лишаються як були (Task 7, 9).
5. «Той самий запис» із переспрямуванням: рядки робочої бази, що посилались на програний `id`, не лишаються з висячим посиланням (Task 4, 6).
6. Рядки з BLOB (шаблони, згенеровані документи) порівнюються побайтно й не потрапляють у DTO як байти (Task 1, 8).

---

## File Structure

| Файл | Зона | Відповідальність |
| --- | --- | --- |
| `src/domain/data-merge/merge-model.ts` | domain | Типи: джерела, дескриптори, агрегати, план, рішення |
| `src/domain/data-merge/aggregate-fingerprint.ts` | domain | Канонічний відбиток агрегата (порівняння версій) |
| `src/domain/data-merge/plan-merge.ts` | domain | `planMerge`: нове / ідентичне / розбіжності / колізії / попередження |
| `src/domain/data-merge/resolve-merge.ts` | domain | `resolveMerge`: рішення → `ResolvedMerge` |
| `src/application/operations/rebuild-balances.ts` | application | Спільна перебудова `balances` у чужій транзакції |
| `src/application/data-merge/{ports,failures,analyze-backup-merge,merge-backups,merge-analysis-dto}.ts` | application | Порти, відмови, два use case, відображення в DTO |
| `src/shared/data-merge/contract.ts` | shared | Канали, DTO, схеми входу |
| `src/infrastructure/database/data-merge/merge-registry.ts` | infrastructure | Дескриптори агрегатів усіх таблиць + список виключених |
| `src/infrastructure/database/data-merge/sqlite-merge-store.ts` | infrastructure | Читання робочої бази, застосування, перевірка посилань |
| `src/infrastructure/backup/sqlite-merge-source-reader.ts` | infrastructure | Копія `.pabak` → `MergeSource` |
| `src/main/modules/data-merge.ts` | main | Модуль і реєстрація каналів |
| `src/features/data/{api,model,ui}/…merge…` | renderer | Майстер обʼєднання на `/data` |

Власник кожного файла — `data-merge`; жодна нова тека в renderer не створюється поза наявним `features/data`.

---

### Task 1: Модель і відбиток агрегата

**Files:**
- Create: `src/domain/data-merge/merge-model.ts`, `src/domain/data-merge/aggregate-fingerprint.ts`
- Test: `src/domain/data-merge/aggregate-fingerprint.test.ts`

**Interfaces:**
- Produces (`merge-model.ts`):
  - `type SqlValue = string | number | null | Uint8Array`; `type MergeRow = Readonly<Record<string, SqlValue>>`
  - `type SourceId = string`; `const WORKING_SOURCE: SourceId = 'WORKING'`
  - `type MergeSource = { readonly id: SourceId; readonly tables: Readonly<Record<string, readonly MergeRow[]>> }`
  - `type OwnerLink = { readonly table: string; readonly childColumns: readonly string[]; readonly ownerTable: string; readonly ownerColumns: readonly string[] }` (дочірня таблиця, чий власник — корінь або інша дочірня)
  - `type ReferenceDescriptor = { readonly table: string; readonly column: string; readonly targetRoot: string }`
  - `type UniqueKeyDescriptor = { readonly name: string; readonly columns: readonly string[] }` (значення з `NULL` не колідують)
  - `type AggregateDescriptor = { readonly root: string; readonly children: readonly OwnerLink[] /* батько раніше дитини */; readonly uniqueKeys: readonly UniqueKeyDescriptor[]; readonly references: readonly ReferenceDescriptor[] }`; кореневий ключ завжди колонка `id`
  - `type AggregateRef = { readonly root: string; readonly id: string }`
  - `type AggregateVersion = { readonly sourceIds: readonly SourceId[]; readonly rows: Readonly<Record<string, readonly MergeRow[]>> }`
- Produces (`aggregate-fingerprint.ts`): `function fingerprintAggregate(rows: Readonly<Record<string, readonly MergeRow[]>>): string` — канонічний рядок: колонки відсортовані, рядки таблиці відсортовані за канонічним записом, `Uint8Array` — як hex з префіксом типу; не залежить від порядку рядків і ключів.

- [ ] **Step 1: Write the failing tests** — `aggregate-fingerprint.test.ts`: `equal for same rows in different row and key order`, `differs when a child row differs`, `differs when a BLOB differs by one byte`, `distinguishes the number 1 from the string '1' and from null`, `ignores nothing: updated_at participates`.
- [ ] **Step 2: Run** `pnpm vitest run src/domain/data-merge/aggregate-fingerprint.test.ts` → FAIL (модуля немає).
- [ ] **Step 3: Implement** модель і `fingerprintAggregate` (JSON з типізованими значеннями, без хешування).
- [ ] **Step 4: Run** той самий файл → PASS.
- [ ] **Step 5: Commit** `feat: add data-merge model and aggregate fingerprint`.

---

### Task 2: Планувальник — нове, ідентичне, розбіжності версій

**Files:**
- Create: `src/domain/data-merge/plan-merge.ts`
- Test: `src/domain/data-merge/plan-merge.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces: `function planMerge(input: { readonly descriptors: readonly AggregateDescriptor[]; readonly sources: readonly MergeSource[] }): MergePlan`, де `sources` містить рівно одне `WORKING_SOURCE` і N копій.
  - `type VersionsConflict = { kind: 'VERSIONS'; id: string /* "VERSIONS:<root>:<id>" */; ref: AggregateRef; versions: readonly AggregateVersion[] /* ≥2, sourceIds відсортовані, версії в порядку першого sourceId */; differingColumns: readonly string[]; childrenDiffer: boolean; suggestedSourceId: SourceId | null }`
  - `suggestedSourceId`: джерело версії з унікально найновішим `updated_at` кореня; `null`, якщо найновіша дата в кількох різних версій збігається або колонки `updated_at` немає.
  - `type MergePlan = { readonly sourceIds: readonly SourceId[]; readonly conflicts: readonly MergeConflict[]; readonly perSource: readonly { sourceId: SourceId; fresh: number; identical: number; conflicting: number }[]; readonly warnings: readonly MergeWarning[] }`; `MergeConflict = VersionsConflict | UniqueKeyConflict` (другий — Task 3).
  - Агрегат збирається з кореня й дітей за `children` (вкладених теж); `fresh` — агрегат відсутній у робочій базі й без розбіжності; `identical` — відбиток збігається з робочим.

- [ ] **Step 1: Write the failing tests** — `agg only in one copy is fresh and produces no conflict`, `agg identical in working and copies is identical`, `same id different content yields one VERSIONS conflict listing every version once`, `three sources two identical one different yields two versions`, `suggestion is the strictly newest updated_at`, `equal newest updated_at gives suggestion null`, `child rows differing alone gives childrenDiffer true and empty differingColumns`, `result is identical for any order of sources`, `selecting the same copy twice equals selecting it once`, `a copy identical to working yields no conflicts and fresh 0`.
- [ ] **Step 2: Run** `pnpm vitest run src/domain/data-merge/plan-merge.test.ts` → FAIL.
- [ ] **Step 3: Implement** `planMerge` (групування за `fingerprintAggregate`; сортування джерел за `id` для детермінізму; дубль `id` джерела відкидається першим).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: plan version conflicts for backup merge`.

---

### Task 3: Планувальник — колізії унікальних ключів і попередження

**Files:**
- Modify: `src/domain/data-merge/plan-merge.ts`
- Test: `src/domain/data-merge/plan-merge.test.ts`

**Interfaces:**
- Consumes: Task 2.
- Produces: 
  - `type UniqueKeyConflict = { kind: 'UNIQUE_KEY'; id: string /* "UNIQUE_KEY:<root>:<name>:<json values>" */; root: string; keyName: string; values: readonly SqlValue[]; members: readonly { ref: AggregateRef; versions: readonly AggregateVersion[] }[] /* ≥2 різні id */ }`; колізія шукається за значеннями **будь-якої** версії кожного `id` (консервативний надлишок; значення з `NULL` пропускаються).
  - `type MergeWarning = { kind: 'POSSIBLE_DUPLICATE_DOCUMENT'; refs: readonly AggregateRef[] }` — різні `id` документів із однаковими `document_type_id`, `number` (не `NULL`) і `document_date`; не блокує.

- [ ] **Step 1: Write the failing tests** — `distinct ids with same nomenclature_number yield a UNIQUE_KEY conflict`, `NULL inventory_number never collides`, `collision is found through a non-suggested version`, `same id in two sources never collides with itself`, `two documents of one type with same number and date give a warning not a conflict`, `plan ids are stable across source order`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: detect unique key collisions in backup merge plan`.

---

### Task 4: Вирішення конфліктів

**Files:**
- Create: `src/domain/data-merge/resolve-merge.ts`
- Test: `src/domain/data-merge/resolve-merge.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  - `type MergeDecision = { kind: 'VERSION'; conflictId: string; sourceId: SourceId } | { kind: 'SAME_RECORD'; conflictId: string; winner: AggregateRef } | { kind: 'DISTINCT'; conflictId: string; newKeyValues: readonly { ref: AggregateRef; values: readonly SqlValue[] }[] }`
  - `type ResolvedMerge = { readonly writes: readonly { ref: AggregateRef; rows: Readonly<Record<string, readonly MergeRow[]>> }[]; readonly deletes: readonly AggregateRef[] /* програні id, що є в робочій базі */; readonly aliases: readonly { root: string; from: string; to: string }[]; readonly summary: { added: number; replaced: number; aliased: number; identical: number }; readonly warnings: readonly MergeWarning[] }`
  - `type MergeDecisionFailure = { code: 'MERGE_DECISIONS_INCOMPLETE'; conflictIds: readonly string[] } | { code: 'MERGE_DECISIONS_INVALID'; conflictIds: readonly string[] }`
  - `function resolveMerge(input: { descriptors; sources: readonly MergeSource[]; plan: MergePlan; decisions: readonly MergeDecision[] }): Result<ResolvedMerge, MergeDecisionFailure>` (`Result` з `src/domain/result.ts`).
  - Правила: кожен конфлікт, що не став «moot», потребує явного рішення (пропозиція сама рішенням не є); конфлікт програного `id` після `SAME_RECORD` стає «moot» і його рішення ігнорується; `VERSION.sourceId` має належати одній з версій конфлікту; `SAME_RECORD.winner` — один із members; після `DISTINCT` підсумкові унікальні значення вибраних версій (з `newKeyValues`) не мають колідувати, інакше `MERGE_DECISIONS_INVALID`; запис пропускається, якщо вибрана версія ідентична робочій.

- [ ] **Step 1: Write the failing tests** — `missing decision for a VERSIONS conflict is INCOMPLETE listing its id`, `suggestion alone does not count as a decision`, `VERSION picks that version's rows for writes and counts replaced`, `unknown sourceId is INVALID`, `fresh aggregates are written and counted added`, `identical aggregates are not written`, `SAME_RECORD with working id as winner deletes nothing in working and aliases loser to winner`, `SAME_RECORD with the copy's id winner deletes the working record and aliases working id to winner`, `after SAME_RECORD the loser's own VERSIONS conflict needs no decision`, `DISTINCT with a new key value writes the changed row`, `DISTINCT leaving equal values is INVALID`, `decision for unknown conflict id is INVALID`.
- [ ] **Step 2: Run** `pnpm vitest run src/domain/data-merge/resolve-merge.test.ts` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: resolve backup merge decisions`.

---

### Task 5: Реєстр таблиць і тест покриття схеми

**Files:**
- Create: `src/infrastructure/database/data-merge/merge-registry.ts`
- Test: `src/infrastructure/database/data-merge/merge-registry.test.ts`

**Interfaces:**
- Consumes: типи Task 1; `createSchema`/`openDatabase` (`src/infrastructure/database/connection.ts`).
- Produces: `const mergeRegistry: { readonly aggregates: readonly AggregateDescriptor[]; readonly excludedTables: Readonly<Record<string, string>> }`; `excludedTables`: `balances` («похідна проєкція, перебудовується») і `app_metadata` («службова»).
- Групи за специфікацією: довідники й конфігурація (`locations` + `location_person_assignments`, `responsible_people` + атрибути/значення/стать, `responsible_person_attributes` + `…_hidden_in_table`, `accounting_books`, `document_registers`, `statuses`, `inventory_categories`, `inventory_sources`, `document_types` + `document_type_statuses`, `operation_types` + документні типи й групи підстав, `document_templates` + усі `document_template_*`), записи обліку (`inventory_items` + категорія, джерело, `inventory_document_links`; `documents` + `document_links`, `document_tags`; `operations` + `operation_lines` + `operation_line_service_origins`, `operation_basis_documents`, `operation_tags`; `generated_documents` + `generated_document_operations`). Кожен FK-стовпець кожної таблиці має бути або `OwnerLink`, або `ReferenceDescriptor`. Реєстр заповнюється за `create-schema.ts` і `schema-migrations.ts`.

- [ ] **Step 1: Write the failing test** на свіжій базі `openDatabase(':memory:')`: `every table is an aggregate root, a registered child, or excluded with a reason`; `every foreign key column is an owner link or a declared reference to the right root` (за `PRAGMA foreign_key_list`); `every unique index on a root table is a declared unique key` (за `PRAGMA index_list`/`index_info`, без PK; унікальні індекси дочірніх таблиць, що містять стовпець власника, пропускаються); `children are listed owner-before-child`; `a table missing from the registry fails with its name` (на спеціально доданій у тесті таблиці).
- [ ] **Step 2: Run** `pnpm vitest run src/infrastructure/database/data-merge/merge-registry.test.ts` → FAIL.
- [ ] **Step 3: Implement** реєстр.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: add backup merge table registry with schema coverage test`.

---

### Task 6: Сховище обʼєднання (читання й застосування)

**Files:**
- Create: `src/infrastructure/database/data-merge/sqlite-merge-store.ts`
- Test: `src/infrastructure/database/data-merge/sqlite-merge-store.test.ts`

**Interfaces:**
- Consumes: `mergeRegistry`, `MergeSource`, `ResolvedMerge`.
- Produces: `class SqliteMergeStore implements MergeStore<BetterSqlite3.Database>` (порт — Task 7):
  - `descriptors(): readonly AggregateDescriptor[]`
  - `readWorking(): MergeSource` — `{ id: WORKING_SOURCE, tables }`, `SELECT *` для кожної зареєстрованої таблиці через те саме зʼєднання (усередині транзакції бачить її стан); `BLOB` → `Uint8Array`.
  - `apply(transaction, resolved: ResolvedMerge): void` — `PRAGMA defer_foreign_keys = ON`; спершу переспрямування `aliases` у всіх зареєстрованих посилальних стовпцях робочої бази, далі видалення `deletes` разом із дітьми, далі для кожного `writes`: якщо корінь існує — видалити його дітей, оновити корінь, вставити дітей; інакше вставити корінь і дітей, у кожному рядку застосувавши `aliases` до посилальних стовпців. Метадані часу не змінюються.
  - `checkReferences(transaction): readonly string[]` — `PRAGMA foreign_key_check` як читабельні рядки; порожньо = добре.
  - Не відкриває транзакцію, не ловить помилок (див. `docs/rules/backend.md` §0).

- [ ] **Step 1: Write the failing tests** (інтеграційні, на `:memory:` з `seed-configuration`/фікстурами): `readWorking returns every registered table including BLOB columns as bytes`, `apply inserts a fresh item with its category link`, `apply replaces a changed location and keeps unrelated rows`, `apply replaces children: a removed operation line disappears`, `alias rewrites references in working rows and in written rows and deletes the loser`, `deferred keys allow inserting a document before its status row in the same apply`, `checkReferences reports a dangling reference`, `apply never writes to balances`.
- [ ] **Step 2: Run** `pnpm vitest run src/infrastructure/database/data-merge/sqlite-merge-store.test.ts` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: add sqlite merge store`.

---

### Task 7: Читання копій і спільна перебудова залишків

**Files:**
- Create: `src/infrastructure/backup/sqlite-merge-source-reader.ts`, `src/application/operations/rebuild-balances.ts`
- Modify: `src/application/operations/operation-commands.ts` (`rebuildInTransaction` викликає нову функцію), `src/infrastructure/backup/backup-container.ts` лише якщо потрібен експорт контрольної суми заголовка
- Test: `src/infrastructure/backup/sqlite-merge-source-reader.test.ts`, наявні тести `operation-commands` лишаються зеленими

**Interfaces:**
- Produces: 
  - `function rebuildBalancesWithin<Transaction>(input: { transaction: Transaction; journal: OperationJournal<Transaction>; balances: BalanceProjection<Transaction>; at: string }): Result<BalanceCheckDto, OperationFailure>` — тіло перенесене з `OperationCommands.rebuildInTransaction`, без зміни поведінки.
  - `class SqliteMergeSourceReader implements MergeSourceReader` з `read(path: string): Promise<Result<LoadedMergeSource, MergeFailure>>`; `type LoadedMergeSource = { source: MergeSource /* id = path */; checksum: string; byteLength: number; createdAt: string }`. Кроки: прочитати файл → `decodeBackupContainer(…, { supportsSchemaStamp: isSupportedSchemaStamp })` → записати тіло в підтеку `temporaryDirectory` → `openDatabase` (застосовує міграції) → `readStructureCheck`, непорожні проблеми → `MERGE_SOURCE_INVALID` → прочитати всі зареєстровані таблиці → закрити й прибрати тимчасове в кожній гілці. `checksum` — значення з заголовка контейнера. Новіший або непідтримуваний штамп → `MERGE_SCHEMA_UNSUPPORTED`; не `.pabak`, збій суми, формат новіший → `MERGE_SOURCE_INVALID` з окремою фразою для кожної причини (`BackupDecodeFailure.reason`). Вихідний файл не змінюється.

- [ ] **Step 1: Write the failing tests** (створюють копії кодеком `encodeBackupContainer` із баз у `tests/support`): `reads every registered table of a valid copy`, `the source file is byte-identical after reading`, `an older supported schema stamp is migrated in the temporary place only`, `a newer stamp gives MERGE_SCHEMA_UNSUPPORTED`, `a damaged checksum gives MERGE_SOURCE_INVALID naming the file`, `a non-backup file gives MERGE_SOURCE_INVALID`, `temporary files are removed on success and on failure`, `rebuildBalancesWithin matches the previous RebuildBalances result` (наявні тести `OperationCommands.rebuildBalances`).
- [ ] **Step 2: Run** `pnpm vitest run src/infrastructure/backup/sqlite-merge-source-reader.test.ts` → FAIL. **Step 3: Implement** (спершу перенести перебудову, переконатись, що `pnpm vitest run src/application/operations` зелений). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: read backup merge sources and share balance rebuild`.

---

### Task 8: Use cases, порти, DTO

**Files:**
- Create: `src/application/data-merge/{ports,failures,analyze-backup-merge,merge-backups,merge-analysis-dto}.ts`, `src/shared/data-merge/contract.ts`
- Test: `src/application/data-merge/merge-backups.test.ts`, `src/application/data-merge/analyze-backup-merge.test.ts` (з фейковими портами)

**Interfaces:**
- Consumes: Tasks 1–7; `TransactionRunner<Transaction>`, `OperationJournal`, `BalanceProjection`.
- Produces (`ports.ts`): `interface MergeSourceReader { read(path: string): Promise<Result<LoadedMergeSource, MergeFailure>> }`; `interface MergeStore<Transaction> { descriptors(): readonly AggregateDescriptor[]; readWorking(): MergeSource; apply(transaction: Transaction, resolved: ResolvedMerge): void; checkReferences(transaction: Transaction): readonly string[] }`.
- `failures.ts`: `MergeFailure = OperationFailure | { code: 'MERGE_SOURCE_INVALID'; message: string; path: string } | { code: 'MERGE_SCHEMA_UNSUPPORTED'; message: string; path: string } | { code: 'MERGE_SOURCE_CHANGED'; message: string; path: string } | { code: 'MERGE_DECISIONS_INCOMPLETE'; message: string; conflictIds: readonly string[] } | { code: 'MERGE_DECISIONS_INVALID'; message: string; conflictIds: readonly string[] } | { code: 'MERGE_RESULT_INVALID'; message: string; problems: readonly string[] }`.
- `shared/data-merge/contract.ts`: DTO `MergeAnalysisDto { sources: { path; fileName; checksum; byteLength; createdAt; fresh; identical; conflicting }[]; conflicts: MergeConflictDto[]; warnings: MergeWarningDto[]; nothingNew: boolean }` (значення колонок у DTO — `string | number | null`, BLOB подається рядком «файл, N байт»); `MergeConflictDto` — дзеркало `MergeConflict` без байтів; `MergeDecisionDto` (дзеркало `MergeDecision`); `MergeReceiptDto { added; replaced; aliased; identical; warnings; balances: BalanceCheckDto }`; канали `dataMergeChannels = { pickSources: 'accounting:data-merge:pick-sources', apply: 'accounting:data-merge:apply' }` (`pickSources`: `z.undefined()` → `{ status: 'CANCELLED' } | { status: 'ANALYSED'; analysis: MergeAnalysisDto }`; `apply`: `z.strictObject({ sources: z.array(z.strictObject({ path: z.string().min(1).max(4096), checksum: z.string().length(64) })).min(1).max(50), decisions: z.array(decisionSchema).max(100000) })` → `{ status: 'MERGED'; receipt: MergeReceiptDto }`).
- `AnalyzeBackupMerge.execute(input: { paths: readonly string[] }): Promise<Result<MergeAnalysisDto, MergeFailure>>` — читає джерела (дублікати шляхів відкидає), `store.readWorking()`, `planMerge`, мапить у DTO; не відкриває транзакцію.
- `MergeBackups.execute(input: { sources: readonly { path: string; checksum: string }[]; decisions: readonly MergeDecisionDto[] }): Promise<Result<MergeReceiptDto, MergeFailure>>`: перечитує джерела (збіг сум, інакше `MERGE_SOURCE_CHANGED`) → один `transactions.run`: `readWorking` → `planMerge` → `resolveMerge` → `store.apply` → `rebuildBalancesWithin` → `store.checkReferences`; будь-яка відмова після `apply` повертає `err` з `MERGE_RESULT_INVALID` (транзакція відкочується). `persistenceFailure` — наявний `storageFailure` застосункового шару операцій. Конструктор: `{ transactions, reader, store, journal, balances, system: { now } }`.

- [ ] **Step 1: Write the failing tests** (фейкові порти): `analysis of an unchanged copy reports nothingNew true`, `duplicate paths are read once`, `changed checksum gives MERGE_SOURCE_CHANGED and apply is never called`, `incomplete decisions give MERGE_DECISIONS_INCOMPLETE and apply is never called`, `rebuild failure gives MERGE_RESULT_INVALID`, `foreign key problems give MERGE_RESULT_INVALID with the problems`, `a successful merge calls apply, rebuild and check once each inside one transactions.run`.
- [ ] **Step 2: Run** `pnpm vitest run src/application/data-merge` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: add backup merge use cases and contract`.

---

### Task 9: Модуль `main`, канали, діалог, наскрізний тест

**Files:**
- Create: `src/main/modules/data-merge.ts`
- Modify: `src/main/modules/module-context.ts` (+ `dialogs.chooseMergeSources: () => Promise<readonly string[] | null>`), `src/main/composition-root.ts` (нативний діалог `showOpenDialog` з `properties: ['openFile', 'multiSelections']` і фільтром `.pabak`; виклик `registerDataMergeIpc(handle, createDataMergeModule(moduleContext, { journal, balances }))`), `src/shared/ipc/registry.ts` (`dataMerge: dataMergeChannels`), `docs/rules/backend.md` (рядок таблиці просторів імен: `data-merge` → `dataMerge`; `application/data-merge` до Tier 1)
- Test: `tests/integration/data-merge-ipc.test.ts`, `tests/integration/data-merge-flow.test.ts`

**Interfaces:**
- Produces: `createDataMergeModule(context: Pick<ModuleContext, 'sqlite' | 'transactions' | 'system' | 'dialogs' | 'workingDatabase'>, deps: { journal; balances }): DataMergeModule`; `registerDataMergeIpc(handle: Handle, module: DataMergeModule): void` — `pickSources`: діалог → `null` → `{ status: 'CANCELLED' }`, інакше `analyze.execute`; `apply` → `merge.execute`.

- [ ] **Step 1: Write the failing tests.** `data-merge-ipc.test.ts` (за зразком `data-ipc.test.ts`): `pick-sources opens the dialog and returns CANCELLED on null`, `apply rejects unknown keys and a checksum of the wrong length`, `renderer never supplies paths for the dialog`. `data-merge-flow.test.ts`: ланцюжок на реальних SQLite-базах — спільна база → три копії з різним майном → `pickSources` → `apply`: `three copies with disjoint inventory merge into the union and balances equal a full rebuild`; `changed shared location needs an explicit VERSION decision`; `same nomenclature number with different ids resolved SAME_RECORD leaves no dangling reference`; `a merge producing a negative balance returns MERGE_RESULT_INVALID and every table equals its snapshot before the call`; `a copy identical to the working database changes nothing and reports nothingNew`; `a template with a different BLOB is a VERSIONS conflict whose DTO carries no bytes`; `second identical run adds nothing`.
- [ ] **Step 2: Run** `pnpm vitest run tests/integration/data-merge-ipc.test.ts tests/integration/data-merge-flow.test.ts` → FAIL. **Step 3: Implement** модуль, діалог, реєстрацію. **Step 4: Run** → PASS; потім `pnpm typecheck && pnpm lint && pnpm test`.
- [ ] **Step 5: Commit** `feat: wire backup merge into main and ipc`.

---

### Task 10: Renderer — дані та стан майстра

**Files:**
- Create: `src/features/data/api/data-merge-api.ts`, `src/features/data/model/merge-wizard.ts`, `src/features/data/model/merge-copy.ts`
- Modify: `src/features/data/model/backup-guard.tsx` (+ причина `'BACKUP_MERGE'` із `run: () => Promise<void>`), `src/features/data/model/backup-guard-copy.ts` (копірайт запитання про копію перед обʼєднанням)

**Interfaces:**
- Produces: 
  - `useMergePickMutation()` (`window.accountingApi.dataMerge.pickSources()`), `useMergeApplyMutation()` (`apply`); мутація застосування інвалідує всі запити (`meta: { changesData: true }`, за наявним патерном `meta` у `renderer/lib/mutation-meta.ts`).
  - `type MergeWizardState = { status: 'IDLE' } | { status: 'ANALYSED'; analysis: MergeAnalysisDto; choices: ReadonlyMap<string, MergeDecisionDto> } | { status: 'MERGED'; receipt: MergeReceiptDto }`; `useMergeWizard()` повертає `{ state; pickSources(): Promise<void>; choose(decision: MergeDecisionDto): void; acceptSuggestions(): void; unresolved: readonly string[]; apply(): Promise<void>; reset(): void }`. `acceptSuggestions` ставить `VERSION` лише там, де `suggestedSourceId !== null`.
  - `merge-copy.ts`: усі підписи конфліктів і відмов `MERGE_*` українською в одному `Record` за кодом відмови.

- [ ] **Step 1: Implement** API й стан за `docs/rules/renderer.md` §4, §8 (прочитати перед кодом). Помилки — через `invokeAccountingApi` / `failureNotification`.
- [ ] **Step 2: Verify** `pnpm typecheck && pnpm lint` → без помилок.
- [ ] **Step 3: Commit** `feat: add backup merge wizard model`.

---

### Task 11: Renderer — секція «Обʼєднання копій» на `/data`

**Files:**
- Create: `src/features/data/ui/MergeSection/{MergeSection.tsx,index.ts}`, `src/features/data/ui/MergeConflictList/{MergeConflictList.tsx,MergeConflictList.module.css,index.ts}`, `src/features/data/ui/MergeResultModal/{MergeResultModal.tsx,index.ts}`
- Modify: `src/features/data/pages/DataPage/DataPage.tsx` (секція після `BackupSection`)

**Interfaces:**
- Consumes: `useMergeWizard()` (Task 10).
- Behaviour (кожен елемент має доступну назву українською):
  - `MergeSection`: кнопка «Обрати копії…»; після аналізу — таблиця джерел (файл, нове / ідентичне / конфліктів), рядок про видалення («Видалені записи не переносяться: запис, видалений в одній копії, повернеться з іншої»), список попереджень, `MergeConflictList`, кнопка «Обʼєднати» неактивна, поки `unresolved` непорожній. Перед застосуванням — наявне вікно захисту з причиною `BACKUP_MERGE`.
  - `MergeConflictList`: групи «Розбіжності версій» і «Колізії ключів» за сутностями; для версій — перемикач версії з джерелами в підписі та різницею за колонками (для дітей — «відрізняються звʼязані рядки»); запропонована версія позначена; кнопка «Прийняти пропозиції» (`acceptSuggestions`); колізія — «Це той самий запис» (з вибором переможця) / «Різні записи» (з полем нового значення ключа). Стилі лише теми й CSS-модуль, без селекторів на `.ant-*`.
  - `MergeResultModal`: «Додано / замінено / обʼєднано записів», попередження, перебудовані залишки.
  - Порожній стан «У вибраних копіях немає нічого нового» без кнопки «Обʼєднати».

- [ ] **Step 1: Implement** компоненти за `docs/rules/renderer.md` §6, §6a, §6d, §10.
- [ ] **Step 2: Verify** `pnpm typecheck && pnpm lint` → без помилок.
- [ ] **Step 3: Manual check** у запущеному застосунку (`pnpm start`, окрема тимчасова база; пункт приймання): три копії зі спільного предка; конфлікт довідника й колізія номера; відхилений відʼємний залишок лишає базу без змін; клавіатурний прохід секції.
- [ ] **Step 4: Commit** `feat: add backup merge section to the data screen`.

---

### Task 12: Документація

**Files:**
- Modify: `docs/spec.md` (§8.6 — секція екрана; §10 — нова підсекція «Обʼєднання копій»; прибрати з §1.2 протиріччя щодо одного діловода тільки в межах цієї фічі, без розширення «багатокористувацької роботи»), `docs/architecture.md` (рішення: агрегат як одиниця, відсутність видалень, пропозиція за `updated_at` без автоматичного вибору, перебудова проєкції в тій самій транзакції, відмова від B), `docs/status.md`, `src/features/help/model/chapters/data-and-backups.ts`
- Delete: `docs/superpowers/plans/2026-11-18-backup-merge.md` після виконання (за `docs/superpowers/plans/README.md`); специфікація-дизайн лишається.

- [ ] **Step 1: Update** документи в теперішньому часі, без історії; новий розділ довідки описує обмеження про видалення.
- [ ] **Step 2: Verify** `pnpm typecheck && pnpm lint && pnpm test` → усе зелене; пройти «Before marking a step complete» з `CLAUDE.md` (пункти 1–16).
- [ ] **Step 3: Commit** `docs: describe backup merge`.

---

## Self-Review

- **Покриття специфікації:** вибір і перевірка файлів (T7), аналіз без змін (T8–9), види знахідок (T2–3), вирішення й перенесення посилань (T4, T6), транзакція з перебудовою й перевіркою (T8), звіт (T11), покриття всіх таблиць (T5), обмеження про видалення (T11–12), пропозиція про копію (T10–11), документація (T12). Прогалин не знайдено.
- **Узгодженість типів:** `MergeSource`, `ResolvedMerge`, `MergeDecision` визначені в T1/T4 і однаково споживаються в T6–T8; `MergeFailure` обʼєднує `OperationFailure`, який уже повертають `rebuildBalancesWithin` і `TransactionRunner`; `LoadedMergeSource` вводиться в T7, використовується в T8.
- **Пропорція:** план коротший за код, який описує; тіла функцій наведено лише там, де сигнатури й тести їх не визначають.
