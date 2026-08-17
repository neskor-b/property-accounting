# Document Configuration Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Landed. Do not execute — read for history only.** Verified on 2026-08-17: `src/infrastructure/database/create-schema.ts` is the single baseline DDL and carries `document_types`, `statuses`, `document_type_statuses`, `documents.is_signed`, `operation_types.basis_document_required` and the `operation_type_document_types` allowlist; `migrate.ts`, `schema.ts`, `drizzle.config.ts` and the `drizzle-orm` dependency are gone; `src/domain/document-types.ts`, `src/application/ports/document-type-repository.ts`, `src/application/use-cases/documents/manage-document-types.ts` and `src/infrastructure/database/sqlite-document-type-repository.ts` exist, with `tests/unit/document-types.test.ts`, `tests/integration/document-types.test.ts` and `tests/integration/ipc-handlers.test.ts` covering them.
>
> `AGENTS.md`, which Task 1 edits, was removed later in `d3e8a43`; those rules now live in `CLAUDE.md`, `docs/rules/backend.md` and `docs/rules/renderer.md`. The business specification edits from Task 1 did land and remain normative.

**Goal:** Make the chain "document → basis → movement of property" work end to end: user-configurable document types with required-field flags and a `causes movement` flag, registration requisites and a signed flag on the document, an allowlist of basis document types per operation type enforced at posting time.

**Architecture:** Document types leave the generic `ReferenceKind` mechanism and become their own aggregate (port + synchronous SQLite repository + `ManageDocumentTypes`), exactly mirroring the existing `ManageOperationTypes` precedent. Documents gain nullable `number`/`document_date` because their obligation now comes from the type, plus free-text registration requisites and one boolean `is_signed`. The migration chain is replaced by a single baseline DDL and Drizzle is removed, because the application has never shipped and no database exists to migrate.

**Tech Stack:** TypeScript, Electron, better-sqlite3 (raw SQL), Zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-08-14-document-configuration-design.md`
**Business spec:** `docs/superpowers/specs/2026-08-13-property-accounting-business-spec.md`
**Rules:** `AGENTS.md`, `docs/architecture.md`

## Scope

In scope: baseline schema, document type configuration, registration requisites, signed flag, basis-document allowlist and its enforcement in `PostOperation`, and the IPC boundary for all of the above.

Out of scope, deferred to later plans: every screen (`§8.1`, `§8.4`, `§8.5` of the business spec), the operation wizard, backups, the Excel migration script. **The renderer is not modified by this plan.** Existing renderer files must keep compiling and their tests must stay green.

Explicitly removed from the first iteration by the design document: signatory rows, document copies, the officials directory, the registers directory, the units directory, and the whole configuration-snapshot mechanism.

## Global Constraints

- All quantities are integers in milli-units (unit × 1000). All money is integers in kopiykas. Floating-point arithmetic is forbidden in `domain`, `application`, and `infrastructure`.
- The domain never imports React, Electron, Node.js, SQLite, or Zod.
- Expected failures return `Result<Value, Failure>` with a stable code. No thrown exceptions across architectural boundaries.
- Every user-facing message is Ukrainian. Copy the exact strings from this plan; do not invent new wording.
- IPC request schemas are `z.strictObject`. The renderer never imports from `src/domain`; it consumes `src/shared/contracts.ts`.
- Never generate DDL from user input. Configuration is rows in tables.
- Gate after every task: `pnpm typecheck && pnpm lint && pnpm test`. All three must be clean before the commit that ends the task.
- Tests come before implementation. A step that says "run the test and watch it fail" is not optional — a test that passes before the implementation exists is a broken test.

---

## Task 1: Align the written specifications

The business specification is normative and currently contradicts this plan (it mandates signatories, copies, and the configuration snapshot). `AGENTS.md` states: *"If they conflict, stop and resolve the conflict explicitly before implementing."* This task resolves it. No code changes.

**Files:**
- Modify: `docs/superpowers/specs/2026-08-13-property-accounting-business-spec.md`
- Modify: `AGENTS.md`
- Modify: `docs/architecture.md`

**Interfaces:**
- Consumes: `docs/superpowers/specs/2026-08-14-document-configuration-design.md` §2 (the deviation table).
- Produces: a business specification that later tasks can be checked against without contradiction.

- [ ] **Step 1: Rewrite the affected business-spec sections**

In `2026-08-13-property-accounting-business-spec.md`:

- `§5.2`: delete the rows «обов'язкові підписанти» and «примірники» from the document-type form table. Keep назва, «чи спричиняє рух майна», «обов'язкові реквізити», «допустимі статуси та їх порядок», «завершальні статуси», «активний».
- `§5.3`: replace the whole section with:

```markdown
### 5.3. Підписи

Документ має одну ознаку «підписано», що означає «усі потрібні підписи зібрано». Окремого довідника посадових осіб і чекліста підписантів у першій версії немає.

Незібраний підпис показується на картці документа й потрапляє в перелік на головному екрані. **Він не блокує ані зміну статусу, ані проведення операції.** Система є реєстром фактів, а не workflow-двигуном.
```

- `§5.4`: replace the whole section with:

```markdown
### 5.4. Примірники документа

Облік примірників не входить до першої версії. Факт повернення підписаного примірника відображається ознакою «підписано» на документі.
```

- `§5.6`: remove «посадові особи (підписанти)», «журнали реєстрації» and «одиниці виміру» from the list of reference books. The remaining list is «місця зберігання» and «матеріально відповідальні особи». Add one sentence: «Журнал реєстрації, книга обліку, аркуш і одиниця виміру зберігаються текстом, а не довідником.»
- `§5.7`: replace the whole section with:

```markdown
### 5.7. Конфігурація і вже створені документи

Конфігурація типу складається з посилань: назва типу, статуси та маршрут оновлюються всюди, включно з уже створеними документами. Знімка конфігурації в першій версії немає, бо копіювалися саме підписанти й примірники, яких немає.
```

- `§6.1`: in the requisites table replace the rows «підписи» and «примірники» with a single row `| підписано | ні | ознака «усі підписи зібрано» |`, and add rows `| журнал реєстрації | налаштовується типом | текст |` (replacing the reference-book wording) and keep «номер запису в журналі» and «дата реєстрації».
- `§8.1`: the reminder lists become exactly three: «документи без позначки «підписано»», «підписані документи без проведеної операції», «документи без завершального статусу».
- `§8.4`: remove «чекліст підписів», «чекліст примірників» and «позначку, якщо документ створено за попередньою конфігурацією» from the document card; add «ознаку «підписано»».
- `§12`: replace decisions 11, 13, 16, 17 with:

```markdown
| 11 | Облік примірників документа | Не входить до першої версії | Повернення підписаного примірника відображається ознакою «підписано» |
| 13 | Посадові особи | Окремого довідника немає в першій версії | Підписи фіксуються однією ознакою на документі |
| 16 | Зміна конфігурації і старі документи | Знімка немає; конфігурація складається з посилань | Копіювалися саме підписанти й примірники, яких немає |
| 17 | Обов'язкові підписи | Одна ознака «підписано»; попереджає, не блокує | Жорстке блокування призвело б до обходу системи |
```

- `§15`: in acceptance criterion 4 replace «вести його підписи та примірники» with «вести його ознаку «підписано»». Delete criterion 7's mention of «які документи зависли на складі» and replace with «які документи не підписані, які підписані без проведення».

- [ ] **Step 2: Update `AGENTS.md`**

In the "Stack — who owns what" table, replace the persistence row with:

```markdown
| Persistence | SQLite (`better-sqlite3`) | Raw SQL. No ORM — Drizzle was removed because no repository used it |
```

In "Core vs configurable layer", replace the bullet

> - On document creation, snapshot the required signatories and copies into the document (JSON column). Type name, position names, and statuses stay as references. Changing configuration must never alter an already created document.

with

```markdown
- Configuration is referenced, never copied. Renaming a document type or a status shows everywhere, including on documents created earlier. There is no configuration snapshot in the first iteration.
- The schema is a single baseline DDL in `src/infrastructure/database/create-schema.ts`. There is no migration chain until the first release: the database is recreated and re-imported from Excel instead.
```

Replace the last bullet of that section ("Signature and copy checklists warn...") with:

```markdown
- The `is_signed` flag on a document warns. It never blocks posting an operation or changing a status.
```

- [ ] **Step 3: Update `docs/architecture.md`**

Find the section that justifies Drizzle and the migration chain. Replace the Drizzle justification with a short paragraph stating that Drizzle was removed on 2026-08-14 because every repository uses raw `better-sqlite3` SQL and the Drizzle schema was a second, unused description of the same tables. Replace the migration-chain justification with a paragraph stating that until the first release the schema is a single baseline DDL, and that migrations resume once real data exists on a user's machine.

- [ ] **Step 4: Verify nothing else contradicts**

Run: `grep -rn "підписант\|примірник\|знімок\|довідник посадових\|Drizzle" docs/ AGENTS.md`
Expected: every remaining hit is either inside `2026-08-14-document-configuration-design.md` (which documents the deviation on purpose) or a historical plan under `docs/superpowers/plans/` (historical documents are not rewritten).

- [ ] **Step 5: Commit**

```bash
git add docs/ AGENTS.md
git commit -m "docs: align specifications with the simplified document layer"
```

---

## Task 2: Replace the migration chain with a baseline schema and remove Drizzle

Shape-preserving refactor: the database this task produces is byte-for-byte the same set of tables, indexes and triggers as the six migrations produce today. Only the mechanism changes. Doing shape changes in the same task would make a failure ambiguous.

**Files:**
- Create: `src/infrastructure/database/create-schema.ts`
- Delete: `src/infrastructure/database/migrate.ts`
- Delete: `src/infrastructure/database/schema.ts`
- Delete: `drizzle.config.ts`
- Modify: `src/infrastructure/database/connection.ts`
- Modify: `package.json` (remove the `drizzle-orm` dependency)
- Test: `tests/integration/database-schema.test.ts`

**Interfaces:**
- Produces: `createSchema(sqlite: BetterSqlite3.Database): void` and `SCHEMA_STAMP: number` from `src/infrastructure/database/create-schema.ts`. `DatabaseContext` loses its `db` field and keeps `{ sqlite, close }`.

- [ ] **Step 1: Write the failing tests for the new module**

Add to `tests/integration/database-schema.test.ts` (keep the existing imports; add `createSchema, SCHEMA_STAMP` from `../../src/infrastructure/database/create-schema` and drop the import from `../../src/infrastructure/database/schema`):

```ts
describe('baseline schema', () => {
  it('creates every table, index and trigger in one pass', () => {
    const sqlite = new BetterSqlite3(':memory:');
    createSchema(sqlite);

    const names = (sqlite
      .prepare("SELECT name FROM sqlite_master WHERE sql IS NOT NULL ORDER BY name")
      .all() as { name: string }[]).map((row) => row.name);

    expect(names).toEqual(expect.arrayContaining([
      'balances',
      'documents',
      'document_links',
      'document_type_statuses',
      'document_types',
      'inventory_items',
      'locations',
      'operation_lines',
      'operation_types',
      'operations',
      'responsible_people',
      'statuses',
      'balance_named_holder_unique',
      'balance_unassigned_holder_unique',
      'inventory_number_unique',
      'operation_type_name_unique',
      'operation_posted_at_insert_valid',
      'operation_posted_at_update_valid',
    ]));
    sqlite.close();
  });

  it('stamps the schema and is idempotent on reopen', () => {
    const sqlite = new BetterSqlite3(':memory:');
    createSchema(sqlite);
    createSchema(sqlite);

    const stamp = sqlite
      .prepare("SELECT value FROM app_metadata WHERE key = 'schema_stamp'")
      .get() as { value: string } | undefined;

    expect(stamp?.value).toBe(String(SCHEMA_STAMP));
    sqlite.close();
  });

  it('refuses to open a database stamped by a newer application', () => {
    const sqlite = new BetterSqlite3(':memory:');
    createSchema(sqlite);
    sqlite
      .prepare("UPDATE app_metadata SET value = ? WHERE key = 'schema_stamp'")
      .run(String(SCHEMA_STAMP + 1));

    expect(() => createSchema(sqlite)).toThrow(/несумісн/);
    sqlite.close();
  });

  it('declares a boolean check for every active flag', () => {
    const sqlite = new BetterSqlite3(':memory:');
    createSchema(sqlite);

    const tablesWithActiveFlag = (sqlite
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND sql LIKE '%is_active%'")
      .all() as { name: string; sql: string }[]);

    expect(tablesWithActiveFlag.length).toBeGreaterThan(0);
    for (const table of tablesWithActiveFlag) {
      expect(table.sql, table.name).toMatch(/is_active IN \(0, 1\)/);
    }
    sqlite.close();
  });
});
```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `pnpm vitest run --dir tests integration/database-schema.test.ts`
Expected: FAIL — `Cannot find module '../../src/infrastructure/database/create-schema'`.

- [ ] **Step 3: Write `create-schema.ts`**

Create `src/infrastructure/database/create-schema.ts`. `SCHEMA_STAMP` is `1`: the stamp is a compatibility marker for backups, not a migration counter.

```ts
import type BetterSqlite3 from 'better-sqlite3';

export const SCHEMA_STAMP = 1;

const STAMP_KEY = 'schema_stamp';

const baseline = `
  CREATE TABLE IF NOT EXISTS app_metadata (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );

  CREATE TABLE inventory_items (
    id TEXT PRIMARY KEY NOT NULL,
    inventory_number TEXT NOT NULL,
    name TEXT NOT NULL,
    unit TEXT NOT NULL,
    unit_price_minor INTEGER NOT NULL
      CONSTRAINT inventory_unit_price_integer
        CHECK (typeof(unit_price_minor) = 'integer')
      CONSTRAINT inventory_unit_price_nonnegative CHECK (unit_price_minor >= 0),
    book_number TEXT,
    sheet TEXT,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE UNIQUE INDEX inventory_number_unique
    ON inventory_items(inventory_number);

  CREATE TABLE locations (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE responsible_people (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE document_types (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE statuses (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE document_type_statuses (
    document_type_id TEXT NOT NULL REFERENCES document_types(id),
    status_id TEXT NOT NULL REFERENCES statuses(id),
    sort_order INTEGER NOT NULL
      CONSTRAINT document_type_status_order_nonnegative CHECK (sort_order >= 0),
    is_final INTEGER NOT NULL DEFAULT 0
      CONSTRAINT document_type_status_is_final_boolean CHECK (is_final IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (document_type_id, status_id),
    UNIQUE (document_type_id, sort_order)
  );

  CREATE TABLE documents (
    id TEXT PRIMARY KEY NOT NULL,
    document_type_id TEXT NOT NULL,
    number TEXT NOT NULL,
    document_date TEXT NOT NULL,
    status_id TEXT NOT NULL,
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (document_type_id, status_id)
      REFERENCES document_type_statuses(document_type_id, status_id)
  );

  CREATE TABLE document_links (
    source_document_id TEXT NOT NULL REFERENCES documents(id),
    target_document_id TEXT NOT NULL REFERENCES documents(id),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (source_document_id, target_document_id),
    CONSTRAINT document_link_distinct_documents
      CHECK (source_document_id <> target_document_id)
  );

  CREATE TABLE operation_types (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    primitive TEXT NOT NULL
      CONSTRAINT operation_type_primitive_valid
        CHECK (primitive IN ('INCOMING', 'TRANSFER', 'OUTGOING')),
    basis_document_required INTEGER NOT NULL DEFAULT 0
      CONSTRAINT operation_type_basis_document_required_boolean
        CHECK (basis_document_required IN (0, 1)),
    is_active INTEGER NOT NULL DEFAULT 1
      CONSTRAINT operation_type_is_active_boolean CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE UNIQUE INDEX operation_type_name_unique ON operation_types(name);

  CREATE TABLE operations (
    id TEXT PRIMARY KEY NOT NULL,
    operation_type_id TEXT NOT NULL REFERENCES operation_types(id),
    state TEXT NOT NULL CONSTRAINT operation_state_valid
      CHECK (state IN ('DRAFT', 'POSTED')),
    operation_date TEXT NOT NULL,
    document_id TEXT REFERENCES documents(id),
    note TEXT,
    source_location_id TEXT REFERENCES locations(id),
    source_person_id TEXT REFERENCES responsible_people(id),
    destination_location_id TEXT REFERENCES locations(id),
    destination_person_id TEXT REFERENCES responsible_people(id),
    posted_at TEXT,
    edited_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TRIGGER operation_posted_at_insert_valid
  BEFORE INSERT ON operations
  WHEN (NEW.state = 'POSTED' AND NEW.posted_at IS NULL)
    OR (NEW.state = 'DRAFT' AND NEW.posted_at IS NOT NULL)
  BEGIN
    SELECT RAISE(ABORT, 'operation posted_at must match state');
  END;

  CREATE TRIGGER operation_posted_at_update_valid
  BEFORE UPDATE OF state, posted_at ON operations
  WHEN (NEW.state = 'POSTED' AND NEW.posted_at IS NULL)
    OR (NEW.state = 'DRAFT' AND NEW.posted_at IS NOT NULL)
  BEGIN
    SELECT RAISE(ABORT, 'operation posted_at must match state');
  END;

  CREATE TABLE operation_lines (
    id TEXT PRIMARY KEY NOT NULL,
    operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
    inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
    quantity_milli INTEGER NOT NULL
      CONSTRAINT operation_line_quantity_integer
        CHECK (typeof(quantity_milli) = 'integer')
      CONSTRAINT operation_line_quantity_positive CHECK (quantity_milli > 0),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE balances (
    inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
    location_id TEXT NOT NULL REFERENCES locations(id),
    responsible_person_id TEXT REFERENCES responsible_people(id),
    quantity_milli INTEGER NOT NULL
      CONSTRAINT balance_quantity_integer
        CHECK (typeof(quantity_milli) = 'integer')
      CONSTRAINT balance_quantity_nonnegative CHECK (quantity_milli >= 0),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE UNIQUE INDEX balance_named_holder_unique
    ON balances(inventory_item_id, location_id, responsible_person_id)
    WHERE responsible_person_id IS NOT NULL;

  CREATE UNIQUE INDEX balance_unassigned_holder_unique
    ON balances(inventory_item_id, location_id)
    WHERE responsible_person_id IS NULL;
`;

function readStamp(sqlite: BetterSqlite3.Database): number | null {
  const row = sqlite
    .prepare('SELECT value FROM app_metadata WHERE key = ?')
    .get(STAMP_KEY) as { value: string } | undefined;
  return row ? Number(row.value) : null;
}

/**
 * The application has not shipped, so there is no migration chain: the schema
 * is created once in its final shape. The stamp is a compatibility marker for
 * backups, not a version counter.
 */
export function createSchema(sqlite: BetterSqlite3.Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS app_metadata (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  const stamp = readStamp(sqlite);
  if (stamp !== null && stamp !== SCHEMA_STAMP) {
    throw new Error(
      'База даних несумісна з цією версією застосунку. Створіть нову базу.',
    );
  }
  if (stamp === SCHEMA_STAMP) {
    return;
  }

  sqlite.transaction(() => {
    sqlite.exec(baseline);
    sqlite
      .prepare('INSERT INTO app_metadata (key, value) VALUES (?, ?)')
      .run(STAMP_KEY, String(SCHEMA_STAMP));
  })();
}
```

- [ ] **Step 4: Rewire `connection.ts`**

Replace the Drizzle wiring. The whole file becomes:

```ts
import BetterSqlite3 from 'better-sqlite3';
import { createSchema } from './create-schema';

const DATABASE_BUSY_TIMEOUT_MILLISECONDS = 5_000;

export interface DatabaseContext {
  sqlite: BetterSqlite3.Database;
  close(): void;
}

function configureConnection(sqlite: BetterSqlite3.Database): void {
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('synchronous = FULL');
  sqlite.pragma(`busy_timeout = ${DATABASE_BUSY_TIMEOUT_MILLISECONDS}`);
}

export function openDatabase(path: string): DatabaseContext {
  const sqlite = new BetterSqlite3(path);

  try {
    configureConnection(sqlite);
    createSchema(sqlite);

    return {
      sqlite,
      close: () => {
        if (sqlite.open) {
          sqlite.close();
        }
      },
    };
  } catch (error) {
    sqlite.close();
    throw error;
  }
}
```

- [ ] **Step 5: Delete the old machinery and its tests**

```bash
git rm src/infrastructure/database/migrate.ts src/infrastructure/database/schema.ts drizzle.config.ts
```

In `tests/integration/database-schema.test.ts` delete these four tests, which exist only to protect data that has never existed:

- `upgrades a populated v1 database without losing relational data`
- `refuses to certify a malformed pre-existing v4 finality column`
- `enforces integer storage after upgrading a v1 database`
- `preserves foreign-key and uniqueness policies when upgrading v1`

Also delete the test `rejects a schema version newer than this application supports` — it is replaced by `refuses to open a database stamped by a newer application` from Step 1. Replace every remaining `migrateDatabase(sqlite)` call in the file with `createSchema(sqlite)`, and every `schema_version` read with `schema_stamp`.

Rewrite the two remaining Drizzle-driven tests (`maps every persisted active flag to a boolean` and `rejects non-boolean integers for every active flag`) so they enumerate tables from `sqlite_master` instead of importing Drizzle table objects. The assertion stays the same: every table with an `is_active` column rejects the value `2` and returns `true`/`false` on read.

- [ ] **Step 6: Remove the dependency**

Run: `pnpm remove drizzle-orm`
Then: `grep -rn "drizzle" src tests package.json` — expected: no hits.

- [ ] **Step 7: Run the whole gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS. Test count drops by five (the deleted upgrade tests) and rises by four (Step 1). No other test changes behaviour: the schema shape is identical.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "refactor(db): replace the migration chain with a baseline schema and drop Drizzle"
```

---

## Task 3: Add document configuration columns, the allowlist table and seed data

**Files:**
- Modify: `src/infrastructure/database/create-schema.ts`
- Test: `tests/integration/database-schema.test.ts`

**Interfaces:**
- Produces: `document_types` with `causes_movement`, `requires_number`, `requires_document_date`, `requires_register`, `requires_register_entry_number`; `documents` with nullable `number`/`document_date` plus `register_name`, `register_entry_number`, `registered_on`, `is_signed`; the table `operation_type_document_types`; and the seed rows every later task and test relies on.

- [ ] **Step 1: Write the failing tests**

Add to `tests/integration/database-schema.test.ts`:

```ts
describe('document configuration', () => {
  function open(): BetterSqlite3.Database {
    const sqlite = new BetterSqlite3(':memory:');
    sqlite.pragma('foreign_keys = ON');
    createSchema(sqlite);
    return sqlite;
  }

  it('seeds six document types and marks only the request as not causing movement', () => {
    const sqlite = open();
    const rows = sqlite
      .prepare('SELECT id, name, causes_movement AS causesMovement FROM document_types ORDER BY id')
      .all() as { id: string; name: string; causesMovement: number }[];

    expect(rows).toHaveLength(6);
    expect(rows.filter((row) => row.causesMovement === 0)).toEqual([
      { id: 'request', name: 'Заявка', causesMovement: 0 },
    ]);
    sqlite.close();
  });

  it('gives every document type a four-step route with exactly one final status', () => {
    const sqlite = open();
    const rows = sqlite
      .prepare(`SELECT document_type_id AS documentTypeId,
                       COUNT(*) AS steps,
                       SUM(is_final) AS finals
                FROM document_type_statuses
                GROUP BY document_type_id`)
      .all() as { documentTypeId: string; steps: number; finals: number }[];

    expect(rows).toHaveLength(6);
    for (const row of rows) {
      expect(row.steps, row.documentTypeId).toBe(4);
      expect(row.finals, row.documentTypeId).toBe(1);
    }
    sqlite.close();
  });

  it('seeds the basis document allowlist for the five operation types that need one', () => {
    const sqlite = open();
    const rows = sqlite
      .prepare(`SELECT operation_type_id AS operationTypeId, document_type_id AS documentTypeId
                FROM operation_type_document_types
                ORDER BY operation_type_id, document_type_id`)
      .all();

    expect(rows).toEqual([
      { operationTypeId: 'issue-consumables', documentTypeId: 'distribution-sheet' },
      { operationTypeId: 'issue-to-unit', documentTypeId: 'demand-invoice' },
      { operationTypeId: 'receipt-external', documentTypeId: 'expense-invoice' },
      { operationTypeId: 'receipt-external', documentTypeId: 'transfer-act' },
      { operationTypeId: 'transfer-to-other-unit', documentTypeId: 'transfer-act' },
      { operationTypeId: 'write-off', documentTypeId: 'write-off-act' },
    ]);
    sqlite.close();
  });

  it('accepts a document without a number and without a date', () => {
    const sqlite = open();
    sqlite
      .prepare(`INSERT INTO documents (id, document_type_id, status_id)
                VALUES ('doc-1', 'distribution-sheet', 'drafted')`)
      .run();

    const row = sqlite
      .prepare('SELECT number, document_date AS documentDate, is_signed AS isSigned FROM documents WHERE id = ?')
      .get('doc-1');

    expect(row).toEqual({ number: null, documentDate: null, isSigned: 0 });
    sqlite.close();
  });

  it('stores registration requisites as free text', () => {
    const sqlite = open();
    sqlite
      .prepare(`INSERT INTO documents (id, document_type_id, status_id, register_name, register_entry_number, registered_on)
                VALUES ('doc-2', 'demand-invoice', 'drafted', 'Журнал вихідних', '17/б', '2026-08-14')`)
      .run();

    expect(
      sqlite.prepare('SELECT register_name AS registerName, register_entry_number AS entry FROM documents WHERE id = ?').get('doc-2'),
    ).toEqual({ registerName: 'Журнал вихідних', entry: '17/б' });
    sqlite.close();
  });

  it('rejects a non-boolean signed flag', () => {
    const sqlite = open();
    expect(() =>
      sqlite
        .prepare(`INSERT INTO documents (id, document_type_id, status_id, is_signed)
                  VALUES ('doc-3', 'demand-invoice', 'drafted', 2)`)
        .run(),
    ).toThrow();
    sqlite.close();
  });

  it('rejects an allowlist row that points at a missing document type', () => {
    const sqlite = open();
    expect(() =>
      sqlite
        .prepare(`INSERT INTO operation_type_document_types (operation_type_id, document_type_id)
                  VALUES ('write-off', 'no-such-type')`)
        .run(),
    ).toThrow();
    sqlite.close();
  });

  it('rejects the same allowlist pair twice', () => {
    const sqlite = open();
    expect(() =>
      sqlite
        .prepare(`INSERT INTO operation_type_document_types (operation_type_id, document_type_id)
                  VALUES ('write-off', 'write-off-act')`)
        .run(),
    ).toThrow();
    sqlite.close();
  });
});
```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `pnpm vitest run --dir tests integration/database-schema.test.ts -t "document configuration"`
Expected: FAIL — `no such column: causes_movement`.

- [ ] **Step 3: Change the baseline DDL**

In `create-schema.ts`, replace the `document_types` table with:

```sql
  CREATE TABLE document_types (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    causes_movement INTEGER NOT NULL DEFAULT 1
      CONSTRAINT document_type_causes_movement_boolean
        CHECK (causes_movement IN (0, 1)),
    requires_number INTEGER NOT NULL DEFAULT 1
      CONSTRAINT document_type_requires_number_boolean
        CHECK (requires_number IN (0, 1)),
    requires_document_date INTEGER NOT NULL DEFAULT 1
      CONSTRAINT document_type_requires_document_date_boolean
        CHECK (requires_document_date IN (0, 1)),
    requires_register INTEGER NOT NULL DEFAULT 0
      CONSTRAINT document_type_requires_register_boolean
        CHECK (requires_register IN (0, 1)),
    requires_register_entry_number INTEGER NOT NULL DEFAULT 0
      CONSTRAINT document_type_requires_register_entry_boolean
        CHECK (requires_register_entry_number IN (0, 1)),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE UNIQUE INDEX document_type_name_unique ON document_types(name);
```

Replace the `documents` table with:

```sql
  CREATE TABLE documents (
    id TEXT PRIMARY KEY NOT NULL,
    document_type_id TEXT NOT NULL,
    number TEXT,
    document_date TEXT,
    status_id TEXT NOT NULL,
    register_name TEXT,
    register_entry_number TEXT,
    registered_on TEXT,
    is_signed INTEGER NOT NULL DEFAULT 0
      CONSTRAINT document_is_signed_boolean CHECK (is_signed IN (0, 1)),
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (document_type_id, status_id)
      REFERENCES document_type_statuses(document_type_id, status_id)
  );
```

Add after `operation_types` and its index:

```sql
  CREATE TABLE operation_type_document_types (
    operation_type_id TEXT NOT NULL REFERENCES operation_types(id),
    document_type_id TEXT NOT NULL REFERENCES document_types(id),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (operation_type_id, document_type_id)
  );
```

- [ ] **Step 4: Add the seed block**

Append to the end of the `baseline` template literal. Ids are stable slugs so that tests and the future Excel import can reference them.

```sql
  INSERT INTO operation_types (id, name, primitive, basis_document_required) VALUES
    ('opening', 'Початковий залишок', 'INCOMING', 0),
    ('receipt-external', 'Надходження ззовні', 'INCOMING', 1),
    ('issue-to-unit', 'Видача в підрозділ', 'TRANSFER', 1),
    ('transfer-to-other-unit', 'Передача іншій частині', 'OUTGOING', 1),
    ('write-off', 'Списання', 'OUTGOING', 1),
    ('issue-consumables', 'Видача розхідників', 'OUTGOING', 1);

  INSERT INTO document_types (
    id, name, causes_movement,
    requires_number, requires_document_date,
    requires_register, requires_register_entry_number
  ) VALUES
    ('expense-invoice', 'Видаткова накладна', 1, 1, 1, 1, 1),
    ('demand-invoice', 'Накладна-вимога', 1, 1, 1, 1, 1),
    ('request', 'Заявка', 0, 1, 1, 1, 1),
    ('transfer-act', 'Акт приймання-передачі', 1, 1, 1, 1, 1),
    ('write-off-act', 'Акт списання', 1, 1, 1, 1, 1),
    ('distribution-sheet', 'Роздавальна відомість', 1, 1, 1, 0, 0);

  INSERT INTO statuses (id, name) VALUES
    ('drafted', 'Оформлено'),
    ('handed-over', 'Передано'),
    ('returned', 'Повернуто'),
    ('closed', 'Закрито');

  INSERT INTO document_type_statuses (document_type_id, status_id, sort_order, is_final)
  SELECT document_types.id, route.status_id, route.sort_order, route.is_final
  FROM document_types
  CROSS JOIN (
    SELECT 'drafted' AS status_id, 0 AS sort_order, 0 AS is_final
    UNION ALL SELECT 'handed-over', 1, 0
    UNION ALL SELECT 'returned', 2, 0
    UNION ALL SELECT 'closed', 3, 1
  ) AS route;

  INSERT INTO operation_type_document_types (operation_type_id, document_type_id) VALUES
    ('receipt-external', 'expense-invoice'),
    ('receipt-external', 'transfer-act'),
    ('issue-to-unit', 'demand-invoice'),
    ('transfer-to-other-unit', 'transfer-act'),
    ('write-off', 'write-off-act'),
    ('issue-consumables', 'distribution-sheet');
```

Note: the `operation_types` seed already existed in migration v6 and must not be lost — this is where it now lives.

- [ ] **Step 5: Run the tests and watch them pass**

Run: `pnpm vitest run --dir tests integration/database-schema.test.ts`
Expected: PASS.

- [ ] **Step 6: Fix the fallout in existing tests**

Run: `pnpm test`
Expected: failures in `tests/integration/catalog-services.test.ts` and `tests/integration/operation-service.test.ts` where fixtures insert their own document types or statuses and now collide with seeded ids or the new `document_type_name_unique` index.

For each failure, prefer using the seeded rows over inserting duplicates: replace ad-hoc `INSERT INTO document_types ... VALUES ('type-1', 'Накладна', ...)` fixtures with references to `'demand-invoice'`, and ad-hoc statuses with `'drafted'` / `'closed'`. Where a test genuinely needs a second type, give it a distinct name (for example `'Тестовий тип'`).

- [ ] **Step 7: Full gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(db): add document type configuration, registration requisites and the basis allowlist"
```

---

## Task 4: Domain rules for document types and conditional document requirements

**Files:**
- Create: `src/domain/document-types.ts`
- Modify: `src/domain/documents.ts`
- Test: `tests/unit/document-types.test.ts`
- Test: `tests/unit/documents.test.ts`

**Interfaces:**
- Produces:
  - `type DocumentTypeRequirements = { requiresNumber: boolean; requiresDocumentDate: boolean; requiresRegister: boolean; requiresRegisterEntryNumber: boolean }`
  - `normalizeDocumentTypeName(name: string): Result<string, DocumentTypeError>`
  - `validateStatusRoute(statusIds: readonly string[]): Result<readonly string[], DocumentTypeError>`
  - `validateDocumentInput(input: DocumentInput, requirements: DocumentTypeRequirements): Result<DocumentInput, DocumentError>` — note the **new second parameter**; every caller must pass it.
  - `DocumentInput` gains `registerName`, `registerEntryNumber`, `registeredOn`, `isSigned`, and `number`/`documentDate` become `string | null`.

- [ ] **Step 1: Write the failing tests for `document-types.ts`**

Create `tests/unit/document-types.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  normalizeDocumentTypeName,
  validateStatusRoute,
} from '../../src/domain/document-types';

describe('document type name', () => {
  it('trims the name', () => {
    expect(normalizeDocumentTypeName('  Акт списання  ')).toEqual({
      ok: true,
      value: 'Акт списання',
    });
  });

  it('rejects a name that is empty after normalization', () => {
    expect(normalizeDocumentTypeName('   ')).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_TYPE_NAME_REQUIRED',
        message: 'Назва типу документа є обов’язковою',
      },
    });
  });
});

describe('status route', () => {
  it('keeps the given order', () => {
    expect(validateStatusRoute(['drafted', 'closed'])).toEqual({
      ok: true,
      value: ['drafted', 'closed'],
    });
  });

  it('rejects the same status twice', () => {
    expect(validateStatusRoute(['drafted', 'drafted'])).toEqual({
      ok: false,
      error: {
        code: 'DUPLICATE_STATUS_CONFIGURATION',
        message: 'Статус не можна додати до типу документа двічі',
      },
    });
  });

  it('rejects an empty route', () => {
    expect(validateStatusRoute([])).toEqual({
      ok: false,
      error: {
        code: 'STATUS_ROUTE_REQUIRED',
        message: 'Тип документа має мати щонайменше один статус',
      },
    });
  });
});
```

- [ ] **Step 2: Run and watch it fail**

Run: `pnpm vitest run --dir tests unit/document-types.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write `src/domain/document-types.ts`**

```ts
import { err, ok, type Result } from './result';

export type DocumentTypeRequirements = {
  readonly requiresNumber: boolean;
  readonly requiresDocumentDate: boolean;
  readonly requiresRegister: boolean;
  readonly requiresRegisterEntryNumber: boolean;
};

export type DocumentTypeError = {
  readonly code:
    | 'DOCUMENT_TYPE_NAME_REQUIRED'
    | 'DUPLICATE_STATUS_CONFIGURATION'
    | 'STATUS_ROUTE_REQUIRED';
  readonly message: string;
};

export function normalizeDocumentTypeName(
  name: string,
): Result<string, DocumentTypeError> {
  const normalized = name.trim();
  return normalized.length === 0
    ? err({
        code: 'DOCUMENT_TYPE_NAME_REQUIRED',
        message: 'Назва типу документа є обов’язковою',
      })
    : ok(normalized);
}

export function validateStatusRoute(
  statusIds: readonly string[],
): Result<readonly string[], DocumentTypeError> {
  if (statusIds.length === 0) {
    return err({
      code: 'STATUS_ROUTE_REQUIRED',
      message: 'Тип документа має мати щонайменше один статус',
    });
  }
  if (new Set(statusIds).size !== statusIds.length) {
    return err({
      code: 'DUPLICATE_STATUS_CONFIGURATION',
      message: 'Статус не можна додати до типу документа двічі',
    });
  }
  return ok(statusIds);
}
```

- [ ] **Step 4: Run and watch it pass**

Run: `pnpm vitest run --dir tests unit/document-types.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Write the failing tests for conditional document requirements**

Create `tests/unit/documents.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { validateDocumentInput, type DocumentInput } from '../../src/domain/documents';
import type { DocumentTypeRequirements } from '../../src/domain/document-types';

const everythingRequired: DocumentTypeRequirements = {
  requiresNumber: true,
  requiresDocumentDate: true,
  requiresRegister: true,
  requiresRegisterEntryNumber: true,
};

const nothingRequired: DocumentTypeRequirements = {
  requiresNumber: false,
  requiresDocumentDate: false,
  requiresRegister: false,
  requiresRegisterEntryNumber: false,
};

function input(overrides: Partial<DocumentInput> = {}): DocumentInput {
  return {
    documentTypeId: 'demand-invoice',
    number: '17',
    documentDate: '2026-08-14',
    statusId: 'drafted',
    registerName: 'Журнал вихідних',
    registerEntryNumber: '17/б',
    registeredOn: '2026-08-14',
    isSigned: false,
    note: null,
    ...overrides,
  };
}

describe('document requisites', () => {
  it('accepts a fully filled document', () => {
    expect(validateDocumentInput(input(), everythingRequired).ok).toBe(true);
  });

  it('normalizes blank optional text to null', () => {
    const result = validateDocumentInput(
      input({ note: '   ', registerName: null, registerEntryNumber: null, registeredOn: null }),
      nothingRequired,
    );
    expect(result).toMatchObject({ ok: true, value: { note: null, registerName: null } });
  });

  it('requires the number only when the type requires it', () => {
    expect(validateDocumentInput(input({ number: null }), everythingRequired)).toEqual({
      ok: false,
      error: { code: 'DOCUMENT_NUMBER_REQUIRED', message: 'Номер документа є обов’язковим' },
    });
    expect(validateDocumentInput(input({ number: null }), nothingRequired).ok).toBe(true);
  });

  it('requires the document date only when the type requires it', () => {
    expect(validateDocumentInput(input({ documentDate: null }), everythingRequired)).toEqual({
      ok: false,
      error: { code: 'DOCUMENT_DATE_REQUIRED', message: 'Дата документа є обов’язковою' },
    });
    expect(validateDocumentInput(input({ documentDate: null }), nothingRequired).ok).toBe(true);
  });

  it('requires the register and the entry number when the type requires them', () => {
    expect(validateDocumentInput(input({ registerName: null }), everythingRequired)).toEqual({
      ok: false,
      error: { code: 'DOCUMENT_REGISTER_REQUIRED', message: 'Журнал реєстрації є обов’язковим' },
    });
    expect(validateDocumentInput(input({ registerEntryNumber: '  ' }), everythingRequired)).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_REGISTER_ENTRY_REQUIRED',
        message: 'Номер запису в журналі є обов’язковим',
      },
    });
  });

  it('still rejects a malformed date even when the date is optional', () => {
    expect(validateDocumentInput(input({ documentDate: '14.08.2026' }), nothingRequired)).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_DATE_INVALID',
        message: 'Дата документа має бути календарною датою у форматі YYYY-MM-DD',
      },
    });
  });

  it('still rejects a malformed registration date', () => {
    expect(validateDocumentInput(input({ registeredOn: '2026-13-01' }), nothingRequired)).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_REGISTRATION_DATE_INVALID',
        message: 'Дата реєстрації має бути календарною датою у форматі YYYY-MM-DD',
      },
    });
  });
});
```

- [ ] **Step 6: Run and watch it fail**

Run: `pnpm vitest run --dir tests unit/documents.test.ts`
Expected: FAIL — `validateDocumentInput` takes one argument and `DocumentInput` has no `registerName`.

- [ ] **Step 7: Rewrite `src/domain/documents.ts`**

```ts
import { isValidCalendarDate } from './calendar-date';
import type { DocumentTypeRequirements } from './document-types';
import { err, ok, type Result } from './result';

export type DocumentInput = {
  readonly documentTypeId: string;
  readonly number: string | null;
  readonly documentDate: string | null;
  readonly statusId: string;
  readonly registerName: string | null;
  readonly registerEntryNumber: string | null;
  readonly registeredOn: string | null;
  readonly isSigned: boolean;
  readonly note: string | null;
};

export type DocumentError = {
  readonly code:
    | 'DOCUMENT_TYPE_REQUIRED'
    | 'DOCUMENT_NUMBER_REQUIRED'
    | 'DOCUMENT_DATE_REQUIRED'
    | 'DOCUMENT_DATE_INVALID'
    | 'DOCUMENT_REGISTER_REQUIRED'
    | 'DOCUMENT_REGISTER_ENTRY_REQUIRED'
    | 'DOCUMENT_REGISTRATION_DATE_INVALID'
    | 'DOCUMENT_STATUS_REQUIRED';
  readonly message: string;
};

function normalizeOptional(value: string | null): string | null {
  const normalized = value?.trim() ?? null;
  return normalized === '' ? null : normalized;
}

function requiredText(
  value: string,
  failure: DocumentError,
): Result<string, DocumentError> {
  const normalized = value.trim();
  return normalized.length === 0 ? err(failure) : ok(normalized);
}

export function validateDocumentInput(
  input: DocumentInput,
  requirements: DocumentTypeRequirements,
): Result<DocumentInput, DocumentError> {
  const documentType = requiredText(input.documentTypeId, {
    code: 'DOCUMENT_TYPE_REQUIRED',
    message: 'Тип документа є обов’язковим',
  });
  if (!documentType.ok) {
    return documentType;
  }
  const status = requiredText(input.statusId, {
    code: 'DOCUMENT_STATUS_REQUIRED',
    message: 'Статус документа є обов’язковим',
  });
  if (!status.ok) {
    return status;
  }

  const number = normalizeOptional(input.number);
  if (requirements.requiresNumber && number === null) {
    return err({
      code: 'DOCUMENT_NUMBER_REQUIRED',
      message: 'Номер документа є обов’язковим',
    });
  }

  const documentDate = normalizeOptional(input.documentDate);
  if (requirements.requiresDocumentDate && documentDate === null) {
    return err({
      code: 'DOCUMENT_DATE_REQUIRED',
      message: 'Дата документа є обов’язковою',
    });
  }
  if (documentDate !== null && !isValidCalendarDate(documentDate)) {
    return err({
      code: 'DOCUMENT_DATE_INVALID',
      message: 'Дата документа має бути календарною датою у форматі YYYY-MM-DD',
    });
  }

  const registerName = normalizeOptional(input.registerName);
  if (requirements.requiresRegister && registerName === null) {
    return err({
      code: 'DOCUMENT_REGISTER_REQUIRED',
      message: 'Журнал реєстрації є обов’язковим',
    });
  }

  const registerEntryNumber = normalizeOptional(input.registerEntryNumber);
  if (requirements.requiresRegisterEntryNumber && registerEntryNumber === null) {
    return err({
      code: 'DOCUMENT_REGISTER_ENTRY_REQUIRED',
      message: 'Номер запису в журналі є обов’язковим',
    });
  }

  const registeredOn = normalizeOptional(input.registeredOn);
  if (registeredOn !== null && !isValidCalendarDate(registeredOn)) {
    return err({
      code: 'DOCUMENT_REGISTRATION_DATE_INVALID',
      message: 'Дата реєстрації має бути календарною датою у форматі YYYY-MM-DD',
    });
  }

  return ok({
    documentTypeId: documentType.value,
    number,
    documentDate,
    statusId: status.value,
    registerName,
    registerEntryNumber,
    registeredOn,
    isSigned: input.isSigned,
    note: normalizeOptional(input.note),
  });
}
```

- [ ] **Step 8: Run and watch it pass**

Run: `pnpm vitest run --dir tests unit/documents.test.ts`
Expected: PASS (7 tests). `pnpm typecheck` will now fail in `manage-documents.ts` and the SQLite repository — that is expected and is fixed in Task 6.

- [ ] **Step 9: Commit**

```bash
git add src/domain tests/unit
git commit -m "feat(domain): add document type rules and conditional document requisites"
```

Note for the reviewer: this commit intentionally leaves `pnpm typecheck` red in `application`/`infrastructure`. Task 6 closes it. Do not "fix" it by weakening the domain.

---

## Task 5: Document type repository and the `ManageDocumentTypes` use case

**Files:**
- Create: `src/application/ports/document-type-repository.ts`
- Create: `src/application/use-cases/documents/manage-document-types.ts`
- Create: `src/infrastructure/database/sqlite-document-type-repository.ts`
- Modify: `src/application/ports/operation-repository.ts` (the shared `AppError` union)
- Modify: `src/application/use-cases/references/manage-references.ts` (drop document types and status configuration)
- Modify: `src/application/ports/catalog-repositories.ts` (drop `DOCUMENT_TYPE` from `ReferenceKind`, move the status-config members out of `ReferenceRepository`)
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts` (drop `DOCUMENT_TYPE` from `referenceTables` and remove the status-config methods)
- Test: `tests/integration/document-types.test.ts`

**Interfaces:**
- Consumes: `normalizeDocumentTypeName`, `validateStatusRoute`, `DocumentTypeRequirements` from Task 4.
- Produces:

```ts
export type DocumentTypeDto = {
  readonly id: string;
  readonly name: string;
  readonly causesMovement: boolean;
  readonly requiresNumber: boolean;
  readonly requiresDocumentDate: boolean;
  readonly requiresRegister: boolean;
  readonly requiresRegisterEntryNumber: boolean;
  readonly isActive: boolean;
  readonly updatedAt: string;
};

export type DocumentTypeStatusDto = {
  readonly documentTypeId: string;
  readonly statusId: string;
  readonly statusName: string;
  readonly statusIsActive: boolean;
  readonly sortOrder: number;
  readonly isFinal: boolean;
};

export interface DocumentTypeQuery {
  find(documentTypeId: string): Result<DocumentTypeDto, AppError>;
  findByDocument(documentId: string): Result<DocumentTypeDto, AppError>;
}

export interface DocumentTypeAdministration {
  list(includeInactive: boolean): Result<readonly DocumentTypeDto[], AppError>;
  create(input: CreateDocumentTypeInput): Result<DocumentTypeDto, AppError>;
  rename(documentTypeId: string, name: string): Result<DocumentTypeDto, AppError>;
  setRequirements(documentTypeId: string, requirements: DocumentTypeRequirements): Result<DocumentTypeDto, AppError>;
  setCausesMovement(documentTypeId: string, causesMovement: boolean): Result<DocumentTypeDto, AppError>;
  deactivate(documentTypeId: string): Result<DocumentTypeDto, AppError>;
  hasPostedBasisOperations(documentTypeId: string): Result<boolean, AppError>;
  listStatuses(documentTypeId: string, includeInactive: boolean): Result<readonly DocumentTypeStatusDto[], AppError>;
  replaceStatusRoute(documentTypeId: string, statusIds: readonly string[]): Result<readonly DocumentTypeStatusDto[], AppError>;
  setStatusFinality(input: { documentTypeId: string; statusId: string; isFinal: boolean }): Result<DocumentTypeStatusDto, AppError>;
}
```

`DocumentTypeStatusDto` moves here from `catalog-repositories.ts`; delete the old declaration and re-point its importers.

- [ ] **Step 1: Extend the shared `AppError` union**

In `src/application/ports/operation-repository.ts` add these members to `AppError`:

```ts
  | {
      readonly code: 'DOCUMENT_TYPE_NOT_FOUND';
      readonly message: string;
      readonly documentTypeId: string;
    }
  | {
      readonly code: 'DOCUMENT_TYPE_NAME_TAKEN';
      readonly message: string;
      readonly name: string;
    }
  | {
      readonly code: 'DOCUMENT_TYPE_NAME_REQUIRED';
      readonly message: string;
    }
  | {
      readonly code: 'DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED';
      readonly message: string;
      readonly documentTypeId: string;
    }
  | {
      readonly code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT';
      readonly message: string;
      readonly documentTypeId: string;
    }
  | {
      readonly code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED';
      readonly message: string;
      readonly operationTypeId: string;
      readonly documentTypeId: string;
    }
  | {
      readonly code: 'DOCUMENT_NOT_FOUND';
      readonly message: string;
      readonly documentId: string;
    }
  | {
      readonly code: 'DUPLICATE_STATUS_CONFIGURATION' | 'STATUS_ROUTE_REQUIRED'
        | 'STATUS_CONFIGURATION_NOT_FOUND' | 'STATUS_CONFIGURATION_IN_USE';
      readonly message: string;
    }
```

- [ ] **Step 2: Write the failing integration test**

Create `tests/integration/document-types.test.ts`. Follow the fixture style already used by `tests/integration/operation-types.test.ts` (open an in-memory database, call `createSchema`, construct the repository directly).

```ts
import BetterSqlite3 from 'better-sqlite3';
import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteDocumentTypeRepository } from '../../src/infrastructure/database/sqlite-document-type-repository';
import { ManageDocumentTypes } from '../../src/application/use-cases/documents/manage-document-types';

let sqlite: BetterSqlite3.Database;
let service: ManageDocumentTypes;

beforeEach(() => {
  sqlite = new BetterSqlite3(':memory:');
  sqlite.pragma('foreign_keys = ON');
  createSchema(sqlite);
  service = new ManageDocumentTypes(new SqliteDocumentTypeRepository(sqlite));
});

afterEach(() => {
  sqlite.close();
});

describe('document type configuration', () => {
  it('lists the seeded types with their flags', () => {
    const result = service.list(false);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.find((type) => type.id === 'request')).toMatchObject({
      name: 'Заявка',
      causesMovement: false,
      requiresNumber: true,
    });
    expect(result.value.find((type) => type.id === 'distribution-sheet')).toMatchObject({
      requiresRegister: false,
      requiresRegisterEntryNumber: false,
    });
  });

  it('creates a type and trims its name', () => {
    const created = service.create({
      name: '  Довідка  ',
      causesMovement: false,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: false,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });

    expect(created).toMatchObject({ ok: true, value: { name: 'Довідка', causesMovement: false } });
  });

  it('rejects a blank name', () => {
    expect(
      service.create({
        name: '   ',
        causesMovement: true,
        requirements: {
          requiresNumber: false,
          requiresDocumentDate: false,
          requiresRegister: false,
          requiresRegisterEntryNumber: false,
        },
      }),
    ).toMatchObject({ ok: false, error: { code: 'DOCUMENT_TYPE_NAME_REQUIRED' } });
  });

  it('rejects a duplicate name', () => {
    expect(
      service.create({
        name: 'Акт списання',
        causesMovement: true,
        requirements: {
          requiresNumber: true,
          requiresDocumentDate: true,
          requiresRegister: true,
          requiresRegisterEntryNumber: true,
        },
      }),
    ).toMatchObject({ ok: false, error: { code: 'DOCUMENT_TYPE_NAME_TAKEN' } });
  });

  it('renames a type and the change shows in the list', () => {
    expect(service.rename('write-off-act', 'Акт про списання')).toMatchObject({
      ok: true,
      value: { name: 'Акт про списання' },
    });
  });

  it('changes required requisites', () => {
    expect(
      service.setRequirements('distribution-sheet', {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: true,
        requiresRegisterEntryNumber: true,
      }),
    ).toMatchObject({ ok: true, value: { requiresRegister: true } });
  });

  it('lets a type stop causing movement while it is unused', () => {
    expect(service.setCausesMovement('write-off-act', false)).toMatchObject({
      ok: true,
      value: { causesMovement: false },
    });
  });

  it('refuses to stop causing movement once the type backed a posted operation', () => {
    sqlite.exec(`
      INSERT INTO documents (id, document_type_id, number, document_date, status_id)
      VALUES ('doc-1', 'write-off-act', '5', '2026-08-14', 'drafted');
      INSERT INTO operations (id, operation_type_id, state, operation_date, document_id, posted_at)
      VALUES ('op-1', 'write-off', 'POSTED', '2026-08-14', 'doc-1', '2026-08-14T10:00:00.000Z');
    `);

    expect(service.setCausesMovement('write-off-act', false)).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED',
        message:
          'Тип документа вже є підставою проведеної операції, тому не може перестати спричиняти рух',
        documentTypeId: 'write-off-act',
      },
    });
  });

  it('reports a missing type instead of throwing', () => {
    expect(service.rename('no-such-type', 'Будь-що')).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_TYPE_NOT_FOUND' },
    });
  });

  it('replaces the status route and renumbers it from zero', () => {
    const replaced = service.replaceStatusRoute('request', ['closed', 'drafted']);
    expect(replaced.ok).toBe(true);
    if (!replaced.ok) return;

    expect(replaced.value.map((row) => [row.statusId, row.sortOrder])).toEqual([
      ['closed', 0],
      ['drafted', 1],
    ]);
  });

  it('rejects a route with the same status twice', () => {
    expect(service.replaceStatusRoute('request', ['drafted', 'drafted'])).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_STATUS_CONFIGURATION' },
    });
  });

  it('refuses to drop a status a document currently sits in', () => {
    sqlite.exec(`
      INSERT INTO documents (id, document_type_id, number, document_date, status_id)
      VALUES ('doc-2', 'request', '9', '2026-08-14', 'returned');
    `);

    expect(service.replaceStatusRoute('request', ['drafted', 'closed'])).toMatchObject({
      ok: false,
      error: { code: 'STATUS_CONFIGURATION_IN_USE' },
    });
  });

  it('marks a status final', () => {
    expect(
      service.setStatusFinality({ documentTypeId: 'request', statusId: 'returned', isFinal: true }),
    ).toMatchObject({ ok: true, value: { statusId: 'returned', isFinal: true } });
  });

  it('deactivates a type instead of deleting it', () => {
    expect(service.deactivate('request')).toMatchObject({ ok: true, value: { isActive: false } });
    const active = service.list(false);
    expect(active.ok && active.value.some((type) => type.id === 'request')).toBe(false);
  });
});
```

- [ ] **Step 3: Run and watch it fail**

Run: `pnpm vitest run --dir tests integration/document-types.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 4: Write the port**

Create `src/application/ports/document-type-repository.ts` with exactly the types listed under **Interfaces** above, plus:

```ts
export type CreateDocumentTypeInput = {
  readonly name: string;
  readonly causesMovement: boolean;
  readonly requirements: DocumentTypeRequirements;
};

export type DocumentTypeRepository = DocumentTypeQuery & DocumentTypeAdministration;
```

Import `DocumentTypeRequirements` from `../../domain/document-types`, `Result` from `../../domain/result`, and `AppError` from `./operation-repository`.

- [ ] **Step 5: Write the use case**

Create `src/application/use-cases/documents/manage-document-types.ts`:

```ts
import {
  normalizeDocumentTypeName,
  validateStatusRoute,
  type DocumentTypeRequirements,
} from '../../../domain/document-types';
import { err, type Result } from '../../../domain/result';
import type { AppError } from '../../ports/operation-repository';
import type {
  CreateDocumentTypeInput,
  DocumentTypeAdministration,
  DocumentTypeDto,
  DocumentTypeStatusDto,
} from '../../ports/document-type-repository';

/**
 * Tier 2. The document type is the configurable justification of a movement.
 * `causesMovement` is deliberately locked once the type has backed a posted
 * operation: history would otherwise point at a document that cannot move
 * property.
 */
export class ManageDocumentTypes {
  public constructor(
    private readonly repository: DocumentTypeAdministration,
  ) {}

  public list(
    includeInactive: boolean,
  ): Result<readonly DocumentTypeDto[], AppError> {
    return this.repository.list(includeInactive);
  }

  public create(
    input: CreateDocumentTypeInput,
  ): Result<DocumentTypeDto, AppError> {
    const name = normalizeDocumentTypeName(input.name);
    if (!name.ok) {
      return err(name.error);
    }
    return this.repository.create({ ...input, name: name.value });
  }

  public rename(
    documentTypeId: string,
    name: string,
  ): Result<DocumentTypeDto, AppError> {
    const normalized = normalizeDocumentTypeName(name);
    if (!normalized.ok) {
      return err(normalized.error);
    }
    return this.repository.rename(documentTypeId, normalized.value);
  }

  public setRequirements(
    documentTypeId: string,
    requirements: DocumentTypeRequirements,
  ): Result<DocumentTypeDto, AppError> {
    return this.repository.setRequirements(documentTypeId, requirements);
  }

  public setCausesMovement(
    documentTypeId: string,
    causesMovement: boolean,
  ): Result<DocumentTypeDto, AppError> {
    if (causesMovement) {
      return this.repository.setCausesMovement(documentTypeId, true);
    }
    const used = this.repository.hasPostedBasisOperations(documentTypeId);
    if (!used.ok) {
      return used;
    }
    if (used.value) {
      return err({
        code: 'DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED',
        message:
          'Тип документа вже є підставою проведеної операції, тому не може перестати спричиняти рух',
        documentTypeId,
      });
    }
    return this.repository.setCausesMovement(documentTypeId, false);
  }

  public deactivate(
    documentTypeId: string,
  ): Result<DocumentTypeDto, AppError> {
    return this.repository.deactivate(documentTypeId);
  }

  public listStatuses(
    documentTypeId: string,
    includeInactive: boolean,
  ): Result<readonly DocumentTypeStatusDto[], AppError> {
    return this.repository.listStatuses(documentTypeId, includeInactive);
  }

  public replaceStatusRoute(
    documentTypeId: string,
    statusIds: readonly string[],
  ): Result<readonly DocumentTypeStatusDto[], AppError> {
    const route = validateStatusRoute(statusIds);
    if (!route.ok) {
      return err(route.error);
    }
    return this.repository.replaceStatusRoute(documentTypeId, route.value);
  }

  public setStatusFinality(input: {
    readonly documentTypeId: string;
    readonly statusId: string;
    readonly isFinal: boolean;
  }): Result<DocumentTypeStatusDto, AppError> {
    return this.repository.setStatusFinality(input);
  }
}
```

- [ ] **Step 6: Write the SQLite repository**

Create `src/infrastructure/database/sqlite-document-type-repository.ts`, copying the structure of `sqlite-operation-type-repository.ts`: a row type with `0 | 1` numbers, `toDto`, a shared `selectColumns` constant, `storageFailure()`, `isUniqueViolation(error)`, and one `try/catch` per method returning `err(storageFailure())`.

Column mapping for `selectColumns`:

```ts
const selectColumns = `id,
  name,
  causes_movement AS causesMovement,
  requires_number AS requiresNumber,
  requires_document_date AS requiresDocumentDate,
  requires_register AS requiresRegister,
  requires_register_entry_number AS requiresRegisterEntryNumber,
  is_active AS isActive,
  updated_at AS updatedAt`;
```

Key statements:

```sql
-- findByDocument
SELECT ${selectColumns}
FROM document_types
JOIN documents ON documents.document_type_id = document_types.id
WHERE documents.id = ?

-- hasPostedBasisOperations
SELECT 1
FROM operations
JOIN documents ON documents.id = operations.document_id
WHERE documents.document_type_id = ? AND operations.state = 'POSTED'
LIMIT 1

-- listStatuses
SELECT document_type_statuses.document_type_id AS documentTypeId,
       document_type_statuses.status_id AS statusId,
       statuses.name AS statusName,
       statuses.is_active AS statusIsActive,
       document_type_statuses.sort_order AS sortOrder,
       document_type_statuses.is_final AS isFinal
FROM document_type_statuses
JOIN statuses ON statuses.id = document_type_statuses.status_id
WHERE document_type_statuses.document_type_id = ?
  AND (? = 1 OR statuses.is_active = 1)
ORDER BY document_type_statuses.sort_order
```

`replaceStatusRoute` runs inside `this.sqlite.transaction(...)`:

1. `find(documentTypeId)` — return `DOCUMENT_TYPE_NOT_FOUND` if absent.
2. For each incoming `statusId`, check it exists in `statuses`; if not, return
   ```ts
   err({ code: 'STATUS_CONFIGURATION_NOT_FOUND', message: 'Статус не знайдено' })
   ```
3. Find statuses that are being removed and are still referenced:
   ```sql
   SELECT 1 FROM documents
   WHERE document_type_id = ? AND status_id NOT IN (<placeholders>)
   LIMIT 1
   ```
   If a row comes back, return
   ```ts
   err({ code: 'STATUS_CONFIGURATION_IN_USE', message: 'Статус використовується документом і не може бути прибраний' })
   ```
4. `DELETE FROM document_type_statuses WHERE document_type_id = ?`, then insert the new list with `sort_order` equal to the array index and `is_final = 0`, then re-read via `listStatuses`.

`setStatusFinality` updates `is_final` for the pair and returns `STATUS_CONFIGURATION_NOT_FOUND` when `changes === 0`.

Error constructors (exact Ukrainian text):

```ts
function documentTypeNotFound(documentTypeId: string): AppError {
  return {
    code: 'DOCUMENT_TYPE_NOT_FOUND',
    message: 'Тип документа не знайдено',
    documentTypeId,
  };
}

function documentTypeNameTaken(name: string): AppError {
  return {
    code: 'DOCUMENT_TYPE_NAME_TAKEN',
    message: 'Тип документа з такою назвою вже існує',
    name,
  };
}
```

- [ ] **Step 7: Run and watch it pass**

Run: `pnpm vitest run --dir tests integration/document-types.test.ts`
Expected: PASS (14 tests).

- [ ] **Step 8: Remove document types from the generic reference mechanism**

- `src/application/ports/catalog-repositories.ts`: `ReferenceKind` becomes `'LOCATION' | 'RESPONSIBLE_PERSON' | 'STATUS'`. Delete `DocumentTypeStatusDto`, `SetDocumentTypeStatusFinalityInput`, and the three status members of `ReferenceRepository` (`replaceDocumentTypeStatusOrder`, `listDocumentTypeStatuses`, `setDocumentTypeStatusFinality`). Delete `DUPLICATE_STATUS_CONFIGURATION`, `STATUS_CONFIGURATION_IN_USE` and `STATUS_CONFIGURATION_NOT_FOUND` from `ReferenceError`.
- `src/application/use-cases/references/manage-references.ts`: delete `listDocumentTypes`, `createDocumentType`, `updateDocumentType`, `deactivateDocumentType`, `setDocumentTypeStatusOrder`, `listDocumentTypeStatuses`, `setDocumentTypeStatusFinality`.
- `src/infrastructure/database/sqlite-catalog-repositories.ts`: remove `DOCUMENT_TYPE` from `referenceTables` and delete the three status-configuration methods.
- `tests/integration/catalog-services.test.ts`: delete the tests that exercised document types or status configuration through `ManageReferences`; the equivalent coverage now lives in `tests/integration/document-types.test.ts`. Do not delete tests about locations, responsible people, statuses-as-a-reference-book, or documents.

- [ ] **Step 9: Gate the parts that are ready**

Run: `pnpm vitest run --dir tests integration/document-types.test.ts integration/database-schema.test.ts unit`
Expected: PASS. `pnpm typecheck` is still red in `manage-documents.ts`, `sqlite-catalog-repositories.ts` (document methods) and `register-ipc.ts`; Tasks 6 and 7 close it.

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "feat(application): add the document type aggregate and retire the generic document-type reference"
```

---

## Task 6: Registration requisites and the signed flag through the catalog

**Files:**
- Modify: `src/application/ports/catalog-repositories.ts` (`DocumentDto`, `DocumentRepository`)
- Modify: `src/application/use-cases/documents/manage-documents.ts`
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts` (`SqliteDocumentRepository`)
- Test: `tests/integration/catalog-services.test.ts`

**Interfaces:**
- Consumes: `validateDocumentInput(input, requirements)` (Task 4), `DocumentTypeQuery.find` (Task 5).
- Produces: `DocumentDto` gains `registerName: string | null`, `registerEntryNumber: string | null`, `registeredOn: string | null`, `isSigned: boolean`, and `number`/`documentDate` become `string | null`. `ManageDocuments` gains `setSigned(id: string, isSigned: boolean): Promise<Result<DocumentDto, DocumentCatalogError>>` and its constructor becomes `constructor(repository: DocumentRepository, documentTypes: DocumentTypeQuery)`.

- [ ] **Step 1: Write the failing tests**

Add to `tests/integration/catalog-services.test.ts` (use the seeded `'distribution-sheet'` type, whose register requisites are optional, and `'demand-invoice'`, whose requisites are mandatory):

```ts
describe('document requisites', () => {
  it('saves registration requisites and reads them back', async () => {
    const created = await documents.create({
      documentTypeId: 'demand-invoice',
      number: '17',
      documentDate: '2026-08-14',
      statusId: 'drafted',
      registerName: 'Журнал вихідних',
      registerEntryNumber: '17/б',
      registeredOn: '2026-08-14',
      isSigned: false,
      note: null,
    });

    expect(created).toMatchObject({
      ok: true,
      value: {
        document: {
          registerName: 'Журнал вихідних',
          registerEntryNumber: '17/б',
          registeredOn: '2026-08-14',
          isSigned: false,
        },
      },
    });
  });

  it('rejects a document that misses a requisite its type requires', async () => {
    const created = await documents.create({
      documentTypeId: 'demand-invoice',
      number: '18',
      documentDate: '2026-08-14',
      statusId: 'drafted',
      registerName: null,
      registerEntryNumber: null,
      registeredOn: null,
      isSigned: false,
      note: null,
    });

    expect(created).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_REGISTER_REQUIRED' },
    });
  });

  it('accepts a document without registration when its type does not require it', async () => {
    const created = await documents.create({
      documentTypeId: 'distribution-sheet',
      number: '3',
      documentDate: '2026-08-14',
      statusId: 'drafted',
      registerName: null,
      registerEntryNumber: null,
      registeredOn: null,
      isSigned: false,
      note: null,
    });

    expect(created.ok).toBe(true);
  });

  it('reports an unknown document type instead of validating against defaults', async () => {
    const created = await documents.create({
      documentTypeId: 'no-such-type',
      number: '1',
      documentDate: '2026-08-14',
      statusId: 'drafted',
      registerName: null,
      registerEntryNumber: null,
      registeredOn: null,
      isSigned: false,
      note: null,
    });

    expect(created).toMatchObject({ ok: false, error: { code: 'DOCUMENT_TYPE_NOT_FOUND' } });
  });

  it('marks a document signed and back', async () => {
    const created = await documents.create({
      documentTypeId: 'distribution-sheet',
      number: '4',
      documentDate: '2026-08-14',
      statusId: 'drafted',
      registerName: null,
      registerEntryNumber: null,
      registeredOn: null,
      isSigned: false,
      note: null,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const signed = await documents.setSigned(created.value.document.id, true);
    expect(signed).toMatchObject({ ok: true, value: { isSigned: true } });

    const unsigned = await documents.setSigned(created.value.document.id, false);
    expect(unsigned).toMatchObject({ ok: true, value: { isSigned: false } });
  });

  it('reports a missing document when signing', async () => {
    expect(await documents.setSigned('no-such-document', true)).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_NOT_FOUND' },
    });
  });
});
```

Update the existing document fixtures in this file so every `documents.create`/`documents.update` call passes the four new fields; a `documentInput(overrides)` helper at the top of the file keeps the diff small.

- [ ] **Step 2: Run and watch it fail**

Run: `pnpm vitest run --dir tests integration/catalog-services.test.ts`
Expected: FAIL — `setSigned` is not a function; `registerName` is not in the DTO.

- [ ] **Step 3: Extend the port**

In `catalog-repositories.ts`:

```ts
export type DocumentDto = {
  readonly id: string;
  readonly documentTypeId: string;
  readonly documentTypeName: string;
  readonly number: string | null;
  readonly documentDate: string | null;
  readonly statusId: string;
  readonly statusName: string;
  readonly registerName: string | null;
  readonly registerEntryNumber: string | null;
  readonly registeredOn: string | null;
  readonly isSigned: boolean;
  readonly note: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};
```

Add to `DocumentRepository`:

```ts
  setSigned(
    id: string,
    isSigned: boolean,
  ): Promise<Result<DocumentDto, DocumentCatalogError>>;
```

Add `'DOCUMENT_TYPE_NOT_FOUND'` and `'DOCUMENT_NOT_FOUND'` to `DocumentCatalogError`.

- [ ] **Step 4: Wire requirements into `ManageDocuments`**

```ts
export class ManageDocuments {
  public constructor(
    private readonly repository: DocumentRepository,
    private readonly documentTypes: DocumentTypeQuery,
  ) {}

  public async create(
    input: DocumentInput,
  ): Promise<Result<SaveDocumentOutput, DocumentCatalogError>> {
    const validated = this.validate(input);
    if (!validated.ok) {
      return validated;
    }
    return withWarnings(await this.repository.create(validated.value));
  }

  public async update(
    id: string,
    input: DocumentInput,
  ): Promise<Result<SaveDocumentOutput, DocumentCatalogError>> {
    const validated = this.validate(input);
    if (!validated.ok) {
      return validated;
    }
    return withWarnings(await this.repository.update(id, validated.value));
  }

  public setSigned(
    id: string,
    isSigned: boolean,
  ): Promise<Result<DocumentDto, DocumentCatalogError>> {
    return this.repository.setSigned(id, isSigned);
  }

  private validate(
    input: DocumentInput,
  ): Result<DocumentInput, DocumentCatalogError> {
    const documentType = this.documentTypes.find(input.documentTypeId);
    if (!documentType.ok) {
      return err({
        code: 'DOCUMENT_TYPE_NOT_FOUND',
        message: 'Тип документа не знайдено',
      });
    }
    return validateDocumentInput(input, {
      requiresNumber: documentType.value.requiresNumber,
      requiresDocumentDate: documentType.value.requiresDocumentDate,
      requiresRegister: documentType.value.requiresRegister,
      requiresRegisterEntryNumber: documentType.value.requiresRegisterEntryNumber,
    });
  }
}
```

Keep `list`, `getCard`, `setStatus` and `linkDocuments` exactly as they are.

- [ ] **Step 5: Extend the SQLite document repository**

In `sqlite-catalog-repositories.ts`, inside `SqliteDocumentRepository`:

- `documentSelect()` gains the new columns:

```sql
       documents.register_name AS registerName,
       documents.register_entry_number AS registerEntryNumber,
       documents.registered_on AS registeredOn,
       documents.is_signed AS isSigned,
```

- the row → DTO mapper converts `isSigned` with `=== 1`;
- `INSERT INTO documents` and `UPDATE documents` carry `register_name`, `register_entry_number`, `registered_on`, `is_signed`;
- new method:

```ts
  public async setSigned(
    id: string,
    isSigned: boolean,
  ): Promise<Result<DocumentDto, DocumentCatalogError>> {
    try {
      const changed = this.sqlite
        .prepare(
          `UPDATE documents SET is_signed = ?, updated_at = ? WHERE id = ?`,
        )
        .run(isSigned ? 1 : 0, this.system.now(), id);
      if (changed.changes === 0) {
        return err({
          code: 'DOCUMENT_NOT_FOUND',
          message: 'Документ не знайдено',
        });
      }
    } catch {
      return err(storageFailure());
    }
    const document = await this.read(id);
    return document
      ? ok(document)
      : err({ code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' });
  }
```

Use whatever the file's existing private read helper is called instead of `this.read` if it differs; do not add a second one.

- [ ] **Step 6: Update the composition root wiring**

In `src/main/composition-root.ts`, `ManageDocuments` now needs the document type repository:

```ts
  const documentTypeRepository = new SqliteDocumentTypeRepository(sqlite);
  // ...
    documents: new ManageDocuments(
      new SqliteDocumentRepository(sqlite),
      documentTypeRepository,
    ),
    documentTypes: new ManageDocumentTypes(documentTypeRepository),
```

`IpcServices.documentTypes` is declared in Task 7; if `typecheck` complains here, finish Task 7 before gating.

- [ ] **Step 7: Run and watch it pass**

Run: `pnpm vitest run --dir tests integration/catalog-services.test.ts`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(documents): store registration requisites and the signed flag"
```

---

## Task 7: Basis document allowlist and posting validation

**Files:**
- Modify: `src/application/ports/operation-type-repository.ts`
- Modify: `src/infrastructure/database/sqlite-operation-type-repository.ts`
- Modify: `src/application/use-cases/operations/manage-operation-types.ts`
- Modify: `src/application/use-cases/operations/post-operation.ts`
- Test: `tests/integration/operation-types.test.ts`
- Test: `tests/integration/operation-service.test.ts`

**Interfaces:**
- Consumes: `DocumentTypeQuery.findByDocument` (Task 5).
- Produces:
  - `OperationTypeDto` gains `allowedDocumentTypeIds: readonly string[]`.
  - `OperationTypeAdministration.setAllowedDocumentTypes(operationTypeId: string, documentTypeIds: readonly string[]): Result<OperationTypeDto, AppError>`.
  - `PostOperation` constructor becomes `(repository, operationTypes, documentTypes)`.

- [ ] **Step 1: Write the failing tests**

Add to `tests/integration/operation-types.test.ts`, inside the existing `describe('ManageOperationTypes', ...)`. That file has no shared `service` variable — every test calls the file's `createService()` helper, which opens its own temporary database. Keep that style:

```ts
  it('lists the seeded allowlist with each type', () => {
    const result = createService().list(false);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.find((type) => type.id === 'receipt-external')?.allowedDocumentTypeIds)
      .toEqual(['expense-invoice', 'transfer-act']);
    expect(result.value.find((type) => type.id === 'opening')?.allowedDocumentTypeIds).toEqual([]);
  });

  it('replaces the allowlist', () => {
    expect(createService().setAllowedDocumentTypes('write-off', ['write-off-act', 'transfer-act']))
      .toMatchObject({
        ok: true,
        value: { allowedDocumentTypeIds: ['transfer-act', 'write-off-act'] },
      });
  });

  it('refuses a document type that does not cause movement', () => {
    expect(createService().setAllowedDocumentTypes('write-off', ['request'])).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT',
        message: 'Тип документа не спричиняє руху майна і не може бути підставою операції',
        documentTypeId: 'request',
      },
    });
  });

  it('refuses an unknown document type', () => {
    expect(createService().setAllowedDocumentTypes('write-off', ['no-such-type'])).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_TYPE_NOT_FOUND' },
    });
  });
```

`allowedDocumentTypeIds` is asserted sorted by document type id, because the repository reads the allowlist `ORDER BY document_type_id`.

Add to `tests/integration/operation-service.test.ts`, in the posting suite (reuse the file's existing fixture builders for inventory, locations and drafts):

```ts
it('refuses to post against a document type outside the allowlist', async () => {
  const document = await createDocument({ documentTypeId: 'expense-invoice' });

  const posted = await operations.execute(
    draft({ operationTypeId: 'write-off', state: 'POSTED', documentId: document.id }),
  );

  expect(posted).toMatchObject({
    ok: false,
    error: {
      code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED',
      operationTypeId: 'write-off',
      documentTypeId: 'expense-invoice',
    },
  });
});

it('refuses to post against a document that does not cause movement', async () => {
  const document = await createDocument({ documentTypeId: 'request' });
  await operationTypes.setAllowedDocumentTypes('write-off', ['write-off-act']);
  sqlite.exec(`INSERT INTO operation_type_document_types (operation_type_id, document_type_id)
               VALUES ('write-off', 'request')`);

  const posted = await operations.execute(
    draft({ operationTypeId: 'write-off', state: 'POSTED', documentId: document.id }),
  );

  expect(posted).toMatchObject({
    ok: false,
    error: { code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT', documentTypeId: 'request' },
  });
});

it('posts against an allowed document type', async () => {
  const document = await createDocument({ documentTypeId: 'write-off-act' });

  const posted = await operations.execute(
    draft({ operationTypeId: 'write-off', state: 'POSTED', documentId: document.id }),
  );

  expect(posted.ok).toBe(true);
});

it('does not check the basis document for a draft', async () => {
  const document = await createDocument({ documentTypeId: 'expense-invoice' });

  const saved = await operations.execute(
    draft({ operationTypeId: 'write-off', state: 'DRAFT', documentId: document.id }),
  );

  expect(saved.ok).toBe(true);
});
```

The second test inserts the allowlist row directly on purpose: it proves the posting check is independent of the configuration-time check, so a row that predates a flag change still cannot post.

- [ ] **Step 2: Run and watch them fail**

Run: `pnpm vitest run --dir tests integration/operation-types.test.ts integration/operation-service.test.ts`
Expected: FAIL — `setAllowedDocumentTypes` is not a function.

- [ ] **Step 3: Extend the operation type port and repository**

`OperationTypeDto` gains `readonly allowedDocumentTypeIds: readonly string[]`. `selectColumns` cannot produce it, so `toDto` takes a second argument, or the repository loads the allowlist per id:

```sql
SELECT operation_type_id AS operationTypeId, document_type_id AS documentTypeId
FROM operation_type_document_types
ORDER BY document_type_id
```

`find` loads the list for one id; `list` loads all rows once and groups them in memory — do not run one query per row.

`setAllowedDocumentTypes` runs in a transaction:

1. `find(operationTypeId)` → `OPERATION_TYPE_NOT_FOUND` when absent.
2. For each `documentTypeId`, read `id, causes_movement` from `document_types`:
   - missing → `err(documentTypeNotFound(documentTypeId))` (same shape as Task 5);
   - `causes_movement = 0` → 
     ```ts
     err({
       code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT',
       message: 'Тип документа не спричиняє руху майна і не може бути підставою операції',
       documentTypeId,
     })
     ```
3. `DELETE FROM operation_type_document_types WHERE operation_type_id = ?` then insert the new pairs.
4. Return `find(operationTypeId)`.

Add the matching method to `ManageOperationTypes`:

```ts
  public setAllowedDocumentTypes(
    operationTypeId: string,
    documentTypeIds: readonly string[],
  ): Result<OperationTypeDto, AppError> {
    return this.repository.setAllowedDocumentTypes(
      operationTypeId,
      [...new Set(documentTypeIds)],
    );
  }
```

- [ ] **Step 4: Enforce the rule in `PostOperation`**

Add the dependency and extend `prepare`:

```ts
  public constructor(
    private readonly repository: OperationRepository,
    private readonly operationTypes: OperationTypeQuery,
    private readonly documentTypes: DocumentTypeQuery,
  ) {}
```

Inside `prepare`, after the existing `BASIS_DOCUMENT_REQUIRED` check and before `calculateDeltas`:

```ts
    if (draft.documentId !== null) {
      const documentType = this.documentTypes.findByDocument(draft.documentId);
      if (!documentType.ok) {
        return documentType;
      }
      if (!documentType.value.causesMovement) {
        return err({
          code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT',
          message:
            'Тип документа не спричиняє руху майна і не може бути підставою операції',
          documentTypeId: documentType.value.id,
        });
      }
      if (
        !operationType.value.allowedDocumentTypeIds.includes(documentType.value.id)
      ) {
        return err({
          code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED',
          message: 'Цей тип документа не є допустимою підставою для цього типу операції',
          operationTypeId: draft.operationTypeId,
          documentTypeId: documentType.value.id,
        });
      }
    }
```

Both checks sit after the `draft.state === 'DRAFT'` early return, so drafts are never blocked.

- [ ] **Step 5: Update the composition root**

```ts
  const operationCommands = new PostOperation(
    operationRepository,
    operationTypeRepository,
    documentTypeRepository,
  );
```

- [ ] **Step 6: Run and watch them pass**

Run: `pnpm vitest run --dir tests integration`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(operations): enforce the basis document allowlist when posting"
```

---

## Task 8: IPC boundary and the full gate

**Files:**
- Modify: `src/shared/ipc/channels.ts`
- Modify: `src/shared/schemas.ts`
- Modify: `src/shared/contracts.ts`
- Modify: `src/main/register-ipc.ts`
- Modify: `src/main/composition-root.ts`
- Modify: `src/preload/accounting-api.ts`
- Test: `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: `ManageDocumentTypes` (Task 5), `ManageDocuments.setSigned` (Task 6), `ManageOperationTypes.setAllowedDocumentTypes` (Task 7).
- Produces: the channel namespace `accounting:document-types:*`, the channels `accounting:documents:set-signed` and `accounting:operation-types:set-allowed-document-types`, and the renderer-facing DTO mirrors.

- [ ] **Step 1: Write the failing boundary tests**

This file drives handlers through stubs: `createStubIpcServices()` builds a fake `IpcServices`, `registerForTest(services)` returns `{ handlers, diagnostics }`, and each test calls `handlers.get(ipcChannels.X)?.(event, request)`. Keep that style — do not introduce an `invoke` helper.

First extend the stub factory so the file compiles: add a `documentTypes` group with all nine methods returning `{ ok: true, value: ... }`, add `setSigned` to the `documents` stub, add `setAllowedDocumentTypes` to the `operationTypes` stub, and delete the three `*DocumentTypeStatus*` members plus the four `*DocumentType*` reference members from the `references` stub.

The existing test `registers exactly the typed channel allowlist` already compares `[...handlers.keys()].sort()` with `Object.values(ipcChannels).sort()`, so the new channels are covered by construction once they are declared. Add these behaviour tests:

```ts
  it('no longer routes document types through the reference channels', async () => {
    const { handlers } = registerForTest(createStubIpcServices());

    const result = await handlers.get(ipcChannels.referenceList)?.(
      {} as IpcMainInvokeEvent,
      { kind: 'DOCUMENT_TYPE' },
    );

    expect(result).toEqual({
      ok: false,
      error: { code: 'INVALID_REQUEST', message: 'Некоректні дані запиту' },
    });
  });

  it('rejects an unknown field on a document type request', async () => {
    const { handlers } = registerForTest(createStubIpcServices());

    const result = await handlers.get(ipcChannels.documentTypeRename)?.(
      {} as IpcMainInvokeEvent,
      { documentTypeId: 'request', name: 'Заява', unexpected: true },
    );

    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
  });

  it('wraps a document type failure as a public error', async () => {
    const services = createStubIpcServices();
    services.documentTypes.rename = () => ({
      ok: false,
      error: {
        code: 'DOCUMENT_TYPE_NOT_FOUND',
        message: 'Тип документа не знайдено',
        documentTypeId: 'no-such-type',
      },
    });
    const { handlers } = registerForTest(services);

    const result = await handlers.get(ipcChannels.documentTypeRename)?.(
      {} as IpcMainInvokeEvent,
      { documentTypeId: 'no-such-type', name: 'Заява' },
    );

    expect(result).toEqual({
      ok: false,
      error: { code: 'DOCUMENT_TYPE_NOT_FOUND', message: 'Тип документа не знайдено' },
    });
  });

  it('passes the signed flag to the document service', async () => {
    const services = createStubIpcServices();
    const setSigned = vi.fn(services.documents.setSigned);
    services.documents.setSigned = setSigned;
    const { handlers } = registerForTest(services);

    await handlers.get(ipcChannels.documentSetSigned)?.(
      {} as IpcMainInvokeEvent,
      { id: 'doc-1', isSigned: true },
    );

    expect(setSigned).toHaveBeenCalledWith('doc-1', true);
  });
```

Then update the preload contract assertions near the top of the file (`expect(Object.keys(api)).toEqual([...])` and its per-namespace siblings): add `documentTypes` to the namespace list, `setSigned` to `documents`, `setAllowedDocumentTypes` to `operationTypes`, and remove the four document-type members and three status-configuration members from `references`.

Finally delete the existing tests in this file that send `kind: 'DOCUMENT_TYPE'` and those that exercise `referenceListDocumentTypeStatuses`, `referenceSetDocumentTypeStatusOrder` and `referenceSetDocumentTypeStatusFinality` — those channels no longer exist.

- [ ] **Step 2: Run and watch them fail**

Run: `pnpm vitest run --dir tests integration/ipc-handlers.test.ts`
Expected: FAIL — the channels do not exist.

- [ ] **Step 3: Declare the channels**

In `src/shared/ipc/channels.ts` remove `referenceListDocumentTypeStatuses`, `referenceSetDocumentTypeStatusOrder`, `referenceSetDocumentTypeStatusFinality`, and add:

```ts
  documentSetSigned: 'accounting:documents:set-signed',
  documentTypeList: 'accounting:document-types:list',
  documentTypeCreate: 'accounting:document-types:create',
  documentTypeRename: 'accounting:document-types:rename',
  documentTypeSetRequiredFields: 'accounting:document-types:set-required-fields',
  documentTypeSetCausesMovement: 'accounting:document-types:set-causes-movement',
  documentTypeListStatuses: 'accounting:document-types:list-statuses',
  documentTypeSetStatusRoute: 'accounting:document-types:set-status-route',
  documentTypeSetStatusFinality: 'accounting:document-types:set-status-finality',
  documentTypeDeactivate: 'accounting:document-types:deactivate',
  operationTypeSetAllowedDocumentTypes:
    'accounting:operation-types:set-allowed-document-types',
```

- [ ] **Step 4: Declare the schemas**

In `src/shared/schemas.ts`:

```ts
export const referenceKindSchema = z.enum([
  'LOCATION',
  'RESPONSIBLE_PERSON',
  'STATUS',
]);

const documentTypeRequirementsSchema = z.strictObject({
  requiresNumber: z.boolean(),
  requiresDocumentDate: z.boolean(),
  requiresRegister: z.boolean(),
  requiresRegisterEntryNumber: z.boolean(),
});

export const documentTypeListRequestSchema = z.strictObject({
  includeInactive: z.boolean().optional(),
});

export const documentTypeCreateRequestSchema = z.strictObject({
  name: z.string().trim().min(1),
  causesMovement: z.boolean(),
  requirements: documentTypeRequirementsSchema,
});

export const documentTypeRenameRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  name: z.string().trim().min(1),
});

export const documentTypeRequiredFieldsRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  requirements: documentTypeRequirementsSchema,
});

export const documentTypeCausesMovementRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  causesMovement: z.boolean(),
});

export const documentTypeStatusRouteRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  statusIds: z.array(identifierSchema).min(1),
});

export const documentTypeDeactivateRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
});

export const documentSignedRequestSchema = z.strictObject({
  id: identifierSchema,
  isSigned: z.boolean(),
});

export const operationTypeAllowedDocumentTypesRequestSchema = z.strictObject({
  operationTypeId: identifierSchema,
  documentTypeIds: z.array(identifierSchema),
});
```

Keep `documentTypeStatusesRequestSchema` and `documentTypeStatusFinalityRequestSchema` — they are reused by the new channels. Update `documentCreateRequestSchema`:

```ts
export const documentCreateRequestSchema = z.strictObject({
  documentTypeId: identifierSchema,
  number: optionalTextSchema,
  documentDate: optionalTextSchema,
  statusId: identifierSchema,
  registerName: optionalTextSchema,
  registerEntryNumber: optionalTextSchema,
  registeredOn: optionalTextSchema,
  isSigned: z.boolean(),
  note: optionalTextSchema,
});
```

Export the inferred request types next to the existing ones.

- [ ] **Step 5: Mirror the DTOs in `contracts.ts`**

Add to `PublicErrorCode`: `'DOCUMENT_DATE_REQUIRED'`, `'DOCUMENT_REGISTER_REQUIRED'`, `'DOCUMENT_REGISTER_ENTRY_REQUIRED'`, `'DOCUMENT_REGISTRATION_DATE_INVALID'`, `'DOCUMENT_TYPE_NOT_FOUND'`, `'DOCUMENT_TYPE_NAME_REQUIRED'`, `'DOCUMENT_TYPE_NAME_TAKEN'`, `'DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED'`, `'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT'`, `'BASIS_DOCUMENT_TYPE_NOT_ALLOWED'`, `'DOCUMENT_NOT_FOUND'`, `'STATUS_ROUTE_REQUIRED'`.

Add the DTO mirrors:

```ts
export type DocumentTypeDto = {
  readonly id: string;
  readonly name: string;
  readonly causesMovement: boolean;
  readonly requiresNumber: boolean;
  readonly requiresDocumentDate: boolean;
  readonly requiresRegister: boolean;
  readonly requiresRegisterEntryNumber: boolean;
  readonly isActive: boolean;
  readonly updatedAt: string;
};
```

Update the existing `DocumentDto` mirror with `number: string | null`, `documentDate: string | null`, `registerName`, `registerEntryNumber`, `registeredOn`, `isSigned`, and add `allowedDocumentTypeIds: readonly string[]` to the `OperationTypeDto` mirror.

- [ ] **Step 6: Register the handlers**

In `register-ipc.ts` add the service group and the registrations. The synchronous use case is wrapped in `Promise.resolve`, exactly like `operationTypes`:

```ts
  documentTypes: Pick<
    ManageDocumentTypes,
    | 'list' | 'create' | 'rename' | 'setRequirements' | 'setCausesMovement'
    | 'listStatuses' | 'replaceStatusRoute' | 'setStatusFinality' | 'deactivate'
  >;
```

```ts
  register(input, { channel: ipcChannels.documentTypeList, schema: documentTypeListRequestSchema, invoke: ({ includeInactive }) => Promise.resolve(documentTypes.list(includeInactive ?? false)), mapValue: command(ipcChannels.documentTypeList) });
  register(input, { channel: ipcChannels.documentTypeCreate, schema: documentTypeCreateRequestSchema, invoke: (request) => Promise.resolve(documentTypes.create(request)), mapValue: command(ipcChannels.documentTypeCreate) });
  register(input, { channel: ipcChannels.documentTypeRename, schema: documentTypeRenameRequestSchema, invoke: ({ documentTypeId, name }) => Promise.resolve(documentTypes.rename(documentTypeId, name)), mapValue: command(ipcChannels.documentTypeRename) });
  register(input, { channel: ipcChannels.documentTypeSetRequiredFields, schema: documentTypeRequiredFieldsRequestSchema, invoke: ({ documentTypeId, requirements }) => Promise.resolve(documentTypes.setRequirements(documentTypeId, requirements)), mapValue: command(ipcChannels.documentTypeSetRequiredFields) });
  register(input, { channel: ipcChannels.documentTypeSetCausesMovement, schema: documentTypeCausesMovementRequestSchema, invoke: ({ documentTypeId, causesMovement }) => Promise.resolve(documentTypes.setCausesMovement(documentTypeId, causesMovement)), mapValue: command(ipcChannels.documentTypeSetCausesMovement) });
  register(input, { channel: ipcChannels.documentTypeListStatuses, schema: documentTypeStatusesRequestSchema, invoke: ({ documentTypeId, includeInactive }) => Promise.resolve(documentTypes.listStatuses(documentTypeId, includeInactive ?? false)), mapValue: command(ipcChannels.documentTypeListStatuses) });
  register(input, { channel: ipcChannels.documentTypeSetStatusRoute, schema: documentTypeStatusRouteRequestSchema, invoke: ({ documentTypeId, statusIds }) => Promise.resolve(documentTypes.replaceStatusRoute(documentTypeId, statusIds)), mapValue: command(ipcChannels.documentTypeSetStatusRoute) });
  register(input, { channel: ipcChannels.documentTypeSetStatusFinality, schema: documentTypeStatusFinalityRequestSchema, invoke: (request) => Promise.resolve(documentTypes.setStatusFinality(request)), mapValue: command(ipcChannels.documentTypeSetStatusFinality) });
  register(input, { channel: ipcChannels.documentTypeDeactivate, schema: documentTypeDeactivateRequestSchema, invoke: ({ documentTypeId }) => Promise.resolve(documentTypes.deactivate(documentTypeId)), mapValue: command(ipcChannels.documentTypeDeactivate) });
  register(input, { channel: ipcChannels.documentSetSigned, schema: documentSignedRequestSchema, invoke: ({ id, isSigned }) => documents.setSigned(id, isSigned), mapValue: command(ipcChannels.documentSetSigned) });
  register(input, { channel: ipcChannels.operationTypeSetAllowedDocumentTypes, schema: operationTypeAllowedDocumentTypesRequestSchema, invoke: ({ operationTypeId, documentTypeIds }) => Promise.resolve(operationTypes.setAllowedDocumentTypes(operationTypeId, documentTypeIds)), mapValue: command(ipcChannels.operationTypeSetAllowedDocumentTypes) });
```

Delete the three `reference*DocumentTypeStatus*` registrations and the `DOCUMENT_TYPE` branches in `listReferences`, `createReference`, `updateReference` and `deactivateReference`. Narrow `IpcServices['references']` to the members that survive.

- [ ] **Step 7: Expose the API in preload**

In `src/preload/accounting-api.ts` add a `documentTypes` namespace mirroring the `operationTypes` namespace: one method per channel, each `invoke`-ing with the request object. Add `setSigned` to the `documents` namespace and `setAllowedDocumentTypes` to `operationTypes`. Remove the three status-configuration methods from the `references` namespace.

- [ ] **Step 8: Run the full gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS, with zero type and lint errors. This is the first point in the plan where `typecheck` is expected to be clean again.

- [ ] **Step 9: Confirm the renderer is untouched**

Run: `git diff --name-only main...HEAD -- src/renderer src/features`
Expected: empty output. If it is not empty, something leaked into the UI layer — revert it; the renderer belongs to a later plan.

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "feat(ipc): expose document type configuration, signing and the basis allowlist"
```

---

## Verification

After Task 8, verify against the design document rather than against this plan:

- [ ] `pnpm typecheck && pnpm lint && pnpm test` — clean.
- [ ] Every deviation listed in §2 of the design document is reflected in the business specification (Task 1), and no table or column for signatories, copies, officials, registers or units exists anywhere in `create-schema.ts`.
- [ ] `grep -rn "migrate\|drizzle" src package.json` returns nothing.
- [ ] A fresh database opens, seeds six document types, six operation types, four statuses, six allowlist rows, and a four-step route per type.
- [ ] Posting an operation whose basis document is a `Заявка` fails with `DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT`, and the same draft saves without error.
