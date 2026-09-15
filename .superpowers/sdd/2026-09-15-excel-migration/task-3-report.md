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
