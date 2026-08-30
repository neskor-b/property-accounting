# Final review fix report

Date: 2026-08-30

## Findings addressed

1. **SearchSelect footer count.** `SearchSelectSource` now exposes `loadedResultCount`, derived
   only from loaded result pages. `options` still prepends an out-of-result selected option when
   needed, while the footer renders `Показано {loadedResultCount} з {total}`.
2. **Batched inventory-summary failures.** The externally provided selection variant carries both
   its resolved option and its error. `OperationLinesFields` forwards the existing single batch
   query's Ukrainian failure through `InventoryItemSelect` into `SearchSelect`; archived and
   out-of-page selections therefore no longer degrade to an unexplained bare identifier. The
   inventory request remains one `inventory.search({ ids, state: 'ALL' })` for all operation rows.
3. **Architecture and query-key ownership.** `SearchSelectSelection` is now a discriminated union:
   `query` requires a feature-owned `queryKey` plus `fetchSelected`, while `provided` accepts only
   an externally resolved option and error. The document source uses the query variant; inventory
   uses its existing feature-private batch key through `useInventorySummariesQuery`. Architecture,
   renderer rules, and status documentation now describe both variants without weakening feature
   ownership.

## Regression evidence

- RED: `pnpm exec vitest run tests/unit/document-api-cache-and-search-select.test.ts` failed in the
  two new tests because `resolveSearchSelectSelection` and `searchSelectOptionState` did not exist.
- GREEN: the same focused command passed 5/5 tests after the source implementation.
- `pnpm typecheck` passed after wiring both feature adapters to the discriminated contract.

## Full verification

`pnpm typecheck && pnpm lint && pnpm test` exited 0:

- TypeScript: passed.
- ESLint: 0 errors; 2 pre-existing warnings:
  - `src/features/inventory/ui/InventoryDetailsFields.tsx:1` — unused `Flex`.
  - `src/features/operations/api/operation-api.ts:62` — forbidden non-null assertion.
- Vitest: 16 files passed, 299/299 tests passed.
- `git diff --check`: passed.

## Concerns

- Interactive Electron smoke verification was not run in this non-interactive pass. Automated
  renderer validation follows the repository policy: TypeScript, ESLint, and pure source-level
  regression tests; no DOM/E2E test was added.
