# Заповнення шаблонів з операції Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Форма генерації з картки документа заповнюється з операції, для якої документ є підставою, і запам'ятовує вибір сторін; наявні бази й резервні копії оновлюються до нової схеми автоматично.

**Architecture:** Спершу ланцюг міграцій схеми вперед (`schema-migrations.ts`) з першим кроком 5 → 6, що лише додає таблиці, і оновлення під час запуску й відновлення. Далі новий тип поля `OPERATION_QUANTITY`, чистий резолвер `resolveOperationAutofill` у `domain/document-templates`, читання `TemplateAutofillQueries.forDocument` одним каналом IPC і запис виборів у транзакції `GenerateDocument`. Renderer заповнює поля тими самими функціями, що й ручний вибір (`fillRole`, `inventoryValue`).

**Tech Stack:** TypeScript, Zod 4, Vitest, better-sqlite3, React 19, Ant Design 6, React Hook Form, TanStack Query. Нових залежностей немає.

**Spec:** `docs/spec.md` §8.8 («Типи полів», «Заповнення з операції», «Збережене зіставлення»), §10, §11, рішення 68–70; `docs/architecture.md` «Міграції схеми вперед (рішення 70)» і «Заповнення шаблону з операції (рішення 68–69)».

## Global Constraints

- Цілі числа: кількість — ціле ×1000, гроші — копійки; жодної float-арифметики в `domain`, `application`, `infrastructure`. Кількість у текст перетворює лише `formatQuantityNumber` у renderer.
- `SCHEMA_STAMP = 6`, `OLDEST_MIGRATABLE_STAMP = 5`. Крок міграції — фіксований SQL і новий штамп в одній транзакції; застосований крок не редагується; DDL не генерується з даних.
- Кожен канал IPC: власний контракт, `z.strictObject`, перевірка відправника (дає `handle`). Масиви в запитах обмежені `.max(100)`.
- Очікувані відмови — типізований `Result` зі стабільним кодом; новий код `GENERATION_SOURCE_INVALID` з повідомленням «Операцію-джерело не знайдено серед операцій документа».
- Сторони операції: `HolderSide = 'SOURCE' | 'DESTINATION'`; механізми стану мають лише `SOURCE`. Дата: `DateSource = 'OPERATION_DATE' | 'DOCUMENT_DATE'`.
- Рядки інтерфейсу українською, поруч із фічею; коментарі англійською (тест `comment-language` це перевіряє); кожен новий експортований модуль має англомовний interface comment.
- Нові частини форми читають стан через `FormProvider`/`useFormContext`; `control` і `setValue` не стають пропсами нових компонентів. `GenerationForm` не отримує нових пропсів.
- Тести бекенду — `tests/unit` і `tests/integration`, імпорти з `../../src/...`. Renderer автотестів не має.
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test`.
- Перед кодом у `src/features/**` і `src/renderer/**` прочитати `docs/rules/renderer.md`; перед кодом в інших зонах — `docs/rules/backend.md`.
- Робота йде на гілці `feat/template-operation-autofill`. Коміти закінчуються рядком `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- База зі штампом 5 з реальними даними (операції, шаблони, сформовані файли): після міграції жоден рядок не зник, FK-перевірка чиста, а `sqlite_master` збігається зі свіжою базою 6 (Task 1).
- Операцію-джерело видалили між відкриттям форми й «Сформувати»: формування відмовляє `GENERATION_SOURCE_INVALID` і нічого не записує — ні файла, ні виборів (Task 6).
- Особа сторони операції відтоді деактивована: кандидат усе одно приходить з `ResponsiblePersonDto` і заповнює поля (Task 5).
- Операція з 250 рядками: усі 250 рядків отримують картки, хоча пошук карток обмежений 200 ідентифікаторами за запит (Task 5).
- Тип поля змінили після збереження зіставлення (поле «Місце зберігання» стало «Дата»): збережене `SOURCE` не застосовується до поля дати, поле йде звичайними станами (Task 4).

---

## File Structure

| Файл                                                                                | Відповідальність                                                                                                                         |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `src/infrastructure/database/schema-5-baseline.ts`                                  | Заморожений DDL штампа 5: початок ланцюга, ціль переходу 4 → 5, база тесту міграцій                                                      |
| `src/infrastructure/database/schema-migrations.ts`                                  | `SchemaMigration`, `schemaMigrations`, `migrateSchema`                                                                                   |
| `src/infrastructure/database/create-schema.ts`                                      | `SCHEMA_STAMP = 6`, `OLDEST_MIGRATABLE_STAMP`, `isSupportedSchemaStamp`, `readSchemaStamp`, нові таблиці в базовому DDL, виклик міграцій |
| `src/infrastructure/database/schema-migration-copy.ts`                              | `preserveBeforeSchemaMigration` — копія робочої бази перед оновленням                                                                    |
| `src/domain/document-templates/operation-autofill.ts`                               | Цілі шаблону, сторони механізмів, `resolveOperationAutofill`, `rankAutofillOperations`, `checkGenerationSource`                          |
| `src/application/document-templates/template-autofill-queries.ts`                   | `TemplateAutofillQueries.forDocument`                                                                                                    |
| `src/infrastructure/database/document-templates/sqlite-template-autofill-reader.ts` | Операції документа, збережені вибори, остання операція-джерело                                                                           |
| `src/infrastructure/database/document-templates/sqlite-template-autofill-writer.ts` | Операція для перевірки, запис виборів і операції-джерела                                                                                 |
| `src/features/document-templates/model/operation-autofill.ts`                       | Підписи сторін і дат, ключі цілей, тексти, `toGenerationSource`, `operationRowsNotice`                                                   |
| `src/features/document-templates/ui/GenerationForm/useOperationAutofill.ts`         | Застосування операції до форми, вибір цілі, ручний режим                                                                                 |
| `src/features/document-templates/ui/GenerationForm/AutofillSourceBar.tsx`           | Вибір джерела, «Заповнено N з M», попередження чернетки, рядок збереженого зіставлення                                                   |
| `src/features/document-templates/ui/GenerationForm/AutofillAttentionCard.tsx`       | Блок «Потребують уваги»                                                                                                                  |
| `src/features/document-templates/ui/GenerationForm/OperationValueTag.tsx`           | Тег «з операції» / «змінено вручну» біля поля                                                                                            |

---

### Task 1: Ланцюг міграцій і крок 5 → 6

**Files:**

- Create: `src/infrastructure/database/schema-5-baseline.ts`
- Create: `src/infrastructure/database/schema-migrations.ts`
- Modify: `src/infrastructure/database/create-schema.ts`
- Modify: `src/infrastructure/database/data/sqlite-service-date-transition.ts` (канонічна схема 5 з `schema5Baseline` замість `baselineSchema`)
- Modify: `tests/maintenance/service-date-transition-source.ts` (штамп контейнера `5`, а не `SCHEMA_STAMP`)
- Create: `tests/support/schema-5-database.ts`
- Create: `tests/integration/schema-migrations.test.ts`
- Modify: `tests/integration/database-schema.test.ts` (`expect(SCHEMA_STAMP).toBe(6)`)

**Interfaces:**

- Produces: `schema5Baseline: string`; `SCHEMA_STAMP = 6`; `OLDEST_MIGRATABLE_STAMP = 5`; `isSupportedSchemaStamp(stamp: number): boolean` (від 5 до 6 включно); `readSchemaStamp(sqlite: BetterSqlite3.Database): number | null`; `type SchemaMigration = { readonly from: number; readonly sql: string }`; `schemaMigrations: readonly SchemaMigration[]`; `migrateSchema(sqlite: BetterSqlite3.Database, steps: readonly SchemaMigration[]): void`; тестова підтримка `createSchema5Database(sqlite: BetterSqlite3.Database): void`.
- Produces — таблиці штампа 6, однакові в базовому DDL (з `IF NOT EXISTS`) і в кроці 5 → 6 (власний літерал кроку, не спільна константа):

```sql
CREATE TABLE document_template_operation_quantity_fields (
  template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
  list_name TEXT NOT NULL,
  field_name TEXT NOT NULL,
  PRIMARY KEY (template_id, list_name, field_name)
);
CREATE TABLE document_template_role_sides (
  role_id TEXT NOT NULL REFERENCES document_template_roles(id) ON DELETE CASCADE,
  operation_type_id TEXT NOT NULL REFERENCES operation_types(id),
  side TEXT NOT NULL CHECK (side IN ('SOURCE', 'DESTINATION')),
  PRIMARY KEY (role_id, operation_type_id)
);
CREATE TABLE document_template_field_sources (
  template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
  operation_type_id TEXT NOT NULL REFERENCES operation_types(id),
  field_name TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('SOURCE', 'DESTINATION', 'OPERATION_DATE', 'DOCUMENT_DATE')),
  PRIMARY KEY (template_id, operation_type_id, field_name)
);
CREATE TABLE generated_document_operations (
  generated_document_id TEXT PRIMARY KEY NOT NULL REFERENCES generated_documents(id) ON DELETE CASCADE,
  operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE
);
CREATE INDEX generated_document_operations_by_operation ON generated_document_operations(operation_id);
```

- [ ] **Step 1: Заморозити DDL штампа 5, поки базова схема ще незмінна**

Створити тимчасовий `tests/unit/dump-schema-5.tmp.test.ts`: він відкриває `:memory:`, викликає поточний `createSchema`, читає `SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name <> 'app_metadata' ORDER BY rowid`, з'єднує як `${sql};` через порожній рядок і записує `src/infrastructure/database/schema-5-baseline.ts`:

```ts
/**
 * The DDL of schema stamp 5, frozen as it shipped. It is never edited: the migration chain starts
 * from it, the 4 → 5 transition targets it, and the migration test proves the chain reaches the
 * current baseline from it.
 */
export const schema5Baseline = `
…dump…
`;
```

Run: `pnpm vitest run tests/unit/dump-schema-5.tmp.test.ts && rm tests/unit/dump-schema-5.tmp.test.ts && pnpm exec prettier --write src/infrastructure/database/schema-5-baseline.ts`
Expected: файл створено; тимчасового тесту немає.

- [ ] **Step 2: Тестова підтримка бази штампа 5**

`tests/support/schema-5-database.ts`: `createSchema5Database(sqlite)` створює `app_metadata`, виконує `schema5Baseline` і вставляє `('schema_stamp', '5')`.

- [ ] **Step 3: Написати падаючі тести `tests/integration/schema-migrations.test.ts`**

```ts
const normalizedSchema = (sqlite: BetterSqlite3.Database) =>
  (
    sqlite
      .prepare(
        "SELECT type, name, tbl_name AS tableName, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
      )
      .all() as { type: string; name: string; tableName: string; sql: string | null }[]
  ).map((row) => ({
    ...row,
    sql:
      row.sql
        ?.replace(/\s+/g, ' ')
        .replace(/ IF NOT EXISTS/gi, '')
        .trim() ?? null,
  }));

it('migrates a stamp-5 database to the current baseline schema', () => {
  const migrated = new BetterSqlite3(':memory:');
  createSchema5Database(migrated);
  createSchema(migrated);
  const fresh = new BetterSqlite3(':memory:');
  createSchema(fresh);
  expect(normalizedSchema(migrated)).toEqual(normalizedSchema(fresh));
  expect(readSchemaStamp(migrated)).toBe(SCHEMA_STAMP);
});

it('keeps every row and every reference of a populated stamp-5 database', () => {
  // On a stamp-5 schema: a location, a person, a card, a posted INCOMING operation with a line,
  // a template with a role and a generated document — inserted with plain SQL.
  const before = counts(sqlite); // locations, responsible_people, operations, operation_lines, balances, document_templates, document_template_roles, generated_documents
  createSchema(sqlite);
  expect(counts(sqlite)).toEqual(before);
  expect(sqlite.pragma('foreign_key_check')).toEqual([]);
});

it('leaves the stamp and the schema unchanged when a step fails', () => {
  createSchema5Database(sqlite);
  const before = normalizedSchema(sqlite);
  expect(() =>
    migrateSchema(sqlite, [
      { from: 5, sql: 'CREATE TABLE half_done (a TEXT); CREATE TABLE broken (' },
    ]),
  ).toThrow();
  expect(readSchemaStamp(sqlite)).toBe(5);
  expect(normalizedSchema(sqlite)).toEqual(before);
});

it('chains the steps from OLDEST_MIGRATABLE_STAMP to SCHEMA_STAMP without gaps', () => {
  expect(schemaMigrations.map((step) => step.from)).toEqual(
    Array.from(
      { length: SCHEMA_STAMP - OLDEST_MIGRATABLE_STAMP },
      (_, index) => OLDEST_MIGRATABLE_STAMP + index,
    ),
  );
});

it('supports exactly the stamps the chain brings to the current schema', () => {
  expect([4, 5, 6, 7].map(isSupportedSchemaStamp)).toEqual([false, true, true, false]);
});
```

Run: `pnpm vitest run tests/integration/schema-migrations.test.ts`
Expected: FAIL — `migrateSchema` і `readSchemaStamp` не експортовані.

- [ ] **Step 4: Реалізувати міграції**

`schema-migrations.ts`: `schemaMigrations = [{ from: 5, sql: <таблиці з Interfaces> }]`. `migrateSchema` поки є крок із `from === readSchemaStamp(sqlite)`, виконує `sqlite.transaction(() => { sqlite.exec(step.sql); UPDATE app_metadata SET value = String(step.from + 1) WHERE key = 'schema_stamp' })()`. `create-schema.ts`: таблиці як фрагмент `operationAutofillTables` у `baselineSchema`; `createSchema`: `null` → базовий DDL; `SCHEMA_STAMP` → `return`; `isSupportedSchemaStamp` → `migrateSchema(sqlite, schemaMigrations)`; інакше — та сама відмова «База даних несумісна…». Коментар над `createSchema` описує ланцюг замість «no migration chain».

- [ ] **Step 5: Перехід 4 → 5 лишається переходом до штампа 5**

У `sqlite-service-date-transition.ts` канонічна схема будується з `schema5Baseline`; у `service-date-transition-source.ts` контейнер має `schemaStamp: 5`.

Run: `pnpm vitest run tests/integration/schema-migrations.test.ts tests/integration/database-schema.test.ts tests/integration/service-date-transition.test.ts tests/integration/transition-service-date-shares.test.ts`
Expected: PASS.

- [ ] **Step 6: Гейт і коміт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: усе чисто.

```bash
git add src/infrastructure/database tests
git commit -m "feat(schema): add the forward migration chain and the 5 to 6 step"
```

---

### Task 2: Оновлення під час запуску й відновлення

**Files:**

- Create: `src/infrastructure/database/schema-migration-copy.ts`
- Modify: `src/main/startup-database.ts` (копія перед першим `openDatabase(path)`)
- Modify: `src/infrastructure/backup/backup-container.ts`
- Modify: `src/infrastructure/backup/startup-database-recovery.ts`
- Modify: `src/infrastructure/backup/sqlite-working-database-replacement.ts`
- Modify: `src/main/modules/data.ts`
- Test: `tests/integration/schema-migration-copy.test.ts`, `tests/unit/backup-container.test.ts`, `tests/integration/startup-database-recovery.test.ts`, `tests/integration/working-database-replacement.test.ts`

**Interfaces:**

- Consumes: `isSupportedSchemaStamp`, `readSchemaStamp`, `createSchema5Database` (Task 1).
- Produces: `preserveBeforeSchemaMigration(input: { readonly databasePath: string; readonly now: Date }): string | null` — шлях копії `property-accounting-before-schema-6-<ISO, де : і . замінено на ->.sqlite` поруч із базою або `null`, коли файла немає, штамп поточний чи непідтримуваний; `decodeBackupContainer(container, expected: { readonly supportsSchemaStamp: (stamp: number) => boolean })`; `new SqliteWorkingDatabaseReplacement(databasePath, supportsSchemaStamp: (stamp: number) => boolean, closeWorkingDatabase, now?)`.

- [ ] **Step 1: Написати падаючі тести**

```ts
// schema-migration-copy.test.ts
it('copies a stamp-5 database beside it and leaves the original untouched', () => {
  const copy = preserveBeforeSchemaMigration({
    databasePath: path, // stamp-5 file built with createSchema5Database
    now: new Date('2026-10-19T08:00:00.000Z'),
  });
  expect(copy).toBe(
    join(directory, 'property-accounting-before-schema-6-2026-10-19T08-00-00-000Z.sqlite'),
  );
  expect(stampOf(copy!)).toBe(5);
  expect(stampOf(path)).toBe(5);
});
it('makes no copy of a current, missing or unsupported database', () => {
  expect(preserveBeforeSchemaMigration({ databasePath: currentPath, now })).toBeNull();
  expect(
    preserveBeforeSchemaMigration({ databasePath: join(directory, 'absent.sqlite'), now }),
  ).toBeNull();
  expect(preserveBeforeSchemaMigration({ databasePath: stamp4Path, now })).toBeNull();
});

// backup-container.test.ts
it('accepts a container of an older supported stamp', () => {
  const container = encodeBackupContainer({ schemaStamp: 5, createdAt, body });
  expect(
    decodeBackupContainer(container, { supportsSchemaStamp: (stamp) => stamp >= 5 && stamp <= 6 })
      .ok,
  ).toBe(true);
});
it('refuses a container of an unsupported stamp with SCHEMA_MISMATCH', () => {
  const container = encodeBackupContainer({ schemaStamp: 4, createdAt, body });
  expect(decodeBackupContainer(container, { supportsSchemaStamp: (stamp) => stamp >= 5 })).toEqual({
    ok: false,
    error: { reason: 'SCHEMA_MISMATCH', schemaStamp: 4 },
  });
});

// startup-database-recovery.test.ts
it('opens a stamp-5 backup container and stores it migrated', () => {
  // result.ok; stampOf(databasePath) === SCHEMA_STAMP
});
it('opens a stamp-5 SQLite file, stores it migrated and leaves the chosen file at stamp 5', () => {});

// working-database-replacement.test.ts
it('migrates a stamp-5 backup in the candidate before it is verified', async () => {
  // prepareCandidate({ kind: 'BACKUP_CONTAINER', containerPath }) of a stamp-5 body → ok; stampOf(candidate.path) === SCHEMA_STAMP
});
```

Наявний тест із `SCHEMA_STAMP + 1` у `working-database-replacement.test.ts` передає `(stamp) => stamp === SCHEMA_STAMP + 1`.

Run: `pnpm vitest run tests/integration/schema-migration-copy.test.ts tests/unit/backup-container.test.ts tests/integration/startup-database-recovery.test.ts tests/integration/working-database-replacement.test.ts`
Expected: FAIL.

- [ ] **Step 2: Реалізувати**

- `preserveBeforeSchemaMigration`: readonly-підключення, `readSchemaStamp`, `VACUUM INTO` копії.
- `openStartupDatabase`: перед першим `openDatabase(path)` — `preserveBeforeSchemaMigration({ databasePath: path, now: new Date() })`. Невдала міграція кидає з `openDatabase` і веде в наявний діалог.
- `decodeBackupContainer`: замість рівності штампів — `expected.supportsSchemaStamp(header.schemaStamp)`.
- `startup-database-recovery`: перевірка обраного SQLite-файла приймає підтримуваний штамп і структуру; після запису або знімка кандидата — `openDatabase(candidatePath).close()`, далі наявна перевірка кандидата з точним `SCHEMA_STAMP`.
- `SqliteWorkingDatabaseReplacement.prepareCandidate`: після `writeFileSync` — `openDatabase(path).close()` і `removeSidecars(path)`; виняток міграції → `decodeFailure({ reason: 'SCHEMA_MISMATCH', schemaStamp: decoded.value.header.schemaStamp })`.
- `data.ts`: передає `isSupportedSchemaStamp`; знімок резервної копії й далі пише `SCHEMA_STAMP`.

Run: тести Step 1.
Expected: PASS.

- [ ] **Step 3: Гейт і коміт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: усе чисто.

```bash
git add src tests
git commit -m "feat(data): migrate older databases and backups on startup and restore"
```

---

### Task 3: Тип поля «Майно: кількість в операції»

**Files:**

- Modify: `src/domain/document-templates/field-kind.ts`
- Modify: `src/shared/document-templates/contract.ts` (`templateFieldKinds`)
- Modify: `src/infrastructure/database/document-templates/sqlite-template-writer.ts` (`saveFieldKind`)
- Modify: `src/infrastructure/database/document-templates/sqlite-template-records.ts` (`templateListFieldKinds`)
- Modify: `src/features/document-templates/model/template-field-kinds.ts`, `src/features/document-templates/model/template-setup.ts`, `src/features/document-templates/ui/TemplateSetup/FieldSetupEditor.tsx`
- Test: `tests/integration/document-template-repositories.test.ts`, `tests/unit/document-template-form.test.ts`

**Interfaces:**

- Produces: `TemplateFieldKind` з `'OPERATION_QUANTITY'` — без префікса `INVENTORY_`, тож `isInventoryKind` і `inventoryValue` його не бачать і вибір картки його не змінює; `fillsFromOperationLine(kind: TemplateFieldKind): boolean` у `field-kind.ts` — `true` для `INVENTORY_*` і `OPERATION_QUANTITY`.

- [ ] **Step 1: Написати падаючі тести**

```ts
it('stores and lists an operation quantity column kind', () => {
  writer.saveFieldKind(sqlite, {
    templateId,
    address: { list: 'Позиції', name: 'Кількість' },
    kind: 'OPERATION_QUANTITY',
    attributeId: null,
  });
  expect(writer.listFieldKinds(sqlite, { templateId })).toContainEqual({
    list: 'Позиції',
    name: 'Кількість',
    kind: 'OPERATION_QUANTITY',
  });
});
it('replacing the quantity kind removes its row', () => {
  // OPERATION_QUANTITY, then INVENTORY_NAME on the same address → one setting, INVENTORY_NAME;
  // SELECT COUNT(*) FROM document_template_operation_quantity_fields → 0
});
it('fills inventory and operation quantity kinds from an operation line only', () => {
  expect(
    ['INVENTORY_NAME', 'OPERATION_QUANTITY', 'LOCATION', 'TEXT'].map(fillsFromOperationLine),
  ).toEqual([true, true, false, false]);
});
```

Run: `pnpm vitest run tests/integration/document-template-repositories.test.ts tests/unit/document-template-form.test.ts`
Expected: FAIL.

- [ ] **Step 2: Реалізувати бекенд**

`saveFieldKind` видаляє рядок адреси і з `document_template_operation_quantity_fields`, а для `OPERATION_QUANTITY` вставляє туди; `templateListFieldKinds` додає `UNION ALL SELECT list_name, field_name, 'OPERATION_QUANTITY', NULL FROM document_template_operation_quantity_fields WHERE template_id = ?`.

- [ ] **Step 3: Реалізувати renderer**

`fieldKindLabels.OPERATION_QUANTITY = 'Майно: кількість в операції'`, останнім у групі майна `fieldKindGroups`; `inventorySubstituteKinds` і `inventorySubstituteLabels` отримують `OPERATION_QUANTITY: 'Кількість в операції'`; `fieldTypeOf('OPERATION_QUANTITY') === 'INVENTORY'`. `FieldSetupEditor` під «Що підставити» для цього типу показує підказку «Заповнюється з операції документа. У ручній формі — звичайний текст.».

- [ ] **Step 4: Гейт і коміт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: усе чисто.

```bash
git commit -am "feat(document-templates): add the operation quantity field kind"
```

---

### Task 4: Резолвер заповнення

**Files:**

- Create: `src/domain/document-templates/operation-autofill.ts`
- Modify: `src/domain/document-templates/index.ts`
- Test: `tests/unit/operation-autofill.test.ts`

**Interfaces:**

- Consumes: `TemplateForm`, `TemplateFieldKindSetting`, `TemplateRole`, `fillsFromOperationLine` (Task 3), `MovementPrimitive` з `domain/operations/movement`.
- Produces:

```ts
export type HolderSide = 'SOURCE' | 'DESTINATION';
export type DateSource = 'OPERATION_DATE' | 'DOCUMENT_DATE';
/** INCOMING [DESTINATION], TRANSFER [SOURCE, DESTINATION], OUTGOING [SOURCE], COMMISSION and DECOMMISSION [SOURCE]. */
export const holderSidesOf: Readonly<Record<MovementPrimitive, readonly HolderSide[]>>;

export type AutofillTargets = {
  readonly roleIds: readonly string[]; // roles with list === null, creation order
  readonly locationFields: readonly string[]; // LOCATION fields outside lists, form order
  readonly dateFields: readonly string[]; // DATE fields outside lists, form order
  readonly hasInventoryFields: boolean; // a fillsFromOperationLine field outside lists
  readonly lists: readonly string[]; // lists with a fillsFromOperationLine column
};
export function autofillTargetsOf(input: {
  form: TemplateForm;
  fieldKinds: readonly TemplateFieldKindSetting[];
  roles: readonly TemplateRole[];
}): AutofillTargets;

export type AutofillHolder = { readonly locationId: string; readonly personId: string | null };
export type AutofillOperation = {
  readonly primitive: MovementPrimitive;
  readonly source: AutofillHolder | null;
  readonly destination: AutofillHolder | null;
  readonly lineIds: readonly string[];
  readonly hasDocumentDate: boolean;
};
export type SavedAutofillChoices = {
  readonly roleSides: ReadonlyMap<string, HolderSide>;
  readonly fieldSources: ReadonlyMap<string, HolderSide | DateSource>;
};
export type AutofillStatus = 'FILLED' | 'CHOOSE' | 'MISSING';
export type ResolvedTarget<Option> = {
  readonly status: AutofillStatus;
  readonly options: readonly Option[];
  readonly chosen: Option | null;
  readonly fromSavedChoice: boolean;
};
export type AutofillCoverage = {
  readonly filled: number;
  readonly choose: number;
  readonly total: number;
};
export type OperationAutofill = {
  readonly roles: readonly ({ readonly roleId: string } & ResolvedTarget<HolderSide>)[];
  readonly locationFields: readonly ({ readonly name: string } & ResolvedTarget<HolderSide>)[];
  readonly dateFields: readonly ({ readonly name: string } & ResolvedTarget<DateSource>)[];
  readonly inventory: ResolvedTarget<string> | null; // options are line ids; null — no inventory fields outside lists
  readonly lists: readonly { readonly list: string; readonly status: 'FILLED' | 'MISSING' }[];
  readonly coverage: AutofillCoverage;
};
export function resolveOperationAutofill(input: {
  targets: AutofillTargets;
  operation: AutofillOperation;
  saved: SavedAutofillChoices;
}): OperationAutofill;

export function rankAutofillOperations<
  T extends {
    readonly id: string;
    readonly operationDate: string;
    readonly createdAt: string;
    readonly coverage: AutofillCoverage;
  },
>(operations: readonly T[], preferredId: string | null): readonly T[];

export type GenerationSource = {
  readonly operationId: string;
  readonly roleSides: readonly { readonly roleId: string; readonly side: HolderSide }[];
  readonly fieldSources: readonly {
    readonly field: string;
    readonly source: HolderSide | DateSource;
  }[];
};
export function checkGenerationSource(input: {
  targets: AutofillTargets;
  source: GenerationSource;
}): boolean;
```

Правила, які фіксують тести:

- варіанти учасника — сторони механізму, де тримач є й має `personId`; варіанти місця — сторони, де є тримач;
- варіанти дати — `OPERATION_DATE`, а `DOCUMENT_DATE` — лише коли `hasDocumentDate` і полів дати більше одного;
- збережений вибір діє, лише коли він серед варіантів цієї цілі;
- один варіант — `FILLED`, кілька — `CHOOSE` з `chosen: null`, жодного — `MISSING`;
- `coverage.total` — усі цілі: учасники, місця, дати, 1 за майно поза списками, списки; `filled` і `choose` — цілі в цих станах;
- ранжування: `preferredId` першим, якщо він серед операцій; далі `filled + choose` за спаданням, `operationDate` за спаданням, `createdAt` за спаданням;
- `checkGenerationSource` істинний, коли кожен `roleId` є серед `targets.roleIds`, кожне поле зі стороною — серед `locationFields`, а з датою — серед `dateFields`.

- [ ] **Step 1: Написати падаючі тести `tests/unit/operation-autofill.test.ts`**

```ts
it('offers both sides of a transfer to a role and chooses neither', () => {
  expect(resolve(transfer).roles[0]).toEqual({
    roleId: 'r1',
    status: 'CHOOSE',
    options: ['SOURCE', 'DESTINATION'],
    chosen: null,
    fromSavedChoice: false,
  });
});
it('fills a role from the only side of an outgoing operation', () => {
  expect(resolve(outgoing).roles[0]).toMatchObject({ status: 'FILLED', chosen: 'SOURCE' });
});
it('gives a holder without a person to the location field but not to the role', () => {
  const result = resolve({ ...incoming, destination: { locationId: 'l1', personId: null } });
  expect(result.roles[0].status).toBe('MISSING');
  expect(result.locationFields[0]).toMatchObject({ status: 'FILLED', chosen: 'DESTINATION' });
});
it('applies a saved side the operation has', () => {
  expect(resolve(transfer, { roleSides: new Map([['r1', 'DESTINATION']]) }).roles[0]).toMatchObject(
    {
      status: 'FILLED',
      chosen: 'DESTINATION',
      fromSavedChoice: true,
    },
  );
});
it('ignores a saved side the operation lacks', () => {
  expect(resolve(outgoing, { roleSides: new Map([['r1', 'DESTINATION']]) }).roles[0]).toMatchObject(
    {
      status: 'FILLED',
      chosen: 'SOURCE',
      fromSavedChoice: false,
    },
  );
});
it('ignores a saved choice whose value does not fit the field kind', () => {
  // dateFields ['Дата', 'Дата акта'], hasDocumentDate, saved fieldSources Дата → 'SOURCE'
  // → 'Дата' is CHOOSE with fromSavedChoice false
});
it('fills the only date field with the operation date even when the document has a date', () => {
  expect(
    resolve({ ...outgoing, hasDocumentDate: true }, {}, { dateFields: ['Дата'] }).dateFields[0],
  ).toMatchObject({
    status: 'FILLED',
    chosen: 'OPERATION_DATE',
    options: ['OPERATION_DATE'],
  });
});
it('offers both dates to each of several date fields', () => {
  // hasDocumentDate true → both CHOOSE with ['OPERATION_DATE', 'DOCUMENT_DATE']; false → both FILLED OPERATION_DATE
});
it('fills inventory outside lists from a single line and asks to choose among several', () => {
  // lineIds ['a'] → FILLED 'a'; ['a', 'b'] → CHOOSE ['a', 'b']; [] → MISSING
});
it('marks a list FILLED when the operation has lines and MISSING without', () => {});
it('uses one holder side for both state mechanisms', () => {
  expect(holderSidesOf.COMMISSION).toEqual(['SOURCE']);
  expect(holderSidesOf.DECOMMISSION).toEqual(['SOURCE']);
});
it('counts coverage over every target', () => {
  // transfer; roles r1, r2 (CHOOSE), one location (CHOOSE), one date (FILLED), one list with lines (FILLED)
  expect(resolve(transfer, {}, fullTargets).coverage).toEqual({ filled: 2, choose: 3, total: 5 });
});
it('takes roles, location and date fields outside lists and lists with operation-line columns', () => {
  // fields 'Здав ПІБ' (RESPONSIBLE_PERSON, role r1), 'Склад' (LOCATION), 'Дата' (DATE), 'Номер' (TEXT);
  // list 'Позиції': 'Назва' (INVENTORY_NAME), 'Кількість' (OPERATION_QUANTITY);
  // list 'Комісія': 'ПІБ' (RESPONSIBLE_PERSON, role r2 with list 'Комісія')
  expect(autofillTargetsOf(input)).toEqual({
    roleIds: ['r1'],
    locationFields: ['Склад'],
    dateFields: ['Дата'],
    hasInventoryFields: false,
    lists: ['Позиції'],
  });
});
it('ranks the preferred operation first, then coverage, date and creation', () => {});
it('accepts a generation source only for targets of the template', () => {
  expect(
    checkGenerationSource({
      targets,
      source: {
        operationId: 'o',
        roleSides: [{ roleId: 'other', side: 'SOURCE' }],
        fieldSources: [],
      },
    }),
  ).toBe(false);
  expect(
    checkGenerationSource({
      targets,
      source: {
        operationId: 'o',
        roleSides: [],
        fieldSources: [{ field: 'Дата', source: 'SOURCE' }],
      },
    }),
  ).toBe(false);
  expect(
    checkGenerationSource({
      targets,
      source: {
        operationId: 'o',
        roleSides: [{ roleId: 'r1', side: 'SOURCE' }],
        fieldSources: [{ field: 'Склад', source: 'DESTINATION' }],
      },
    }),
  ).toBe(true);
});
```

Run: `pnpm vitest run tests/unit/operation-autofill.test.ts`
Expected: FAIL — модуля немає.

- [ ] **Step 2: Реалізувати за інтерфейсом**

Одна внутрішня `resolveTarget<Option>(options: readonly Option[], saved: Option | undefined): ResolvedTarget<Option>` для всіх цілей. Без I/O і без поточної дати.

- [ ] **Step 3: Тести, гейт і коміт**

Run: `pnpm vitest run tests/unit/operation-autofill.test.ts && pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

```bash
git add src/domain/document-templates tests/unit/operation-autofill.test.ts
git commit -m "feat(document-templates): resolve template targets from an operation"
```

---

### Task 5: Читання — `TemplateAutofillQueries` і канал `autofill`

**Files:**

- Modify: `src/shared/document-templates/contract.ts`
- Modify: `src/application/document-templates/ports.ts`
- Create: `src/application/document-templates/template-autofill-queries.ts`
- Create: `src/infrastructure/database/document-templates/sqlite-template-autofill-reader.ts`
- Modify: `src/main/modules/document-templates.ts`
- Test: `tests/integration/template-autofill-queries.test.ts`

**Interfaces:**

- Consumes: Task 4; `InventoryReader.search` з `normalizeInventorySearch`; `ResponsiblePeopleReader.listPeople`; `DocumentTemplateReader.findTemplate` і `settings`; `DocxTemplateEngine.readTags`, `buildTemplateForm`.
- Produces — контракт:

```ts
export type HolderSideDto = 'SOURCE' | 'DESTINATION';
export type DateSourceDto = 'OPERATION_DATE' | 'DOCUMENT_DATE';
type ResolvedTargetDto<Option> = {
  readonly status: 'FILLED' | 'CHOOSE' | 'MISSING';
  readonly options: readonly Option[];
  readonly chosen: Option | null;
  readonly fromSavedChoice: boolean;
};
export type AutofillHolderDto = {
  readonly side: HolderSideDto;
  readonly locationId: string;
  readonly locationName: string;
  readonly person: ResponsiblePersonDto | null;
};
export type AutofillLineDto = {
  readonly lineId: string;
  readonly item: InventorySummaryDto;
  readonly quantityMilli: number;
};
export type AutofillOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly holders: readonly AutofillHolderDto[];
  readonly lines: readonly AutofillLineDto[];
  readonly roles: readonly ({ readonly roleId: string } & ResolvedTargetDto<HolderSideDto>)[];
  readonly locationFields: readonly ({ readonly name: string } & ResolvedTargetDto<HolderSideDto>)[];
  readonly dateFields: readonly ({ readonly name: string } & ResolvedTargetDto<DateSourceDto>)[];
  readonly inventory: ResolvedTargetDto<string> | null;
  readonly lists: readonly { readonly list: string; readonly status: 'FILLED' | 'MISSING' }[];
  readonly coverage: { readonly filled: number; readonly choose: number; readonly total: number };
};
/** Ranked: the default operation first. Empty when the document is no operation's basis. */
export type TemplateAutofillDto = {
  readonly documentDate: string | null;
  readonly operations: readonly AutofillOperationDto[];
};

// documentTemplatesChannels
autofill: defineChannel<TemplateAutofillDto>()({
  name: 'accounting:document-templates:autofill',
  request: z.strictObject({ templateId: identifierSchema, documentId: identifierSchema }),
}),
```

- Produces — порт:

```ts
type AutofillHolderRecord = { locationId: string; locationName: string; personId: string | null };
export type AutofillOperationRecord = {
  id: string;
  operationTypeId: string;
  operationTypeName: string;
  primitive: MovementPrimitive;
  state: 'DRAFT' | 'POSTED';
  operationDate: string;
  createdAt: string;
  source: AutofillHolderRecord | null; // the one holder of a state mechanism
  destination: AutofillHolderRecord | null; // null for a state mechanism
  lines: readonly { id: string; inventoryItemId: string; quantityMilli: number }[]; // ORDER BY created_at, id
};
export interface TemplateAutofillReader {
  /** `null` — there is no such document. */
  documentSources(
    documentId: string,
  ): Result<
    { documentDate: string | null; operations: readonly AutofillOperationRecord[] } | null,
    StorageFailure
  >;
  savedChoices(input: {
    templateId: string;
  }): Result<
    readonly { operationTypeId: string; kind: 'ROLE' | 'FIELD'; target: string; value: string }[],
    StorageFailure
  >;
  /** The operation of the newest file of this template for this document, if both still exist. */
  lastSourceOperation(input: {
    templateId: string;
    documentId: string;
  }): Result<string | null, StorageFailure>;
}
```

- Produces — application: `class TemplateAutofillQueries { constructor(templates: DocumentTemplateReader, autofill: TemplateAutofillReader, inventory: InventoryReader, people: ResponsiblePeopleReader, engine: DocxTemplateEngine); forDocument(input: { templateId: string; documentId: string }): Promise<Result<TemplateAutofillDto, TemplateFailure>> }`.

- [ ] **Step 1: Написати падаючі тести**

Фікстури — `tests/support/operation-fixture.ts`, `create-documents.ts`, `create-references.ts`, `docx-fixture.ts`. Шаблон: поля `{Здав}`, `{Склад}`, `{Дата}`, список `{#Позиції}{Назва}{Кількість}{/Позиції}`; учасник «Здав»; типи `RESPONSIBLE_PERSON`, `LOCATION`, `DATE`, `INVENTORY_NAME`, `OPERATION_QUANTITY`.

```ts
it('returns the operations of the document ranked by coverage with targets, holders and line items', async () => {
  // document D is the basis of a posted OUTGOING (one side) and a draft TRANSFER (two sides)
  const result = await queries.forDocument({ templateId, documentId: D });
  expect(result.ok && result.value.operations.map((operation) => operation.id)).toEqual([
    outgoingId,
    transferId,
  ]);
  expect(result.ok && result.value.operations[0].lines[0]).toMatchObject({
    item: { inventoryNumber: 'INV-1' },
    quantityMilli: 3000,
  });
  expect(result.ok && result.value.operations[0].roles[0]).toMatchObject({
    status: 'FILLED',
    chosen: 'SOURCE',
  });
});
it('puts the operation of the last generated file of this template and document first', async () => {});
it('returns no operations for a document that is no operation basis', async () => {
  expect(await queries.forDocument({ templateId, documentId: lonelyDocumentId })).toEqual({
    ok: true,
    value: { documentDate: null, operations: [] },
  });
});
it('refuses an unknown document with CATALOG_RECORD_NOT_FOUND', async () => {});
it('resolves a deactivated person and an archived card of an operation', async () => {});
it('reads the cards of an operation with 250 lines', async () => {
  expect(result.ok && result.value.operations[0].lines).toHaveLength(250);
});
it('applies saved choices of the same operation type only', async () => {
  // a saved DESTINATION for «Здав» under transfer type A: FILLED on an A operation, CHOOSE on a type B transfer
});
```

Run: `pnpm vitest run tests/integration/template-autofill-queries.test.ts`
Expected: FAIL.

- [ ] **Step 2: Реалізувати reader**

Запити: операції документа з `operation_types.name` і `primitive` та назвами місць (для механізмів стану тримач — у `source`); рядки всіх цих операцій одним запитом `WHERE operation_id IN (…)`; збережені вибори — `UNION ALL` з `document_template_role_sides` (через `document_template_roles.template_id`) і `document_template_field_sources`; остання операція-джерело — `generated_documents` ⋈ `generated_document_operations` за `created_at DESC`. Усе через `readOrStorageFailure`.

- [ ] **Step 3: Реалізувати `forDocument`**

Шаблон і форма — як у `DocumentTemplateQueries.getTemplate`; `autofillTargetsOf`; картки — `inventory.search(normalizeInventorySearch({ query: '', ids: chunk, limit: chunk.length, offset: 0, state: 'ALL' }))` шматками по 200; особи — `people.listPeople({ includeInactive: true })`; збережені вибори фільтруються за `operationTypeId` кожної операції; `resolveOperationAutofill`, потім `rankAutofillOperations(…, lastSourceOperation)`.

- [ ] **Step 4: Підключити в `main`**

`createDocumentTemplatesModule` створює `autofill: new TemplateAutofillQueries(new SqliteDocumentTemplateReader(context.sqlite), new SqliteTemplateAutofillReader(context.sqlite), new SqliteInventoryReader(context.sqlite), new SqliteResponsiblePeopleReader(context.sqlite), engine)` — повторне використання читачів інших фіч, як у модулі `labels`; реєстрація каналу — один рядок.

- [ ] **Step 5: Тести, гейт і коміт**

Run: `pnpm vitest run tests/integration/template-autofill-queries.test.ts tests/integration/ipc-handlers.test.ts && pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

```bash
git add src tests
git commit -m "feat(document-templates): read operation autofill for a document"
```

---

### Task 6: Запис — вибори й операція-джерело в `GenerateDocument`

**Files:**

- Modify: `src/shared/document-templates/contract.ts` (`generatedDocumentGenerateRequestSchema`)
- Modify: `src/application/document-templates/ports.ts`, `failures.ts`, `generate-document.ts`
- Create: `src/infrastructure/database/document-templates/sqlite-template-autofill-writer.ts`
- Modify: `src/main/modules/document-templates.ts`
- Test: `tests/integration/document-templates-flow.test.ts`

**Interfaces:**

- Consumes: `GenerationSource`, `checkGenerationSource`, `autofillTargetsOf` (Task 4).
- Produces:

```ts
const holderSideSchema = z.enum(['SOURCE', 'DESTINATION']);
const generationSourceSchema = z.strictObject({
  operationId: identifierSchema,
  roleSides: z.array(z.strictObject({ roleId: identifierSchema, side: holderSideSchema })).max(100),
  fieldSources: z
    .array(
      z.strictObject({
        field: z.string().min(1).max(500),
        source: z.enum(['SOURCE', 'DESTINATION', 'OPERATION_DATE', 'DOCUMENT_DATE']),
      }),
    )
    .max(100),
});
export type GenerationSourceRequest = z.infer<typeof generationSourceSchema>;
// generatedDocumentGenerateRequestSchema gains `source: generationSourceSchema.nullable()`

export interface TemplateAutofillWriter<Transaction> {
  findOperation(
    transaction: Transaction,
    input: { operationId: string },
  ): { operationTypeId: string; documentId: string | null } | null;
  /** Inserts or replaces the choice of each role and field for this template and operation type. */
  saveChoices(
    transaction: Transaction,
    input: { templateId: string; operationTypeId: string; source: GenerationSource },
  ): void;
  recordSourceOperation(
    transaction: Transaction,
    input: { generatedDocumentId: string; operationId: string },
  ): void;
}
// TemplateFailure gains { code: 'GENERATION_SOURCE_INVALID'; message: 'Операцію-джерело не знайдено серед операцій документа' }
// new GenerateDocument(transactions, templates, generated, autofill: TemplateAutofillWriter<Transaction>, engine)
// generate(input: { templateId; values; title; documentId; source: GenerationSourceRequest | null })
```

- [ ] **Step 1: Написати падаючі тести**

```ts
it('stores the file, the chosen sides and the source operation in one transaction', async () => {
  const result = await generation.generate({
    templateId,
    values,
    title: 'Накладна',
    documentId: D,
    source: {
      operationId: transferId,
      roleSides: [{ roleId, side: 'SOURCE' }],
      fieldSources: [{ field: 'Склад', source: 'DESTINATION' }],
    },
  });
  expect(rows('document_template_role_sides')).toEqual([
    { role_id: roleId, operation_type_id: transferTypeId, side: 'SOURCE' },
  ]);
  expect(rows('document_template_field_sources')).toEqual([
    {
      template_id: templateId,
      operation_type_id: transferTypeId,
      field_name: 'Склад',
      source: 'DESTINATION',
    },
  ]);
  expect(rows('generated_document_operations')).toEqual([
    { generated_document_id: result.ok && result.value.id, operation_id: transferId },
  ]);
});
it('refuses a source operation that is not the basis of the document and writes nothing', async () => {
  expect(result).toEqual({
    ok: false,
    error: {
      code: 'GENERATION_SOURCE_INVALID',
      message: 'Операцію-джерело не знайдено серед операцій документа',
    },
  });
  expect(count('generated_documents')).toBe(0);
  expect(count('document_template_role_sides')).toBe(0);
});
it('refuses a source without a document', async () => {});
it('refuses a deleted source operation and writes nothing', async () => {});
it('refuses a side for a role of another template', async () => {});
it('replaces an earlier choice for the same template and operation type', async () => {});
it('drops the choices with the template and the source link with the operation', async () => {
  // delete the template → role_sides and field_sources are empty;
  // delete the draft source operation → generated_document_operations is empty, the file stays
});
it('generates as before without a source', async () => {});
```

Run: `pnpm vitest run tests/integration/document-templates-flow.test.ts`
Expected: FAIL.

- [ ] **Step 2: Реалізувати**

У `generate`, після перевірки документа: якщо `source !== null`, то `documentId` не `null`, `findOperation` повертає операцію з тим самим `documentId`, а `checkGenerationSource({ targets: autofillTargetsOf(…), source })` істинний; інакше `err(GENERATION_SOURCE_INVALID)` до будь-якого запису. Після `generated.insert` — `saveChoices` і `recordSourceOperation`. Writer: `INSERT … ON CONFLICT (…) DO UPDATE SET side = excluded.side` і `source = excluded.source`.

- [ ] **Step 3: Тести, гейт і коміт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

```bash
git add src tests
git commit -m "feat(document-templates): remember the chosen sides and the source operation"
```

---

### Task 7: Renderer — дані, модель і стан форми

**Обов’язкові уточнення UX до кроків нижче:**

- Застосування джерела має стан `idle | applying | failed`, окремий від стану читання запиту; «Сформувати» недоступне лише під час застосування/формування, а не через порожні поля. Не дублювати цей стан паралельними boolean.
- `FormProvider` створює `GenerationForm`, а `useOperationAutofill` викликає вкладений компонент під провайдером. Виклик `useFormContext` у самому компоненті, що лише повертає провайдер, не працює. Форму та інфлекцію не монтувати вдруге.
- Зміна операції готує результат до застосування; запізнілі відповіді відмінювання ігноруються після нового вибору, ручного режиму або демонтування. Перед записом перевіряти, що клітинка не змінена користувачем за час очікування. Лічильник сесії застосування належить екземпляру хука, не модулю. Відмова відмінювання не видається за успішне завершення всього автозаповнення.
- Захист ручних значень включає явний вибір особи/майна, а не лише `hasManualText`: ручний picker також створює `source.result`, тож рівність тексту останній підстановці не доводить автоматичне походження. Ручні клітинки й рядки не видаляються при зміні джерела. Ті самі правила застосовуються до `choose` і `selectOperation`.
- Для збереженого рядка з ручними правками очищуються старі автоматичні клітинки; рядок перестає вважатися рядком поточного джерела. Нові рядки додаються окремо, без тихого об’єднання за inventoryId: одна картка може траплятися в кількох рядках операції. Ручний вибір іншої картки не змінює кількість операції; поруч із кількістю видно її походження.
- Стан уваги й лічильники обчислюються з резолвера та поточних значень RHF, не з початкового DTO самостійно. Порожній реквізит не стає фактично заповненим полем лише через `source.result === ''`. Не створювати другу копію текстів у hook state.

**Files:**

- Modify: `src/features/document-templates/api/document-template-api.ts`
- Create: `src/features/document-templates/model/operation-autofill.ts`
- Modify: `src/features/document-templates/model/generation-form-schema.ts`
- Modify: `src/features/document-templates/ui/GenerationForm/useGenerationInflection.ts`, `useRolePick.ts`
- Create: `src/features/document-templates/ui/GenerationForm/useOperationAutofill.ts`

**Interfaces:**

- Consumes: `TemplateAutofillDto`, `GenerationSourceRequest` (Tasks 5, 6); `inventoryValue`, `isInventoryKind`; `formatDate` і `formatQuantityNumber` з `renderer/lib`.
- Produces:

```ts
// api
export function useTemplateAutofillQuery(input: {
  readonly templateId: string;
  readonly documentId: string | null;
}): UseQueryResult<TemplateAutofillDto>;
// key templateKeys.autofill(templateId, documentId), enabled only with a documentId;
// useGenerateDocumentMutation invalidates the templateKeys.autofill prefix on success

// model/operation-autofill.ts
export type TemplateSettings = Pick<
  DocumentTemplateDetailsDto,
  'fieldKinds' | 'fieldCases' | 'roles' | 'fieldRoles'
>;
export type AutofillTargetKey =
  `role:${string}` | `location:${string}` | `date:${string}` | 'inventory' | `list:${string}`;
/** INCOMING { DESTINATION: 'Надходить до' }, TRANSFER { SOURCE: 'Звідки', DESTINATION: 'Куди' },
 * OUTGOING { SOURCE: 'Вибуває з' }, COMMISSION and DECOMMISSION { SOURCE: 'Тримач' } */
export const holderSideLabels: Readonly<
  Record<MovementPrimitive, Readonly<Partial<Record<HolderSideDto, string>>>>
>;
export const dateSourceLabels: Readonly<Record<DateSourceDto, string>>; // 'Дата операції', 'Дата документа'
/** «Видача в підрозділ · 12.10.2026 — заповнить 5 з 6»; a draft adds « · чернетка» after the date. */
export function operationOptionLabel(operation: AutofillOperationDto): string;
/** «Звідки: Петренко П. П. · Склад №2» for a role, «Куди: 1 рота» for a location field. */
export function holderOptionLabel(input: {
  primitive: MovementPrimitive;
  holder: AutofillHolderDto;
  withPerson: boolean;
}): string;
export const missingExplanations: Readonly<
  Record<'ROLE' | 'LOCATION' | 'INVENTORY' | 'LIST', string>
>;
// 'В операції не вказано відповідальну особу.', 'В операції не вказано місце зберігання.',
// 'В операції не вказано майно.', 'В операції немає майна.'
/** ['Рядків з операції: 24', 'У 3 рядків не заповнено «Категорія»'] — rows with fromOperation, inventory columns only. */
export function operationRowsNotice(input: {
  columns: readonly string[];
  kinds: readonly TemplateFieldKind[];
  rows: readonly GenerationRow[];
}): readonly string[];
/** `null` without `autofill.operationId`; a role or field choice goes only while every cell it fills is still an operation value. */
export function toGenerationSource(input: {
  form: TemplateFormDto;
  settings: TemplateSettings;
  values: GenerationFormValues;
}): GenerationSourceRequest | null;

// generation-form-schema.ts
// cellSchema gains fromOperation: z.boolean(); a list row gains fromOperation: z.boolean();
// the root gains autofill: z.object({ operationId: z.string().nullable(), choices: z.record(z.string(), z.string()) })
export function isOperationValue(cell: {
  readonly value: string;
  readonly source: InflectionSource | null;
  readonly fromOperation: boolean;
}): boolean; // fromOperation && !hasManualText(cell)

// useGenerationInflection: fillRole(input: { cells; subject; origin: 'OPERATION' | 'MANUAL' }); every write sets `${path}.fromOperation`

// ui/GenerationForm/useOperationAutofill.ts
export function useOperationAutofill(input: {
  readonly form: TemplateFormDto;
  readonly settings: TemplateSettings;
  readonly autofill: TemplateAutofillDto | undefined;
}): {
  readonly selected: AutofillOperationDto | null;
  selectOperation(operationId: string): Promise<void>;
  fillManually(): void; // the caller has confirmed «Заповнити вручну?»
  choose(key: AutofillTargetKey, option: string): Promise<void>;
  readonly savedChoicesRevealed: boolean;
  revealSavedChoices(): void;
};
```

- [ ] **Step 1: API і модель**

Реалізувати хук запиту й чисті функції моделі за інтерфейсами. `initialGenerationFormValues` ставить `fromOperation: false` і `autofill: { operationId: null, choices: {} }`; `toGenerationValues` нових полів не надсилає; `submit` у `GenerationForm` передає `source: toGenerationSource(…)`.

- [ ] **Step 2: Позначка походження**

`fillRole` і записи дати, місця й рядків пишуть `fromOperation`; `useRolePick` передає `origin: 'MANUAL'`.

- [ ] **Step 3: `useOperationAutofill`**

`selectOperation(id)`:

1. очищує кожну клітинку з `isOperationValue` (`value: ''`, `source: null`, `fromOperation: false`) і прибирає рядки списків із `fromOperation`, де немає ручних клітинок;
2. пише `autofill.operationId` і `choices` з `chosen` цілей у стані `FILLED`;
3. заповнює кожну ціль із вибором, пропускаючи клітинки з ручними правками: учасник — `fillRole({ subject: { kind: 'PERSON', person }, origin: 'OPERATION' })` і `rolePicks[roleId]`; місце — `locationName`; дата — `formatDate` дати операції або документа; майно поза списками — `inventoryValue` і `formatQuantityNumber`; список — рядок на кожен рядок операції з `rolePicks: { inventory: item.id }` і `fromOperation: true`.

`choose` пише вибір і заповнює лише цю ціль; `fillManually` виконує крок 1 і ставить `operationId: null`. `savedChoicesRevealed` — ефемерний `useState` хука. Хук читає форму через `useFormContext`.

- [ ] **Step 4: Гейт і коміт**

Run: `pnpm typecheck && pnpm lint`
Expected: чисто.

```bash
git commit -am "feat(document-templates): fill the generation form from an operation"
```

---

### Task 8: Renderer — вибір джерела, блок уваги, теги

**Обов’язковий контракт подання:** `docs/spec.md` §8.8 «Подання автозаповнення». Він уточнює тексти й стани кроків нижче; старі короткі приклади підписів у плані не є альтернативним UI.

**Додаткові наявні файли в області зміни:** `GenerationSummary.tsx` (уточнення назви лічильника й busy-стан кнопки), `RolesCard.tsx` (зміна джерела учасника), `GenerateFromTemplateModal.tsx` (видимі назви шаблону й документа). Контекст документа брати з наявного DTO/feature API; не розширювати `GenerationForm` пропсами транспорту чи навігації. Для нового вкладеного компонента під провайдером перед створенням визначити власника, відповідальність, залежності й вузький API за CLAUDE.md.

- Джерело та увага займають повну ширину над існуючою сіткою, без нового крокового майстра. У модалці за ширини вікна 1024 px усі дії доступні, прокручується вміст і таблиця, а не все вікно горизонтально. Використати Ant Design props, theme tokens і локальний CSS Module.
- Підпис джерела — «Заповнити з операції». Варіанти мають явні «Чернетка» / «Проведена», тип, дату, доступне покриття; однакові варіанти розрізняються сторонами та часом створення. Для дат показати значення, для однакових карток — номер рядка та кількість з одиницею. Протокольні ID не показувати.
- Замість другого «Заповнено» показати «З операції: N із M блоків» з поясненням одиниці; існуючий підсумок назвати «Заповнені поля: X із Y». Нульове покриття пояснити на місці. Не змінювати ранжування чи доменний розрахунок покриття.
- Блок уваги показує вибір на місці, не дублює текстових редакторів. Для `MISSING` кнопка «Заповнити вручну» фокусує наявне поле/picker. Після вибору контроль зберігає місце й фокус; джерело можна змінити повторно, зокрема для автоматичного єдиного кандидата. Ручне заповнення прибирає стан невирішеності, часткове — вказує на порожні поля. Заголовок при перегляді вже зроблених виборів — «Джерела заповнення», щоб вирішені цілі не називались проблемами.
- Копірайт збережених виборів — «Використано попередній вибір сторін і дат» + «Переглянути й змінити»; пояснити, що новий вибір запам’ятається після формування. Відкриття перегляду не змінює значень.
- Помилка читання джерел — inline-повідомлення з «Повторити» та «Заповнювати вручну», без дублюючого toast. Повтор не затирає введене. Початкове застосування лише один раз у чистій формі; refetch та повернення з ручного режиму самі його не запускають. Якщо запит завершився після початку вводу, показати пропозицію обрати джерело явно.
- Зміна операції після ручних правок показує повідомлення про їх збереження й необхідність перевірити відповідність. Підтвердження ручного режиму: «Значення з операції буде очищено, незмінені рядки операції — прибрано. Ручні правки залишаться». Скасування повністю зберігає стан. Для `GENERATION_SOURCE_INVALID` зберегти тексти, показати помилку біля джерела й запропонувати оновити операції або перейти в ручний режим; автоматичної повторної генерації немає.
- Таблиці мають компактне походження клітинок і явну позначку збережених ручних рядків; показувати попередження про відсутні реквізити з номером/переходом до відповідних рядків. «Сформувати» лишається доступним за неповних значень. Нові елементи мають видимі підписи, доступні назви, `aria-describedby` для пояснень, повідомлення стану без перехоплення фокуса; позначки доступні без hover.

**Files:**

- Create: `src/features/document-templates/ui/GenerationForm/AutofillSourceBar.tsx`, `AutofillAttentionCard.tsx`, `OperationValueTag.tsx`
- Modify: `src/features/document-templates/ui/GenerationForm/GenerationForm.tsx`, `GenerationFieldsCard.tsx`, `GenerationListTable.tsx`, `GenerationForm.module.css`

**Interfaces:**

- Consumes: Task 7.
- Produces: `GenerationForm` загортає вміст у `FormProvider`; вкладений компонент під ним викликає `useTemplateAutofillQuery({ templateId, documentId })` і `useOperationAutofill`; нових пропсів `GenerationForm` немає.

- [ ] **Step 1: Застосування за замовчуванням**

Коли запит повернув операції, початкове джерело ще не обирали й форма не змінена, компонент під `FormProvider` один раз застосовує першу операцію: ефект на `autofill.data`, обробник через `useEffectEvent`. Це випадок `docs/rules/renderer.md` §8 «авторитетне значення приходить пізніше»: заповнення викликає IPC відмінювання. Самого `operationId === null` недостатньо: ручний режим також має null і не повинен повторно запускати автопідстановку. Поки запит іде — `Spin` «Завантаження операцій документа…» над полями; помилка — inline-стан із повтором і ручним режимом.

- [ ] **Step 2: `AutofillSourceBar`**

- `Select` з `operationOptionLabel` і варіантом «Заповнити вручну». Перед ручним режимом — `modal.confirm` із заголовком «Заповнити вручну?», текстом «Значення з операції буде очищено, ручні правки залишаться.», кнопками «Очистити» і «Скасувати».
- Поруч — «З операції: N із M блоків»: N — цілі, чиї клітинки зараз `isOperationValue`, M — `coverage.total`; пояснення блоку за §8.8 спеки.
- Для чернетки — `Alert type="warning"` «Операція ще не проведена, дані можуть змінитися.».
- Якщо хоч одна ціль має `fromSavedChoice` — рядок «Використано попередній вибір сторін і дат»; «Переглянути й змінити» — `Button type="link"`, що викликає `revealSavedChoices`, без перезаповнення форми.
- Без операцій компонент не показується.

- [ ] **Step 3: `AutofillAttentionCard`**

Картка «Потребують уваги» над `RolesCard`. Для цілей `CHOOSE` — підпис цілі й `Select` із контекстними значеннями за контрактом подання вище. Вибір викликає `choose`; обраний контроль залишається на місці. Режим «Джерела заповнення» дозволяє переглянути й змінити також `FILLED`, зокрема збережені вибори. Для `MISSING` — пояснення й фокусування ручного редактора. Початковий стан резолвера доповнюється поточними значеннями форми. Порожня картка не показується.

- [ ] **Step 4: Теги й підсумок списків**

`OperationValueTag({ path })` через `useFormContext` і `useWatch`: «з операції», коли `isOperationValue`; «змінено вручну», коли `fromOperation` і `hasManualText`; інакше нічого. Тег стоїть біля підпису поля в `GenerationFieldsCard`. `GenerationListTable` над таблицею показує рядки `operationRowsNotice`.

- [ ] **Step 5: Гейт і коміт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: чисто.

```bash
git commit -am "feat(document-templates): show the autofill source, attention block and value tags"
```

---

### Task 9: Ручне приймання і статус

**Додаткові сценарії приймання renderer (обов’язкові, без автоматизованих renderer-тестів):**

| Сценарій | Очікуваний результат |
| --- | --- |
| Перше відкриття: 1 операція, кілька, 0; відкриття з інструментів і «Сформувати ще раз» | Вибір лише в належному контексті; видимі шаблон і документ; ручні сценарії не отримують автопідстановку |
| Дві дати з однаковим значенням; однакові назви операцій; два рядки однієї картки з різними кількостями | Варіанти розрізняються за контекстом; дата показує і джерело, і значення; рядки не зливаються |
| Обрати сторону, змінити її ще раз, переглянути збережений вибір; заповнити MISSING вручну | Немає втрати фокуса, дубльованих редакторів і застарілого стану «потребує уваги» |
| Ручний текст та ручний picker → зміна операції; рядок з частковими ручними правками | Ручні значення збережені, старі автоматичні очищені; походження й лічильник рядків відповідають поточному джерелу |
| Повільне читання → ручний ввід; refetch; помилка читання → повтор або ручний режим | Пізні дані не перезаповнюють форму; помилка має дію на місці, введене збережене |
| Швидко A → B; зміна під час відмінювання; закриття під час запиту; відмова відмінювання | Запізніла відповідь не потрапляє в нову сесію; busy видно, формування не відправляє частково застосовану форму |
| Джерело видалили перед «Сформувати» | Тексти лишились; помилка біля джерела; можна обрати інше джерело або ручний режим |
| Порожній реквізит особи/категорія; 0 покриття; частково заповнена роль | Два лічильники мають різні зрозумілі підписи; відсутність даних пояснена; порожні поля не блокують формування |
| 1024×768 і ширше; довгі ПІБ/назви; 250 рядків | Уміщується модалка, дії досяжні, таблиці мають власний scroll; UI не зависає; немає сотень повних тегів, що розтягують колонки |
| Лише клавіатура; скасувати ручний режим; перевірити доступні назви | Зберігаються значення й фокус, усі вибори та пояснення доступні, стан зрозумілий без кольору |

Занести фактичні результати ручного приймання у статус лише після виконання; перевірка документів не є доказом, що UI вже реалізовано й перевірено.

**Files:**

- Modify: `docs/status.md`

- [ ] **Step 1: Ручне приймання в `pnpm start`**

На копії реальної бази штампа 5, не на робочій:

1. Запуск оновлює базу; поруч з'являється `property-accounting-before-schema-6-….sqlite`; дані, шаблони й сформовані файли на місці.
2. Відновлення `.pabak` штампа 5 на екрані «Дані й резервні копії» проходить.
3. У шаблоні накладної колонці «Кількість» ставиться «Майно: кількість в операції»; у ручній формі з «Інструментів» це звичайне поле.
4. Картка документа з однією операцією переміщення: «Здав», «Прийняв», «Звідки», «Куди» — у блоці «Потребують уваги»; «Дата» й «Позиції» заповнені; кількості збігаються з операцією.
5. Вибір сторін → «Сформувати» → наступний документ того самого типу операції відкривається з «З операції: 6 із 6 блоків» і рядком попереднього вибору; «Переглянути й змінити» відкриває списки без зміни текстів.
6. Ручна правка поля дає тег «змінено вручну»; зміна операції у виборі джерела це поле не чіпає.
7. Документ із двома операціями: за замовчуванням обрана та, з якої формували минулого разу; без минулого — з більшим покриттям.
8. Чернетка показує попередження; «Заповнити вручну» після підтвердження очищує лише значення з операції.
9. Документ без операцій і «Сформувати ще раз» працюють як раніше.

- [ ] **Step 2: Оновити `docs/status.md`**

Пункт «20. Заповнення шаблонів з операції» в §1 переводиться в `[x]` з переліком модулів, на які можна спиратись, результатом гейту й ручного приймання.

- [ ] **Step 3: Коміт**

```bash
git commit -am "docs(status): record template autofill from operations"
```
