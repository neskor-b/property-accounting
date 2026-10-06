---
name: renderer-ui
description: Rules for writing or reviewing renderer code in this repository - React 19, Ant Design, TanStack Router and Query, and React Hook Form. Use when creating or changing anything under src/features or src/renderer, when adding a screen, form, filter, route or query hook, and when reviewing renderer code.
---

# Renderer UI rules

**Read `docs/rules/renderer.md` before writing code.** It is the full ruleset; this file is the short version so obvious mistakes stop early.

The twelve that get violated most:

1. Ambient capabilities come from hooks — navigation, query client, theme, locale. Domain values come as props. A prop that only forwards what a hook provides is ceremony; delete it.
2. Anything that must survive navigation lives in route search params validated by Zod with `.catch(...)` per field: filters, search text, page, active tab.
3. A route component is an adapter: it reads params and hands plain values to a screen component.
4. Each feature owns a hierarchical query key factory in `api`, keeps it private, and exposes hooks plus one narrow `invalidateX(queryClient, id)`.
5. `retry: false`, no refetch on focus, targeted invalidation only, no optimistic accounting updates.
6. Only the feature's `api` adapter touches `window.accountingApi`, and it converts `Result` into a value or a typed renderer error.
7. React Hook Form owns form state; Ant Design `Form` is layout only. A failed save keeps entered values. Empty optional text becomes `null`, never `''`.
8. Do not derive state with an effect or copy a DTO into state. Compute during render.
9. `useActionState`, `useFormStatus`, `useOptimistic` and `use()` are deliberately unused here. Do not reach for `useMemo`/`useCallback` without a measured reason.
10. React to a save in the handler after `await`, not in an effect on mutation state; never push derived data up through an effect and a callback.
11. Form parts use `useFormContext`; `control`, `errors`, `setValue` are never props.
12. One state is one union, not parallel booleans; at most seven props, none that only passes a value through.

## Testing policy

- Do not create renderer, DOM, snapshot or E2E tests.
- Keep business rules out of renderer. Put testable rules in domain/application and cover them with backend tests.
- Validate renderer changes with `pnpm typecheck`, `pnpm lint` and manual UI verification.

Gate before any commit: `pnpm typecheck && pnpm lint && pnpm test`.
