# Renderer Conformance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the renderer code written before `docs/rules/renderer.md` into conformance with it, and make the rules that a machine can check actually machine-checked.

**Architecture:** Nothing new is built. Existing inventory screens are corrected in five passes: lint enforcement first, then query keys, then route-owned tab state, then decomposition of the two screens that do too much, then a documented sweep. The existing tests are the safety net — expectations change only where a rule says the old behaviour was wrong.

> **Status as of 2026-08-17.** Verified against the working tree at `ebeab3d`.
>
> | Task | State | Evidence |
> |---|---|---|
> | 1. ESLint hook rules | **Active** | `eslint-plugin-react-hooks` is absent from `package.json`; `.eslintrc.json` extends no hook preset. |
> | 2. Query key factory | **Active** | `src/features/inventory/api/inventory-api.ts:26,82` still holds `dashboardSummaryQueryKey` and the raw `['inventory', 'list']`. |
> | 3. Tab in the route | **Done elsewhere** | Superseded by the navigation pattern plan, Task 5. Steps below are history, not work. |
> | 4. Split the screens | **Partly done** | `ui/InventoryTable.tsx` exists and `pages/InventoryPage.tsx` is already thin (44 lines). `InventoryNumberCell`, `InventoryCardTabs` and `model/inventory-form-request.ts` do not exist; `pages/InventoryCardPage.tsx` is 150 lines. |
> | 5. Conformance report | **Active, runs last** | Two of its declared exceptions revisit when a second feature formats money or quantity, which the documents plan does. Writing it before that plan lands would date it on arrival. |

**Tech Stack:** TypeScript, React 19, Ant Design 6, TanStack Router, TanStack Query, React Hook Form, Zod, Vitest, Testing Library.

**Rules:** `docs/rules/renderer.md` (normative), `CLAUDE.md`
**Runs after:** `docs/superpowers/plans/2026-08-15-tanstack-router-migration.md` and `docs/superpowers/plans/2026-08-16-renderer-navigation-pattern.md` — both landed. The first closed navigation-by-prop, `react-use`, filters in `useState` and the shell knowing feature paths; the second made the route the owner of screen identity and search params, which is why Task 3 here is spent and Task 4's interfaces below were corrected.

## Global Constraints

- No behaviour changes the user can see, except where a rule requires one (the active tab now survives navigation). Copy, labels and IPC requests stay identical.
- Every user-facing message is Ukrainian and stays exactly as it is.
- Existing test expectations are contracts. Changing one requires a sentence in the commit message saying which rule made the old expectation wrong.
- Gate after every task: `pnpm typecheck && pnpm lint && pnpm test`. All three must be clean before the commit that ends the task.
- Tests come before implementation for new behaviour; for pure refactors the existing tests must stay green at every step.

---

## Task 1: Make the hook rules machine-checked

`eslint-plugin-react-hooks` is not installed, so nothing verifies the Rules of React. Version 6 also carries the compiler-derived rules (`set-state-in-render`, `set-state-in-effect`, unsafe ref access) that catch exactly the patterns which break React's automatic memoisation and produce render loops.

**Files:**
- Modify: `.eslintrc.json`
- Modify: `package.json`
- Modify: whichever renderer files the new rules flag

**Interfaces:**
- Produces: `pnpm lint` fails on a hook-rule violation.

- [ ] **Step 1: Add the plugin**

```bash
pnpm add -D eslint-plugin-react-hooks
node -e "console.log(require('./node_modules/eslint-plugin-react-hooks/package.json').version)"
```

Expected: a version of 6 or higher. If it is 5 or lower, the compiler rules are absent — report that and continue with the rules that do exist.

- [ ] **Step 2: Turn the rules on**

In `.eslintrc.json` add `"plugin:react-hooks/recommended"` to `extends`, after the TypeScript presets and before `plugin:import/recommended`.

This repository is still on eslintrc (`.eslintrc.json`, ESLint 8), not flat config. From version 5 onwards the plugin's `recommended` export is a flat config, and the eslintrc-shaped one is published under a separate name. If ESLint fails with «Cannot read config» or «Key "extends": Config is invalid», try `"plugin:react-hooks/recommended-legacy"` and, failing that, read `node_modules/eslint-plugin-react-hooks/index.js` for the names it actually exports. Do not migrate the project to flat config inside this task — that is a separate change with its own gate.

- [ ] **Step 3: Run the linter and read every finding**

Run: `pnpm lint`

Expect findings in `src/features/inventory/ui/InventoryForm.tsx` (an effect that resets the form from an authoritative value) and possibly in `useInventorySearch`. Classify each one before touching it:

- a genuine violation — fix the code;
- a deliberate, correct exception — keep it, add a single-line `eslint-disable-next-line` with a comment saying *why*, in the form used elsewhere in this repository.

The reset effect in `InventoryForm` is the one legitimate case: it follows an authoritative value that arrives later, which `docs/rules/renderer.md` §8 explicitly allows. If the rule flags it, the disable comment says that, not "lint complains".

- [ ] **Step 4: Verify the rules actually fire**

Temporarily add to any renderer component:

```tsx
if (someCondition) { const [value] = useState(0); }
```

Run: `pnpm lint`
Expected: an error from `react-hooks/rules-of-hooks`. Remove the temporary code afterwards. A lint config that passes because it is not wired up is worse than none.

- [ ] **Step 5: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add package.json pnpm-lock.yaml .eslintrc.json src
git commit -m "chore(renderer): enforce the Rules of React with eslint-plugin-react-hooks"
```

---

## Task 2: A query key factory per feature, and no foreign keys

`inventory-api.ts` builds keys inline and invalidates `['dashboard', 'summary']` — a key belonging to a screen that does not exist yet. `docs/rules/renderer.md` §4 forbids touching a key you do not own; when the home screen (§8.1 of the business specification) arrives it will publish its own invalidation function.

**Files:**
- Modify: `src/features/inventory/api/inventory-api.ts`
- Modify: `tests/renderer/inventory-page.test.tsx`

**Interfaces:**
- Produces: `invalidateInventory(queryClient: QueryClient, inventoryId: string): Promise<void>` in `src/features/inventory/api/inventory-api.ts`. Keys stay private to the feature.

> **Corrected on 2026-08-17.** The original step also exported `invalidateInventory` from `src/features/inventory/index.ts`. Do not. The navigation pattern plan narrowed a feature's `index.ts` to its route factory, its navigation item and functions **another feature actually imports** (`CLAUDE.md`, «Code review»). Today nothing outside the inventory feature invalidates it, so the export would be public API bought for a hypothetical consumer. Add it to `index.ts` in the change that introduces the first real importer — by the current plans that is the operations wizard, not the documents screen.

- [ ] **Step 1: Rewrite the observer test to watch a key the feature owns**

In `tests/renderer/inventory-page.test.tsx`, `DashboardSummaryObserver` observes `['dashboard', 'summary']`. Replace it with an observer of the inventory list, which is what the card must actually refresh after a save:

```tsx
function InventoryListObserver({ loadInventoryList }: { readonly loadInventoryList: () => Promise<string> }) {
  const inventoryList = useQuery({
    queryKey: ['inventory', 'list', { query: '', limit: 20, offset: 0 }],
    queryFn: loadInventoryList,
    staleTime: Infinity,
  });
  return <output aria-label="Підсумок списку">{inventoryList.data ?? 'Завантаження списку'}</output>;
}
```

Rename the helper and the test accordingly: «refreshes the observed inventory list after saving an inventory edit», with the comment `// Catches a production change that saves an item without refreshing the list the user came from.`

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx -t 'after saving an inventory edit'`
Expected: FAIL — the mutation invalidates the list with a prefix key today, so this may pass by accident. Read the failure: if it passes immediately, tighten the observer's key to the exact parameters the screen uses before continuing.

- [ ] **Step 3: Introduce the factory**

In `src/features/inventory/api/inventory-api.ts` replace the two key functions and the dashboard constant with:

```ts
const inventoryKeys = {
  all: ['inventory'] as const,
  lists: () => [...inventoryKeys.all, 'list'] as const,
  list: (parameters: InventorySearchParameters) => [...inventoryKeys.lists(), parameters] as const,
  details: () => [...inventoryKeys.all, 'detail'] as const,
  detail: (inventoryId: string) => [...inventoryKeys.details(), inventoryId] as const,
};
```

Use `inventoryKeys.list(parameters)` and `inventoryKeys.detail(inventoryId)` in the query options, and rewrite invalidation:

```ts
export async function invalidateInventory(queryClient: QueryClient, inventoryId: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: inventoryKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: inventoryKeys.detail(inventoryId) }),
  ]);
}
```

Delete `dashboardSummaryQueryKey` and its invalidation. Rename the existing private `invalidateInventoryQueries` to `invalidateInventory`; keep it inside the feature, and export neither it nor `inventoryKeys` from `src/features/inventory/index.ts` (see the correction note above).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm vitest run tests/renderer`
Expected: PASS. The key shape `['inventory', 'list', parameters]` is unchanged, so every other test keeps working.

- [ ] **Step 5: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/features/inventory tests/renderer/inventory-page.test.tsx
git commit -m "refactor(inventory): own query keys behind a factory and stop invalidating a foreign key"
```

---

## Task 3: The active tab belongs to the route

> **Superseded on 2026-08-16.** Implemented in `docs/superpowers/plans/2026-08-16-renderer-navigation-pattern.md`, Task 5, via the navigation pattern: `InventoryCardPage()` takes no props; reads the tab via `getRouteApi('/inventory/$inventoryId').useSearch()`; schema lives in `model/inventory-card-search-params.ts` and is passed to `validateSearch` as a `z.object` with `.catch('edit').default('edit')`. The interface `InventoryCardPage({ inventoryId, tab, setTab })` described below is superseded — do not implement it. Steps are retained for decision history.

`InventoryCardPage` keeps `activeTab` in `useState`. `docs/rules/renderer.md` §1 lists the active tab among the things that must survive navigation: a user who opens «Історія операцій», follows a link and comes back should land on the same tab.

**Files:**
- Modify: `src/features/inventory/model/inventory-search-params.ts`
- Modify: `src/features/inventory/routes.tsx`
- Modify: `src/features/inventory/ui/InventoryCardPage.tsx`
- Test: `tests/unit/inventory-search-params.test.ts`
- Test: `tests/renderer/inventory-page.test.tsx`

**Interfaces:**
- Produces: `inventoryCardSearchParamsSchema` and `parseInventoryCardSearchParams(search: Record<string, unknown>): { readonly tab: 'holders' | 'history' | 'documents' | 'edit' }`; `InventoryCardPage({ inventoryId, tab, setTab })`.

- [ ] **Step 1: Write the failing unit test**

Add to `tests/unit/inventory-search-params.test.ts`:

```ts
describe('inventory card search params', () => {
  it('defaults to the editing tab and rejects an unknown tab from the URL', () => {
    // Catches a production change that trusts a hand-edited tab name and renders an empty card.
    expect(parseInventoryCardSearchParams({})).toEqual({ tab: 'edit' });
    expect(parseInventoryCardSearchParams({ tab: 'history' })).toEqual({ tab: 'history' });
    expect(parseInventoryCardSearchParams({ tab: 'вигадка' })).toEqual({ tab: 'edit' });
  });
});
```

- [ ] **Step 2: Write the failing screen test**

Add to the `describe('inventory card page', …)` block in `tests/renderer/inventory-page.test.tsx`:

```tsx
  it('keeps the opened tab when navigating away and back', async () => {
    // Catches a production change that returns the user to the default tab after any navigation.
    installAccountingApi({ getCard: vi.fn(async () => ok(inventoryCard)) });
    const history = createMemoryHistory({ initialEntries: ['/inventory/inventory-1'] });
    render(<App history={history} />);

    await userEvent.click(await screen.findByRole('tab', { name: 'Історія операцій' }));
    await waitFor(() => expect(history.location.search).toMatchObject({ tab: 'history' }));

    history.push('/inventory');
    expect(await screen.findByRole('searchbox', { name: 'Пошук майна' })).toBeTruthy();
    history.back();

    expect(await screen.findByRole('tab', { name: 'Історія операцій', selected: true })).toBeTruthy();
  });
```

- [ ] **Step 3: Run both and watch them fail**

Run: `pnpm vitest run tests/unit/inventory-search-params.test.ts tests/renderer/inventory-page.test.tsx -t 'tab'`
Expected: FAIL — the parser does not exist and the tab resets to «Редагувати реквізити».

- [ ] **Step 4: Add the parser**

In `src/features/inventory/model/inventory-search-params.ts`:

```ts
export const inventoryCardTabs = ['holders', 'history', 'documents', 'edit'] as const;

export const inventoryCardSearchParamsSchema = z.object({
  tab: z.enum(inventoryCardTabs).catch('edit'),
});

export type InventoryCardSearchParams = z.infer<typeof inventoryCardSearchParamsSchema>;

export function parseInventoryCardSearchParams(search: Record<string, unknown>): InventoryCardSearchParams {
  return inventoryCardSearchParamsSchema.parse({ tab: search.tab ?? 'edit' });
}
```

The tab list is the single source for both the schema and the `Tabs` keys — a tab added in one place and forgotten in the other is a bug this shape prevents.

- [ ] **Step 5: Wire the route and thin the component**

In `routes.tsx`, give the card route `validateSearch: parseInventoryCardSearchParams`, and in its route component read both param sets and pass plain values down:

```tsx
  function InventoryCardRoute() {
    const { inventoryId } = cardRoute.useParams();
    const { tab } = cardRoute.useSearch();
    const navigate = useNavigate();
    return (
      <InventoryCardPage
        inventoryId={inventoryId}
        tab={tab}
        setTab={(nextTab) => navigate({ to: '/inventory/$inventoryId', params: { inventoryId }, search: { tab: nextTab } })}
      />
    );
  }
```

In `InventoryCardPage` delete `useState` and use the props: `activeKey={tab}`, `onChange={(key) => setTab(key as InventoryCardTab)}`. Keep the `Tabs` item keys exactly as they are.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `pnpm vitest run tests/unit/inventory-search-params.test.ts tests/renderer/inventory-page.test.tsx`
Expected: PASS, including the existing tab-clicking assertions in «renders authoritative properties…», which now travel through the route.

- [ ] **Step 7: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/features/inventory tests
git commit -m "feat(inventory): keep the open card tab in the route"
```

---

## Task 4: Split the two screens that do too much

`InventoryPage` defines columns, renders the copy control, implements row keyboard handling, drives pagination and branches three loading states in one component. `InventoryCardPage` additionally maps form values into an IPC request. `docs/rules/renderer.md` §6: a component composes a screen or renders one understandable part of it.

> **Corrected on 2026-08-17.** Half of this task landed with the navigation pattern plan, and the segment layout changed underneath it.
>
> - **Done.** `ui/InventoryTable.tsx` exists and holds the columns, row activation and pagination; it navigates to a card itself and reports the page change upward as `pagination.onChange`, which is what `docs/rules/renderer.md` §2 requires. `pages/InventoryPage.tsx` is down to the title, the search input, the error branch and the table.
> - **Moved.** Screens live in `pages/`, not `ui/`. The paths below are corrected.
> - **Interface changed.** `InventoryCardTabs` receives no `setTab`. Under §2 the active tab is this screen's route-backed state, so the page owns the change and the part reports the event upward: `onTabChange(tab: InventoryCardTab): void`. A prop that is `navigate` in disguise is a defect; an upward event is not.

**Files:**
- Create: `src/features/inventory/ui/InventoryNumberCell.tsx`
- Create: `src/features/inventory/ui/InventoryCardTabs.tsx`
- Create: `src/features/inventory/model/inventory-form-request.ts`
- Modify: `src/features/inventory/ui/InventoryTable.tsx` (extract the number cell only)
- Modify: `src/features/inventory/pages/InventoryCardPage.tsx`
- Test: `tests/unit/inventory-form-request.test.ts`

**Interfaces:**
- Produces:
  - `InventoryNumberCell({ inventoryNumber })` — the number plus its copy button and accessible name, lifted out of the column `render` in `InventoryTable`.
  - `InventoryCardTabs({ inventory, tab, onTabChange, saveInventoryDetails, saveError, isSaving })` — tab composition only. No route access: `tab` arrives as a value, the change leaves as an event.
  - `inventoryFormValuesToRequest(values: InventoryFormValues): InventoryCreateRequest` — pure, tested without React.

- [ ] **Step 1: Write the failing unit test for the mapping**

Create `tests/unit/inventory-form-request.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { inventoryFormValuesToRequest } from '../../src/features/inventory/model/inventory-form-request';

describe('inventory form request', () => {
  it('maps form values onto the create request without inventing fields', () => {
    // Catches a production change that sends a field the strict IPC schema does not declare or drops one it does.
    const request = inventoryFormValuesToRequest({
      inventoryNumber: '0000042', name: 'Ноутбук', unit: 'шт.', unitPrice: 152_500, bookNumber: null, sheet: 'Аркуш-12',
    });

    expect(request).toEqual({
      inventoryNumber: '0000042', name: 'Ноутбук', unit: 'шт.', unitPriceMinor: 152_500, bookNumber: null, sheet: 'Аркуш-12',
    });
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/unit/inventory-form-request.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Extract the mapping**

Create `src/features/inventory/model/inventory-form-request.ts` containing exactly the object literal that lives inside `saveInventoryDetails` today, as a pure function. In `InventoryCardPage`, `saveInventoryDetails` becomes:

```tsx
  async function saveInventoryDetails(values: InventoryFormValues): Promise<void> {
    await update.mutateAsync(inventoryFormValuesToRequest(values));
  }
```

- [ ] **Step 4: Extract the number cell**

The column definitions, the `onRow` behaviour and the pagination configuration already live in `ui/InventoryTable.tsx`; only the copy control is still inline in a column `render`. Move it into `InventoryNumberCell`, keeping its `aria-label` string byte-for-byte: `` `Скопіювати інвентарний номер ${inventoryNumber}` `` — a renderer test queries it. `useClipboardCopy` moves with it; `InventoryTable` stops importing it.

`pages/InventoryPage.tsx` is already what this task asks for — title, search input, error branch, `<InventoryTable …/>` — so it is not touched.

- [ ] **Step 5: Split the card screen**

Move the `Tabs` element and its four `items` into `ui/InventoryCardTabs.tsx`, together with the `InventoryForm` invocation in the «Редагувати реквізити» tab. The `toInventoryCardTab` import moves with it only if the component needs it; the parsing belongs to the schema in `model/`, so prefer typing `onTabChange` as `(tab: InventoryCardTab) => void` and letting the page decide.

`pages/InventoryCardPage.tsx` keeps: the `getRouteApi` calls, the query, the mutation, `saveInventoryDetails`, the three lifecycle branches, the `Descriptions` summary, and `<InventoryCardTabs …/>` with an `onTabChange` that writes the search param through the functional updater it already uses.

Do not create a component per tab body — each is a few lines of `Timeline`, and a wrapper that only renames `Timeline` is forbidden by §6.

- [ ] **Step 6: Run the tests to verify nothing moved behaviourally**

Run: `pnpm vitest run tests/renderer tests/unit`
Expected: PASS with **no test edits at all** in this task. If a renderer test needed changing, the split changed behaviour — revert and split differently.

- [ ] **Step 7: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/features/inventory tests/unit/inventory-form-request.test.ts
git commit -m "refactor(inventory): split the list and card screens by responsibility"
```

---

## Task 5: Sweep the renderer against the rules and record the exceptions

> **Corrected on 2026-08-17.** This task runs **after** the documents screen plan, not before it, and its report is named for the day it is written, not `2026-08-15`. Two of the exceptions it records revisit «when the documents or operations screen formats money», and the documents plan moves `formatQuantity` into `renderer/lib` in its first task. Written earlier, the report would be stale on the day it lands and would cover one feature instead of two.

**Files:**
- Create: `docs/renderer-conformance-<date the sweep is run>.md`
- Modify: whatever the sweep finds, within the inventory and documents features and the shell

- [ ] **Step 1: Run the mechanical checks**

```bash
grep -rn "src/domain" src/features src/renderer && echo "VIOLATION: renderer imports the domain zone"
grep -rn "renderer/app" src/features && echo "VIOLATION: a feature imports the shell"
grep -rn "accountingApi" src/features --include=*.tsx && echo "VIOLATION: a component talks to preload directly"
grep -rn "react-use\|react-router-dom" src tests && echo "VIOLATION: a removed dependency is still referenced"
grep -rn "useMemo\|useCallback\|React.memo" src/features src/renderer
grep -rn "toFixed\|parseFloat" src/features src/renderer && echo "VIOLATION: float arithmetic on money or quantity"
grep -rln "getByTestId\|querySelector\|toMatchSnapshot" tests/renderer && echo "VIOLATION: a test queries implementation details"
```

The first four, the sixth and the seventh must produce no output. The fifth is a review list, not a failure: every remaining memoisation needs a comment saying what it stabilises, otherwise delete it.

- [ ] **Step 2: Read each renderer file against the ruleset**

For every file in `src/features/**` and `src/renderer/**`, walk `docs/rules/renderer.md` §1-10 and note conformance. Files to cover: `App.tsx`, `ApplicationShell.tsx`, `WelcomePage.tsx`, `router.tsx`, `theme.ts`, `index.tsx`, `renderer/lib/*`, and every file of the inventory, `document-types` and documents features.

- [ ] **Step 3: Write the report**

Create `docs/renderer-conformance-<date>.md` with one section per rule chapter: what conforms, what was fixed in this plan, and what is deliberately left. Deliberate exceptions carry a reason and a revisit condition, as `CLAUDE.md` requires. Three are already known:

- `formatInventoryHryvnia` stays inside the inventory feature **only if** the documents card still does not format money by then. The documents plan renders value on the card; check before writing this line, and if a second consumer exists, promote it to `renderer/lib` in this task rather than recording an exception that is already false.
- The reset effect in `InventoryForm` stays: it follows an authoritative value that arrives later, which §8 allows.
- `invalidateInventory` stays private to the inventory feature until a second feature imports it (Task 2 correction note).

- [ ] **Step 4: Fix what the sweep found**

Anything cheap and inside a feature or the shell: fix it now, in this task. Anything larger: add it to this report as a named follow-up with a suggested plan, and do not start it here.

- [ ] **Step 5: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add docs/renderer-conformance-*.md src
git commit -m "docs: record renderer conformance against the new rules"
```

---

## Self-review notes

**Rule coverage.** §1 ownership → Tasks 3 and 5. §2 ambient versus domain → closed by the router migration, verified in Task 5. §3 routes → migration plan; card search params here in Task 3. §4 query → Task 2. §5 forms → Task 4 (the mapping leaves the component) and Task 1 (the effect rule). §6 components → Task 4. §7 React 19 → Task 1 plus the `useMemo` review in Task 5. §8 effects → Task 1. §9 tests → Tasks 2 and 5. §10 accessibility and copy → preserved by "no test edits" in Task 4 and checked in Task 5.

**Sequencing.** Task 1 comes first on purpose: a machine check in place before refactoring means the refactors are verified, not just reviewed.

**Risk.** Task 4 is a pure refactor with no test changes allowed. That constraint is the whole point — it is what proves the split preserved behaviour. If a test must change, the split was wrong.

**Naming consistency.** `inventoryKeys`, `invalidateInventory`, `parseInventoryCardSearchParams`, `inventoryCardTabs`, `inventoryFormValuesToRequest`, `InventoryTable`, `InventoryNumberCell`, `InventoryCardTabs` are spelled the same in every task that mentions them.
