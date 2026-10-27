# Task 1 report — atomic inventory deletion and usage

Status: DONE
Base: `316c48c`; branch: `feat/inventory-card-deletion`.

## Implementation

Updated `docs/spec.md` before production changes. Sections 7.3–7.4 now define deletion of unused active and archived cards, every blocking reference including zero balance rows and zero-net history, current transaction checks, typed refusals, owned attribute cleanup, and release of both numbers. Section 4.1 clarifies that number uniqueness applies to retained cards. `docs/architecture.md` records why deletion has narrow, separate ports and why the registry/schema check protects historical references. `docs/status.md` remains unchanged; UI and new channels belong to Task 2.

- `InventoryUsageLinkDto` and `InventoryUsageDto` define serializable link counts. Operations are distinct regardless of card line count and carry a draft count.
- `InventoryUsageReader<Transaction>` and `InventoryDeletionWriter<Transaction>` are separate narrow ports. Existing `InventoryCardWriter` consumers gain no required methods.
- `InventoryDeletionCommands.delete` opens exactly one transaction and performs `exists → linksOf → delete → ok`. Both refusal paths run before the first write. The application alone decides whether links forbid deletion.
- `SqliteInventoryUsageReader.usage` returns typed not-found and maps storage failures. `linksOf` uses its supplied transaction handle and lets storage exceptions reach the transaction runner.
- `inventoryForeignKeys` declares exactly three BLOCK references (`operation_lines`, `inventory_document_links`, `balances`) and two OWNED references (`inventory_item_categories`, `inventory_item_sources`). The reader counts the declared BLOCK tables. The writer removes only declared OWNED rows and the card. An integration test enumerates every incoming FK through `pragma_foreign_key_list` and compares it exactly, so an unknown FK fails coverage.
- `SqliteInventoryCardWriter` implements the deletion port without expanding unrelated writer contracts. No documents, operations, journal rows or balances are deleted or updated.
- `inventoryCardNotFound` centralizes the existing typed absence in inventory failures; existing commands reuse it without behavior changes.

Required supporting changes, discussed with and approved by the controller:

1. `vitest.config.mts` now includes `src/application/**/*.test.ts`. Previously the required colocated command test was silently skipped. This remains a backend-only scope.
2. `src/shared/ipc/result.ts` registers `INVENTORY_ITEM_IN_USE` with `inventoryItemId` and `links`. Extending `InventoryFailure` otherwise broke existing inventory and Excel-import handler assignability.
3. `src/main/ipc/secure-handler.ts` explicitly copies that payload before its generic error fallback. A focused regression proves the fields survive and unrelated storage detail does not. No channel or handler registration was added.

## New-file responsibilities and boundaries

Ownership was stated before creating files:

| File | Owner / zone | Responsibility / dependencies / minimal API |
| --- | --- | --- |
| `src/application/inventory/inventory-deletion-commands.ts` | inventory / application | Transactional business decision; domain Result, inventory ports/failures and transaction port; `InventoryDeletionCommands.delete` |
| `src/application/inventory/inventory-deletion-commands.test.ts` | inventory / backend test | Guard ordering, one transaction, typed refusal and absence of early writes; command and port doubles; no production API |
| `src/infrastructure/database/inventory/inventory-foreign-keys.ts` | inventory / infrastructure | Exact incoming FK declaration and roles; no external runtime dependencies; `inventoryForeignKeys` |
| `src/infrastructure/database/inventory/sqlite-inventory-usage-reader.ts` | inventory / infrastructure | Count current references; SQLite, application types/failure, shared DTO types, domain Result and read failure boundary; `usage` and `linksOf` |
| `tests/integration/inventory-deletion.test.ts` | inventory / cross-module backend test | Real SQLite deletion, usage, number reuse, rollback and FK coverage; production adapters/use cases and existing test support; no production API |
| This report | task evidence / documentation | Concrete implementation and verification record; no runtime dependency or API |

## RED / GREEN evidence

1. Wrote both new suites before implementing production behavior.
2. Ran `corepack pnpm vitest run src/application/inventory/inventory-deletion-commands.test.ts tests/integration/inventory-deletion.test.ts`. Initial RED: missing `InventoryDeletionCommands` module; discovered the application suite was skipped by the old include.
3. After correcting Vitest scope, repeated the exact command: both suites RED because the deletion module did not exist (2 failed suites). This matches the brief's requested missing-interface RED condition.
4. Implemented DTOs, ports, command and adapters. Repeated exact command: GREEN, 2 files / 21 tests.
5. Added public error transport regression before changing `publicResult`. Ran `corepack pnpm vitest run tests/integration/ipc-handlers.test.ts -t 'publicResult preserves inventory'`: RED, 1 failure; received failure omitted `inventoryItemId` and `links`.
6. Added explicit failure mapping, then ran `corepack pnpm vitest run src/application/inventory/inventory-deletion-commands.test.ts tests/integration/inventory-deletion.test.ts tests/integration/ipc-handlers.test.ts -t 'InventoryDeletionCommands|atomic inventory card deletion|publicResult preserves inventory'`: GREEN, 3 files / 22 tests, 137 unrelated IPC tests skipped by the explicit filter.

Coverage includes deletion of active/archived unused cards with shared book/category/source, full-table preservation except the exact card and owned rows, reuse of both numbers through the existing create command, drafts, posted operations, zero-net operation history, manually attached documents despite their cascade FK, positive and zero balance rows, all link kinds and operation deduplication, another card's empty usage, stale empty usage rechecked before deletion, unknown/repeated deletion, storage read exceptions, runner mapping, late delete failure rollback, supplied transaction connection and exact FK coverage. Every refused deletion compares complete contents of every table, not just row counts.

## Final verification

- `corepack pnpm typecheck` — PASS (exit 0).
- `corepack pnpm lint` — PASS (exit 0).
- `corepack pnpm test` — PASS (exit 0), 138 files / 1,748 tests. Baseline: 136 files / 1,726 tests; added 22 tests.
- `git diff --check` — PASS.
- Prettier applied to changed TypeScript files; no dependencies added.

An intermediate typecheck failed first on the missing public failure variant, then on the fallback transport branch. Both concrete causes were fixed as described above; the final full gate is clean. The first full suite before the transport regression also passed 138 files / 1,747 tests.

## Self-review

Checked every repository completion question against the changed area. Domain/application import no React, Electron or SQLite. SQL stays in infrastructure, which opens no transaction; the command owns a single transaction. The application performs allow/deny checks before writes. The usage screen path does not reconstruct domain entities or call a write use case. Existing import/create/edit code keeps its original port. Shared changes are only serializable contracts and typed errors with consumers in different zones. No number conversion or floating point arithmetic was introduced. No balances or journal mutations, schema migration, dependency, renderer code/test, hidden mutable state, generic API, dead implementation or temporary production code was added. New exports have English interface comments and all new UI-facing failures are Ukrainian. Refusal and storage rollback preserve all tables. Number-lifetime comments match the updated specification.

The referenced enrichment plan is absent; implementation uses the actual schema (stamp 10) and current inventory attributes. No blocker results from that missing historical plan.

## Files in the task commit

- `docs/spec.md`
- `docs/architecture.md`
- `src/application/inventory/failures.ts`
- `src/application/inventory/inventory-commands.ts`
- `src/application/inventory/inventory-deletion-commands.ts`
- `src/application/inventory/inventory-deletion-commands.test.ts`
- `src/application/inventory/ports.ts`
- `src/infrastructure/database/inventory/inventory-foreign-keys.ts`
- `src/infrastructure/database/inventory/sqlite-inventory-card-writer.ts`
- `src/infrastructure/database/inventory/sqlite-inventory-usage-reader.ts`
- `src/main/ipc/secure-handler.ts`
- `src/shared/inventory/contract.ts`
- `src/shared/ipc/result.ts`
- `tests/integration/inventory-deletion.test.ts`
- `tests/integration/ipc-handlers.test.ts`
- `vitest.config.mts`
- `.superpowers/sdd/2026-10-27-inventory-card-deletion/task-1-report.md`

## Concerns

None within Task 1. New usage/delete channels, preload exposure, confirmation UI, usage display and manual UI validation remain explicitly assigned to Task 2.
