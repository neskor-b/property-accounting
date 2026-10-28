# Task 1 execution report

## Implemented

- Separate singles and alternative groups in operation type request/read contracts. `basisDocumentGroups` is always present on DTOs. Omission on create/replacement clears groups.
- Groups have stable ids restricted to ASCII letters, digits, underscore and hyphen (safe field identities), trimmed names of 1–200 characters, 2–50 members. The total configuration holds at most 50 distinct types and rejects repeated types/group ids before any write. Controller approved name/id constraints.
- Authoritative configuration commands validate existence, ability to be a basis and inactive retention across the union of previous singles/group members. Both lists are replaced inside the existing transaction.
- Domain posting accepts exactly one document per group, reports all missing group ids/names, or a violating group id with selected type ids. Draft checks remain existence and at most one document per type. OperationCommands revalidates current configuration, including posted updates and import `postWithin`.
- Strict nested IPC objects and group payload preservation; existing type failure payloads unchanged.
- Baseline and forward migration 12→13 add group/member tables, composite membership keys, cascading group ownership and document type references. Existing singles, operation basis relation and pair link behavior remain unchanged.
- Batched group/member reads sort by Ukrainian name and stable id. Selected alternative members sort as required. Document type usage/deletion includes memberships once per operation type; unused operation type deletion cascades memberships.
- Spec and architecture updated. Prepared design and active plan included unchanged as instructed. The active plan is retained for Tasks 2–3.
- No renderer changes, renderer tests or manual checks.

## Source ownership / architecture review

Only new source file is `src/domain/operations/basis-documents.test.ts`: operations-owned pure domain regression suite, depends on Vitest and sibling rule, no public API. Existing modules own all production additions. `vitest.config.mts` now includes `src/domain/**/*.test.ts`; the prior config silently excluded colocated domain tests. It still excludes renderer tests.

Domain/application remain free of privileged adapters; existing transaction ownership and balance projection are unchanged. No new dependency, channel, preload privilege, persistence snapshot or alternate operation basis relation was introduced. Screen reads return DTOs directly. New exported types carry English interface comments.

## RED evidence

1. `corepack pnpm vitest run src/domain/operations/basis-documents.test.ts tests/integration/basis-document-contract-capacity.test.ts` — exit 1; contract suite 1 failed/12 passed, valid group rejected because the new field did not exist. The domain file was initially excluded by the existing Vitest glob, discovered and fixed before the next run.
2. `corepack pnpm vitest run src/domain/operations/basis-documents.test.ts` — exit 1; 6 failed/1 passed. Each valid A/B/C alternative was rejected, missing groups were accepted, multiple selection had no group failure, independent groups were unsupported.
3. `corepack pnpm vitest run tests/integration/operation-types.test.ts` — exit 1; 3 failed/18 passed. Groups were not persisted, duplicate membership was accepted, and new inactive group members bypassed validation.

Logs: `/tmp/alternative-task1-red.log`, `/tmp/alternative-task1-domain-red.log`, `/tmp/alternative-task1-config-red.log`.

## GREEN / verification

- `corepack pnpm vitest run src/domain/operations/basis-documents.test.ts tests/integration/basis-document-contract-capacity.test.ts tests/integration/operation-types.test.ts` — exit 0, 3 files / 41 tests passed.
- `corepack pnpm vitest run tests/integration/operation-basis-documents.test.ts tests/integration/schema-migrations.test.ts tests/integration/ipc-handlers.test.ts tests/integration/reference-deletion.test.ts` — initial 222 passed/1 failed: stale supported stamp expectation treated 13 as unsupported. Updated coverage to reject 14 instead. Posting, draft/posted update atomicity, removed member, pair links, group ordering, migration parity/FKs, deletion and public payload cases passed.
- `corepack pnpm vitest run tests/integration/schema-migrations.test.ts tests/integration/excel-import-commit.test.ts` — initial 45 passed/2 failed from malformed test `it.each` vectors expanding document arrays into positional arguments; corrected the test data wrapper.
- `corepack pnpm vitest run tests/integration/excel-import-commit.test.ts tests/integration/database-schema.test.ts` — exit 0, 2 files / 77 tests passed. Import refusal rolls back cards, references, operation bases, pair links and balances; one alternative succeeds.
- First full `corepack pnpm typecheck && corepack pnpm lint && corepack pnpm test` — typecheck/lint clean; 141 files passed, 1 failed; 1825 tests passed, 1 failed. `schema-migration-copy.test.ts` hardcoded the former schema-12 copy filename; changed expected filename to schema-13. No production defect behind that failure.
- Final `corepack pnpm typecheck && corepack pnpm lint && corepack pnpm test` — exit 0; typecheck/lint clean, 142 backend test files / 1826 tests passed. Log `/tmp/alternative-task1-final-suite.log`.
- `git diff --check` — exit 0.

## Rulings and limitations

- Existing initial balance UI creates the card first and then posts through OperationCommands as a separate operation. Controller explicitly ruled to preserve this workflow: group refusal atomically prevents operation/balance/link writes but does not roll back the previously created card. No wider inventory transaction redesign is included.
- Supplemental integration regression cases were added after the core domain/configuration RED/GREEN cycle; they validate the complete wiring rather than constituting separate preimplementation RED cycles.
- UI support is intentionally Task 2. Existing callers omitting groups clear them by the agreed replacement contract; Task 2 must always submit both collections.
- No pending production failures, no dependency additions, no migration data loss, no merge or push.
