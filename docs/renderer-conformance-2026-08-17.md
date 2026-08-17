# Renderer conformance sweep — 2026-08-17

Scope: every file under `src/features/**` and `src/renderer/**`, walked against `docs/rules/renderer.md`
§1–§10. Written in English because it audits an English normative document section by section;
user-facing strings stay Ukrainian, and none are changed here.

Covered features: `inventory` (reference implementation), `documents`, `document-types`, plus the
shell (`renderer/app`) and the shared leaf modules (`renderer/lib`). 39 TypeScript files, 1 975 lines.

Task: `docs/superpowers/plans/2026-08-15-renderer-conformance.md`, Task 5. Gate at the time of
writing: `pnpm typecheck && pnpm lint && pnpm test` clean, 23 test files, 279 tests.

---

## 1. Mechanical checks

| Check | Result |
|---|---|
| `grep -rn "src/domain" src/features src/renderer` | no output |
| `grep -rn "renderer/app" src/features` | no output |
| `grep -rn "accountingApi" src/features --include=*.tsx` | no output |
| `grep -rn "react-use\|react-router-dom" src tests` | no output |
| `grep -rn "useMemo\|useCallback\|React.memo" src/features src/renderer` | 2 hits, both removed — see §7 |
| `grep -rn "toFixed\|parseFloat" src/features src/renderer` | no output |
| `grep -rln "getByTestId\|querySelector\|toMatchSnapshot" tests/renderer` | no output |

Additional checks run for this sweep, all with no output: Ant Design `rules=` / `Form.List` /
`form.getFieldValue`; `forwardRef`; `useActionState` / `useFormStatus` / `useOptimistic`; bare
`invalidateQueries()`; a `retry` or `refetchOn*` option set to anything but `false`; a
`constants.ts` / `strings.ts` / `utils*` / `helpers*` / `common` module anywhere in the renderer.
`window.accountingApi` appears in exactly three files, all of them an `api` segment.

---

## 2. Conformance by rule chapter

### §1 Who owns what

Conforms. Route owns entity id, filters, search text, page and active tab: `/inventory` (`query`,
`page`), `/inventory/$inventoryId` (`tab`), `/documents` (`query`, `page` and the six filters).
TanStack Query owns all IPC state; React Hook Form owns both forms; `useState` appears only for the
debounced search input and the two composition-root singletons in `App.tsx`.

Derived values are computed in render, not mirrored: `selectedNavigationKey(pathname)` in the shell,
`filterValuesFromParams` and `buildSearchParameters` in `useDocumentSearch`, `routeStatuses` and
`linkableDocuments` in `DocumentCardPage`, `hasPriceOrNumberChange` in `InventoryForm`.

**One open violation, left as follow-up 1:** `DocumentForm` carries `statusId` and `isSigned` in its
React Hook Form state while `DocumentCardPage` edits the same two values through their own
mutations. Two owners for one value, with a reproducible silent revert. Details below.

### §2 Dependencies: ambient versus domain

Conforms. Navigation, query client, theme, locale and clipboard all arrive through hooks
(`useNavigate`, `Link`, `useQueryClient`, `ConfigProvider`, `useClipboardCopy`). No component
receives a `QueryClient`, a router, a transport adapter, or a `navigate` in disguise.

The state-ownership line is respected in both directions: `InventoryTable` and `DocumentTable`
navigate to a card themselves, because that is another screen; both report page changes upward as
`onPageChange`, and `DocumentFilters` reports filter changes upward as `onFilterChange`, because
those are the list screen's own route-backed state.

Fixed in this task: `DocumentFilters`' change reporter was named `setFilter`, which reads as a
setter the child owns; renamed to `onFilterChange` with a comment naming the rule. `InventoryTable`
took an Ant-shaped `pagination` object including `showSizeChanger`, i.e. a table presentation detail
routed through the page; the props are now `page`, `pageSize`, `total`, `onPageChange`.

### §3 / §3a Routes and feature layout

Conforms. Each feature exports `createXRoutes(parentRoute)` and its `NavigationItem`;
`routes.tsx` in both features contains nothing but `createRoute` calls. Route paths are literals
everywhere; there are no path constants and no hand-written wrappers over the router API. Search
schemas use `z.object` with `.catch(x)` on every field and `.default(x)` on every field a caller may
omit, and updates always use the functional updater form. Hash history only, created in
`createAppRouter`. Pages read their own identity through one module-level `getRouteApi(...)`;
`useSearch` / `useParams` appear only in `pages/` and `model/`.

`/documents/$documentId` declares no `validateSearch` because it owns no search parameter — the
documents card has no tabs. That is the rule's intent, not a gap: an unknown parameter in the URL
must not break the screen, and none is read.

Fixed in this task: two public APIs were wider than any caller.
`src/features/documents/index.ts` exported `invalidateDocument`, which no other feature imports —
removed, so the file is back to the route factory plus the navigation item.
`src/features/document-types/index.ts` exported `DocumentTypesRendererError`, which nothing imports
at all — removed. `document-types` deliberately owns no route: it is a read-only configuration
adapter, and its public API is the two hooks the documents feature genuinely calls.

The `invalidateDocument` removal is not an oversight correction: `docs/superpowers/plans/2026-08-15-documents-screen.md` (Task 6), `docs/superpowers/plans/2026-08-16-renderer-navigation-pattern.md`, and `docs/superpowers/specs/2026-08-15-documents-screen-design.md` §2 all explicitly instructed exporting it ahead of any real consumer, anticipating the operations wizard. This sweep overrides that instruction on `docs/rules/renderer.md` §3a's authority, per `docs/superpowers/plans/README.md`'s own stated precedence of rules over a plan step — the same resolution `2026-08-15-renderer-conformance.md` Task 2's correction already applied to `invalidateInventory`. The divergence is now recorded explicitly in both the documents plan and the design spec (2026-08-17 correction notes), not left implicit here.

### §4 Data through TanStack Query

Fixed in this task. `inventory` already had the hierarchical key factory the rules specify;
`documents` and `document-types` did not — they had flat per-query key builders, and
`invalidateDocument` invalidated a hand-written `['documents', 'list']` literal. Both features now
own a `documentKeys` / `documentTypeKeys` factory of the documented shape, private to the feature,
and every invalidation targets a level of it.

Otherwise conforming: every query is declared with `queryOptions()`; `retry: false` everywhere plus
`refetchOnWindowFocus: false` and `refetchOnReconnect: false` on the client; no bare
`invalidateQueries()`; no optimistic updates on any accounting mutation; the `api` segment is the
only place touching `window.accountingApi` and it converts `Result` into a value or a typed
renderer error (`InventoryRendererError`, `DocumentsRendererError`, `DocumentTypesRendererError`);
no component inspects a transport response; no query DTO is copied into component state — both forms
use it through `reset`.

### §5 Forms

Conforms. React Hook Form is the only engine; Ant Design supplies layout only, and no `rules`,
`Form.List` or Ant validation appears anywhere. Both forms are typed
`useForm<Input, Context, Output>` with `zodResolver`. `Controller` is used only because every input
is an Ant Design controlled component. `buildDocumentFormSchema(documentType)` builds the
configuration-driven required fields in a pure `model` module, tested without rendering
(`tests/unit/document-form-schema.test.ts`). A failed save never resets — proven by
`retains entered values after a typed update failure` and its documents twin. Empty optional text
becomes `null` before it crosses IPC (`blankTextToNull` in both schemas), never `''`.

### §6 Components

Fixed in this task: `DocumentsPage` held its own column definitions and row keyboard handling
inline, alongside a filters panel — the three units §6 names. Columns and row activation moved to
`ui/DocumentTable.tsx`, mirroring `InventoryTable`; the page is now 44 lines and composes
`Input.Search`, `DocumentFilters` and `DocumentTable`. `InventoryTable`'s columns moved to module
level, since they depend on no prop, and its duplicated `navigate({ to: '/inventory/$inventoryId' })`
call collapsed into one local `openInventoryCard`.

No wrapper renames an Ant Design component. Ukrainian copy sits with the feature that owns it. No
business rule lives in JSX, an event handler or a column renderer: the status `Select` offers every
status of the type's route and lets the transactional use case decide, and admissibility is never
recomputed in the renderer.

**Left as follow-up 2:** `DocumentCardPage` is 195 lines and draws six blocks (requisites, status,
signature, requisites form, linked documents plus link picker, linked operations) over three queries
and five mutations. Two of those blocks have independent behaviour and their own tests.

**Additional observation, not a follow-up:** `DocumentCardPage`'s read-only `Descriptions` block
(`documentDate`, `registerName`, `registerEntryNumber`, `registeredOn`, `note`) duplicates 5 of
`DocumentForm`'s 7 fields, and shows no field the form does not also show. This is a fuller overlap
than the inventory precedent — `InventoryCardPage`'s `Descriptions` mixes four form fields
(`inventoryNumber`, `unit`, `bookNumber`, `sheet`) with two derived, form-absent ones (`totalQuantityMilli`,
`totalValueMinor`), so at least part of its `Descriptions` earns its keep by showing what the form
cannot. Here, nothing in `Descriptions` is exclusive to it, so a stale read-only value can sit
visually next to a live, dirty edit of the same field for the rest of the session (the query result
`Descriptions` renders from does not refetch merely because the form below it went dirty). Not fixed
here: the block is load-bearing for an existing test (`getByText('Журнал вхідних')` in
`document-card-page.test.tsx`), and removing or merging it is a component-decomposition change, out
of this sweep's scope.

### §7 React 19

Conforms. `ref` is a plain prop and `forwardRef` appears nowhere. None of the four deliberately
unused APIs is present. `eslint-plugin-react-hooks` runs in the gate and is clean; five
`eslint-disable` lines exist in the renderer, one each in five files: the §8 timer effect's
`react-hooks/exhaustive-deps` disable in `useDebouncedCallback` (the hook's whole purpose is to
accept an arbitrary caller-supplied dependency list, which ESLint cannot statically verify), the
documented §8 input-mirroring effect's `react-hooks/set-state-in-effect` disable in both
`useInventorySearch` and `useDocumentSearch`, the `watch()` compiler-compatibility warning in
`InventoryForm`, and the `react-hooks/refs` false positive in `DocumentForm` — each with the reason
written next to it.

Fixed in this task: both surviving memoisations lacked the comment the rule requires, and neither
had a reason that satisfies it.

- `DocumentForm` memoised the document form schema. Nothing depends on that object's identity —
  React Hook Form reads the resolver at validation time — so the `useMemo` is gone and the schema is
  rebuilt in render, with a comment saying why that is safe.
- `useClipboardCopy` wrapped its returned function in `useCallback`. No hook depends on that
  identity either, and no measurement motivated it; removed, with the ambient-capability rationale
  for the hook itself recorded in its place.

`grep -rn "useMemo\|useCallback\|React.memo" src/features src/renderer` now produces no output.

### §8 Effects

Conforms; six `useEffect` call sites exist in the renderer, all of the sanctioned kinds.

1. `useDebouncedCallback`'s ref-mirroring effect — keeps a ref current after every commit, precisely
   so nothing writes a ref during render.
2. `useDebouncedCallback`'s timer effect — a timer, i.e. synchronising with something outside React.
   Carries the `react-hooks/exhaustive-deps` disable noted in §7 above.
3. `useInventorySearch`'s input-mirroring effect — the route is authoritative and arrives later, so
   the search input follows it. Documented, with the narrow `react-hooks/set-state-in-effect` disable.
4. `useDocumentSearch`'s input-mirroring effect — the same reason and the same disable.
5. The `reset` effect in `InventoryForm` — the saved entity is an authoritative value that arrives
   later. Recorded as exception 2 below.
6. The `reset` effect in `DocumentForm` — the same reason, recorded in the same exception.

Fixed in this task: the reset effects carried no comment at all. Both now state what they follow,
why `updatedAt` is the marker, and why an unsaved draft survives a background refetch.

### §9 Testing the renderer

Conforms after the additions below. Vitest with jsdom and Testing Library; queries by role and
accessible name, `getByLabelText` for fields; no snapshots, no class-name or test-id queries.
Exactly one boundary is mocked — `window.accountingApi`, installed with `Object.defineProperty` —
and the router, the query client and React Hook Form are always real. Screens mount through `App`
with `createMemoryHistory`, and the one test that observes cache effects across a screen boundary
injects its own client through `App`'s `queryClient` prop. Every test carries its
`// Catches a production change that …` line. Exactness across the boundary is asserted for a
31-digit inventory number, `Number.MAX_SAFE_INTEGER` kopiykas and 2 500 milli-units.

Fixed in this task:

- Neither card screen covered the loading, not-found or typed-load-failure outcomes §9 requires for
  every screen — only their success and mutation-failure paths. Added
  `renders loading, not-found, and typed error outcomes of the card query` to
  `tests/renderer/inventory-page.test.tsx` and `tests/renderer/document-card-page.test.tsx`. Both
  also confirm the load is not retried.
- `tests/renderer/format-quantity.test.ts` had no `// Catches a production change that …` comments;
  added, plus a negative-balance case, since a lost minus sign would report a shortage as a surplus.

Two acceptable-but-noted couplings, no change made: `tests/renderer/document-api.test.tsx` and
`tests/renderer/document-type-api.test.tsx` exercise `api` hooks through `renderHook` rather than a
screen — legitimate, because an `api` adapter reads no route state, and §9's prohibition is on
mounting a *page* without the router; and `InventoryListObserver` in `tests/renderer/inventory-page.test.tsx`
hand-writes the inventory list key to observe invalidation, which duplicates a key the feature keeps
private. The alternative — exporting the key factory — would be the worse trade under §4.

### §10 Accessibility and copy

Conforms. Every interactive control has a Ukrainian accessible name that tests query as a contract:
`Пошук майна`, `Пошук документів`, `Статус документа`, `Підписано`, `Зв'язати з документом`, the six
filter labels, and every form field through `Form.Item` `label` + `htmlFor`. Icon-only decoration is
`aria-hidden="true"` throughout (`ApplicationShell`'s six menu icons and brand icon,
`InventoryNumberCell`'s copy icon, which also carries an `aria-label` naming the number it copies).
Clickable rows in both tables are `tabIndex={0}`, carry an instruction-bearing `aria-label`, and
ignore Enter or Space aimed at a nested control — with a regression test for the copy button case.
Numbers are formatted only through `Intl.NumberFormat('uk-UA')` from integer minor units
(`formatQuantity` from milli-units, `formatInventoryHryvnia` from kopiykas via `formatToParts`); no
`toFixed`, no decimal library.

One cosmetic note, no change made: `ApplicationShell`'s brand `<div aria-label="Облік майна">`
labels a non-interactive element with no role, where assistive technology may ignore the label. The
visible text inside it already carries the name, so nothing is lost.

---

## 3. Deliberate exceptions

Each was verified against the current code today, not carried over from the plan.

### Exception 1 — `formatInventoryHryvnia` stays in the inventory feature

**Verified still true.** The only consumers are `InventoryTable` and `InventoryCardPage`. The
documents feature formats no money at all: `DocumentCardPage` renders requisites, statuses, links
and operation lines, and its only numeric formatting is `formatQuantity` on milli-units — the
`DocumentCardDto` operation lines carry no value in kopiykas.

**Reason:** a feature-owned formatter with one owner is not shared code. `formatQuantity` was
promoted to `renderer/lib` only when the documents card became a real second consumer.

**Revisit when:** a second feature displays money — the operations screen, or a documents card that
starts showing an operation's value. Then move the module to `src/renderer/lib/format-hryvnia.ts`,
rename it without the feature prefix, and give it its own test file, which it currently lacks (it is
covered indirectly through the inventory card's `Number.MAX_SAFE_INTEGER` test).

### Exception 2 — the `reset` effect in `InventoryForm` (and `DocumentForm`)

**Verified still present and now documented.** The brief expected an explanatory comment on it;
there was none — only the neighbouring `watch()` disable, which is a different rule. Both effects
now carry their reason. No `eslint-disable` is needed: `reset` is a call into React Hook Form's
store, not a `setState`, so no hook rule fires.

**Reason:** §8 sanctions following an authoritative value that arrives later. The saved entity is
that value, `updatedAt` is the marker that a genuinely newer version arrived, and the guard
(`resetAfterSuccessfulSave || !isDirty`) is what keeps a background refetch from discarding an
unsaved draft — covered by `keeps a dirty form intact after a background card refresh`.

**Revisit when:** the card query gains a version the form can read during render, or React Hook Form
offers a declarative "values follow this source" API. Either would let the effect disappear.

### Exception 3 — `invalidateInventory` stays private to the inventory feature

**Verified still true.** `invalidateInventory` is not exported from its own module, let alone from
`src/features/inventory/index.ts`, and nothing outside `inventory-api.ts` references it. The
documents feature has its own `invalidateDocument`, which — as of this sweep — is likewise no longer
exported from the feature's public API, for the same reason.

**Reason:** §3a admits `invalidateX(queryClient, id)` into a public API only when another feature
genuinely imports it today. Neither does.

**Revisit when:** the operations screen lands. Posting an operation changes an inventory balance and
a document's linked operations, so that feature will need both `invalidateInventory` and
`invalidateDocument`. Export each from its feature's `index.ts` at that point, and not before.

---

## 4. Named follow-ups (not started here)

### Follow-up 1 — two owners for a document's status and signature (correctness, do first)

`DocumentForm` includes `statusId` and `isSigned` in its schema and defaults
(`src/features/documents/model/document-form-schema.ts`), and `documentFormValuesToRequest` sends
both to `documents.update`. `DocumentCardPage` edits the same two values through
`useDocumentStatusMutation` and `useDocumentSignedMutation`. That is a §1 violation — one value, two
owners — and it produces a silent revert:

1. Open a document card; the form loads `statusId: S1` at `updatedAt: T0`.
2. Edit any requisite, so the form is dirty.
3. Change the status to `S2` in the `Статус документа` picker. The mutation succeeds, the card
   refetches at `T1`, and the §8 reset effect correctly declines to reset a dirty form — so the form
   still holds `S1`.
4. Press `Зберегти зміни`. The update request carries `statusId: S1`, and the status the user just
   set is silently reverted. The same applies to the signature switch.

Suggested plan: (a) write the failing test first in `tests/renderer/document-card-page.test.tsx`,
asserting the request that crosses the boundary keeps `S2`; (b) drop `statusId` and `isSigned` from
`buildDocumentFormSchema` and `documentFormDefaults`, so the form owns only the requisites it draws;
(c) have `DocumentCardPage.saveDocumentDetails` compose the request from the form values plus the
authoritative `document.statusId` / `document.isSigned` it already holds; (d) update
`tests/unit/document-form-schema.test.ts`. One small task, no rules change needed. Not done here
because it changes behaviour and needs its own test, which is outside a conformance sweep.

### Follow-up 2 — decompose `DocumentCardPage`, and settle whether `ui/` may call `api/`

The page is 195 lines over six blocks (§6 above). Two natural units carry their own behaviour and
tests: the status picker with the signature switch, and the linked-documents list with its link
picker. Extracting them cleanly runs into an unsettled rule: §3a lists the dependencies as
`routes → pages → { model, ui, lib }`, `routes → model` and `model → api`, which does not include
`ui → api` — yet `DocumentFilters` and `DocumentForm` already call `useDocumentTypes` /
`useDocumentTypeStatuses`, and `DocumentForm` imports `DocumentsRendererError` from `api/`.

Keeping the queries in the page instead pushes nine props into a status block, which trades one smell
for another. So the decomposition should be preceded by a decision, recorded in
`docs/rules/renderer.md` §3a: either state that a `ui/` part may use its own feature's read-only
query hooks and another feature's published hooks (documenting today's practice), or require such
lookups to be lifted into `model/` and adjust the three existing components. Suggested plan: amend
§3a first, then extract `ui/DocumentStatusControls.tsx` and `ui/DocumentLinkedDocuments.tsx`
according to whichever rule was chosen, with no test edits allowed — the tests are the proof the
split preserved behaviour.

### Follow-up 3 — a test file for `formatInventoryHryvnia`

It is the only formatter in the renderer with no direct test; it is exercised only through the
inventory card. Cheap to add, and worth doing as part of exception 1's promotion rather than before
it, so the test lands with the module's final name and location.

---

## 5. Files changed by this sweep

| File | Change |
|---|---|
| `src/features/documents/api/document-api.ts` | `documentKeys` factory; invalidation targets a level (§4) |
| `src/features/document-types/api/document-type-api.ts` | `documentTypeKeys` factory (§4) |
| `src/features/documents/index.ts` | dropped the `invalidateDocument` export (§3a) |
| `src/features/document-types/index.ts` | dropped the `DocumentTypesRendererError` export (§3a) |
| `src/features/documents/pages/DocumentsPage.tsx` | columns and row handling moved out; 96 → 44 lines (§6) |
| `src/features/documents/ui/DocumentTable.tsx` | new: columns, row activation, pagination (§6, §2) |
| `src/features/documents/ui/DocumentFilters.tsx` | `setFilter` → `onFilterChange`, with the rule named (§2) |
| `src/features/documents/ui/DocumentForm.tsx` | schema `useMemo` removed (§7); reset effect documented (§8) |
| `src/features/inventory/ui/InventoryForm.tsx` | reset effect documented (§8) |
| `src/features/inventory/ui/InventoryTable.tsx` | flat pagination props, columns hoisted, one navigation helper (§2, §6) |
| `src/features/inventory/pages/InventoryPage.tsx` | passes the flat pagination props (§2) |
| `src/renderer/lib/use-clipboard-copy.ts` | `useCallback` removed, rationale recorded (§7, §2) |
| `tests/renderer/document-card-page.test.tsx` | card loading / not-found / typed failure (§9) |
| `tests/renderer/inventory-page.test.tsx` | card loading / not-found / typed failure (§9) |
| `tests/renderer/format-quantity.test.ts` | regression comments and a negative-balance case (§9) |

No user-facing string, IPC request or rendered DOM changed; the 276 pre-existing tests passed
unedited, which is what makes the refactors above verified rather than reviewed.
