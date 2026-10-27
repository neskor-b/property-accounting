# Task 2 — Inventory deletion IPC and card action

Implemented on `feat/inventory-card-deletion`, based on `7d31a0d`.

## Implementation and ownership

- `src/shared/inventory/contract.ts`: inventory-owned strict identifier contracts for `accounting:inventory:usage` and `accounting:inventory:delete`; existing registry derives the typed API and preload.
- `src/main/modules/inventory.ts`: composition creates the usage reader and deletion command, reuses the card writer, and registers both methods through the existing validated, sender-checked `handle`.
- `src/features/inventory/api/inventory-api.ts`: local usage query under the card key; deletion mutation owns list/detail/summary/selector and home invalidation. No active observer is removed. A typed in-use refusal immediately supplies current links and refreshes usage; other failures also refresh usage.
- `src/features/inventory/lib/inventory-deletion-message.ts`: new inventory-owned renderer leaf; responsibility is all-kind Ukrainian count explanations including draft subcounts. Dependencies are serializable DTO types and the existing Ukrainian plural formatter. Public API is only `inventoryDeletionMessage(links)`, without a feature-index export.
- `src/features/inventory/pages/InventoryCardPage/InventoryCardPage.tsx`: always-present delete entry for loaded active/archived cards, wrapped reasons, fail-closed loading/refetch/error states, accessible retry entry, exact specified confirmation, success notice and page-owned `/inventory` navigation. Menu actions are blocked during mutation and card contents are inert during deletion.
- `tests/integration/ipc-handlers.test.ts`: both channels, typed mocks, derived preload routes and refusal preservation.
- `docs/spec.md`: menu, loading/error/retry, confirmation, navigation and cache consequences recorded before renderer changes. The requested menu placement is explicitly specified for this card rather than introducing a second danger action location.
- This report is task-owned verification documentation, with no runtime dependencies or public API.

No dependencies, renderer/DOM/E2E test files, raw bridge methods, schema changes or accounting-core changes were introduced.

## RED → GREEN evidence

`corepack pnpm vitest run tests/integration/ipc-handlers.test.ts` first produced **3 failed, 138 passed**: absent usage/delete handlers yielded `undefined` instead of sender refusals and the typed in-use result. After contracts/composition/registration, the focused run produced **141 passed**.

Tests reject missing, empty and null ids and extra properties; an untrusted sender never reaches either module method; valid requests reach the correct method once. The public result keeps OPERATION count 3/draftCount 1, DOCUMENT count 2 and BALANCE count 1 intact. Existing preload tests now exercise both exact channel names and payloads.

Final full gate after final source/test edits:

- `corepack pnpm typecheck` — exit 0.
- `corepack pnpm lint` — exit 0.
- `corepack pnpm test` — **138 files, 1,751 tests passed**, 9.42 s.
- `git diff --check` — exit 0.

## Concrete Electron runtime validation

Electron launched using `/tmp/assetledger-inventory-deletion-bootstrap.cjs`, which calls `app.setPath('userData', '/tmp/assetledger-inventory-deletion-qa-20261027')` before startup. The main-process check confirmed that path and the separate `property-accounting.sqlite` file. Only this disposable QA database was seeded or changed. Temporary harness files stayed under `/tmp`; none are repository tests. The isolated window was sized to **1024 × 768** (screenshot uses the display's 2× pixel scale).

Verified through actual CUA card/list interaction:

1. Active unused card: delete visible with archive; exact confirmation title/content/buttons; cancellation returned to the card. Later main IPC call log contained only one confirmed deletion for this card.
2. Confirmation deleted the active card, showed «Картку майна видалено», navigated to `/inventory`, and refreshed the list without that card.
3. History back to that id showed «Картку майна не знайдено» with the parent-list link.
4. Individual blockers disabled the menu with the correct explanations: manual document attachment; one draft operation with one draft; one posted operation with zero drafts; positive balance; zero balance.
5. Combination showed all counts together: «2 операції (з них 1 чернетка); 1 ручне прикріплення документа; 1 рядок залишків (зокрема нульовий)». The reason was present in the accessibility tree. Card and active-card menu layout were visually inspected at the minimum window size. Combined-reason wrapping is configured with a 320 px maximum width, but a separate long-menu screenshot was not inspected.
6. Delayed usage read disabled deletion with «Перевіряємо використання картки…». Injected typed read storage failure kept deletion disabled, exposed «Повторити перевірку», and a successful retry restored the delete action.
7. Stale usage: after the UI read an unused card, the isolated fixture added a document link. Confirmation returned an in-use refusal on the same card with the current document explanation. Reopening the menu showed the now-disabled action and current link count.
8. Injected delete storage failure with a 5 s delay showed the confirmation's loading state and kept the card. Main call log confirmed one delete request for the flow; a direct read confirmed the row remained.
9. A free card with book, category and source displayed those values, remained deletable, and was deleted successfully through the UI. Subsequent isolated DB inspection found zero card/owned-link rows, while the category/source reference records remained.

Additional Electron **typed IPC checks**, not UI-flow claims:

- An archived card was read with `isActive: false`, usage returned no links, deletion succeeded, and `getCard` returned `null`.
- Creating a new card with both deleted active-card numbers (`QA-N-active`, `QA-I-active`) succeeded through the actual typed preload API.

Runtime diagnostics included Vite config-loader notices, an existing Ant Design notification `message` deprecation convention, and one temporary harness lookup error during initial wrong-view setup. These did not fail the gate or indicate a production deletion error. The QA app's Forge session was stopped after manual work.

## Unverified limitations

Manual testing stopped on the user's explicit instruction to proceed. The following are **not claimed verified**:

- Full archived-card menu/confirmation interaction (archived deletion was checked through real Electron IPC only).
- Both-number recreation through the creation form (verified through real Electron IPC only).
- Detailed mounted/unmounted selector-cache lifecycle, summary cache and home rendering after deletion (implementation uses the existing invalidation APIs; the inventory list refresh was observed).
- Complete keyboard-only menu/retry/confirmation traversal or assistive-reader announcement. Native CUA key/select behavior was unreliable with multiple Electron instances sharing the bundle identifier; cancellation through Tab/Enter was observed, but that alone is not full keyboard acceptance.
- All plural branches with large counts, all pairwise blocker combinations, or a separately forced failed background refetch retaining old successful usage. The implementation explicitly prioritizes `isError`/`isFetching` over cached data; the all-kind combination and initial failure/retry were checked.
- Separate visual inspection of the longest combined explanation while its menu is open; its complete text was checked through the accessibility tree.
- A stress check of repeated confirm input during a pending command. Ant Design's awaited `onOk`, the loading state, menu disable and inert card protect the flow; one pending command and its single IPC call were observed.

## Self-review

Reviewed inward backend dependencies, registry-derived transport, strict input/sender enforcement, cross-feature public invalidation APIs, private query keys, mutation/cache and page/navigation ownership, plural completeness, no accounting floats, no balance writes, no new transaction ownership, no temporary production hooks or dependencies, and interface comments for new exported API. No known implementation blocker remains. The explicit UI acceptance gaps above remain for later validation; no claim of exhaustive manual acceptance is made.

## Review fix round 1 — Keyboard-reachable explanation

Review identified that the only explanation was inside a disabled menu item. Source inspection confirmed the installed `@rc-component/menu` gives disabled items no `tabIndex`, and its arrow navigation uses focusable nodes. It also overwrites a directly supplied `aria-disabled` with its own `disabled` value, so replacing that property alone would not solve the semantics reliably.

The smallest local correction retains the disabled delete item and existing `deletionReason === null` activation guard, and renders the same reason beside the menu button as a separate `tabIndex={0}` status. A React `useId` connects the button's `aria-describedby` to that status. Thus even an archived card with no actionable menu commands has a Tab-reachable explanation; loading/read-error/used states remain non-executable. This changes only the card presentation, with no new files, dependencies, cache behavior or IPC behavior.

Validation after the fix:

```text
corepack pnpm typecheck
> tsc --noEmit
exit 0

corepack pnpm lint
> eslint .
exit 0

corepack pnpm test
Test Files  138 passed (138)
Tests       1751 passed (1751)
Duration    11.63s
exit 0

git diff --check
no output; exit 0
```

No renderer tests were added and manual UI testing was not resumed, following the user's explicit stop instruction. The new focus target, live status and description association were reviewed statically; actual keyboard/screen-reader behavior and revised header layout remain unverified runtime acceptance items. All previously recorded manual limitations remain in force.
