# Task 3 — Зведення номерів і видача `GEN-INV`

## Implementation

- Added `tools/excel-migration/reconcile.ts` with `CardDraft`, `Placement`, and `ReconcileNote` interfaces.
- Implemented damaged-number detection using the two independent signals: numeric values at/above `1e15`, and 16+ digit text values ending in five zeroes.
- Implemented row-preserving reconciliation: same-number compatible rows merge into one card with multiple placements; conflicting rows split into separate cards and emit a Ukrainian `CONFLICT` note.
- Missing, `?`, and damaged numbers become `null`; damaged originals are retained in tags. Multiple-number cells remain text and emit `MULTIPLE_NUMBERS`.
- Added missing quantity/sheet notes and deterministic `GEN-INV-0001` numbering.
- Added `tests/unit/excel-migration-reconcile.test.ts` with the specified behavior coverage.

## TDD evidence

RED command:

```text
pnpm vitest run tests/unit/excel-migration-reconcile.test.ts
```

Result: failed during collection because `../../tools/excel-migration/reconcile` did not exist (`Cannot find module`).

GREEN command:

```text
pnpm vitest run tests/unit/excel-migration-reconcile.test.ts
```

Result: `Test Files 1 passed (1)`, `Tests 11 passed (11)`.

## Full gate

```text
pnpm typecheck && pnpm lint && pnpm test
```

Passed: TypeScript exited 0; ESLint exited 0; Vitest reported `Test Files 39 passed (39)` and `Tests 469 passed (469)`.

## Self-review

- Confirmed all parsed rows produce a placement and a card (or merge into an existing compatible card).
- Confirmed integer `priceMinor`/`quantityMilli` values are passed through without floating-point arithmetic.
- Confirmed literal `?` is treated as missing and receives no inventory number.
- `git diff --check` passed.

## Concerns

No known concerns within the Task 3 scope. Existing unrelated `.gitignore`, plan, and spec changes were preserved.

## Fix round 1

### Changes

- Added required `inventoryNumberWasNumeric` provenance to `WorkbookRow`; parser populates it from the raw inventory-number cell type.
- Reconciliation now indexes an inventory number to all candidate card groups. A row joins the matching compatible group after conflicts; unmatched rows create a new split card. Placement keys remain stable.
- Conflict notes include all candidate-group source rows plus the conflicting row, preserving meaningful evidence when multiple groups exist.
- Added regression tests for A → conflicting B → compatible B′ grouping, provenance-sensitive damaged detection, and parser provenance.

### RED/GREEN evidence

RED command:

```text
pnpm vitest run tests/unit/excel-migration-reconcile.test.ts tests/unit/excel-migration-parse.test.ts
```

Result before implementation: 4 failures — post-conflict sequence produced 3 cards, numeric provenance was ignored, parser output lacked the new field, and the numeric-vs-text reconciliation assertion failed.

GREEN command:

```text
pnpm vitest run tests/unit/excel-migration-reconcile.test.ts tests/unit/excel-migration-parse.test.ts
```

Result: `Test Files 2 passed (2)`, `Tests 32 passed (32)`.

### Full gate

```text
pnpm typecheck && pnpm lint && pnpm test
```

Passed: typecheck and lint exited 0; Vitest reported `Test Files 39 passed (39)` and `Tests 472 passed (472)`.

### Self-review and concerns

- Verified candidate groups are updated in place after merges, preserving card keys and all source rows.
- Verified numeric provenance is required and all current fixtures/typecheck pass.
- Verified conflict rows aggregate candidate groups rather than dropping prior groups.
- `git diff --check` will be run before commit. No remaining concerns identified.
