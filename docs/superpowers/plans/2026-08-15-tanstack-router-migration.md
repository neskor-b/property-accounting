# TanStack Router Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Landed. Do not execute — read for history only.** Verified on 2026-08-17: `@tanstack/react-router` is a dependency and hash history is assembled in `src/renderer/app/router.tsx`; `src/features/inventory/routes.tsx` publishes `createInventoryRoutes` and `inventoryNavigationItem`; search and pagination live in the URL through `model/inventory-search-params.ts`; `react-use` is gone, replaced by `src/renderer/lib/use-debounced-callback.ts` and `use-clipboard-copy.ts`.
>
> One decision below was reversed by `docs/superpowers/plans/2026-08-16-renderer-navigation-pattern.md`: Task 1 introduces an `InventoryCardRoute` adapter that turns route params into props, on the reasoning that a page takes domain values. The navigation pattern replaced that — a page reads its own identity through `getRouteApi` and takes no props, and `routes.tsx` holds `createRoute` calls only. Follow the pattern plan and `docs/rules/renderer.md` §3, not this task, if the two are read together.
>
> `AGENTS.md`, referenced throughout, was removed in `d3e8a43`; the renderer rules it carried are now `docs/rules/renderer.md`.

**Goal:** Make the renderer match the routing decision the project already took: features own their routes, list filters and pagination live in the URL, and the shell stops knowing feature paths.

**Architecture:** `react-router-dom` is replaced by `@tanstack/react-router` with hash history. Routes are declared in code — each feature exports a factory that builds its routes against a parent route, so no feature imports the shell. Search parameters are validated by Zod schemas, the same validator the rest of the stack uses. `RendererRoutes.tsx` disappears: the route tree is assembled in the composition root, and the navigation menu is built from items the features publish.

**Tech Stack:** TypeScript, Electron, React 19, Ant Design 6, TanStack Router, TanStack Query, Zod, Vitest, Testing Library, Playwright.

**Spec:** `docs/architecture.md` §4.4 (the routing decision and its rationale) and `docs/code-audit-2026-08-13.md` §5.1-5.3 (the three defects this plan removes). No new design document: the decision was made and recorded before this plan.
**Rules:** `AGENTS.md`
**Follows into:** `docs/superpowers/plans/2026-08-15-documents-screen.md`, whose Task 6 is rewritten by Task 4 here.

## Global Constraints

- Every user-facing message is Ukrainian. The menu labels «Головна», «Майно», «Операції», «Документи», «Довідники», «Дані» stay exactly as they are — `tests/e2e/app-launch.spec.ts` asserts all six.
- Hash history only. `BrowserRouter`-style browser history breaks under `file://` in a packaged application, and `tests/renderer/inventory-page.test.tsx` has a test that pins this.
- A feature never imports from `src/renderer/app`. The shell imports features, so the reverse import would create a cycle. Features may import leaf modules from `src/renderer/lib`.
- Route search parameters are validated with Zod. Invalid or absent parameters fall back to defaults instead of throwing.
- The route owns what must survive navigation: entity identifier, search text, filters, page, active tab. Unsaved form values, wizard step and open dialogs stay in component state (`docs/architecture.md` §4.4).
- Licences: MIT and Unlicense only. Verify `@tanstack/react-router` is MIT before adding it.
- No behaviour changes to inventory: same screens, same copy, same IPC calls. This plan moves ownership, not features.
- Gate after every task: `pnpm typecheck && pnpm lint && pnpm test`. All three must be clean before the commit that ends the task.
- Tests come before implementation. A step that says "run the test and watch it fail" is not optional.

---

## Task 1: Replace the router

A mechanical swap: same screens, same URLs, same behaviour. Filters stay in `useState` until Task 2 — moving them in the same task would make a failure ambiguous.

**Files:**
- Create: `src/features/inventory/routes.tsx`
- Create: `src/renderer/app/router.tsx`
- Delete: `src/renderer/app/RendererRoutes.tsx`
- Modify: `src/renderer/app/App.tsx`
- Modify: `src/renderer/index.tsx`
- Modify: `src/features/inventory/index.ts`
- Modify: `src/features/inventory/ui/InventoryPage.tsx` (navigate through the router, drop the `openInventoryCard` prop)
- Modify: `package.json` (add `@tanstack/react-router`, remove `react-router-dom`)
- Modify: `tests/renderer/inventory-page.test.tsx` (render helpers only)

**Interfaces:**
- Produces:
  - `createInventoryRoutes<TParent extends AnyRoute>(parentRoute: TParent)` from `src/features/inventory/routes.tsx`, returning `readonly [listRoute, cardRoute]`.
  - `createAppRouter(history?: RouterHistory)` from `src/renderer/app/router.tsx`.
  - `App({ history }: { readonly history?: RouterHistory })`, unchanged in name and export path, now mounting `RouterProvider`.
  - `InventoryPage()` — no props. `InventoryCardPage({ inventoryId })` keeps its prop: an identifier is a domain value, and the route component supplies it.

- [ ] **Step 1: Add the dependency**

```bash
pnpm add @tanstack/react-router
node -e "console.log(require('./node_modules/@tanstack/react-router/package.json').license)"
```

Expected: `MIT`. If it prints anything else, stop and report — `AGENTS.md` allows MIT and Unlicense only.

- [ ] **Step 2: Point the existing tests at the new mounting API**

In `tests/renderer/inventory-page.test.tsx` replace the `react-router-dom` import with:

```tsx
import { createMemoryHistory } from '@tanstack/react-router';
```

and rewrite the three render helpers that wrap `App` in `MemoryRouter`:

```tsx
function renderInventorySearch(): void {
  render(<App history={createMemoryHistory({ initialEntries: ['/inventory'] })} />);
}

function renderInventoryCard(): void {
  render(<App history={createMemoryHistory({ initialEntries: ['/inventory/inventory-1'] })} />);
}
```

`renderRefreshableInventoryCard` and `renderInventoryCardWithObservedDashboard` mount `InventoryCardPage` directly with their own `QueryClientProvider`; give them the identifier through the same props they use today, so they keep working without a router.

Leave every expectation untouched. They are the contract for this swap.

- [ ] **Step 3: Run the tests to verify they fail**

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx`
Expected: FAIL — `App` does not accept a `history` prop and `@tanstack/react-router` is not wired up.

- [ ] **Step 4: Give the inventory feature its own routes**

Create `src/features/inventory/routes.tsx`:

```tsx
import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { InventoryCardPage } from './ui/InventoryCardPage';
import { InventoryPage } from './ui/InventoryPage';

export function createInventoryRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const listRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/inventory',
    component: InventoryPage,
  });

  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/inventory/$inventoryId',
    component: InventoryCardRoute,
  });

  function InventoryCardRoute() {
    const { inventoryId } = cardRoute.useParams();
    return <InventoryCardPage inventoryId={inventoryId} />;
  }

  return [listRoute, cardRoute] as const;
}
```

`InventoryCardRoute` exists because the card page takes a domain value (`inventoryId`) rather than reading the route itself — the route component is the adapter that turns route params into props (`AGENTS.md`, "Renderer conventions").

`InventoryPage` navigates on its own. Remove the `openInventoryCard` prop and its type, and in `onRow`:

```tsx
const navigate = useNavigate();
// …
onClick: () => navigate({ to: '/inventory/$inventoryId', params: { inventoryId: inventory.id } }),
onKeyDown: (event) => {
  // the nested-control guard stays exactly as it is
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    navigate({ to: '/inventory/$inventoryId', params: { inventoryId: inventory.id } });
  }
},
```

Navigation is an ambient capability, so it comes from a hook. This closes `docs/code-audit-2026-08-13.md` §5.1.

Add to `src/features/inventory/index.ts`:

```ts
export { createInventoryRoutes } from './routes';
```

- [ ] **Step 5: Assemble the route tree in the composition root**

Create `src/renderer/app/router.tsx`:

```tsx
import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from '@tanstack/react-router';
import { createInventoryRoutes } from '../../features/inventory';
import { ApplicationShell } from './ApplicationShell';
import { WelcomePage } from './WelcomePage';

const rootRoute = createRootRoute({ component: ApplicationShell });

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: WelcomePage,
});

export function createAppRouter(history: RouterHistory = createHashHistory()) {
  const routeTree = rootRoute.addChildren([homeRoute, ...createInventoryRoutes(rootRoute)]);
  return createRouter({ routeTree, history, defaultNotFoundComponent: WelcomePage });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
```

Move the shell markup out of `App.tsx` into `src/renderer/app/ApplicationShell.tsx` and the welcome markup into `src/renderer/app/WelcomePage.tsx`, both unchanged except that the shell renders `<Outlet />` from `@tanstack/react-router` where it rendered `<RendererRoutes />`. Menu behaviour stays exactly as it is today — Task 3 rewrites it.

Rewrite `src/renderer/app/App.tsx` to providers plus the router:

```tsx
export function App({ history }: { readonly history?: RouterHistory }) {
  const [queryClient] = useState(createRendererQueryClient);
  const [router] = useState(() => createAppRouter(history));
  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider locale={ukUA} theme={appTheme}>
        <RouterProvider router={router} />
      </ConfigProvider>
    </QueryClientProvider>
  );
}
```

The optional `history` prop exists because a test must be able to start on a chosen screen; production passes nothing and gets hash history.

Delete `src/renderer/app/RendererRoutes.tsx`.

- [ ] **Step 6: Update the entry point**

`src/renderer/index.tsx` no longer wraps `App` in `HashRouter` — the router owns its own history:

```tsx
createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
```

- [ ] **Step 7: Remove the old router**

```bash
pnpm remove react-router-dom
grep -rn "react-router-dom" src tests
```

Expected: no hits. If a hit remains, migrate it — do not leave both routers installed.

- [ ] **Step 8: Run the tests to verify they pass**

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx`
Expected: PASS, including `production renderer routing`, which asserts that the packaged `index.html` path is preserved and navigation happens in the hash.

- [ ] **Step 9: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add package.json pnpm-lock.yaml src/renderer src/features/inventory tests/renderer/inventory-page.test.tsx
git commit -m "refactor(renderer): replace react-router-dom with TanStack Router"
```

---

## Task 2: Replace `react-use` with two local hooks

`AGENTS.md` forbids `react-use` — "write the three needed hooks locally" — and the code uses two of its hooks anyway. A rule violated in production code is a rule nobody believes. Two small hooks replace it; the dependency goes.

**Files:**
- Create: `src/renderer/lib/use-debounced-callback.ts`
- Create: `src/renderer/lib/use-clipboard-copy.ts`
- Modify: `src/features/inventory/model/useInventorySearch.ts`
- Modify: `src/features/inventory/ui/InventoryPage.tsx`
- Modify: `package.json` (remove `react-use`)
- Test: `tests/renderer/use-debounced-callback.test.tsx`
- Modify: `tests/renderer/inventory-page.test.tsx` (the `vi.mock('react-use', …)` block)

**Interfaces:**
- Produces:
  - `useDebouncedCallback(callback: () => void, delayMilliseconds: number, dependencies: readonly unknown[]): void` — runs `callback` once the dependencies stop changing for `delayMilliseconds`; cancels a pending run on unmount.
  - `useClipboardCopy(): (text: string) => void` — copies text, swallowing a rejected clipboard write because a failed copy is not an accounting failure.

- [ ] **Step 1: Write the failing test**

Create `tests/renderer/use-debounced-callback.test.tsx`:

```tsx
// @vitest-environment jsdom

import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDebouncedCallback } from '../../src/renderer/lib/use-debounced-callback';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('useDebouncedCallback', () => {
  it('runs once after the dependencies stop changing', () => {
    // Catches a production change that fires a request per keystroke.
    const run = vi.fn();
    const { rerender } = renderHook(
      ({ value }: { readonly value: string }) => useDebouncedCallback(() => run(value), 300, [value]),
      { initialProps: { value: 'Н' } },
    );

    rerender({ value: 'Но' });
    rerender({ value: 'Ноу' });
    vi.advanceTimersByTime(299);
    expect(run).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith('Ноу');
  });

  it('does not run after unmount', () => {
    // Catches a production change that leaves a timer setting state on an unmounted screen.
    const run = vi.fn();
    const { unmount } = renderHook(() => useDebouncedCallback(run, 300, ['ключ']));

    unmount();
    vi.advanceTimersByTime(1000);
    expect(run).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/renderer/use-debounced-callback.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the hooks**

Create `src/renderer/lib/use-debounced-callback.ts`:

```ts
import { useEffect, useRef } from 'react';

export function useDebouncedCallback(
  callback: () => void,
  delayMilliseconds: number,
  dependencies: readonly unknown[],
): void {
  const latestCallback = useRef(callback);
  latestCallback.current = callback;

  useEffect(() => {
    const timer = setTimeout(() => latestCallback.current(), delayMilliseconds);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delayMilliseconds, ...dependencies]);
}
```

The ref keeps the newest closure without restarting the timer, which is what makes the debounce debounce rather than reset on every render.

Create `src/renderer/lib/use-clipboard-copy.ts`:

```ts
import { useCallback } from 'react';

export function useClipboardCopy(): (text: string) => void {
  return useCallback((text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  }, []);
}
```

- [ ] **Step 4: Use them and drop the dependency**

In `useInventorySearch` replace `useDebounce` from `react-use` with `useDebouncedCallback`; the argument order is the same. In `InventoryPage` replace `const [, copyInventoryNumber] = useCopyToClipboard();` with `const copyInventoryNumber = useClipboardCopy();` — the tuple disappears, because nothing read the state half of it.

In `tests/renderer/inventory-page.test.tsx` replace the `vi.mock('react-use', …)` block with a spy on the clipboard:

```tsx
const copyInventoryNumber = vi.fn(async () => undefined);
Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copyInventoryNumber } });
```

The existing expectation `expect(copyInventoryNumber).toHaveBeenCalledWith(longInventoryNumber)` keeps working and now checks the real path to the clipboard instead of a mocked library.

```bash
pnpm remove react-use
grep -rn "react-use" src tests
```

Expected: no hits.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `pnpm vitest run tests/renderer`
Expected: PASS, including the inventory debounce test, which still expects exactly one search call while typing.

- [ ] **Step 6: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add package.json pnpm-lock.yaml src/renderer/lib src/features/inventory tests/renderer
git commit -m "refactor(renderer): replace react-use with local hooks"
```

---

## Task 3: Move inventory search and pagination into the URL

`useInventorySearch` holds the typed query, the debounced query and the page in `useState`, so opening a card and coming back loses all three. The route takes over what must survive navigation.

**Files:**
- Create: `src/features/inventory/model/inventory-search-params.ts`
- Modify: `src/features/inventory/model/useInventorySearch.ts`
- Modify: `src/features/inventory/routes.tsx`
- Test: `tests/unit/inventory-search-params.test.ts`
- Test: `tests/renderer/inventory-page.test.tsx` (one new test)

**Interfaces:**
- Produces:
  - `inventorySearchParamsSchema` and `type InventorySearchParams = { readonly query: string; readonly page: number }` from `inventory-search-params.ts`.
  - `parseInventorySearchParams(search: Record<string, unknown>): InventorySearchParams`.
  - `useInventorySearch(params: InventorySearchParams, setParams: (next: Partial<InventorySearchParams>) => void)`.

- [ ] **Step 1: Write the failing unit test**

Create `tests/unit/inventory-search-params.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { parseInventorySearchParams } from '../../src/features/inventory/model/inventory-search-params';

describe('inventory search params', () => {
  it('defaults an empty URL to the first page and an empty query', () => {
    // Catches a production change that makes a bare /inventory URL throw or render nothing.
    expect(parseInventorySearchParams({})).toEqual({ query: '', page: 1 });
  });

  it('reads a query and a page from the URL', () => {
    // Catches a production change that ignores search parameters and always shows the first page.
    expect(parseInventorySearchParams({ query: 'Ноутбук', page: '3' })).toEqual({ query: 'Ноутбук', page: 3 });
  });

  it('falls back to defaults for values a user could hand-edit into nonsense', () => {
    // Catches a production change that trusts the URL and crashes the screen on a malformed parameter.
    expect(parseInventorySearchParams({ query: 42, page: 'остання' })).toEqual({ query: '', page: 1 });
    expect(parseInventorySearchParams({ page: '0' })).toEqual({ query: '', page: 1 });
    expect(parseInventorySearchParams({ page: '-2' })).toEqual({ query: '', page: 1 });
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/unit/inventory-search-params.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the parser**

Create `src/features/inventory/model/inventory-search-params.ts`:

```ts
import { z } from 'zod';

export const inventorySearchParamsSchema = z.object({
  query: z.string().catch(''),
  page: z.coerce.number().int().positive().catch(1),
});

export type InventorySearchParams = z.infer<typeof inventorySearchParamsSchema>;

export function parseInventorySearchParams(search: Record<string, unknown>): InventorySearchParams {
  return inventorySearchParamsSchema.parse({
    query: search.query ?? '',
    page: search.page ?? 1,
  });
}
```

`catch` is what turns a hand-edited URL into a default instead of an exception. `z.object` rather than `z.strictObject`: unknown parameters in the URL must not break the screen — that rule applies to IPC requests, not to a URL a user can type into.

- [ ] **Step 4: Run it and watch it pass**

Run: `pnpm vitest run tests/unit/inventory-search-params.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing screen test**

Add to the `describe('inventory search page', …)` block in `tests/renderer/inventory-page.test.tsx`:

```tsx
  it('restores the typed query and page when returning from a card', async () => {
    // Catches a production change that keeps list state in the component and empties the filter on back navigation.
    const search: AccountingApi['inventory']['search'] = vi.fn(async ({ offset = 0 }) => ok({
      items: offset === 20 ? [inventoryItems[1]] : [inventoryItems[0]], total: 21, limit: 20, offset,
    }));
    installAccountingApi({ search, getCard: vi.fn(async () => ok(inventoryCard)) });
    const history = createMemoryHistory({ initialEntries: ['/inventory'] });
    render(<App history={history} />);

    await userEvent.type(await screen.findByRole('searchbox', { name: 'Пошук майна' }), 'Ноутбук');
    await waitFor(() => expect(history.location.search).toMatchObject({ query: 'Ноутбук' }));
    await userEvent.click(screen.getByTitle('Наступна сторінка'));
    await waitFor(() => expect(search).toHaveBeenLastCalledWith({ query: 'Ноутбук', limit: 20, offset: 20 }));

    await userEvent.click(await screen.findByText('Принтер'));
    expect(await screen.findByRole('heading', { name: 'Ноутбук' })).toBeTruthy();
    history.back();

    expect(await screen.findByRole('searchbox', { name: 'Пошук майна' })).toHaveValue('Ноутбук');
    await waitFor(() => expect(search).toHaveBeenLastCalledWith({ query: 'Ноутбук', limit: 20, offset: 20 }));
  });
```

- [ ] **Step 6: Run it and watch it fail**

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx -t 'returning from a card'`
Expected: FAIL — the search box comes back empty and the request goes out with `offset: 0`.

- [ ] **Step 7: Move the state into the route**

Rewrite `src/features/inventory/model/useInventorySearch.ts` so the hook owns only what is genuinely ephemeral — the text being typed before the debounce fires:

```ts
import { useEffect, useState } from 'react';
import { useDebouncedCallback } from '../../../renderer/lib/use-debounced-callback';
import { useInventorySearchQuery } from '../api/inventory-api';
import type { InventorySearchParams } from './inventory-search-params';

const inventoryPageSize = 20;
const inventorySearchDelayMilliseconds = 300;

export function useInventorySearch(
  params: InventorySearchParams,
  setParams: (next: Partial<InventorySearchParams>) => void,
) {
  const [enteredQuery, setEnteredQuery] = useState(params.query);

  useEffect(() => {
    setEnteredQuery(params.query);
  }, [params.query]);

  useDebouncedCallback(
    () => {
      if (enteredQuery !== params.query) {
        setParams({ query: enteredQuery, page: 1 });
      }
    },
    inventorySearchDelayMilliseconds,
    [enteredQuery],
  );

  const offset = (params.page - 1) * inventoryPageSize;
  const search = useInventorySearchQuery({ query: params.query, limit: inventoryPageSize, offset });

  return {
    enteredQuery,
    setEnteredQuery,
    page: params.page,
    setPage: (page: number) => setParams({ page }),
    pageSize: inventoryPageSize,
    search,
  };
}
```

The `useEffect` is what makes the back button work: when the route restores an earlier query, the input follows it.

In `src/features/inventory/routes.tsx`, teach the list route about search parameters and let the route component adapt them into props:

```tsx
  const listRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/inventory',
    validateSearch: parseInventorySearchParams,
    component: InventoryListRoute,
  });

  function InventoryListRoute() {
    const navigate = useNavigate();
    const params = listRoute.useSearch();
    return (
      <InventoryPage
        params={params}
        setParams={(next) => navigate({ to: '/inventory', search: (current) => ({ ...current, ...next }) })}
      />
    );
  }
```

`params` and `setParams` are domain values — the current filter and a way to change it — so they travel as props, while navigation stays a hook inside `InventoryPage`. The page passes both straight to `useInventorySearch`; nothing else in the component changes.

- [ ] **Step 8: Run the tests to verify they pass**

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx tests/unit/inventory-search-params.test.ts`
Expected: PASS. The debounce test still expects exactly one search call while typing — if it now fires per keystroke, the debounce moved to the wrong side of the route update.

- [ ] **Step 9: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/features/inventory tests
git commit -m "feat(inventory): keep list filters and page in the route"
```

---

## Task 4: Declarative navigation

`App.tsx` decides which menu item is active with `location.pathname.startsWith('/inventory')` and navigates with an `if (key === 'inventory')`. Every new feature edits the shell, and the shell knows feature paths. Features publish their own navigation item instead.

**Files:**
- Create: `src/renderer/lib/navigation-item.ts`
- Modify: `src/renderer/app/ApplicationShell.tsx`
- Modify: `src/features/inventory/routes.tsx`
- Modify: `src/features/inventory/index.ts`
- Test: `tests/renderer/application-shell.test.tsx`

**Interfaces:**
- Produces:
  - `type NavigationItem = { readonly key: string; readonly label: string; readonly path: string | null }` from `src/renderer/lib/navigation-item.ts`.
  - `inventoryNavigationItem: NavigationItem` from `src/features/inventory/index.ts`.
  - The shell renders items in the order it receives them, with icons supplied by the shell keyed by `key`.

- [ ] **Step 1: Write the failing test**

Create `tests/renderer/application-shell.test.tsx` with the jsdom preamble from `tests/renderer/inventory-page.test.tsx`:

```tsx
describe('application shell navigation', () => {
  it('marks the item matching the current route as selected without naming feature paths in the shell', async () => {
    // Catches a production change that reintroduces a hard-coded path comparison in the shell.
    installAccountingApi({ search: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })) });
    render(<App history={createMemoryHistory({ initialEntries: ['/inventory'] })} />);

    const inventoryItem = await screen.findByRole('menuitem', { name: 'Майно' });
    expect(inventoryItem.className).toContain('ant-menu-item-selected');
    expect(screen.getByRole('menuitem', { name: 'Головна' }).className).not.toContain('ant-menu-item-selected');
  });

  it('navigates to a feature from its menu item', async () => {
    // Catches a production change that renders a menu item with no route behind it.
    installAccountingApi({ search: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })) });
    render(<App history={createMemoryHistory({ initialEntries: ['/'] })} />);

    await userEvent.click(await screen.findByRole('menuitem', { name: 'Майно' }));
    expect(await screen.findByRole('searchbox', { name: 'Пошук майна' })).toBeTruthy();
  });

  it('keeps items without a screen visible and inert', async () => {
    // Catches a production change that hides planned sections or navigates to a route that does not exist yet.
    installAccountingApi({});
    render(<App history={createMemoryHistory({ initialEntries: ['/'] })} />);

    for (const label of ['Головна', 'Майно', 'Операції', 'Документи', 'Довідники', 'Дані']) {
      expect(await screen.findByRole('menuitem', { name: label })).toBeTruthy();
    }
    await userEvent.click(screen.getByRole('menuitem', { name: 'Операції' }));
    expect(screen.getByRole('heading', { name: 'Облік майна' })).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm vitest run tests/renderer/application-shell.test.tsx`
Expected: FAIL — the selected item is computed from a hard-coded prefix, and clicking «Майно» in the second test may already pass while the first fails. Read which assertion failed before implementing.

- [ ] **Step 3: Define the navigation item**

Create `src/renderer/lib/navigation-item.ts`:

```ts
export type NavigationItem = {
  readonly key: string;
  readonly label: string;
  readonly path: string | null;
};
```

`path: null` marks a section whose screen does not exist yet: it stays visible, because the six sections are part of the agreed shell, and inert, because navigating to a missing route is worse than doing nothing.

- [ ] **Step 4: Publish the inventory item**

In `src/features/inventory/routes.tsx` add:

```tsx
export const inventoryNavigationItem: NavigationItem = {
  key: 'inventory',
  label: 'Майно',
  path: '/inventory',
};
```

Export it from `src/features/inventory/index.ts`.

- [ ] **Step 5: Rewrite the shell menu**

In `src/renderer/app/ApplicationShell.tsx`, build the item list from published items plus the sections that have no feature yet, and derive the selection from the current path:

```tsx
const navigationItems: readonly NavigationItem[] = [
  { key: 'home', label: 'Головна', path: '/' },
  inventoryNavigationItem,
  { key: 'operations', label: 'Операції', path: null },
  { key: 'documents', label: 'Документи', path: null },
  { key: 'references', label: 'Довідники', path: null },
  { key: 'data', label: 'Дані', path: null },
];

const navigationIcons: Record<string, ReactNode> = {
  home: <HomeOutlined />, inventory: <InboxOutlined />, operations: <SwapOutlined />,
  documents: <FileTextOutlined />, references: <ApartmentOutlined />, data: <DatabaseOutlined />,
};

function selectedNavigationKey(pathname: string): string {
  const matches = navigationItems
    .filter((item) => item.path !== null && item.path !== '/' && pathname.startsWith(item.path));
  return matches.at(0)?.key ?? 'home';
}
```

The shell reads the current path with `useRouterState({ select: (state) => state.location.pathname })` and navigates with `useNavigate()`, calling it only for items whose `path` is not `null`. The icon map stays in the shell: an icon is presentation the shell owns, not knowledge about a feature.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `pnpm vitest run tests/renderer`
Expected: PASS across all renderer tests.

Run: `grep -rn "startsWith('/" src/renderer/app`
Expected: only the generic helper above, never a literal feature path.

- [ ] **Step 7: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/renderer src/features/inventory tests/renderer
git commit -m "refactor(renderer): let features publish their own navigation"
```

---

## Task 5: Align the documents plan with the new routing

The documents plan was written against `react-router-dom` and keeps six filters in `useState`. It is corrected here, before it is executed, so its Task 6 does not have to be rewritten twice.

**Files:**
- Modify: `docs/superpowers/specs/2026-08-15-documents-screen-design.md`
- Modify: `docs/superpowers/plans/2026-08-15-documents-screen.md`
- Modify: `docs/architecture.md`

- [ ] **Step 1: Record the ownership decision in the documents spec**

In `docs/superpowers/specs/2026-08-15-documents-screen-design.md`, add a subsection `### 5.1. Маршрут володіє фільтрами` before «Екран списку»:

```markdown
### 5.1. Маршрут володіє фільтрами

Пошуковий текст, шість фільтрів і номер сторінки живуть у search params маршруту `/documents` і валідуються Zod-схемою `documentSearchParamsSchema` з тими самими значеннями за замовчуванням, що й порожній фільтр. Повернення з картки документа повертає відфільтрований список, а не порожній.

Фіча оголошує власні маршрути `/documents` і `/documents/$documentId` фабрикою `createDocumentRoutes(parentRoute)` і публікує `documentsNavigationItem`. Оболонка не знає шляхів фічі й не передає навігацію пропом.

У компоненті лишається тільки те, що не має переживати перехід: введений, але ще не застосований текст пошуку до спрацювання дебаунсу.
```

- [ ] **Step 2: Rewrite Task 6 of the documents plan**

In `docs/superpowers/plans/2026-08-15-documents-screen.md`, Task 6:

- Files: add `src/features/documents/model/document-search-params.ts` and `src/features/documents/routes.tsx`; remove `src/renderer/app/RendererRoutes.tsx` from the modified list; `src/renderer/app/ApplicationShell.tsx` is modified only to include `documentsNavigationItem`.
- `useDocumentSearch` takes `(params, setParams)` exactly like `useInventorySearch` after Task 3 of this plan, keeps only `enteredQuery` in `useState`, and debounces with `useDebouncedCallback` from `src/renderer/lib` — `react-use` no longer exists.
- `DocumentsPage` and `DocumentCardPage` navigate with `useNavigate`; no `openDocumentCard` prop appears anywhere. The route component supplies `documentId` and the search params as props.
- Add `document-search-params.ts` with `documentSearchParamsSchema`, defaults `{ query: '', page: 1 }` and every filter optional, each falling back with `.catch(…)`; the parser drops empty values so they never reach `documents.list`.
- Add a screen test mirroring the inventory one: filter the list, open a card, go back, expect the filters and page to be restored.
- Delete Step 6 ("Wire the route and the menu") and replace it with a step that adds the routes factory in the feature and one line to the shell's item list.
- Delete the skipped-test arrangement in Step 1 and Task 7 Step 5 only if the card route now exists from the start; otherwise keep it as written.

- [ ] **Step 3: Record the migration in the architecture document**

In `docs/architecture.md` §4.4, append: routing moved from `react-router-dom` to TanStack Router on 2026-08-15; features declare their routes with `createRoute` and publish a `NavigationItem`; the shell composes the tree and owns icons only.

- [ ] **Step 4: Verify no document still describes the old arrangement**

Run: `grep -rn "react-router-dom\|openInventoryCard\|RendererRoutes" docs/ src/ tests/`
Expected: hits only in `docs/code-audit-2026-08-13.md` and in plans dated before today — historical documents are not rewritten.

- [ ] **Step 5: Commit**

```bash
git add docs/
git commit -m "docs: align the documents plan with route-owned filters"
```

---

## Self-review notes

**Spec coverage.** `architecture.md` §4.4 asks for four things: typed routes and search params (Tasks 1 and 3), filters surviving back navigation (Task 3), hash history (Task 1), TanStack Query interoperability (unchanged — the query key still comes from the same values, now read from the route). Audit §5.1 → Task 1, §5.2 → Task 3, §5.3 → Task 4. The `react-use` prohibition in the `AGENTS.md` stack section → Task 2. Audit §5.4 (`InventoryPage` doing too much) is deliberately out of scope: it is a decomposition change with no routing content.

**Sequencing.** Task 1 swaps the router and removes the navigation prop in one go, because both are the same question — who owns navigation — and splitting them would mean editing `InventoryPage` twice. Task 2 is independent of routing and could run first; it sits here because Task 3 rewrites the hook that uses the debounce.

**Risk.** The riskiest step is Task 1 Step 2: rewriting the render helpers of a 429-line test file. If a helper is changed in a way that alters what it asserts, the swap is no longer verified by anything. Change the wrapping only.

**Naming consistency.** `createInventoryRoutes`, `createAppRouter`, `inventoryNavigationItem`, `NavigationItem`, `inventorySearchParamsSchema`, `parseInventorySearchParams`, `useInventorySearch`, `useDebouncedCallback`, `useClipboardCopy` are spelled the same in every task that mentions them.

**Rules changed alongside.** `AGENTS.md` gained a "Renderer conventions" section on 2026-08-15: ambient capabilities (navigation, query client, theme, locale) come from hooks, domain values come as props, a route component is an adapter, features publish their navigation, and tests mount the real router. This plan is the first application of it; the documents plan is corrected to match in Task 5.

**Superseded on 2026-08-16.** `parseInventorySearchParams` was deleted and the "a route component is an adapter" rule was replaced by `docs/superpowers/plans/2026-08-16-renderer-navigation-pattern.md`. The naming-consistency and rules-changed notes above are historical record of what was true when this plan was executed, not the current rule.
