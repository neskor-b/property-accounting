# Task 9 — accounting core in OperationCommands

Implemented by Codex on `refactor/backend-standard-path`; controller review is pending. The ledger has not been marked complete.

## Changes

- Preserved and finished the inherited uncommitted Task 9 implementation. Pure accounting/movement/operation modules and balance stages now live in `domain/operations`; replay no longer depends on an application record or failure type.
- `OperationCommands` owns one synchronous transaction work callback per post, update, delete, basis-document change and rebuild. Preparation and reference decisions run inside that callback; the journal and projection adapters receive its handle and do not open transactions or catch errors.
- Introduced `OperationRecord`, journal/projection/reference ports, typed operation failures and `checkOperationReferences`, preserving retained inactive-reference rules and refusal order. Unified journal timestamp allocation through `nextTimestamp`.
- Removed the former SQLite operation repository and post/rebuild use cases. Main invokes `OperationCommands.post` and its rebuild method without changing channel/request shapes. Legacy transport and screen queries remain for Task 10.
- Updated all affected integration-test constructors and demo fixtures, service-date transition callers and documentation references. Existing operation-service assertions are unchanged.
- Added a narrow read-only `SqliteBalanceConsistency` for existing home/data consumers. It preserves the old check behavior with storage-failure translation, without keeping the deleted write repository. Task 10 should fold this capability into operation queries; no compatibility re-export exists.
- Added test-only `operation-fixture.ts` to construct real commands and separate consistency reads with deterministic clocks. It never accesses a real application database.

## Test evidence

- At resume, `corepack pnpm typecheck` was red because composition and fixtures referenced removed modules. Corrected all integration call sites.
- Focused run: operation-commands, operation-references and operation-service — 3 files / 68 tests passed. The 61 existing operation-service tests retain their original expectations, including editing movement and comparing incremental balances with two full rebuilds.
- Full gate: `corepack pnpm typecheck && corepack pnpm lint && corepack pnpm test` — typecheck clean, lint clean (no warnings), 85 files / 1,038 tests passed.
- The three command integration tests verify rollback after journal replacement when the second balance write throws SQLite IOERR, thrown TypeError propagation without row changes, and operation-type preparation against a configuration change made inside the same write transaction.
- Four reference tests cover newly chosen inactive locations, retained inactive locations, missing inventory and missing documents/document activity.
- `git diff --check` clean. Searches found no `.transaction(` or `catch` in `src/infrastructure/database/operations`; no outward zone dependencies in `domain/operations`; no SQLite/Electron imports in `application/operations`. Removed source/test imports have no remaining callers. Plan references intentionally describe old paths as migration sources.

## Concerns and deviations

- Behavioral RED provenance cannot be reconstructed: tests and most production implementation were inherited, and no earlier Task 9 report or witnessed RED log was available. This report claims only the actually observed typecheck failure and the current green test runs.
- The brief suggests deactivating an operation type inside the transaction should cause a refusal. Existing `SqliteOperationTypeRepository.find` accepts inactive types; changing that would violate the plan's behavior-preservation requirement. The inherited test instead changes `basis_document_required` inside the same transaction and verifies the existing refusal. Operation-type lookup migration and its existing broad catch remain Tasks 11/12 concerns.
- `OperationFailure` retains the legacy `AppError` union until dependent type-query migrations narrow their failures. Legacy `BalanceCheckDto` remains in the application port until the query contract migration.
- The existing backend permits posted-operation update/delete while the current service-date specification/UI locks posted operations. Preserved the legacy backend behavior explicitly required by Task 9; did not introduce a new policy during this refactor.
- `SqliteBalanceConsistency` is a temporary query ownership split with a concrete removal destination (Task 10 `OperationQueries`), needed by current home/data reads after deleting the old repository.

## Manual checks not run

The GUI TRANSFER/COMMISSION posting, negative-balance edit refusal, referenced launch deletion refusal and Home balance rebuild checks were not run. Human GUI checks remain pending in the ledger. The posted-edit/delete checks cannot be reached through the currently locked UI; their backend behavior is covered by the integration suite. No real working database was modified.
