# Task 4 — ManageRecordTags

## Delivered

- Added `ManageRecordTags<Transaction = unknown>` with an owned, single `TransactionRunner` transaction per call.
- The transaction checks the target first, then normalizes labels, replaces the list using the same transaction handle, and returns typed Ukrainian failures.
- Added Tier 2 coverage for `application/use-cases/tags/*`.

## RED → GREEN

1. RED: `./node_modules/.bin/vitest run tests/unit/manage-record-tags.test.ts` failed because `manage-record-tags` did not exist (`Cannot find module .../manage-record-tags`).
2. GREEN: after the minimal implementation, the same focused command passed: 1 test file, 6 tests.

## Verification

- Focused unit test: 6/6 passed.
- `pnpm typecheck`: passed.
- `pnpm lint`: passed with the two known baseline warnings only:
  - unused `Flex` in `src/features/inventory/ui/InventoryDetailsFields/InventoryDetailsFields.tsx`
  - forbidden non-null assertion in `src/features/operations/api/operation-api.ts`
- `pnpm test`: 36 files, 419 tests passed.

## Files

- `src/application/use-cases/tags/manage-record-tags.ts`
- `tests/unit/manage-record-tags.test.ts`
- `docs/rules/backend.md`

## Self-review

- Confirmed the application use case imports no SQLite and the repository receives an existing transaction handle.
- Confirmed `setTags` calls the runner once and performs existence lookup before normalization, so a missing target wins over invalid labels.
- Confirmed the fake-based tests cover shared transaction identity, normalized labels, document and operation targets, invalid input without a write, empty-list replacement, stable missing-target codes, and one runner call per invocation.
- Confirmed the runner receives the typed `STORAGE_FAILURE` fallback: `Не вдалося зберегти позначки`.
- `git diff --check` produced no whitespace errors.

## Concerns

None for Task 4. The two pre-existing lint warnings above remain outside this task.

## Fix round 1/5 — transaction-handle identity

- Changed `tests/unit/manage-record-tags.test.ts:79-81`: added a `toBe` assertion comparing the transaction supplied to `targetExists` with the one supplied to `replaceTags`. This asserts object identity rather than structural equality and catches cloned transaction handles.
- Command: `pnpm vitest run tests/unit/manage-record-tags.test.ts && pnpm typecheck`
- Output: focused Vitest suite passed (1 file, 6 tests); `tsc --noEmit` exited successfully.
