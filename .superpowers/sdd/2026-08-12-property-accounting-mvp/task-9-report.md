# Task 9 report — Inventory search and card UI

## Scope delivered

- Added feature-local inventory list and card routes: `/inventory` and `/inventory/:id`.
- Added TanStack Query transport/query/mutation ownership in `src/features/inventory/api/inventory-api.ts`.
- Added debounced text search, pagination, table sorting, keyboard-operable rows, text-preserving number copy, card descriptions, tabs, timelines, and editable details form.
- Added feature-owned strict Zod form conversion. Inventory numbers remain strings; hryvnia entry is explicitly converted to integer minor units.
- Successful edits invalidate the exact inventory list and detail queries and render the refetched API DTO. No optimistic card mutation or local balance/value recomputation is used.

## File ownership and public API

- `api/inventory-api.ts`: renderer transport adaptation, query/mutation options, stable renderer error and targeted inventory invalidation; exposes only hooks and the narrow invalidator required by the feature.
- `model/useInventorySearch.ts`: typed input debounce and pagination state; never duplicates server state.
- `model/inventory-form-schema.ts`: strict renderer syntax/conversion policy and defaults.
- `ui/InventoryPage.tsx`: list/search presentation; `ui/InventoryCardPage.tsx`: card composition; `ui/InventoryForm.tsx`: RHF lifecycle and form presentation.
- `index.ts`: only `InventoryPage` and `InventoryCardPage` for renderer composition.

## TDD evidence

1. RED: wrote `tests/renderer/inventory-page.test.tsx` before the feature files. `pnpm vitest run tests/renderer/inventory-page.test.tsx` produced 7 failing tests because the existing app rendered only the home screen; search control, card content, form, and routes were absent.
2. GREEN: implemented the minimal feature slices and reran the focused command: 7/7 renderer tests pass.
3. The tests name the caught production mutations: missing/deferred query parameters, absent query lifecycle states/retries, incorrect page offset, numeric coercion of a long number, omitted card-linked records, reset after a typed failure, omitted update fields, and locally derived rather than refetched card values.

## Dependency choices

- Production: `@tanstack/react-query` 5, `react-hook-form` 7, `@hookform/resolvers`, and `react-use` 17. Query owns async preload data; RHF/Zod owns draft form state; `react-use` supplies debounce and clipboard behavior.
- Development: `@testing-library/react`, `@testing-library/user-event`, and `jsdom` for real DOM renderer tests.

## Verification

- `pnpm vitest run tests/renderer/inventory-page.test.tsx` — 1 file, 7 tests passed.
- `pnpm typecheck` — passed.
- `pnpm lint` — passed.
- `pnpm test` — 6 files, 182 tests passed.
- `git diff --check` initially reported a pre-existing whitespace issue in the user-owned `.superpowers/sdd/2026-08-12-property-accounting-mvp/progress.md`; it is intentionally excluded from this task. The staged Task 9 diff is checked separately before commit.

## Manual architecture and Clean Code review

- SOLID: pages, form, hook, schema, and transport adapter each have one responsibility; no broad renderer service or component was added.
- Dependency direction: renderer imports only serializable `shared` contracts/schemas and the typed `window.accountingApi`; no Electron, Node, SQLite, Drizzle, or infrastructure import exists in the feature.
- Renderer boundary: API adapter unwraps typed preload `Result` into a feature-named stable error; UI does not parse transport results or invoke generic IPC.
- State ownership: Query owns remote lifecycle; search hook owns only ephemeral controls; RHF/Zod owns the edit draft; Tabs own selected tab. The form guards dirty values from background card refreshes and retains expected mutation failures.
- Feature boundaries: app consumes inventory solely through `src/features/inventory/index.ts`; no cross-feature deep imports or cycles were introduced.
- Clean Code: identifiers preserve business meaning, stable values are owned locally, no duplicate value formula or validation policy is introduced, and no dead/compatibility code was left.

## Concern

The worktree already contained a user-owned modification to `progress.md`; it is not staged or included in the commit.
