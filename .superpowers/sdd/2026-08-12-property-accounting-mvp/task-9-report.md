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

## Review fix round 1/5

### Changes

- Hardened the feature Zod price schema: empty `InputNumber` values now receive Ukrainian feedback, values are finite/nonnegative with at most two decimal places, and the converted integer minor-unit value must be safe before it reaches IPC.
- Removed the card timestamp form key. A dirty form now survives an unrelated authoritative background refetch. A successful save sets a one-shot form-owned reset intent; when the awaited invalidation supplies the new card DTO, the form explicitly resets to that DTO.
- Added an exhaustive feature-owned Ukrainian label mapping for operation kinds, so an unnamed `RECEIPT` displays as `Надходження`.
- Row keyboard activation now ignores nested interactive controls, preventing Enter/Space on copy from opening the card.
- Consolidated the two real UAH format consumers in `lib/formatInventoryHryvnia.ts`; the module has one narrow presentation-conversion responsibility.
- The specification requires an inventory edit to invalidate `['dashboard', 'summary']`. Repository inspection found no dashboard renderer feature, dashboard query options, or existing owner/key outside the normative specification reference. No speculative dashboard feature/API was created. The inventory mutation therefore holds only the exact future-safe semantic invalidation key and awaits it with its other targeted invalidations; the renderer test verifies that a cached dashboard summary becomes invalidated.

### Regression tests

`tests/renderer/inventory-page.test.tsx` now additionally proves:

- keyboard activation on the nested copy button does not navigate;
- empty and unsafe minor-unit prices show Ukrainian errors and never invoke update;
- a dirty draft survives a real TanStack Query invalidation/refetch;
- unnamed operation history renders Ukrainian rather than the raw enum;
- inventory invalidation marks the dashboard summary stale;
- successful refetch resets the form to its authoritative DTO.

### Commands and outcomes

- RED: `pnpm vitest run tests/renderer/inventory-page.test.tsx --reporter=verbose` — 4 review regressions failed before the fixes: row navigation, empty price Ukrainian validation, unsafe price validation, and raw `RECEIPT` rendering. The dashboard-specific RED command failed with `expected false to be true` before its exact invalidation was added.
- GREEN: `pnpm vitest run tests/renderer/inventory-page.test.tsx` — 13 tests passed.
- `pnpm typecheck` — passed.
- `pnpm lint` — passed.
- `pnpm test` — 6 files and 188 tests passed.
- `git diff --check -- src/features/inventory src/renderer/app/App.tsx src/renderer/styles/app.css tests/renderer/inventory-page.test.tsx package.json pnpm-lock.yaml .superpowers/sdd/2026-08-12-property-accounting-mvp/task-9-report.md` — passed; this scopes around the still user-owned dirty progress ledger.

### Manual review

- The feature still imports only shared serializable contracts/schemas and typed preload access; no Node, Electron, SQLite, or renderer privilege expansion was added.
- Query cache remains the only remote-state owner. The form owns reset intent and draft values; it does not cache DTO copies. Targeted mutation invalidations, including the normative dashboard dependency, are awaited.
- The added lib has two current feature-local consumers and no broad export. The operation label registry is exhaustive at the DTO enum type and remains card-presentation policy.

## Review fix round 2/5

- Replaced the dashboard invalidation implementation-detail test with an integration test that mounts an observed dashboard-summary query beside the real `InventoryCardPage`, edits price through the rendered RHF form, and observes the dashboard result update after the real mutation completes.
- `invalidateInventoryQueries` is now private to the inventory API adapter because no production consumer requires it. The mutation hook remains the only production call path.
- Mutation-check RED: temporarily removed just `['dashboard', 'summary']` from the mutation invalidation. `pnpm vitest run tests/renderer/inventory-page.test.tsx -t 'refreshes the observed dashboard' --reporter=verbose` failed because the rendered dashboard summary remained `Поточна вартість: 3 050,00 ₴` instead of changing to `Поточна вартість: 4 000,00 ₴`.
- GREEN after restoring the exact invalidation: focused renderer test 13/13 passed; `pnpm typecheck`, `pnpm lint`, and `pnpm test` passed (188 tests); scoped `git diff --check` passed.

## Final review fix wave

### Changes

- Replaced floating-point price conversion with strict text input and exact `BigInt` decimal parsing in the feature-owned form schema. The schema accepts only nonnegative decimal text with up to two fractional digits, reports Ukrainian validation copy, and rejects minor-unit values above `Number.MAX_SAFE_INTEGER` before IPC.
- Reworked UAH rendering to substitute integer and fractional currency parts without dividing cents by 100, preserving `Number.MAX_SAFE_INTEGER` cents as `90 071 992 547 409,91 ₴`.
- Added `react-router-dom` 7. `BrowserRouter` now owns browser integration; `RendererRoutes` owns declarative inventory routes using `Routes`, `Route`, `useNavigate`, and `useParams`. Tests use `MemoryRouter`, with no application path parsing, `pushState`, or `popstate` analogue.
- Normalized rejected preload promises in the inventory API adapter into stable `InventoryRendererError` messages. The form preserves its draft and displays the Ukrainian error without rethrowing an unknown error.
- Strengthened behavioral DOM coverage: exactly one failed search call/no retry, full long-number clipboard payload, exact six-field update request and warning, exact-cent display plus round-trip, and rejected preload behavior.
- Added Ukrainian empty states for holder distribution, operation history, and documents; clarified the copy control’s accessible name and row keyboard activation instruction.

### TDD and mutation evidence

- RED: `pnpm test -- tests/renderer/inventory-page.test.tsx` failed before implementation: clipboard payload spy received no long number, the maximum-safe-cent display was rounded, the text price field was absent, and the raw rejected preload promise produced an unhandled rejection.
- Mutation RED: temporarily restored floating division in `formatInventoryHryvnia`; `pnpm exec vitest run tests/renderer/inventory-page.test.tsx` failed exactly the maximum-safe-cent DOM test because `90 071 992 547 409,91` was no longer rendered.
- GREEN: restored exact formatter and ran `pnpm test -- tests/renderer/inventory-page.test.tsx` — 6 files, 190 tests passed; `pnpm typecheck` passed.

### Manual review

- SOLID/ownership: exact money syntax and conversion remain feature-schema policy; formatting remains a two-consumer feature-local presentation utility; router selection is isolated from feature UI. Query retains all server lifecycle ownership and RHF retains the draft.
- Architecture/Electron boundary: renderer imports no Electron, Node, SQLite, or infrastructure code. `window.accountingApi` continues to be consumed only in the inventory transport adapter, which now protects UI from unknown rejection details.
- Clean Code/dead code: removed the manual route parser/history listener and lossy numeric price pathway. No router compatibility wrapper or global helper was added; the route module has the single public `RendererRoutes` API.

## Final routing fix wave

### Changes and evidence

- Replaced the production entrypoint `BrowserRouter` with React Router 7 `HashRouter`. The feature route module remains declarative (`Routes`, `Route`, `useNavigate`, `useParams`); normal component tests continue to use `MemoryRouter`.
- Inspected the installed React Router 7 declarations locally: `HashRouterProps` and its `HashRouter` export explicitly support the maintained DOM router API used here.
- Added a production-entrypoint DOM regression. It creates an actual `index.html#/inventory`-style packaged path, imports the real `src/renderer/index.tsx` composition, loads the inventory list, opens a card through row navigation, and asserts the physical `index.html` pathname remains unchanged while the hash becomes `#/inventory/inventory-1`.
- RED: with `BrowserRouter`, `pnpm exec vitest run tests/renderer/inventory-page.test.tsx -t 'production renderer routing'` failed at the real entrypoint because the physical `/packaged/.vite/renderer/main_window/index.html` pathname selected the welcome route rather than the inventory list.
- GREEN: after switching only the production router to `HashRouter`, the same focused routing test passed.

### Verification and manual review

- `pnpm exec vitest run tests/renderer/inventory-page.test.tsx` — 16 renderer DOM tests passed.
- `pnpm typecheck` — passed.
- `pnpm lint` — passed.
- `pnpm test` — 6 files, 191 tests passed.
- Scoped `git diff --check` — passed.
- SOLID/architecture/Clean Code: production browser-location ownership is now confined to the standard router at the entrypoint; app and feature routes retain their narrow responsibilities, there is no custom history/parser code, and renderer Electron boundaries are unchanged.
