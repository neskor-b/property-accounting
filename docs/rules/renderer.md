# Renderer rules — React, Ant Design, TanStack, React Hook Form

Read this before writing or changing anything in `src/features/**` or `src/renderer/**`.

Architectural principles reach the renderer through React mechanisms, not through constructor-style injection. Dependency inversion in a component is a hook or a context — never a prop that forwards what the context already provides.

## 1. Who owns what

| State | Owner |
|---|---|
| Anything that must survive navigation: entity id, filters, search text, page, active tab | TanStack Router search params and path params, validated with Zod |
| Server/IPC state | TanStack Query |
| Unsaved form values, dirty/touched, submit lifecycle | React Hook Form |
| Ephemeral UI: open dialog, hovered row, wizard step | `useState` |

Nothing is duplicated across owners. If a value can be computed during render from props, state or a query result, compute it — do not mirror it into state, and do not synchronise it with an effect.

## 2. Dependencies: ambient versus domain

- **Ambient capabilities come from hooks:** navigation (`useNavigate`, `Link`), query client (`useQueryClient`), theme, locale, clipboard.
- **Domain values come as props:** an entity identifier, a filter value, a save handler for this form, a DTO to render.
- Test for a suspicious prop: if it exists only to pass along something the context already provides, delete it and call the hook.
- Never pass a whole `QueryClient`, a router instance, or a feature's transport adapter as a prop.

## 3. Routes

- Each feature exports a route factory, `createXRoutes(parentRoute)`, and its `NavigationItem`. The composition root assembles the tree and owns menu presentation only.
- **A route component is an adapter.** It reads path and search params and hands them to a screen component as plain values. Screen components do not read the router for their own identity.
- Search params are validated by a Zod schema with `.catch(...)` per field: a hand-edited URL falls back to defaults instead of throwing. Use `z.object`, not `z.strictObject` — an unknown parameter in a URL must not break a screen.
- Navigate programmatically with `useNavigate`. Use `Link` when the element is semantically a link, so it is keyboard- and screen-reader-correct for free.
- Hash history only. `file://` in a packaged application has no browser history.

## 4. Data through TanStack Query

- Every feature owns a **query key factory** in its `api` segment, hierarchical so that invalidation can target a level:

```ts
const inventoryKeys = {
  all: ['inventory'] as const,
  lists: () => [...inventoryKeys.all, 'list'] as const,
  list: (parameters: InventorySearchParameters) => [...inventoryKeys.lists(), parameters] as const,
  details: () => [...inventoryKeys.all, 'detail'] as const,
  detail: (inventoryId: string) => [...inventoryKeys.details(), inventoryId] as const,
};
```

- Keys stay **private to the feature**. The public API is the hooks plus one narrow `invalidateX(queryClient, id)` function. Never export raw key arrays; never import another feature's keys or invalidate a key you do not own.
- Declare queries with `queryOptions()` so options and key travel together and stay typed.
- `retry: false`. No refetch on focus or reconnect. Correctness comes from explicit, targeted invalidation — never a bare `invalidateQueries()`.
- No optimistic updates for accounting mutations: balances, links and admissibility are decided by the transactional use case.
- The feature's `api` adapter is the only place that touches `window.accountingApi`. It converts `Result` into a value or a typed renderer error. Components never inspect a transport response.
- Do not copy a query DTO into component state. Use it to `reset` a form on load or after a successful save.

## 5. Forms

- React Hook Form is the only form engine. Ant Design `Form` supplies layout; its `rules`, `Form.List` and validation are never used — that would create a second owner.
- Validate with Zod through `@hookform/resolvers/zod`. Type the form as `useForm<Input, Context, Output>` so the resolver's output type is what `handleSubmit` receives.
- Prefer uncontrolled fields. Use `Controller` only for Ant Design inputs, which are controlled by design.
- Where required fields come from configuration (document types), build the schema from that configuration in a pure `model` module and test it without rendering.
- A failed save keeps the entered values. Never `reset` on error.
- Empty optional text becomes `null` before it crosses IPC, never `''`.

## 6. Components

- A component either composes a screen or renders one understandable part of it. It does not simultaneously fetch, decide business rules, hold complex form state and draw a large screen.
- Decompose when a block has its own name, behaviour, state or test scenario; when boolean props create incompatible display modes; when props are threaded through components that do not use them. Decompose by responsibility, not line count.
- Table column definitions, row keyboard handling, and a filters panel are each their own unit once a screen has more than one of them.
- No wrapper that only renames an Ant Design component without adding semantics or repeated composition.
- User-facing Ukrainian text lives next to the feature that owns it. Never a global strings file.
- Ant Design is presentation. Business rules never live in JSX, event handlers or column renderers.

## 7. React 19 in this project

- `ref` is a normal prop. `forwardRef` is not used.
- Deliberately **not** used, so nobody adds them by reflex: `useActionState`, `useFormStatus`, `useOptimistic` and `use()` for data. They serve server actions and Suspense-based fetching; here IPC plus TanStack Query fills that role, and optimistic accounting updates are forbidden.
- Follow the Rules of React strictly, whether or not the compiler is enabled: render is pure, props and state are never mutated, hooks are called unconditionally at the top level, refs are not read or written during render.
- Do not hand-write `useMemo`, `useCallback` or `React.memo` as a habit. Add memoisation only for a measured problem or to keep a referentially stable value that another hook depends on, and say why in a comment.
- `eslint-plugin-react-hooks` (recommended preset) is the machine check for this section. A lint error here is a real defect, not a style opinion.

## 8. Effects

An effect is for synchronising with something outside React. It is not for deriving values, transforming data for rendering, or reacting to a user event — that logic belongs in the event handler.

Legitimate effects in this codebase: subscribing to something external, and following an authoritative value that arrives later (a route change updating an input that mirrors it). Everything else is a smell.

## 9. Testing the renderer

- Vitest with jsdom and Testing Library. Query by role and accessible name; `getByLabelText` for form fields. No snapshot tests, no querying by class name.
- Mock exactly one boundary: `window.accountingApi`. Never mock the router, the query client, React Hook Form, or a feature's own hooks.
- Mount the real router with `createMemoryHistory({ initialEntries: [...] })`. Replacing navigation with a fake prop tests the fake.
- One behaviour per test, each with a `// Catches a production change that …` comment naming the regression it prevents.
- Assert on what the user sees and on what crossed the IPC boundary — the exact request object — not on internal state.
- Cover, for every screen: loading, empty, typed failure, and the successful path; plus a value that keeps its exactness across the boundary (a long inventory number, milli-units, kopiykas).

## 10. Accessibility and copy

- Every interactive control has an accessible name in Ukrainian; that name is also what tests query, so it is a contract.
- Icon-only buttons carry `aria-label`; decorative icons carry `aria-hidden="true"`.
- A clickable table row is reachable by keyboard and does not swallow Enter or Space aimed at a nested control.
- Numbers are formatted with `Intl.NumberFormat('uk-UA')` from integer minor units. Never `toFixed` on a float, never a decimal library.
