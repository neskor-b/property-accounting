# Task 3 report — record-tag ports and SQLite adapters

## Implementation

- Added the generic `TransactionRunner<Transaction>` application port. Its work
  callback is synchronous and receives the existing transaction handle.
- Added the handle-scoped, synchronous `RecordTagRepository<Transaction>` port
  with explicit target existence and replacement operations, plus typed
  `RecordTagTarget` and `RecordTagError`.
- Added `SqliteTransactionRunner`: it is the sole new owner of
  `sqlite.transaction(...).immediate()`, translates only genuine
  `better-sqlite3` `SqliteError` instances to the supplied persistence failure,
  and rethrows all other errors.
- Added a repository with no database constructor, transaction creation, or
  exception handling. It uses only the supplied transaction handle to check the
  closed-list owner table, delete old rows, and insert the ordered labels.
- Added task-scoped tag query functions. The batch read uses one `IN (...)`
  query and preserves `sort_order`.

## RED → GREEN

- RED: `./node_modules/.bin/vitest run tests/integration/record-tags.test.ts`
  failed before implementation because it could not resolve
  `sqlite-record-tag-repository`.
- GREEN: the same command passed after implementation: `1 passed`, `12 passed`.

## Rollback evidence

The integration test first stores `['попередня']`, then replaces it with
`['Терміново', 'терміново']`. The first new row is inserted after deleting the
old list; the second violates the real folded-label unique constraint. The
runner returns `{ ok: false, error: STORAGE_FAILURE }`, and the later read is
still `['попередня']`, proving the immediate transaction rolled back the
partial replacement.

## Full gate evidence

- `pnpm typecheck` — PASS.
- `pnpm lint` — PASS with 0 errors and only the two known baseline warnings:
  unused `Flex` in `InventoryDetailsFields.tsx` and a non-null assertion in
  `operation-api.ts`.
- `pnpm test` — PASS: 35 files, 413 tests.
- `git diff --check` — PASS.

## Files

- `src/application/ports/transaction-runner.ts`
- `src/application/ports/record-tag-repository.ts`
- `src/infrastructure/database/sqlite-transaction-runner.ts`
- `src/infrastructure/database/sqlite-record-tag-repository.ts`
- `src/infrastructure/database/sqlite-record-tag-queries.ts`
- `tests/integration/record-tags.test.ts`

## Self-review

- `src/application/**` imports no SQLite module.
- The SQLite repository accepts a passed `BetterSqlite3.Database` handle and
  does not call `transaction` or catch failures; only the runner owns those
  responsibilities.
- Table and column names come from a closed `DOCUMENT`/`OPERATION` mapping;
  record ids and labels remain bound SQL values.
- Integration tests cover replacement order, empty replacement, both missing
  owner codes, batch reads, document and operation cascades with clean
  `foreign_key_check`, and rollback after a real SQLite failure.
- No packages, schema changes, use case, or Task 4 ownership were introduced.

## Concerns

None. The two lint warnings are pre-existing baseline warnings explicitly
excluded by the task brief.
