# Property Accounting MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an offline macOS/Windows desktop application that tracks inventory-number balances, documents, statuses, receipts, transfers, write-offs, backups, and the one-time migration of the current Excel workbook.

**Architecture:** Use a modular feature-first structure around Electron's main, preload, and sandboxed renderer boundaries. Keep accounting rules in a framework-independent domain, orchestrate them through application use cases and owned ports, implement those ports in infrastructure adapters, and expose only narrow typed capabilities to renderer features.

**Tech Stack:** Electron, Electron Forge, Vite, React, TypeScript, React Router 7, TanStack Query 5, React Hook Form 7, `@hookform/resolvers`, `react-use` 17, Ant Design, Ant Design Icons, Zod 4, better-sqlite3, Drizzle ORM/Kit, Vitest, React Testing Library, Playwright, pnpm.

## Global Constraints

- The application works fully offline and never requires a cloud service or external database server.
- One local user works with one database at a time.
- The installed application includes all runtimes and SQLite support; users do not install Node.js or SQLite.
- Inventory numbers are strings and must never be parsed as JavaScript numbers.
- The operation ledger is the source of truth; the balance table is a transactionally maintained read model that can be rebuilt.
- One operation is atomic: either every line is applied or no line is applied.
- A posted operation may be edited without a visible reversal entry, but only by reversing and reapplying it inside one database transaction.
- UI copy and user-facing validation messages are Ukrainian.
- Use `antd` and `@ant-design/icons` as the single shared UI component system. Both must remain on MIT-licensed packages; do not introduce paid UI features or another general-purpose component library.
- Apply the approved calm professional theme through Ant Design `ConfigProvider` design tokens: neutral light surfaces, blue-graphite accents, normal form density, and compact data-table density.
- Use system fonts and bundle every UI asset locally; the packaged application must not fetch fonts, icons, styles, or other interface resources from the network.
- Use `react-router` major 7 with `HashRouter` as the renderer route owner so packaged `file://` navigation requires no server fallback. Keep logical route paths in `src/renderer/app/navigation.ts`; do not implement a custom router or scatter route literals through features.
- Use one `QueryClient` created in the renderer composition root. TanStack Query owns all typed preload reads, mutations, cache freshness, and targeted invalidation with `retry: false`, `refetchOnWindowFocus: false`, and `refetchOnReconnect: false`; components must not implement manual fetch/reload state.
- Use React Hook Form major 7 as the only owner of form values, dirty/touched state, field arrays, and submit lifecycle. Every renderer form has a feature-owned strict Zod 4 schema connected through `@hookform/resolvers/zod`; Ant Design controls provide presentation only, and Ant Design `Form` validation/state plus `Form.List` are prohibited.
- Use `react-use` major 17 directly for the approved debounce and clipboard scenarios; do not copy or wrap its implementation without a current domain-specific reason.
- The renderer has no direct Node.js, filesystem, or SQLite access; all access goes through a typed preload API.
- No authentication, encryption, scanned-document storage, document generation, or in-app Excel import in the MVP.
- Every implementation task follows red-green-refactor TDD and ends in a focused commit.
- Strict SOLID compliance is mandatory for every task and every checkbox step, including tests, refactoring, fixes, and review. A step or task is not complete while any SOLID violation remains.
- Pragmatic Clean Code compliance is mandatory for every task and checkbox step: precise domain names, focused functions, explicit effects and typed failures, no duplicated knowledge, and semantic ownership of configuration, protocol identifiers, limits, and other knowledge-bearing literals.
- Follow `AGENTS.md` and sections 3.1–3.6 of the approved design specification for every file, folder, import, component, hook, use case, adapter, and review.
- Organize renderer code by business feature and expose only minimal feature public APIs through `index.ts`; cross-feature deep imports and dependency cycles are prohibited.
- Do not create global `components`, `hooks`, `services`, `helpers`, `utils`, `common`, or `misc` dumping grounds. Create only folders and abstractions justified by a current responsibility and consumer.
- Architectural enforcement is manual for the MVP: do not add boundary linters or architecture-only tests. Every step must include the architecture review defined below.

### Mandatory SOLID Gate for Every Step

Before marking any checkbox step complete, inspect all code introduced or changed by that step and confirm every applicable item below. If a check fails, refactor and rerun the task's focused tests before continuing.

- **SRP:** every module, class, React component, service, and function has one explicit responsibility and one primary reason to change; presentation, use-case orchestration, domain policy, and infrastructure remain separated.
- **OCP:** variation is introduced behind stable contracts and composed extensions. Adding a document type, status, operation rule, repository, or platform implementation must not require unrelated edits to stable domain code.
- **LSP:** every implementation preserves its declared contract, domain invariants, result/error semantics, and observable behavior. Contract tests are required when multiple implementations of one port exist.
- **ISP:** expose narrow consumer-specific ports and preload capabilities. Split an interface when a consumer would otherwise depend on a method it does not use.
- **DIP:** domain and application use cases depend only on domain types and application-owned ports. Electron, React, SQLite, Drizzle, filesystem, and packaging details are injected at the composition root and must not leak inward.

The implementer must include a brief SOLID review in each task's commit/review notes, naming the responsibility boundaries, extension points, substitutable contracts, segregated interfaces, and dependency direction affected by that task. Do not add speculative abstractions: every interface must protect an identified boundary or enable an identified implementation substitution.

### Mandatory Architecture Gate for Every Step

Before marking a checkbox complete, inspect the changed files against `AGENTS.md` and specification sections 3.2–3.5. Confirm the architectural zone and owner of every new file, inward dependency direction, minimal public APIs, absence of cross-feature deep imports and cycles, correct state and side-effect ownership, and absence of god modules, vague shared folders, dead code, duplicate code, or speculative abstractions. Record any justified exception with its reason, scope, and revisit condition; silent exceptions are prohibited.

### Mandatory Clean Code Gate for Every Step

Before marking any checkbox step complete, inspect all code introduced or changed by that step against specification section 3.6. If a check fails, refactor the changed area and rerun the focused tests before continuing.

- **Names:** modules, types, functions, variables, and parameters reveal domain intent, use consistent terminology, and avoid vague containers or unexplained abbreviations.
- **Functions and abstraction:** each function performs one named operation at one level of abstraction. Extraction follows responsibility or policy, not an arbitrary line limit.
- **Arguments and modes:** prefer zero to two arguments; group one conceptual input in a typed object or domain value. Replace boolean control flags with named operations or explicit discriminated types.
- **Effects and state:** mutation, temporal coupling, and side effects are explicit. Queries do not secretly change state; transactional commands expose their result and failure semantics.
- **Duplication and APIs:** business knowledge, validation policy, mappings, formulas, and protocol identifiers have one owner. Public APIs stay minimal; coincidentally similar syntax is not abstracted without a shared concept and current consumer.
- **Errors and comments:** expected failures use typed results or stable domain/application errors; exceptions are neither swallowed nor leaked across boundaries. Comments explain non-obvious intent or constraints and never preserve dead code or narrate obvious implementation.
- **Literals and configuration:** user-configurable business values live in persisted reference data/configuration. Stable boundary identifiers use typed semantic registries, and limits/timeouts/units use named constants near the owning policy. Obvious one-use literals may remain local; global `constants.ts`, `strings.ts`, or mixed configuration dumping grounds are prohibited.
- **Scope:** leave the changed area cleaner and remove obsolete code, but do not expand the task into unrelated refactoring or introduce speculative abstractions.

The implementer must include a brief Clean Code review in each task's commit/review notes, naming any knowledge-bearing values introduced, where their ownership resides, and confirming the applicable checks above.

---

## Planned File Structure

```text
property-accounting/
├── AGENTS.md                         # mandatory repository instructions for agents/review
├── docs/superpowers/specs/
├── docs/superpowers/plans/
├── package.json
├── pnpm-lock.yaml
├── forge.config.ts
├── vite.main.config.ts
├── vite.preload.config.ts
├── vite.renderer.config.ts
├── drizzle.config.ts
├── playwright.config.ts
├── src/
│   ├── main/
│   │   ├── index.ts                    # Electron lifecycle entry point
│   │   ├── create-main-window.ts       # secure BrowserWindow construction
│   │   ├── register-ipc.ts             # validated IPC registration
│   │   └── composition-root.ts          # dependency construction
│   ├── preload/
│   │   ├── index.ts                    # narrow contextBridge implementation
│   │   └── accounting-api.ts           # typed capability adapters
│   ├── renderer/
│   │   ├── index.tsx                   # React entry point
│   │   ├── app/
│   │   │   ├── App.tsx                 # routes and application shell
│   │   │   ├── navigation.ts           # route definitions
│   │   │   ├── query-client.ts          # renderer-owned async-state policy
│   │   │   └── theme.ts                # Ant Design theme tokens
│   │   └── styles/
│   │       └── app.css
│   ├── shared/
│   │   ├── contracts.ts                # serializable DTOs and API interface
│   │   ├── schemas.ts                  # shared Zod request schemas
│   │   └── ipc/
│   │       └── channels.ts             # allowlisted channel constants
│   ├── domain/
│   │   ├── result.ts                   # framework-independent success/failure type
│   │   ├── inventory.ts                # inventory-number invariants
│   │   ├── documents.ts                # document/status invariants
│   │   ├── operations.ts               # operation types and validation
│   │   └── accounting.ts               # pure balance-delta calculation
│   ├── application/
│   │   ├── ports/                       # narrow owned dependency contracts
│   │   └── use-cases/
│   │       ├── inventory/
│   │       ├── documents/
│   │       ├── operations/
│   │       ├── references/
│   │       └── data-management/
│   ├── infrastructure/
│   │   ├── paths.ts                    # platform app-data paths
│   │   ├── database/
│   │   │   ├── schema.ts               # Drizzle SQLite schema
│   │   │   ├── connection.ts           # SQLite open/close and pragmas
│   │   │   ├── migrate.ts              # packaged migrations runner
│   │   │   ├── sqlite-operation-repository.ts
│   │   │   └── sqlite-catalog-repositories.ts
│   │   ├── backup/
│   │   │   ├── manifest.ts             # backup manifest schema/checksum
│   │   │   └── backup-service.ts       # safe backup/restore workflow
│   │   └── logging.ts                  # local redacted diagnostic log
│   ├── features/
│   │   ├── dashboard/                  # only required ui/model/api/lib segments
│   │   ├── inventory/
│   │   ├── operations/
│   │   ├── documents/
│   │   ├── references/
│   │   └── data-management/
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── renderer/
│   └── e2e/
└── tools/
    └── excel-migration/
        ├── migrate.ts                   # one-time developer CLI, not packaged
        ├── parse-workbook.ts
        ├── reconcile.ts
        └── types.ts
```

---

### Task 1: Secure Electron/React application shell

**Status:** Completed 2026-08-12. Verified with `pnpm lint`, `pnpm typecheck`, and the two Electron launch/security E2E tests.

**Files:**
- Create: `package.json`, `forge.config.ts`, `vite.*.config.ts`, `tsconfig.json`, `index.html`
- Create: `src/main.ts`, `src/preload.ts`, `src/renderer.tsx`, `src/app/App.tsx`, `src/app/theme.ts`, `src/styles/app.css`
- Create: `src/shared/contracts.ts`, `src/ipc/channels.ts`
- Create: `tests/e2e/app-launch.spec.ts`, `playwright.config.ts`

**Interfaces:**
- Produces: `window.accountingApi: AccountingApi` with no methods initially; the stable interface is extended in later tasks.
- Security invariant: `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, no remote content.

- [x] **Step 1: Scaffold the pinned project and remove demo code**

Run:

```bash
pnpm create electron-app@latest . --template=vite-typescript
pnpm add react react-dom antd @ant-design/icons zod
pnpm add -D @types/react @types/react-dom vitest @playwright/test electron-playwright-helpers
```

Replace the generated renderer with `renderer.tsx`; configure Forge makers for DMG/ZIP on macOS and Squirrel/ZIP on Windows. Keep dependency versions exactly as resolved in `pnpm-lock.yaml`.

- [x] **Step 2: Write the failing launch/security test**

```ts
test('opens the Ukrainian application shell without privileged renderer APIs', async () => {
  const { page } = await launchElectron();
  await expect(page.getByRole('heading', { name: 'Облік майна' })).toBeVisible();
  expect(await page.evaluate(() => typeof window.require)).toBe('undefined');
  expect(await page.evaluate(() => typeof window.accountingApi)).toBe('object');
});
```

- [x] **Step 3: Run the test and confirm the shell is missing**

Run: `pnpm test:e2e -- app-launch.spec.ts`

Expected: FAIL because the React heading and preload API do not exist.

- [x] **Step 4: Implement the secure window and themed React shell**

```ts
const mainWindow = new BrowserWindow({
  width: 1280,
  height: 800,
  minWidth: 1024,
  minHeight: 680,
  webPreferences: {
    preload: path.join(__dirname, 'preload.js'),
    nodeIntegration: false,
    contextIsolation: true,
    sandbox: true,
  },
});
```

Expose `Object.freeze({})` as `accountingApi`. Wrap the renderer in Ant Design `ConfigProvider` with the Ukrainian locale and the approved light theme from `src/app/theme.ts`. Use `Layout` and `Menu` to render the title and six navigation destinations: «Головна», «Майно», «Операції», «Документи», «Довідники», «Дані». Use only system fonts and local package assets.

- [x] **Step 5: Verify theme, offline assets, and application shell**

Run: `pnpm lint && pnpm typecheck && pnpm test:e2e -- app-launch.spec.ts`

Expected: all commands pass. The test also verifies the Ukrainian Ant Design locale, visible keyboard focus, and that initial rendering makes no HTTP(S) requests.

```bash
git add package.json pnpm-lock.yaml forge.config.ts vite.*.config.ts tsconfig.json index.html src tests playwright.config.ts
git commit -m "build: scaffold secure Electron React shell"
```

---

### Task 2: Adopt the repository architecture contract and migrate the completed shell

**Status:** Completed 2026-08-12. The pre-migration baseline was established by the Task 1 completion evidence before the shell migration; the post-migration controller run passed lint, typecheck, and both application-launch E2E tests.

**Files:**
- Create: `AGENTS.md`
- Create: `src/main/index.ts`, `src/main/create-main-window.ts`
- Create: `src/preload/index.ts`
- Create: `src/renderer/index.tsx`, `src/renderer/app/App.tsx`, `src/renderer/app/theme.ts`, `src/renderer/styles/app.css`
- Move: `src/ipc/channels.ts` → `src/shared/ipc/channels.ts`
- Modify: `forge.config.ts`, `vite.main.config.ts`, `vite.preload.config.ts`, `vite.renderer.config.ts`, `index.html`, `tests/e2e/app-launch.spec.ts`
- Delete after migration: `src/main.ts`, `src/preload.ts`, `src/renderer.tsx`, `src/app/App.tsx`, `src/app/theme.ts`, `src/styles/app.css`, empty `src/app`, `src/styles`, and `src/ipc` directories

**Interfaces:**
- Preserves: `window.accountingApi: AccountingApi`, the Ukrainian application shell, and all Task 1 security invariants.
- Produces: `createMainWindow(): BrowserWindow` as the single owner of secure window construction.
- Produces: repository-wide agent and code-review instructions in `AGENTS.md`.
- Establishes: `main`, `preload`, `renderer`, `features`, `application`, `domain`, `infrastructure`, and `shared` as the only top-level source zones permitted by the approved architecture.

- [x] **Step 1: Record the durable repository instructions**

Completed 2026-08-12. Created the approved root `AGENTS.md` with the source-of-truth link, dependency rules, feature public-API rules, Electron privilege boundary, React decomposition rules, file/folder checklist, manual architecture gate, and code-review rules. No architecture linters, boundary-test packages, or CI enforcement were introduced.

- [x] **Step 2: Capture the pre-migration verification baseline**

Established before migration through the Task 1 completion evidence recorded in Git (`d642509`, followed by the test-configuration fixes in `683f2a5` and `792f953`): `pnpm lint`, `pnpm typecheck`, and the Electron launch/security E2E checks passed before the path move.

This is a historical pre-migration baseline, not a newly observed rerun. If the baseline fails, diagnose it before migration and do not weaken an assertion to accommodate the move.

- [x] **Step 3: Move the shell into process-owned modules**

Move the Electron lifecycle to `src/main/index.ts` and extract BrowserWindow construction to `src/main/create-main-window.ts`. Move the context bridge to `src/preload/index.ts`. Move the React entry point, shell, theme, and stylesheet under `src/renderer`. Move the allowlisted channel constants to `src/shared/ipc/channels.ts` because both privileged boundaries will consume them.

Update Forge/Vite/HTML entry paths and every import in the same change. Preserve behavior exactly; this step changes ownership and paths, not UI or runtime behavior. Do not create unused `application`, `domain`, `infrastructure`, feature segment, or barrel files merely to make the planned tree exist.

- [x] **Step 4: Remove obsolete paths and perform the manual architecture review**

Confirmed the old files and now-empty directories are gone. Manual review against `AGENTS.md` and the approved architecture confirms: each moved module has one owner; dependencies point inward from Electron/React composition toward shared contracts; renderer code has no Electron/Node/SQLite access; preload exposes only the minimal frozen capability API; entry points contain no business policy; obsolete paths and duplicate implementations are removed; names reveal process and feature intent; effects are confined to process/API boundaries; no dead code, god module, or speculative abstraction was introduced.

- [x] **Step 5: Verify the migrated shell**

Controller verification on 2026-08-12: `pnpm lint`, `pnpm typecheck`, and `pnpm test:e2e -- app-launch.spec.ts` passed; the E2E suite reported 2 tests passing.

Expected: all commands pass with the same Ukrainian shell and security assertions as the baseline; the packaged application resolves the new main and preload entry points.

- [x] **Step 6: Commit the architecture foundation**

```bash
git add AGENTS.md forge.config.ts vite.*.config.ts index.html src tests/e2e/app-launch.spec.ts
git commit -m "refactor: adopt modular feature-first structure"
```

---

### Task 3: SQLite schema, migrations, and database lifecycle

**Status:** Completed 2026-08-13, including review fix rounds 1–3. Implemented the typed 12-table SQLite schema, immutable v1 plus additive v2 upgrade migration, strict integer storage for money/quantities, aligned typed and physical boolean active-flag checks, canonical supported schema-version validation, required pragmas, reopen-safe lifecycle, Electron composition, and packaged native-addon loading. Focused integration tests, typecheck, lint, package, and the launch/security E2E pass.

**Files:**
- Create: `drizzle.config.ts`
- Create: `src/infrastructure/paths.ts`
- Create: `src/infrastructure/database/schema.ts`
- Create: `src/infrastructure/database/connection.ts`
- Create: `src/infrastructure/database/migrate.ts`
- Create: `tests/integration/database-schema.test.ts`
- Modify: `src/main/index.ts`, `src/main/composition-root.ts`

**Interfaces:**
- Produces: `openDatabase(path: string): DatabaseContext`
- Produces: `DatabaseContext = { sqlite: BetterSqlite3.Database; db: BetterSQLite3Database<typeof schema>; close(): void }`
- Produces tables: `inventory_items`, `locations`, `responsible_people`, `document_types`, `statuses`, `document_type_statuses`, `documents`, `document_links`, `operations`, `operation_lines`, `balances`, `app_metadata`.

- [x] **Step 1: Install database dependencies and write the failing schema test**

Installed `better-sqlite3`, `drizzle-orm`, `@types/better-sqlite3`, and `drizzle-kit`; allowlisted the native build in pnpm. Before implementation, added the real-file integration test for text inventory numbers and duplicate active-number rejection. The production mutation it catches is removing the text/partial-unique storage contract.

Run:

```bash
pnpm add better-sqlite3 drizzle-orm
pnpm add -D @types/better-sqlite3 drizzle-kit
```

Test required constraints:

```ts
it('stores inventory numbers as text and rejects duplicate active numbers', () => {
  const ctx = openTestDatabase();
  ctx.sqlite.prepare(`INSERT INTO inventory_items
    (id, inventory_number, name, unit, unit_price_minor, is_active)
    VALUES (?, ?, ?, ?, ?, 1)`).run('a', '11160641706814400000', 'Тренажер', 'к-т', 900000000);
  expect(() => ctx.sqlite.prepare(`INSERT INTO inventory_items
    (id, inventory_number, name, unit, unit_price_minor, is_active)
    VALUES (?, ?, ?, ?, ?, 1)`).run('b', '11160641706814400000', 'Дубль', 'к-т', 900000000))
    .toThrow();
});
```

- [x] **Step 2: Run the schema test and verify it fails**

RED evidence: `pnpm vitest run tests/integration/database-schema.test.ts` exited 1 because `src/infrastructure/database/connection.ts` could not be resolved. Later strict cycles also proved the complete table list/reopen contract (1/2 failed with only two tables present), quantity boundaries (2/4 failed when zero/negative values were admitted), connection pragmas (1/5 failed with `journal_mode = delete`), path policy (missing module), and partial-index semantics (1/7 failed under a deliberately global unique-index mutation).

Run: `pnpm vitest run tests/integration/database-schema.test.ts`

Expected: FAIL because schema and connection modules do not exist.

- [x] **Step 3: Define schema and money/quantity storage rules**

Created all 12 required tables with text IDs and ISO-8601 UTC timestamp defaults. Prices use integer `unit_price_minor`; operation-line and balance quantities use integers with explicit SQLite storage-class checks plus the required positive/nonnegative checks, so fractional values are rejected despite SQLite affinity coercion. All five boolean-mode `is_active` columns declare the same `IN (0, 1)` policy in the typed Drizzle schema that immutable migrations enforce physically. The active inventory number uses the required partial unique index, including a test proving an archived number can be reused.

Store prices as integer minor units (`unit_price_minor`) to avoid floating-point errors. Store quantities as integer units in the MVP because the observed workbook uses count-like units; add a database `CHECK(quantity > 0)` on operation lines and `CHECK(quantity >= 0)` on balances. Use UUID text primary keys and ISO-8601 UTC timestamps.

Create a partial unique index:

```sql
CREATE UNIQUE INDEX inventory_active_number_unique
ON inventory_items(inventory_number)
WHERE is_active = 1;
```

- [x] **Step 4: Implement connection pragmas and packaged migrations**

`openDatabase` applies foreign keys, WAL, FULL synchronous mode, and the private named 5000 ms busy-timeout policy before running embedded transactionally applied migrations. `app_metadata.schema_version` advances through immutable v1 to v2; metadata must be a canonical nonnegative decimal and cannot exceed the latest migration supported by this binary. The v2 migration rebuilds the three affected tables, copies every column explicitly, recreates foreign keys/indexes/checks, validates referential integrity before commit, and restores foreign-key enforcement. The main composition root opens/migrates the database before creating the first window or any future IPC registration, and closes it on `before-quit`. `better-sqlite3` is externalized from the Vite main bundle so its rebuilt native binary resolves in packaged Electron.

Set `foreign_keys = ON`, `journal_mode = WAL`, `synchronous = FULL`, and `busy_timeout = 5000`. Run migrations before registering IPC handlers. Store `schema_version` in `app_metadata`.

- [x] **Step 5: Verify fresh and reopened databases**

GREEN evidence: the focused suite reached 21/21 passing tests after review fix round 3, including fresh creation at v2, exact table inventory, persisted `schema_version`, close/reopen data retention, populated-v1 upgrade retention, foreign-key/index/cascade preservation, sign and fractional money/quantity boundaries, malformed/future schema-version rejection, typed/physical active-flag parity, Drizzle boolean mapping, partial active-number uniqueness, path policy, and pragmas. Round 2 RED had 3/17 failing tests (five assertions): fresh and legacy databases stayed at v1 and all three upgraded fractional updates were admitted. A subsequent mutation RED had 2/18 failing tests when v2 uniqueness policies were removed; restoring all v2 foreign keys and indexes returned 18/18 GREEN. Round 3 RED had 1/21 tests failing with five soft assertions because all five typed active-flag checks were absent while the two new real-database mapping/enforcement tests already passed; adding the exact `IN (0, 1)` declarations returned 21/21 GREEN. Automated comparison confirms v1 SQL exactly matches `604da44`; round 3 leaves both migration definitions unchanged. `pnpm typecheck`, `pnpm lint`, `pnpm package`, and `pnpm test:e2e -- app-launch.spec.ts` also pass; E2E reports 2/2 and preserves renderer security assertions.

Manual review: schema, migration, connection, path, and main lifecycle modules each retain one responsibility; concrete SQLite/Node dependencies remain in infrastructure/main; domain/application/renderer/preload do not import infrastructure; no preload capability was widened; migrations precede the future IPC boundary; there are no cross-feature imports, cycles, god modules, broad ports, dumping-ground folders, dead code, or speculative runtime abstractions. Names expose accounting intent, the busy timeout has a private policy name, side effects stay at lifecycle/database boundaries, public APIs are limited to the required schema/context/path/composition contracts, v1 is immutable, and v2 matches the current typed schema including all five active-flag checks. Foreign keys are disabled only around the rebuild transaction, checked before commit, and restored in `finally`.

Run: `pnpm vitest run tests/integration/database-schema.test.ts && pnpm typecheck`

Expected: schema tests pass, including closing and reopening the same temporary database.

- [x] **Step 6: Commit database foundation**

```bash
git add drizzle.config.ts src/infrastructure src/main tests/integration package.json pnpm-lock.yaml
git commit -m "feat: add SQLite schema and migrations"
```

---

### Task 4: Pure accounting domain and balance deltas

**Files:**
- Create: `src/domain/inventory.ts`
- Create: `src/domain/operations.ts`
- Create: `src/domain/accounting.ts`
- Create: `src/domain/result.ts`
- Create: `tests/unit/accounting.test.ts`

**Interfaces:**
- Produces: `type Holder = { locationId: string; personId: string | null }`
- Produces: `type OperationKind = 'OPENING' | 'RECEIPT' | 'TRANSFER' | 'WRITEOFF' | 'DISPOSAL'`
- Produces: `type OperationState = 'DRAFT' | 'POSTED'`
- Produces: `OperationDraft` with lifecycle state and nullable basis-document reference
- Produces: `calculateDeltas(input: OperationDraft): Result<BalanceDelta[], DomainError>`
- Produces: `BalanceDelta = { inventoryItemId: string; holder: Holder; quantityDelta: number }`
- Produces: `calculateLineTotal(input: LineTotalInput): Result<number, LineTotalError>`

**Status:** Complete (2026-08-13).

**Evidence:** RED failed on the missing `src/domain/accounting` module. Review-driven RED cycles caught unsafe/fractional quantities, shared error mutation, missing lifecycle/document fields, invalid OPENING source/document acceptance, missing minor-unit line-total calculation, and non-null empty document references. Final focused tests passed 55/55; the full non-E2E suite passed 76/76; typecheck, lint, and diff check passed.

- [x] **Step 1: Write failing table-driven tests for every operation kind**

```ts
it.each([
  ['RECEIPT', null, warehouse, 5, [{ holder: warehouse, quantityDelta: 5 }]],
  ['TRANSFER', warehouse, unitA, 3, [
    { holder: warehouse, quantityDelta: -3 },
    { holder: unitA, quantityDelta: 3 },
  ]],
  ['WRITEOFF', unitA, null, 2, [{ holder: unitA, quantityDelta: -2 }]],
])('%s produces balanced deltas', (kind, source, destination, quantity, expected) => {
  expect(calculateDeltas(draft(kind, source, destination, quantity))).toEqual(ok(expected));
});
```

Add explicit failures for zero quantity, identical transfer endpoints, missing source, missing destination, duplicate inventory item lines, and blank inventory IDs.

- [x] **Step 2: Run tests and verify missing implementation**

Run: `pnpm vitest run tests/unit/accounting.test.ts`

Expected: FAIL on missing domain modules.

- [x] **Step 3: Implement pure validation and delta generation**

Do not import Electron, SQLite, Drizzle, React, or Node filesystem modules. Return stable error codes such as `QUANTITY_NOT_POSITIVE`, `SOURCE_REQUIRED`, `DESTINATION_REQUIRED`, and `SAME_ENDPOINT` with Ukrainian messages.

- [x] **Step 4: Add conservation property tests**

For every transfer, assert that the sum of deltas per inventory item equals zero. For receipts assert a positive sum; for write-off/disposal assert a negative sum.

- [x] **Step 5: Verify and commit domain accounting**

Run: `pnpm vitest run tests/unit/accounting.test.ts && pnpm typecheck`

```bash
git add src/domain tests/unit/accounting.test.ts
git commit -m "feat: implement accounting domain rules"
```

---

### Task 5: Transactional operation use case and balance rebuild

**Status:** Completed 2026-08-13, including the recorded lifecycle, timestamp, migration, and review fixes.

**Implementation status:** Complete in `81972df`; fix round 1 adds mandatory business date/note round-trip, monotonic posted-deletion balance timestamps, and schema v3 compatibility for timestamps written by the base implementation.

**Files:**
- Create: `src/infrastructure/database/sqlite-operation-repository.ts`
- Create: `src/application/ports/operation-repository.ts`
- Create: `src/application/use-cases/operations/post-operation.ts`
- Create: `src/application/use-cases/operations/rebuild-balances.ts`
- Create: `tests/integration/operation-service.test.ts`

**Interfaces:**
- Produces: `PostOperation.execute(draft: OperationDraft): Promise<Result<OperationDto, AppError>>`
- Produces: `PostOperation.update(id: string, draft: OperationDraft): Promise<Result<OperationDto, AppError>>`
- Produces: `PostOperation.deletePosted(id: string): Promise<Result<void, AppError>>`
- Produces: `RebuildBalances.execute(): Promise<Result<BalanceCheckDto, AppError>>`

- [x] **Step 1: Write failing receipt/transfer/write-off integration tests**

Seed one inventory item, warehouse, unit, and person. Post a receipt of 10, transfer 4, and write off 1. Assert balances are warehouse 6 and unit/person 3, total 9, and every ledger row retains its document link.

- [x] **Step 2: Write the atomic insufficient-balance test**

```ts
const result = await service.post(transferWithTwoLines([
  { itemId: itemA, quantity: 2 },
  { itemId: itemB, quantity: 999 },
]));
expect(result).toMatchObject({ ok: false, error: { code: 'INSUFFICIENT_BALANCE' } });
expect(await readAllBalances()).toEqual(before);
expect(await countOperations()).toBe(0);
```

- [x] **Step 3: Run tests and verify they fail**

Run: `pnpm vitest run tests/integration/operation-service.test.ts`

- [x] **Step 4: Implement post in one immediate SQLite transaction**

Within the transaction: validate referenced records, calculate deltas, read every affected balance, reject negative results, insert operation/lines, then upsert balances. Sort affected balance keys before reads/updates for deterministic behavior.

- [x] **Step 5: Implement edit by reverse-and-reapply**

Load the previous posted operation, calculate inverse deltas, apply them in memory, validate the replacement against that intermediate state, replace header/lines, then write final balances in the same transaction. Preserve operation ID and `created_at`; update `updated_at`.

- [x] **Step 6: Implement posted deletion and balance rebuild**

Deletion first verifies that reversing the operation cannot create negative downstream balances. `rebuildBalances()` scans posted operations in chronological `created_at, id` order into a temporary table, compares it with `balances`, and swaps only when consistent.

- [x] **Step 7: Verify rollback, editing, deletion, and rebuild**

Run: `pnpm vitest run tests/integration/operation-service.test.ts`

Expected: all scenarios pass and `PRAGMA integrity_check` returns `ok`.

- [x] **Step 8: Commit transaction engine**

```bash
git add src/application src/infrastructure/database tests/integration/operation-service.test.ts
git commit -m "feat: add transactional operation use cases"
```

**Fix round 1 evidence (2026-08-13):** RED proved that business date/note were dropped and five malformed/non-calendar dates were committed (`6 failed | 12 passed` integration; `5 failed | 55 passed` domain). A separate fixed-clock RED proved posted deletion moved affected balance timestamps from `.001Z` back to `.000Z` (`1 failed | 18 passed`). Independent review then identified that schema-v2 databases written by `81972df` retained technical timestamps that the new domain rule would reject; a v2 lifecycle RED failed schema-version and migration expectations before v3 existed. GREEN adds required `operationDate`, nullable `note`, explicit typed ISO calendar-date validation, symmetric SQLite post/find/edit mapping retained through rebuild, deletion timestamps strictly later than affected prior mutations via the existing monotonic policy, and schema v3 normalization of only the exact legacy UTC timestamp shape to its recoverable date prefix. Exact commands and manual SOLID/Clean Code gates are recorded in the Task 5 execution report.

---

### Task 6: Inventory, references, documents, and dynamic statuses

**Status:** Completed 2026-08-13, including the recorded review fix batch and final verification.

**Files:**
- Create: `src/domain/documents.ts`
- Create: `src/application/ports/catalog-repositories.ts`
- Create: `src/infrastructure/database/sqlite-catalog-repositories.ts`
- Create: `src/application/use-cases/inventory/manage-inventory.ts`
- Create: `src/application/use-cases/references/manage-references.ts`
- Create: `src/application/use-cases/documents/manage-documents.ts`
- Create: `tests/integration/catalog-services.test.ts`

**Interfaces:**
- Produces: `ManageInventory.search(query: InventorySearch): Promise<Page<InventorySummaryDto>>`
- Produces: `ManageInventory.getCard(id: string): Promise<InventoryCardDto | null>`
- Produces: `ManageInventory.create/update/archive`
- Produces: `ManageReferences` CRUD/deactivate methods for locations, people, document types, statuses, and type-status ordering.
- Produces: `ManageDocuments.create/update/setStatus/link/list/getCard`

- [x] **Step 1: Write failing inventory tests**

Test exact inventory-number lookup, case-insensitive name lookup, book/sheet lookup, computed total quantity, integer-minor-unit total value, holder distribution, operation history, and document list.

- [x] **Step 2: Write failing reference and status tests**

Verify two responsible people can belong to one location, one item can have balances with both people, only configured statuses are accepted for a document type, and used references are deactivated rather than deleted.

- [x] **Step 3: Write failing document tests**

Verify type/number/date/status/notes, document-to-document links, document-to-operation links, and a non-blocking duplicate warning for the same type/number/date.

- [x] **Step 4: Implement use cases with paginated repository queries**

Use bounded `limit` values (default 50, maximum 200). Return duplicate warnings as `warnings: [{ code: 'POSSIBLE_DUPLICATE_DOCUMENT', message: 'Можливий дублікат документа' }]` while still allowing save.

- [x] **Step 5: Verify service behavior and commit**

Run: `pnpm vitest run tests/integration/catalog-services.test.ts && pnpm typecheck`

```bash
git add src/domain/documents.ts src/application src/infrastructure/database/sqlite-catalog-repositories.ts tests/integration/catalog-services.test.ts
git commit -m "feat: add inventory document and reference use cases"
```

---

### Task 7: Typed IPC boundary and redacted diagnostics

**Status:** Completed 2026-08-13, including sender/navigation hardening, exhaustive capability routing, diagnostic safety, and the recorded final review fix batch.

**Files:**
- Modify: `src/shared/contracts.ts`, `src/shared/schemas.ts`, `src/preload/accounting-api.ts`, `src/main/composition-root.ts`
- Create: `src/main/register-ipc.ts`
- Create: `src/infrastructure/logging.ts`
- Create: `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Produces complete `AccountingApi` namespaces: `inventory`, `operations`, `documents`, `references`, `data`.
- Every method returns a serializable `Result<T, PublicError>`; no raw exception or database row crosses IPC.

- [x] **Step 1: Define and test request schemas**

Create Zod schemas for every create/update/search request. Assert an invalid negative quantity is rejected before the service is called and unknown object keys are stripped or rejected consistently.

- [x] **Step 2: Write the failing allowlist test**

Verify preload exposes only methods in `AccountingApi`, never exposes raw `ipcRenderer`, and `registerHandlers` registers only constants from `shared/ipc/channels.ts`.

- [x] **Step 3: Implement IPC adapters and preload bridge**

Example bridge shape:

```ts
contextBridge.exposeInMainWorld('accountingApi', Object.freeze({
  inventory: {
    search: (request) => ipcRenderer.invoke(CHANNELS.inventorySearch, request),
    getCard: (id) => ipcRenderer.invoke(CHANNELS.inventoryGetCard, { id }),
  },
  operations: {
    post: (request) => ipcRenderer.invoke(CHANNELS.operationPost, request),
    update: (id, request) => ipcRenderer.invoke(CHANNELS.operationUpdate, { id, request }),
  },
} satisfies AccountingApi));
```

- [x] **Step 4: Implement redacted logging**

Log timestamp, severity, stable error code, module, and stack trace. Do not log inventory numbers, names, responsible-person names, document numbers, quantities, prices, or notes. Rotate at 5 MB and retain three files.

- [x] **Step 5: Verify and commit IPC boundary**

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts && pnpm typecheck`

```bash
git add src/shared src/preload src/main src/infrastructure/logging.ts tests/integration/ipc-handlers.test.ts
git commit -m "feat: expose typed secure application API"
```

#### Final Tasks 2–7 review fix batch (2026-08-13)

**Status:** Complete on 2026-08-13. This historical batch was limited to the then-completed architecture, database, domain, operation, catalog, and IPC work; Tasks 8–14 were outside that review batch.

**Architecture:** Keep safe cumulative balance arithmetic and basis-document validation in domain/application policy, keep transactional lifecycle/reference enforcement in the operation repository adapter, and persist per-kind basis-document requirements through a narrow application-owned port implemented by SQLite. Preserve the existing narrow preload boundary while adding only the draft-delete and operation-policy capabilities required by the corrected backend contract.

**New-file ownership:**

- `src/application/ports/operation-policy-repository.ts` is owned by operation configuration in the application zone. It defines only the persisted policy query/update boundary and may depend on domain operation types, `Result`, and application errors.
- `src/application/use-cases/operations/manage-operation-policies.ts` is owned by operation-policy commands/queries in the application zone. It validates the immutable opening-balance rule and delegates through the narrow policy port.
- `src/infrastructure/database/sqlite-operation-policy-repository.ts` is owned by SQLite operation-policy persistence in the infrastructure zone. It implements the application port and exposes only `SqliteOperationPolicyRepository`.
- `.superpowers/sdd/2026-08-12-property-accounting-mvp/final-fix-report.md` is owned by SDD process evidence. It has no runtime dependency or public API.

**Persisted defaults:** `OPENING` is optional and continues to reject any supplied document. `RECEIPT`, `TRANSFER`, `WRITEOFF`, and `DISPOSAL` initially require a basis document. This follows specification section 5, Task 5's required document-linked ledger scenarios for receipt/transfer/write-off, and Task 12's explicit opening-without-document rule; later changes use persisted configuration rather than source edits.

- [x] **Step 1: Prove safe cumulative arithmetic and lifecycle failures**

Add real operation-service tests that fill a balance to `Number.MAX_SAFE_INTEGER`, reject the next receipt with `BALANCE_QUANTITY_OUT_OF_RANGE` without changing journal/balances, and reject a replay whose cumulative posted total exceeds the safe range without replacing current balances. Add draft tests covering create-without-balances, draft edit, draft-to-posted transition, posted-to-draft reversal followed by re-post, ordinary draft deletion, and rejection of the dangerous posted-delete command for drafts.

Run: `pnpm vitest run tests/integration/operation-service.test.ts`

Expected RED: unchecked addition accepts a lossy balance; draft update/delete returns `OPERATION_NOT_POSTED`.

- [x] **Step 2: Implement safe arithmetic and explicit lifecycle commands**

Return `BALANCE_QUANTITY_OUT_OF_RANGE` before any unsafe addition is persisted or reported as consistent. Let `update` handle both states transactionally, include a newly posted former draft in chronological prospective replay, add `deleteDraft`, and keep `deletePosted` restricted to posted operations with its existing downstream replay guard.

Run: `pnpm vitest run tests/integration/operation-service.test.ts && pnpm typecheck`

- [x] **Step 3: Prove active-reference and configurable document-policy behavior**

Add integration tests that reject inactive inventory/location/person references when first introduced, allow unchanged references on an existing draft or historical posted operation after deactivation, require active replacements, reject required-document posting atomically, allow an optional configured kind, and keep opening document-free. Add database tests for v5 seed rows and boolean/opening constraints, plus IPC tests for policy list/update and draft deletion.

Run: `pnpm vitest run tests/integration/database-schema.test.ts tests/integration/operation-service.test.ts tests/integration/ipc-handlers.test.ts`

- [x] **Step 4: Add immutable v5 operation policy storage and narrow APIs**

Create `operation_kind_policies(kind, basis_document_required, updated_at)` with one row per supported kind and a database constraint that keeps `OPENING` optional. Inject its query port into posting validation; expose separate list/update policy use cases and strict IPC requests. Add nullable `operations.posted_at` plus state-consistency triggers so creation metadata remains stable while draft posting/re-posting receives monotonic journal order. Reference validation requires active rows only when a reference is first introduced or changed, so deactivation cannot invalidate an unchanged saved draft or historical journal entry.

Run: `pnpm vitest run tests/integration/database-schema.test.ts tests/integration/operation-service.test.ts tests/integration/ipc-handlers.test.ts && pnpm typecheck`

- [x] **Step 5: Prove and fix migration/diagnostic safety**

Add a malformed schema-v3 fixture whose pre-existing `is_final` column lacks the required shape/check; reopening must fail and leave `schema_version = 3`. Add IPC tests proving `CatalogQueryError` and typed `STORAGE_FAILURE` results emit only code/module/error metadata, remain stable public results, and remain best-effort when diagnostics throws. Validate a pre-existing v4 column outside the immutable v4 SQL body before certification, and record routine failures before returning them.

Run: `pnpm vitest run tests/integration/database-schema.test.ts tests/integration/ipc-handlers.test.ts`

- [x] **Step 6: Complete manual gates, evidence, and verification**

Update this plan, the progress ledger, and the final-fix report with RED/GREEN evidence and the required SOLID, dependency-direction, Electron-boundary, public-API, side-effect, naming, dead-code, and abstraction review.

Run: `pnpm test && pnpm lint && pnpm typecheck && pnpm package && git diff --check`

Expected: all commands exit 0; focused operation, schema, and IPC suites are included in the full test result.

**Completion evidence:** 161 tests pass across 60 domain unit, 34 operation integration, 24 schema integration, 19 catalog integration, and 24 IPC/security integration tests. Lint has zero warnings, typecheck succeeds, Electron Forge packages the arm64 application, and `git diff --check` succeeds. The final report records RED/GREEN evidence, the manual architecture/Clean Code review, and independent-review dispositions.

---

### Task 8: Editable inventory details contract

**Status:** Completed 2026-08-13 in commit `54f0332`. RED/GREEN covered the full application/SQLite and typed IPC contracts; 175 tests, lint without warnings, typecheck, and `git diff --check` passed.

**Files:**
- Modify: `src/domain/inventory.ts`
- Modify: `src/application/ports/catalog-repositories.ts`
- Modify: `src/application/use-cases/inventory/manage-inventory.ts`
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts`
- Modify: `src/shared/contracts.ts`, `src/shared/schemas.ts`
- Modify: `src/preload/accounting-api.ts`, `src/main/register-ipc.ts`
- Modify: `tests/integration/catalog-services.test.ts`, `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Produces: `InventoryDetailsInput = { inventoryNumber: string; name: string; unit: string; unitPriceMinor: number; bookNumber: string | null; sheet: string | null }`, `InventoryDetailsValidationError = { code: 'INVENTORY_NUMBER_REQUIRED' | 'INVENTORY_NAME_REQUIRED' | 'INVENTORY_UNIT_REQUIRED' | 'INVENTORY_PRICE_INVALID'; message: string }`, and `validateInventoryDetails(input): Result<InventoryDetailsInput, InventoryDetailsValidationError>` in `domain`, with trimmed number/name/unit in the success value.
- Produces: `UpdateInventoryInput = { inventoryNumber: string; name: string; unit: string; unitPriceMinor: number; bookNumber: string | null; sheet: string | null }`.
- Changes: `AccountingApi.inventory.update(id, request: InventoryCreateRequest): Promise<Result<InventorySummaryDto>>`.
- Preserves: the inventory item's internal ID, balances, operation lines, document links, `createdAt`, and active/archive state.
- Applies: `docs/superpowers/specs/2026-08-13-editable-inventory-details-design.md` as the authoritative correction to the earlier immutable-field rule.

- [x] **Step 1: Write failing application and SQLite integration tests**

Add tests that create a card with balances, operation history, and a linked document, then update all six editable fields. Assert the same internal ID and `createdAt`, unchanged quantity/holders/operations/documents, a changed `updatedAt`, and `totalValueMinor = new unitPriceMinor × unchanged totalQuantity`. Assert no operation row is added. Add focused failures for empty number/name/unit, negative/fractional/unsafe price, conflict with another active number, retaining the card's own number, exact round-trip of a long text number, and reuse of an archived number regardless of its former unit or price. For every validation or uniqueness failure, assert all persisted fields remain unchanged.

- [x] **Step 2: Run the focused catalog tests and verify RED**

Run: `pnpm vitest run tests/integration/catalog-services.test.ts`

Expected: FAIL because `UpdateInventoryInput`, validation, and SQLite update currently exclude inventory number, unit, and price, while archived-number creation still enforces the obsolete identity rule.

- [x] **Step 3: Implement the domain, application, and SQLite update contract**

Use one domain-owned normalization/validation policy for create and update. Remove `INVENTORY_IDENTITY_IMMUTABLE`; active-number uniqueness is the only cross-card identity restriction. Normalize number/name/unit as text, validate price as a nonnegative safe integer, and pass the complete input through the application-owned port. Update all six columns plus `updated_at` in one SQLite statement selected by immutable internal ID. Translate the partial-unique-index conflict to `ACTIVE_INVENTORY_NUMBER_EXISTS`; return typed validation/not-found/storage failures without leaking SQLite details. Do not write balances, operations, operation lines, documents, or links. Let card queries derive current value from the updated price and unchanged quantity.

- [x] **Step 4: Write failing typed boundary tests**

Extend IPC tests to send the complete update request and assert exact long-number serialization, unknown-key rejection, sender validation, public conflict/validation errors, and delegation of all six fields. Assert that an invalid boundary request never calls the application capability.

- [x] **Step 5: Run the focused IPC tests and verify RED**

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts`

Expected: FAIL because the shared schema and `AccountingApi.inventory.update` currently expose only name, book number, and sheet.

- [x] **Step 6: Extend the shared schema, IPC, and preload contract**

Define the update payload from the same serializable field shape as `InventoryCreateRequest`; keep the `id` in the channel envelope. Preserve strict Zod unknown-key rejection, sender validation, the allowlisted IPC channel, frozen narrow preload capabilities, stable public results, and best-effort redacted diagnostics. Do not expose generic IPC or add renderer, Electron, Node.js, or SQLite dependencies to domain/application/shared code.

- [x] **Step 7: Verify, manually review, and commit**

Run: `pnpm vitest run tests/integration/catalog-services.test.ts tests/integration/ipc-handlers.test.ts && pnpm test && pnpm lint && pnpm typecheck && git diff --check`

Perform the mandatory SOLID, architecture, Electron-boundary, Clean Code, side-effect, public-API, naming, dead-code, and abstraction review. Confirm that validation has one owner, the application port remains narrow, the SQLite adapter is substitutable, the update is atomic, and the obsolete immutable-field error and duplicated policy are removed.

```bash
git add src/domain/inventory.ts src/application/ports/catalog-repositories.ts src/application/use-cases/inventory/manage-inventory.ts src/infrastructure/database/sqlite-catalog-repositories.ts src/shared/contracts.ts src/shared/schemas.ts src/preload/accounting-api.ts src/main/register-ipc.ts tests/integration/catalog-services.test.ts tests/integration/ipc-handlers.test.ts
git commit -m "feat: allow inventory detail corrections"
```

---

### Task 9: Inventory search and card UI

**Files:**
- Create: `src/renderer/app/navigation.ts`, `src/renderer/app/query-client.ts`
- Create: `src/features/inventory/ui/InventoryPage.tsx`
- Create: `src/features/inventory/ui/InventoryCardPage.tsx`
- Create: `src/features/inventory/ui/InventoryForm.tsx`
- Create: `src/features/inventory/ui/CreateInventoryDialog.tsx`
- Create: `src/features/inventory/model/inventory-form-schema.ts`
- Create: `src/features/inventory/api/inventory-api.ts`, `src/features/inventory/api/inventory-queries.ts`, `src/features/inventory/index.ts`
- Create: `tests/renderer/inventory-page.test.tsx`
- Modify: `src/renderer/index.tsx`, `src/renderer/app/App.tsx`, `src/renderer/styles/app.css`
- Modify: `package.json`, `pnpm-lock.yaml`

**Interfaces:**
- Consumes: `AccountingApi.inventory.search/getCard/create/update/archive`.
- Produces logical routes `/inventory` and `/inventory/:id` through renderer-owned `HashRouter`; features use React Router APIs and never own or concatenate hashes.
- Produces `inventoryApi`, which converts public `Result` values to DTOs or a stable `InventoryApiError`, plus feature-owned query options, mutations, and targeted inventory invalidation.
- Produces create and edit forms for the same six-field details shape. React Hook Form owns form state; `inventoryFormSchema` owns strict renderer syntax validation and safe major-UAH-to-minor-unit conversion; domain/application remain authoritative.
- Consumes: Task 8's complete editable-details update contract while preserving the card's internal ID and linked records.

- [ ] **Step 1: Install and configure the approved renderer foundations**

Install runtime dependencies `react-router@^7`, `@tanstack/react-query@^5`, `react-hook-form@^7`, `@hookform/resolvers`, and `react-use@^17`; install only `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, and `jsdom` as renderer-test development dependencies. Verify the resolved packages remain compatible with React 19, Electron/Vite, and the permitted license policy before accepting the lockfile.

Create `navigation.ts` as the sole registry of route IDs, logical paths, and menu metadata. Create `query-client.ts` as the owner of the local single-user defaults (`retry: false`, no focus/reconnect refetch). Create one `QueryClient` in `src/renderer/index.tsx`, then compose `QueryClientProvider` and `HashRouter` around `App`; do not export a mutable query-client singleton.

- [ ] **Step 2: Write failing shell and search-page tests**

Test that the «Майно» menu opens `/inventory`, direct hash navigation opens `/inventory/:id`, selected menu state follows the current location, and an unknown route shows a Ukrainian not-found result. Test debounced search through `react-use` by number/name/book/sheet, loading/empty/typed-error states, pagination in the query key, keyboard-accessible row navigation, and preservation of the full long inventory number in the DOM and clipboard.

- [ ] **Step 3: Write failing create and card tests**

Assert «Створити картку» opens a modal form for inventory number/name/unit/price/book/sheet, sends all six normalized fields, keeps the long number as text, preserves entered values after a typed validation/conflict/storage failure, closes only after success, invalidates all inventory lists, and navigates to the created card.

Assert the card renders properties, total quantity/value, holder distribution, operation history, linked documents, and an edit form for the same six fields. Saving must send all six fields, preserve the full long number as text, keep dirty values after a typed failure, invalidate the card and inventory lists after success, refetch the authoritative card, and then reset the form from that DTO. A changed price must display only the API-recalculated value while quantity and linked history remain unchanged. Test archive confirmation and post-success invalidation without optimistic mutation.

- [ ] **Step 4: Implement accessible inventory screens**

Use Ant Design `Input`, `InputNumber`, `Table`, `Descriptions`, `Tabs`, `Timeline`, `Modal`, `Alert`, and layout/feedback components. Connect controls to React Hook Form through `register` or `Controller`; do not use Ant Design `Form` rules/state. Configure the table's sorting, pagination, loading, empty, and error presentation instead of rebuilding table primitives. Keep labels, keyboard-focusable rows, Ukrainian messages, and explicit copy feedback. Format money from integer minor units with `Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH' })`; parse displayed major-unit price into a nonnegative safe integer number of minor units in the feature-owned Zod transform without floating-point rounding surprises.

When number or price changes, show the Ukrainian inline warning that links and quantities remain unchanged and that the new price recalculates current value; no double confirmation is required. Mutations await targeted invalidation/refetch. Do not optimistically calculate value, mutate query DTOs, call manual component `reload`, overwrite dirty form values on background refetch, or copy query results into component state.

- [ ] **Step 5: Verify, manually review, and commit**

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx && pnpm test && pnpm lint && pnpm typecheck && git diff --check`

Confirm the route registry has one owner; the `QueryClient` is renderer-owned and not exported as a mutable singleton; query parameters include debounced search and pagination; mutations invalidate inventory lists plus the affected card and await active refetches; RHF/Zod are the sole form-state/validation owners; the feature adapter is the only direct `window.accountingApi` consumer; `src/features/inventory/index.ts` exposes only route components needed by the renderer shell; and no renderer module imports Electron, Node.js, SQLite, application, or infrastructure code.

```bash
git add src/features/inventory src/renderer tests/renderer/inventory-page.test.tsx package.json pnpm-lock.yaml
git commit -m "feat: add inventory search and detail screens"
```

---

### Task 10: Operation wizard and editing UI

**Files:**
- Create: `src/application/ports/operation-query-repository.ts`, `src/application/use-cases/operations/query-operations.ts`
- Create: `src/infrastructure/database/sqlite-operation-query-repository.ts`
- Modify: `src/shared/contracts.ts`, `src/shared/schemas.ts`, `src/shared/ipc/channels.ts`
- Modify: `src/main/register-ipc.ts`, `src/main/composition-root.ts`, `src/preload/accounting-api.ts`
- Create: `src/features/operations/ui/OperationsPage.tsx`
- Create: `src/features/operations/ui/OperationWizard.tsx`
- Create: `src/features/operations/ui/OperationLinesEditor.tsx`
- Create: `src/features/operations/ui/OperationPreview.tsx`
- Create: `src/features/operations/model/operation-form-schema.ts`
- Create: `src/features/operations/api/operations-api.ts`, `src/features/operations/api/operation-queries.ts`, `src/features/operations/index.ts`
- Create: `tests/integration/operation-queries.test.ts`
- Create: `tests/renderer/operation-wizard.test.tsx`
- Modify: `src/renderer/app/App.tsx`, `src/renderer/app/navigation.ts`

**Interfaces:**
- Produces typed paginated operation list/get queries and a source-availability query through application-owned ports, SQLite adapters, strict shared schemas, sender-validated IPC, and the narrow frozen preload API; these capabilities must exist before renderer tests consume them.
- Consumes: operation post/update/delete/list/get, persisted operation policies, inventory search/card balances, document list, and reference list.
- Produces logical routes `/operations`, `/operations/new`, and `/operations/:id/edit` through the renderer-owned route registry.
- Produces a feature API adapter plus TanStack query options/mutations. Operation mutations await targeted invalidation for operation lists/cards, affected inventory cards/lists, documents linked by the operation, and dashboard public invalidation functions when those consumers exist.

- [ ] **Step 1: Write failing operation-query boundary tests**

Test paginated journal reads, exact operation-card reads, source availability by `inventoryItemId + locationId + personId`, stable not-found/storage/invalid-request errors, strict unknown-key rejection, sender validation, full long-number serialization, and preload allowlisting. Run the focused integration tests and verify RED because these read capabilities are absent.

- [ ] **Step 2: Implement narrow operation read capabilities**

Add only the application-owned `OperationQueryRepository` inputs/DTOs and `QueryOperations` use case required by the current wizard and journal. Implement the separate SQLite query adapter without changing balances or operations; pass reads through strict shared schemas, allowlisted IPC, and the frozen preload API. Do not broaden the transactional command repository, expose repository internals, add generic SQL/query IPC, or create a broad catalog service. Run focused integration tests, typecheck, and the manual boundary review before renderer work.

- [ ] **Step 3: Write failing operation-kind form tests**

Test all specification operation kinds and their fields: opening balance and receipt require a destination; transfer requires source and destination; write-off and other disposal require a source. Opening balance does not require a basis document. For every other kind, assert that the document requirement follows the persisted operation-type policy instead of a renderer constant. Test adding/removing multiple inventory rows and displaying source availability beside each row when a source is required.

- [ ] **Step 4: Write failing preview and validation tests**

Assert preview says, for example, «Склад: −4; Підрозділ А / Особа: +4», disables confirmation for insufficient balance, focuses the invalid row, and preserves all entered valid rows.

- [ ] **Step 5: Implement wizard with explicit draft/post actions**

Build the wizard with Ant Design `Steps` and presentation controls, React Hook Form, a feature-owned strict Zod schema, and `useFieldArray`; do not use Ant Design `Form` validation/state or `Form.List`. RHF owns the unsaved wizard values and step validation. TanStack Query owns policy/reference/inventory/document reads and mutations. After a successful draft save or post, await the relevant targeted invalidations and use the authoritative refetched DTO; do not mutate balances optimistically or call manual component reloads.

- [ ] **Step 6: Implement guarded edit and posted-delete flows**

Edit reuses the wizard and relies on the application transaction to reverse, validate, and reapply a posted operation without a visible reversal entry. Draft deletion uses an ordinary confirmation. Posted deletion uses an Ant Design `Modal` with `Alert`, the exact operation summary, checkbox «Я розумію наслідки», and second confirmation button. A generic `Popconfirm` is insufficient for this destructive flow.

- [ ] **Step 7: Verify, manually review, and commit operation UI**

Run: `pnpm vitest run tests/integration/operation-queries.test.ts tests/renderer/operation-wizard.test.tsx && pnpm test && pnpm lint && pnpm typecheck && git diff --check`

Confirm read operations are side-effect-free, IPC schemas/sender checks are strict, form/query state have one owner each, cross-feature imports use public `index.ts` APIs only, invalidations are targeted and awaited, and operation UI has no direct Electron/Node/SQLite/application/infrastructure imports.

```bash
git add src/application/ports/operation-query-repository.ts src/application/use-cases/operations/query-operations.ts src/infrastructure/database/sqlite-operation-query-repository.ts src/shared src/main src/preload src/features/operations src/renderer/app tests/integration/operation-queries.test.ts tests/renderer/operation-wizard.test.tsx
git commit -m "feat: add operation creation and editing workflow"
```

---

### Task 11: Documents, dynamic status configuration, and dashboard

**Files:**
- Create: `src/application/ports/data-integrity-repository.ts`, `src/application/use-cases/data-management/check-data-integrity.ts`
- Create: `src/infrastructure/database/sqlite-data-integrity-repository.ts`
- Modify: `src/shared/contracts.ts`, `src/shared/schemas.ts`, `src/shared/ipc/channels.ts`, `src/main/register-ipc.ts`, `src/main/composition-root.ts`, `src/preload/accounting-api.ts`
- Create: `src/features/documents/ui/DocumentsPage.tsx`, `src/features/documents/ui/DocumentCardPage.tsx`, `src/features/documents/model/document-form-schema.ts`, `src/features/documents/api/documents-api.ts`, `src/features/documents/api/document-queries.ts`, `src/features/documents/index.ts`
- Create: `src/features/references/ui/ReferencesPage.tsx`, `src/features/references/model/reference-form-schemas.ts`, `src/features/references/api/references-api.ts`, `src/features/references/api/reference-queries.ts`, `src/features/references/index.ts`
- Create: `src/features/dashboard/ui/DashboardPage.tsx`, `src/features/dashboard/api/dashboard-queries.ts`, `src/features/dashboard/index.ts`
- Create: `tests/integration/data-integrity.test.ts`
- Create: `tests/renderer/documents-dashboard.test.tsx`
- Modify: `src/renderer/app/App.tsx`, `src/renderer/app/navigation.ts`

**Interfaces:**
- Consumes: existing document/reference APIs, Task 10 operation list API, and a new read-only typed integrity report capability.
- Produces logical routes `/`, `/documents`, `/documents/:id`, and `/references` through the renderer route registry.
- Produces feature adapters/query options and narrow public invalidation functions. Cross-feature consumers import only those public functions/components through each feature's `index.ts`, never raw query keys or internal hooks.

- [ ] **Step 1: Write failing document-list/card tests**

Test filters for type/number/date/status, create/edit form, status selector limited to type mappings, related-document links, and related operations/items.

- [ ] **Step 2: Write failing reference-management tests**

Test add/rename/deactivate document types and statuses, reorder and assign allowed statuses to each document type, mark a type-status mapping final, and add/rename/deactivate locations and responsible people. Used reference records must be deactivated rather than physically deleted; show a Ukrainian explanation when deletion is attempted.

- [ ] **Step 3: Write failing dashboard tests**

Test recent operations, documents whose configured type-status mapping is not final, quick-action links for receipt/transfer/write-off, and integrity warnings returned by the data service.

- [ ] **Step 4: Implement the missing read-only integrity boundary**

Add a focused application-owned `DataIntegrityRepository` and read-only `CheckDataIntegrity` query. The SQLite adapter compares journal-derived quantities with the balance read model and runs SQLite integrity/schema checks without writing either source; expose only a serializable `IntegrityReportDto` through strict allowlisted sender-validated IPC. Keep balance rebuild a separate explicit command; a dashboard read must not repair data. Add focused integration tests for healthy, inconsistent-balance, invalid-SQLite/schema, and storage-failure states plus public error sanitization.

- [ ] **Step 5: Implement documents, references, and dashboard screens**

Use Ant Design `Table`, input/select controls, `Drawer` or `Modal`, `Tag`, and `Alert` consistently across these screens. React Hook Form plus feature-owned strict Zod schemas own every create/edit/configuration form; Ant Design provides labels/layout/controls only and does not own validation or form state. TanStack Query owns all reads and mutations. Document status choices and progression come only from the selected document type's persisted ordered mappings. Mark a type-status mapping with `is_final`; use it to classify unfinished documents. Changing document status must not create an operation or alter balances. Show possible duplicate warnings for the same type, number, and date without blocking document save.

Every successful document/reference mutation awaits targeted invalidation of its own lists/cards plus affected public consumers (linked inventory/operation cards and dashboard). Do not import another feature's raw keys or deep-import its adapters/hooks.

- [ ] **Step 6: Verify, manually review, and commit workflow screens**

Run: `pnpm vitest run tests/integration/data-integrity.test.ts tests/renderer/documents-dashboard.test.tsx && pnpm test && pnpm lint && pnpm typecheck && git diff --check`

Confirm dashboard queries are read-only, route/menu definitions have one owner, RHF/Zod and TanStack Query own form/async state respectively, dynamic mappings are never compiled into renderer constants, cross-feature access goes through public APIs, and no feature leaks transport or privileged dependencies.

```bash
git add src/application/ports/data-integrity-repository.ts src/application/use-cases/data-management src/infrastructure/database/sqlite-data-integrity-repository.ts src/shared src/main src/preload src/features/documents src/features/references src/features/dashboard src/renderer/app tests/integration/data-integrity.test.ts tests/renderer/documents-dashboard.test.tsx
git commit -m "feat: add documents references and dashboard"
```

---

### Task 12: Safe backup, restore, new database, and integrity checks

**Files:**
- Create: `src/infrastructure/backup/manifest.ts`
- Create: `src/infrastructure/backup/backup-service.ts`
- Create: `src/application/ports/backup-store.ts`
- Create: `src/application/use-cases/data-management/manage-database.ts`
- Create: `src/main/electron-database-file-selection.ts`
- Create: `src/features/data-management/ui/DataManagementPage.tsx`, `src/features/data-management/api/data-management-api.ts`, `src/features/data-management/api/data-management-queries.ts`, `src/features/data-management/index.ts`
- Create: `tests/integration/backup-service.test.ts`
- Create: `tests/renderer/data-management.test.tsx`
- Modify: `src/shared/contracts.ts`, `src/shared/schemas.ts`, `src/shared/ipc/channels.ts`, `src/main/register-ipc.ts`, `src/main/composition-root.ts`, `src/preload/accounting-api.ts`, `src/renderer/app/App.tsx`, `src/renderer/app/navigation.ts`, `package.json`, `pnpm-lock.yaml`

**Interfaces:**
- Produces application operations `ManageDatabase.createBackup(destination)`, `restoreBackup(source)`, and `createNewDatabase(destination)` over the application-owned backup/storage port. Electron file dialogs remain main-process input adapters: they select a path first and then call these use cases; application code does not depend on Electron dialog abstractions.
- Produces renderer capabilities `AccountingApi.data.createBackup()`, `restoreBackup()`, `createNewDatabase()`, `showDatabaseLocation()`, and `checkIntegrity()` without accepting arbitrary renderer-supplied paths. Main owns native save/open dialog and reveal-in-folder adapters, then passes the selected path inward.
- Consumes: Task 11's read-only `AccountingApi.data.checkIntegrity()` capability and `IntegrityReportDto`; Task 12 reuses it rather than creating a second integrity policy owner.
- Preserves: the existing working database/composition remains usable after cancel or any failed restore/new-database attempt; successful replacement swaps the active database context and invalidates every renderer query.

- [ ] **Step 1: Define the portable backup format and failing tests**

Use a ZIP with exactly `manifest.json` and `database.sqlite`. Manifest fields: `format: 'property-accounting-backup'`, `formatVersion: 1`, `schemaVersion`, `createdAt`, `databaseSha256`, and `appVersion`.

Before installation, select one maintained TypeScript-capable ZIP library with an MIT or Unlicense-compatible license and verify Node/Electron support; record the selected package/version in the lockfile and Task 12 review notes. Do not implement a custom ZIP container or use a package with an unapproved license.

Tests must reject wrong format, unknown newer format version, checksum mismatch, failed `PRAGMA integrity_check`, and a schema newer than the app.

- [ ] **Step 2: Implement safe backup creation**

Checkpoint WAL, use SQLite's backup API to a temporary file, run `integrity_check`, hash it with SHA-256, build ZIP in a temporary path beside the destination, then atomically rename it.

- [ ] **Step 3: Implement guarded restore**

Extract to a temporary directory; validate manifest/hash/schema/integrity before touching the working database; create an emergency backup of the current database; close current connections; atomically swap; reopen and migrate. On any failure, restore the emergency copy, reopen the original database, and return a typed failure without leaving a partial replacement.

- [ ] **Step 4: Implement the data-management screen**

Expose each operation through a distinct strict shared schema/channel/preload method with sender validation and stable public errors; never expose generic dialog, shell, filesystem, path, or IPC methods. Main invokes the native file picker/reveal operation, treats cancellation as a typed non-error outcome, and passes only the selected path to the application use case.

Provide «Створити резервну копію», «Відновити», «Створити нову базу», «Показати розташування» and «Перевірити цілісність». Restore and new database actions require clear destructive confirmation. TanStack Query owns integrity reads and commands; after successful restore/new database, clear or invalidate all queries before rendering the reopened database. Component state owns only modal visibility; no filesystem path is retained in renderer state.

- [ ] **Step 5: Verify backup round-trip and commit**

Run: `pnpm vitest run tests/integration/backup-service.test.ts tests/renderer/data-management.test.tsx && pnpm test && pnpm lint && pnpm typecheck && git diff --check`

Expected: a database backed up in one temporary directory restores logically equivalent records and relationships in another; the portable archive contains no platform-specific path and remains suitable for macOS/Windows interchange.

```bash
git add src/infrastructure/backup src/application src/features/data-management src/shared src/main src/preload src/renderer/app package.json pnpm-lock.yaml tests
git commit -m "feat: add portable backup and restore"
```

---

### Task 13: One-time Excel-to-SQLite migration tool

**Files:**
- Create: `tools/excel-migration/types.ts`
- Create: `tools/excel-migration/parse-workbook.ts`
- Create: `tools/excel-migration/reconcile.ts`
- Create: `tools/excel-migration/migrate.ts`
- Create: `tests/unit/excel-reconcile.test.ts`
- Create: `tests/fixtures/migration-sample.xlsx`
- Modify: `package.json`, `pnpm-lock.yaml`

**Interfaces:**
- Produces analysis CLI: `pnpm migrate:excel --input <xlsx> --report <json>`; it never creates a database.
- Produces confirmed-import CLI: `pnpm migrate:excel --input <xlsx> --report <json> --output <sqlite> --backup <backup> --confirm`; `--output`, `--backup`, and `--confirm` are all required to create the first working database.
- Produces report: counts/totals by location plus `issues[]` with source sheet, row, field, raw value, and stable issue code.
- This tool is excluded from Electron packaging.

- [ ] **Step 1: Create a sanitized fixture and failing parser tests**

Fixture includes two location sections, the same inventory number in both, two responsible people in one location, a long number stored as text, a long number already damaged into scientific notation, and conflicting prices for one number.

Before installing a workbook parser, verify that the selected maintained package can expose both raw and displayed XLSX cell values, supports the current Node/TypeScript tool runtime, and has an MIT or Unlicense-compatible license. Record the package/version/license decision in Task 13 review notes; do not use an unapproved-license package or implement an XLSX parser.

- [ ] **Step 2: Implement workbook parsing without numeric coercion**

Read displayed and raw cell values. Accept only exact digit/text inventory numbers. Flag scientific-notation identifiers as `POSSIBLY_LOST_DIGITS`; never invent their missing digits.

- [ ] **Step 3: Implement reconciliation rules**

Group by inventory number; require consistent name, unit, price, book, and sheet. Aggregate only exact duplicates of item/location/person. Put conflicts in the report and exclude them from the confirmed output database. The report contains quantity and value totals per location and overall, so the operator can review them before confirmation.

- [ ] **Step 4: Implement opening-balance database creation**

Without `--confirm`, stop after writing the reconciliation report and do not create or replace a database. With explicit confirmation, require new non-existing output and backup paths, create references and inventory records through application services, then one posted `OPENING` operation per location/person grouping with no document. Run balance rebuild and integrity check, compare database quantity/value totals per location and overall with the confirmed report, close the database, and create the first portable backup before reporting success. If any check or backup step fails, remove the incomplete new artifacts and leave any pre-existing path untouched.

- [ ] **Step 5: Verify totals against the fixture and commit**

Run: `pnpm vitest run tests/unit/excel-reconcile.test.ts && pnpm migrate:excel --input tests/fixtures/migration-sample.xlsx --report /tmp/migration-report.json && pnpm migrate:excel --input tests/fixtures/migration-sample.xlsx --report /tmp/migration-confirmed-report.json --output /tmp/migration-test.sqlite --backup /tmp/migration-test.backup --confirm`

Expected: the analysis invocation creates only the report; the confirmed invocation imports clean rows exactly, keeps ambiguous rows only in the report, matches quantity/value totals by location and overall, and creates a validated portable backup.

```bash
git add tools/excel-migration tests/unit/excel-reconcile.test.ts tests/fixtures/migration-sample.xlsx package.json pnpm-lock.yaml
git commit -m "feat: add one-time Excel migration tool"
```

---

### Task 14: End-to-end workflow, packaging, and cross-platform handoff

**Files:**
- Create: `tests/e2e/accounting-workflow.spec.ts`
- Create: `tests/e2e/backup-portability.spec.ts`
- Create: `scripts/build-local.mjs`
- Modify: `forge.config.ts`, `package.json`, `README.md`

**Interfaces:**
- Consumes the complete application.
- Produces installable macOS and Windows artifacts and documented manual verification steps.

- [ ] **Step 1: Write the end-to-end accounting scenario**

Automate through visible navigation and user-facing controls: open each menu route → create references → create inventory item through «Створити картку» → create and progress a document through an allowed non-final and final status without changing balances → receive 10 at the warehouse → transfer 4 from the warehouse to «Підрозділ А / Особа» → write off 1 from «Підрозділ А / Особа» → open inventory card → assert total 9 and distribution 6/3 → correct all six inventory details including a long number and a new price → assert the same linked operation/document history, quantity 9, and current value from the new price → edit the posted transfer to 5 → assert total 9 and distribution 5/4 with no visible reversal entry → create backup. Assert back/forward and direct hash routes preserve the expected screen and selected navigation item.

- [ ] **Step 2: Run the workflow and fix only observed integration defects**

Run: `pnpm test:e2e -- accounting-workflow.spec.ts`

Expected: PASS without external network access.

Fail the test on any HTTP(S) request so renderer dependencies, fonts, icons, styles, and application data are proven local during the complete workflow.

- [ ] **Step 3: Add production packaging configuration**

Exclude tests, migration sources, source maps, and development dependencies from the package. Include SQLite native bindings and migrations. Configure application ID `ua.local.property-accounting` and product name `Облік майна`.

- [ ] **Step 4: Build and smoke-test the macOS artifact**

Run: `pnpm make`

Install the artifact in a clean macOS user account. Verify offline launch, database creation, one operation, quit/reopen persistence, integrity check, backup, and restore without Node.js, SQLite, or developer tools installed separately.

- [ ] **Step 5: Build and smoke-test the Windows artifact**

Run the same locked commit in a Windows environment: `pnpm install --frozen-lockfile && pnpm test && pnpm make`.

Install on a clean supported 64-bit Windows VM and repeat the smoke test. Restore the backup created on macOS and verify the same inventory totals, holder distribution, operation history, and document links. Create a backup on Windows, restore it on macOS, and verify the same records and relationships in the reverse direction.

- [ ] **Step 6: Run the final verification suite**

Run:

```bash
pnpm lint
pnpm typecheck
pnpm vitest run
pnpm test:e2e
pnpm make
```

Expected: all checks pass; no test requires internet.

- [ ] **Step 7: Document operator and developer workflows**

README sections: supported platforms, install, first launch, create/restore backup, database location, developer setup, tests, packaging, migration CLI, and explicit warning that paper journals remain authoritative.

- [ ] **Step 8: Commit the release-ready MVP**

```bash
git add tests/e2e forge.config.ts package.json README.md scripts/build-local.mjs
git commit -m "test: verify packaged cross-platform accounting workflow"
```

---

## Final Acceptance Checklist

- [ ] The app installs and runs offline on macOS and supported 64-bit Windows without separate runtimes.
- [ ] Long inventory numbers round-trip exactly as strings.
- [ ] Renderer navigation is owned by the approved router and route registry; every first-version screen is reachable by keyboard-visible navigation in packaged `file://` builds.
- [ ] TanStack Query is the sole owner of preload-derived async state and uses explicit local-app retry/refetch policy plus awaited targeted invalidation.
- [ ] React Hook Form plus feature-owned strict Zod schemas are the sole owners of renderer form state and validation; Ant Design remains presentation-only.
- [ ] Users can create an inventory card from the inventory list and continue directly to the authoritative saved card.
- [ ] Number, name, unit, current price, book, and sheet can be corrected atomically without changing the internal ID, quantity, operation history, or document links; changing price recalculates current value.
- [ ] Inventory cards show total quantity/value, holder distribution, operations, and documents.
- [ ] Multi-line receipts, transfers, write-offs, edits, and guarded deletions are atomic.
- [ ] Dynamic document statuses are configurable per document type.
- [ ] Backups validate checksum/schema/integrity and transfer between macOS and Windows.
- [ ] The current workbook migration produces a reconciliation report and imports no ambiguous row silently.
- [ ] All unit, integration, renderer, E2E, integrity, and packaging checks pass.
- [ ] Every task and every checkbox step passed the mandatory SOLID gate for SRP, OCP, LSP, ISP, and DIP; the final architecture review finds no unresolved violation or dependency directed from the domain/application layers toward framework or infrastructure details.
