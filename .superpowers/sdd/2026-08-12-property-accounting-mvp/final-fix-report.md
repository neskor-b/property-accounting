# Tasks 2–7 final review fix report

## Scope and root causes

This focused batch closes the six final-review findings in completed Tasks 2–7 without starting renderer Tasks 8–13.

- Cumulative balance arithmetic added safe integer operands without validating the result, so JavaScript could round a persisted or replayed balance.
- `update` and deletion were restricted to posted rows, leaving drafts immutable and undeletable even though draft insertion was supported.
- Operation references were checked only for existence, so newly selected archived inventory, location, and person rows could be reused.
- The document requirement existed only as the hard-coded opening prohibition; no persisted per-operation-kind configuration existed.
- The v4 migration skipped its SQL whenever any `is_final` column existed and then certified schema version 4 without checking type, nullability, default, values, or boolean constraint.
- Typed storage results and `CatalogQueryError` returned from IPC before best-effort diagnostics were recorded.

## Pre-creation ownership declarations

| Path | Owner and single responsibility | Zone and allowed dependencies | Minimal public API |
| --- | --- | --- | --- |
| `src/application/ports/operation-policy-repository.ts` | Operation configuration persistence boundary | Application; domain operation types/result and application errors only | Narrow policy read/list/update port and DTO |
| `src/application/use-cases/operations/manage-operation-policies.ts` | Operation-policy commands and queries | Application; domain policy plus the application-owned port | `ManageOperationPolicies` |
| `src/infrastructure/database/sqlite-operation-policy-repository.ts` | Persist and retrieve per-kind basis-document policy | Infrastructure; Better SQLite and the application port/domain types | `SqliteOperationPolicyRepository` |
| `.superpowers/sdd/2026-08-12-property-accounting-mvp/final-fix-report.md` | Final-review decisions and evidence | Process documentation; spec, plan, repository instructions, diffs, and command output | None |

No new folder is introduced. Existing domain, operation use-case, database, main, preload, shared-contract, and integration-test files retain their established owners.

## Durable decisions

- Every cumulative balance addition must remain a safe integer. A range failure is typed as `BALANCE_QUANTITY_OUT_OF_RANGE` and occurs before journal/balance mutation or rebuild replacement.
- `update` is the single edit/re-state command for both drafts and posted operations. Drafts never affect balances; posting or re-posting applies deltas and passes chronological replay. `deleteDraft` is the ordinary draft-only command; `deletePosted` remains the separate downstream-safe dangerous command.
- Inventory items and holder references must be active when first introduced or changed. An unchanged saved reference remains usable after deactivation so a draft or historical posted operation can be edited/re-posted without rewriting history. Location and responsible-person retention are evaluated independently, so changing one holder field does not invalidate the other unchanged field.
- `OPENING` remains document-free. Initial persisted defaults require a basis document for `RECEIPT`, `TRANSFER`, `WRITEOFF`, and `DISPOSAL`, based on specification section 5, Task 5's document-linked scenarios, and Task 12's explicit opening-without-document import. The non-opening values are mutable through the operation-policy use case and typed IPC API.
- Released v1–v4 migration SQL remains unchanged. Validation around v4 refuses to certify a malformed pre-existing `is_final` column. The new immutable v5 migration adds the operation-kind configuration table, nullable `operations.posted_at`, a legacy backfill, and insert/update triggers that keep posting timestamps consistent with lifecycle state.
- Diagnostics are best effort and contain no request payload or infrastructure message. Routine typed storage/query failures keep their stable public `Result` while recording only the stable code, channel, and a sanitized stack source.

## TDD evidence

The production changes followed regression-first cycles against real SQLite databases and the real IPC registration/composition boundary.

| Finding | RED evidence | GREEN evidence |
| --- | --- | --- |
| Cumulative safe-integer arithmetic | A receipt above `Number.MAX_SAFE_INTEGER` was accepted and rebuild reported a rounded journal as consistent. A catalog aggregate beyond JavaScript safety—and later beyond SQLite signed-64-bit `SUM`—returned an unsafe value or the wrong `STORAGE_FAILURE`. | Checked grouping/staged addition returns `BALANCE_QUANTITY_OUT_OF_RANGE` before journal mutation or rebuild swap. Catalog search/card use a checked aggregate and return `CATALOG_VALUE_OVERFLOW`, including 1,026 safe holder rows whose raw SQLite `SUM` would overflow. |
| Draft lifecycle | Draft edit and deletion returned `OPERATION_NOT_POSTED`; a posted-to-draft operation became stranded. | Draft edit/post, posted-to-draft reversal, re-post, draft-only delete, posted-only delete rejection, and downstream replay all pass. Fixed-clock regressions prove direct posting and re-posting remain ordered by monotonic `posted_at`, not creation time. |
| Active references | New operations accepted inactive inventory, location, and person references. | New/changed semantic fields return `REFERENCE_INACTIVE`; unchanged draft/historical references remain valid after deactivation. Mixed-field regressions prove location and responsible-person retention are evaluated independently. |
| Basis-document policy | A required receipt without a document posted successfully. | Fresh/v4-upgraded databases seed `OPENING=false` and the other four kinds `true`; required posting is rejected atomically, drafts remain saveable, optional configuration posts successfully, history still rebuilds, updates survive reopen, and real composition exposes strict list/update capabilities. |
| v4 certification | A schema-v3 fixture with malformed pre-existing `is_final TEXT` advanced instead of failing safely. | Migration validation checks declared type, `NOT NULL`, default, boolean constraint, and stored values before writing schema version 4; failure leaves the fixture at version 3. |
| Routine diagnostics | Typed storage results and `CatalogQueryError` returned with no diagnostic record. | Both paths emit only stable code/channel/error metadata, preserve sanitized public results, and remain stable when diagnostics itself throws. |

Representative focused GREEN runs:

- `pnpm exec vitest run tests/integration/operation-service.test.ts` — 34 passed.
- `pnpm exec vitest run tests/integration/database-schema.test.ts tests/integration/catalog-services.test.ts` — 43 passed.
- `pnpm exec vitest run tests/integration/ipc-handlers.test.ts` — 24 passed (the project script also executes the complete configured test set).

## Implementation result

- Balance staging now validates both operands and every cumulative result with `Number.isSafeInteger`. Replay propagates an explicit range failure and never replaces balances after lossy arithmetic. Catalog quantity aggregation uses a checked SQLite aggregate so SQLite cannot overflow before the application maps the failure.
- Operation update now supports the full `DRAFT → DRAFT/POSTED` and `POSTED → DRAFT/POSTED` matrix. `deleteDraft` is ordinary and state-guarded; `deletePosted` keeps its chronological downstream-safety replay. `posted_at` records actual posting order independently from immutable creation metadata.
- Reference validation distinguishes missing from inactive records and compares inventory membership plus source/destination holder slots against the prior saved operation. Rebuild and deletion remain independent of current catalog activity.
- `PostOperation` owns basis-document requirement validation through the injected application policy port. SQLite owns only policy persistence. `ManageOperationPolicies` owns list/update behavior and the immutable opening rule; composition exposes it through strict shared schemas, named IPC channels, and the frozen narrow preload API.
- The v4 guard validates but does not rewrite the released migration. V5 is additive and directly tested for seed/constraint/persistence plus posting-state timestamp triggers.
- IPC result mapping logs routine typed storage/query failures through the best-effort diagnostics boundary without serializing request data, infrastructure messages, or raw stack paths.

## Manual architecture and Clean Code review

- Dependency direction remains inward: domain has no new adapter dependency; application owns safe arithmetic, policy ports, and use cases; SQLite and Electron compose those ports outward.
- Transaction ownership remains explicit. The SQLite operation repository performs journal/balance/reference/lifecycle mutation inside immediate transactions; policy rejection occurs before the transaction and cannot mutate state.
- Renderer privilege boundaries are unchanged. Only serializable contracts and exact named capabilities were added; inputs remain strict-Zod validated and sender validation precedes invocation.
- Public APIs are narrow: one policy port, one policy use case, one SQLite adapter, `deleteDraft`, and two policy IPC capabilities. No generic IPC, database, Node, or Electron object crosses preload.
- Semantic names replace mode flags, commands and queries remain distinct, lifecycle states have separate delete commands, and no compatibility wrapper, dead implementation, cross-feature import, or global dumping module was introduced.
- Side effects remain in use cases/adapters/composition; calculations, validation, and render-independent mapping remain pure. Existing renderer feature boundaries are untouched because Tasks 8–13 are out of scope.

## Independent review disposition

The final read-only review reported one medium and two low findings. All were resolved before completion:

- Raw SQLite `SUM` could overflow before the safe-integer guard: replaced with `catalog_safe_sum` and proved beyond signed-64-bit range.
- V5 `posted_at` triggers lacked direct tests: added rejection tests for posted-without-time and timed-draft rows.
- The report understated v5 and the plan remained in progress: corrected this report, marked the plan batch complete, and force-included this intentionally ignored SDD record in the commit.
- Final pre-merge review found coupled holder retention and an overly broad operation-policy port: added mixed-field retention regressions and split posting-policy lookup from policy administration. The review's request to carry raw SQLite exceptions to IPC was rejected because infrastructure exception details must not cross application boundaries; typed storage failures instead receive the documented sanitized boundary stack.

## Final verification

- `pnpm test` — 5 files, 161 tests passed.
- `pnpm lint` — zero errors and zero warnings.
- `pnpm typecheck` — succeeded.
- `pnpm package` — Electron Forge produced the arm64 Darwin package successfully.
- `git diff --check` — succeeded.

## Remaining concerns

No known Tasks 2–7 correctness or architecture concern remains. Tasks 8–13, including all renderer UI for these capabilities, remain intentionally pending and were not started by this batch.
