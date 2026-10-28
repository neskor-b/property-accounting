# Renderer rules — React, Ant Design, TanStack, React Hook Form

Read this before writing or changing anything in `src/features/**` or `src/renderer/**`.

Architectural principles reach the renderer through React mechanisms, not through constructor-style injection. Dependency inversion in a component is a hook or a context — never a prop that forwards what the context already provides.

## 1. Who owns what

| State                                                                                    | Owner                                                             |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Anything that must survive navigation: entity id, filters, search text, page, active tab | TanStack Router search params and path params, validated with Zod |
| Server/IPC state                                                                         | TanStack Query                                                    |
| Unsaved form values, dirty/touched, submit lifecycle                                     | React Hook Form                                                   |
| Ephemeral UI: open dialog, hovered row, wizard step                                      | `useState`                                                        |

Nothing is duplicated across owners. If a value can be computed during render from props, state or a query result, compute it — do not mirror it into state, and do not synchronise it with an effect.

## 2. Dependencies: ambient versus domain

- **Ambient capabilities come from hooks:** navigation (`useNavigate`, `Link`), query client (`useQueryClient`), theme, locale, clipboard.
- **Domain values come as props:** an entity identifier, a filter value, a save handler for this form, a DTO to render.
- Test for a suspicious prop: if it exists only to pass along something the context already provides, delete it and call the hook.
- The line between a hook and a prop for navigation runs along state ownership, not along the kind of call:
  - **Changing this screen's route-backed state** (query, page, active tab) belongs to the page's `model` hook. A part in `ui/` does not own it, so it reports an event upwards: `onPageChange`, `onQueryChange`.
  - **Going to another screen** a part does itself: `navigate({ to: '/inventory/$inventoryId', params })`. That is not this screen's state.
- Therefore `useNavigate` and `Link` are allowed anywhere inside a feature; `useSearch` and `useParams` (including through `getRouteApi`) appear only in `pages/` and `model/`. A prop named `setParams`, `onXOpen` or anything else whose value is `navigate` in disguise is a defect.
- Never pass a whole `QueryClient`, a router instance, or a feature's transport adapter as a prop.

## 3. Routes

- Each feature exports a route factory, `createXRoutes(parentRoute)`, and its `NavigationItem`. The composition root assembles the tree and owns menu presentation only.
- **A route is a declaration, not a component.** `routes.tsx` contains `createRoute` calls and nothing else — no component definitions, no adapters. A route names its path, its `validateSearch` schema and the page that renders it.
- **A page reads its own identity from the route.** A screen in `pages/` calls `getRouteApi('<its path>')` once at module level and takes no props; it may delegate that call to its own `model` hook. Path params and search params are never handed down as props.
- Search params are validated by a Zod schema passed directly to `validateSearch`. Every field is `.catch(x).default(x)`: `.catch` turns a hand-edited URL into a default instead of an exception, `.default` keeps `search` optional for callers, so navigating to a screen never requires knowing that screen's parameters. Use `z.object`, not `z.strictObject` — an unknown parameter in a URL must not break a screen. No `parseXSearchParams` wrapper: the schema is the contract.
- Update search params with a functional updater — `search: (current) => ({ ...current, ...next })` — so parameters owned by nobody in this change survive.
- Route paths are written as literals. `'/inventory/$inventoryId'` is a typed identifier with autocomplete and a "Did you mean" hint from the registered router; a constant would hide both and duplicate the registry. No route-path constants, and no hand-written typed wrappers over the router API — `getRouteApi` is that wrapper.
- Navigate programmatically with `useNavigate`. Use `Link` when the element is semantically a link, so it is keyboard- and screen-reader-correct for free.
- Hash history only. `file://` in a packaged application has no browser history.

## 3a. Feature layout

```
src/features/<feature>/
  routes.tsx      routes + NavigationItem; imports pages/ and its search-param schemas from model/
  pages/          screens a route mounts: one file per route
  model/          route-backed state, schemas, pure screen rules
  api/            the only place touching window.accountingApi; keys stay private
  ui/             parts a page composes; never read route state
  lib/            formatters owned by the feature
  index.ts        createXRoutes + xNavigationItem, plus any narrowly-scoped function another feature actually imports
```

`renderer/lib/components` and `renderer/lib/hooks` are named roles of the `renderer/lib` zone — shared leaf components and shared local hooks — not the grab-bag `components`/`hooks` folders `CLAUDE.md` forbids.

Create only the segments a feature actually needs. Dependencies run `routes → pages → { model, ui, lib }`, `routes → model` (for its search-param schemas), and `model → api`. Nothing imports backwards; `ui` never imports `pages`.

One recorded exception runs `api → model`: `features/data/api/data-api.ts` imports `features/data/model/backup-reminder.ts`. The backup mutations must read the last backup folder to suggest it to the save dialog, and must record a created backup or a replaced database when they succeed — the cache consequence of a mutation lives in the mutation (`CLAUDE.md`, "Pull complexity downward"). The ledger is a leaf: it imports nothing from `api`, so there is no cycle. Scope: this one file pair. Revisit when the feature gains a second state module that `api` would need — then move the ledger to `features/data/lib` or invert the dependency by passing the folder and the recorders in from `model`.

A feature's public API is its route factory and its navigation item, plus any narrowly-scoped function another feature genuinely imports today — an `invalidateX(queryClient, id)` is the recurring example. Nothing wider: pages are mounted by the feature's own routes, so exporting them widens the API for no consumer, and an export with no real cross-feature caller is still "unnecessarily broad public API".

`ui` не читає стан маршруту й не володіє транспортом свого екрана, але **може викликати публічний хук іншої фічі, коли той віддає конфігурацію, спільну для всього застосунку** — довідники, типи документів. Така конфігурація не є доменним значенням цього екрана: вона однакова скрізь, тож приходить хуком (§2, ambient), а не пропсом, який довелося б протягувати крізь сторінку, що ним не користується. Доменні значення цього екрана — ідентифікатор сутності, DTO для показу, обробник збереження — і далі приходять пропсами.

Наслідок для публічного API: фіча, що володіє конфігурацією, експортує з `index.ts` не лише хук, а й **поле чи панель, яка цю конфігурацію редагує**, коли таке поле в застосунку одне — `ReferenceSelect` у фічі `references` для форм, і так само `ReferenceSection` (та сама фіча) для вкладки екрана налаштувань, що редагує один довідниковий каталог. Це вужче, ніж дублювати поле в кожній фічі-споживачі, і не ширше за наявне правило «плюс те, що інша фіча справді імпортує сьогодні». Сторінки, таблиці й решта частин `ui` з `index.ts` не експортуються.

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
- `retry: false`, `networkMode: 'always'` (queries and mutations). No refetch on focus or reconnect. Correctness comes from explicit, targeted invalidation — never a bare `invalidateQueries()`.
- No optimistic updates for accounting mutations: balances, links and admissibility are decided by the transactional use case.
- The feature's `api` adapter is the only place that touches `window.accountingApi`. It converts `Result` into a value or a typed renderer error. Components never inspect a transport response.
- Do not copy a query DTO into component state. Use it to `reset` a form on load or after a successful save.
- A mutation owns every cache consequence of its change, including another feature's cards through that feature's `invalidateX`; a screen never holds `useQueryClient`.
- A screen backed by one query renders its loading, failed and not-found states through **`QueryState`** (`renderer/lib/components/QueryState`) inside its `Page`; the content is a function of the loaded data.
- Failure toasts come from `renderer/lib/notifications`: **`useQueryFailureNotice`** for a query whose failure has no place on screen (one toast per `key`, a repeated failure replaces it), **`useFailureToast`** for a handler's `catch`.

## 5. Forms

- React Hook Form is the only form engine. Ant Design `Form` supplies layout; its `rules`, `Form.List` and validation are never used — that would create a second owner.
- Validate with Zod through `@hookform/resolvers/zod`. Type the form as `useForm<Input, Context, Output>` so the resolver's output type is what `handleSubmit` receives.
- Prefer uncontrolled fields. Use `Controller` only for Ant Design inputs, which are controlled by design.
- Where required fields come from configuration (document types), build the schema from that configuration in a pure `model` module. Validate the renderer path with TypeScript and ESLint, then verify the configured required fields manually.
- A failed save keeps the entered values. Never `reset` on error.
- Empty optional text becomes `null` before it crosses IPC, never `''`.
- Parts of a form read state through `FormProvider` and `useFormContext`; `control`, `errors` and `setValue` are never props.
- A labelled field is **`FormField`** (`renderer/lib/components/FormField`), bound to the surrounding `FormProvider` by `name` and showing that field's error; `formFieldFor<Input>()` at module level makes `name` autocomplete. A field writes its own `Form.Item` only when it needs what `FormField` does not offer, and says so in its doc comment.
- A failed save goes through **`useSaveFailure`** (`renderer/lib/notifications`): a refusal whose code the form maps to a field lands on that field, everything else becomes a toast.
- An edit form that follows a saved record wraps its save in **`useFollowSavedRecord`** (`renderer/lib/use-follow-saved-record.ts`): a newer record resets a clean form or the form that just saved it, and a background refetch never discards unsaved edits.

## 6. Components

- A component either composes a screen or renders one understandable part of it. It does not simultaneously fetch, decide business rules, hold complex form state and draw a large screen.
- Decompose when a block has its own name, behaviour, state or test scenario; when boolean props create incompatible display modes; when props are threaded through components that do not use them. Decompose by responsibility, not line count.
- Table column definitions, row keyboard handling, and a filters panel are each their own unit once a screen has more than one of them.
- No wrapper that only renames an Ant Design component without adding semantics or repeated composition.
- User-facing Ukrainian text lives next to the feature that owns it. Never a global strings file.
- Ant Design is presentation. Business rules never live in JSX, event handlers or column renderers.
- A function that returns JSX is a component. Table cells with behaviour are components that own their mutation; column definitions are a function of handlers, not of mutations.
- A modal opened for a record keeps that record in **`useModalTarget`** (`renderer/lib/use-modal-target.ts`) and takes `key={session}`, so every opening mounts empty.
- Every `Modal` gets its frame from the application's `ConfigProvider` (`renderer/app/modal-config.ts`): centred, as tall as its content up to the window less 32 px above and below, a scrolling body with the title and footer in view, each set off from it by a divider line, a backdrop click that does not close it. A window sets none of this itself, only its `width` for its content; a window holding a long sectioned form also puts the section titles above the fields (`FormSection` `titlePlacement="top"`).
- A card's one irreversible action sits in **`DangerZone`** (`renderer/lib/components/DangerZone`) at the end of the card.
- A screen reached by drilling into a list — a card, a creation form — passes `backTo` to `Page`, naming **that list's own route** (specification §8). A list or landing screen never passes it: there is nothing to return to. The destination is fixed and declared, never `history.back()`: one control, one predictable outcome. The same arrow on the inventory card used to land on the inventory list, an operation card or the home screen depending on how the user arrived, and nothing on screen said which. Returning to exactly where you were — with the list's filters, page and search intact — is a different intent and has its own control, the history arrows in the window chrome (§6e). The one screen that also passes `backSearch` is the document type card, whose parent route needs a named tab; that is naming a place, not restoring a state.

## 6a. Styling

Four places can carry a visual decision, and each value belongs to exactly one of them. Pick the first that fits, top down:

1. **A theme token** — `src/renderer/app/theme.ts`, through `ConfigProvider`. Colour, radius, font, table density: anything that describes the application rather than one screen. A colour written anywhere else is a second owner of a value that already has one.
2. **An Ant Design component prop** — `style`, `styles`, `size`, `variant`. A one-off difference in one place, expressed through the component's own API.
3. **A colocated CSS Module** — `<Component>.module.css` next to the component that uses it. Layout Ant Design does not supply: a grid, a container's maximum width, spacing between your own markup.
4. **The global stylesheet** — `src/renderer/styles/app.css`. Reset, window minimums, `:focus-visible`, and nothing else. No rule in it is named after a feature.

Three defects to flag in review:

- **A selector on `.ant-*`.** Those class names are Ant Design's internal DOM, not its public API, and they change in minor releases without notice. This codebase used to have exactly this defect in `app.css` (selectors on internal Ant Design DOM), which was cleaned up during list-screen refactoring. A selector like `.page-controls > .ant-space-item:first-child` is a rule that will break silently. Use the component's own `style` / `styles` props, or wrap the child in your own element and style that.
- **A hard-coded value that a token already owns.** `#f4f6f8` in CSS while `colorBgBase` holds the same colour means the two will drift. If the global sheet genuinely needs a token, read it as a CSS variable rather than copying the literal.
- **A feature's style in the global sheet.** Class names there are global, so any feature can restyle another feature's DOM by accident — the same boundary that `§3a` draws for imports. CSS Modules hash their class names, which makes that collision impossible rather than merely forbidden.

**CSS Modules, not a preprocessor.** Vite handles `.module.css` with no dependency. SCSS would compile fine — Vite turns it into plain CSS before Electron ever sees it — but here it would buy syntax for a cost: nesting is native CSS now, and SCSS variables would become a third owner of colours after the theme tokens and the stylesheet. The project's library-first rule stops at exactly this line: a library does not replace a plain standard API.

## 6b. List screens: search, filters, applied state

The window is 1024 px at its narrowest and the table is the point of the screen. Five or six filter controls in a row wrap onto two or three lines and take that height permanently, including on every screen where nobody is filtering.

This pattern is implemented by shared leaf components in `renderer/lib/components`:

- **`FilterDrawer`** (`src/renderer/lib/components/FilterDrawer/FilterDrawer.tsx`) — owns only ephemeral `open` state and knows nothing about routes, reference data, or any entity. Props: `title`, `children`, `onOpen`, `onApply`, `onCancel`.
- **`FilterChips`** (`src/renderer/lib/components/FilterChips/FilterChips.tsx`) — renders applied filters as tags with close icons, plus a "Скинути все" button. Props: `chips` (array with `key`, `label`, `onRemove` per filter), `onClearAll`.
- **`RouteSearchField`** (`src/renderer/lib/components/RouteSearchField/`) — a list screen's search box. It owns the text being typed through **`useRouteSearchText`** (`src/renderer/lib/use-route-search-text.ts`), commits it after a pause through `onCommit`, and follows the route when history changes it, so a keystroke re-renders the field alone. Props: `label`, `routeText`, `onCommit`.
- **`SearchSelect`** (`src/renderer/lib/components/SearchSelect/`) — a select over a set that does not fit in memory: debounced server search, further pages behind «Завантажити ще», the label of the selected value. Data comes from `useSearchSelectSource`: the feature supplies the key and the page reader, and either reads the selected value under its own key or provides it from an existing batch query together with that query's error. Active keys stay private to the feature's `api`; the component knows neither entity nor transport. It also supports:
  - **groups:** `toOption` may turn a record into a group of options; the group's `label` heads them and is not selectable;
  - **feature-drawn content:** an option's `content` replaces its text in the open list, its `selectedContent` replaces it in the closed field (with `selectedLabel` as the text-only fallback before `label`), and a group's `content` replaces its heading; `label` stays the accessible and searchable name;
  - **`nextOffset`:** a page may set its own next offset, for a source that drops records locally; `null` says there are no more pages;
  - **`retainedOption`:** the selected record kept only so the closed field can name it, never listed as a result;
  - closing the list resets the search and **invalidates, never removes**, the feature's queries, so every field observing the same key keeps its data.

Each feature owns its own consumers that assemble these components with domain logic and route state:

- **Inventory and documents lists:** `RouteSearchField`, written to the route by the page's `model` hook.
- **Documents feature:** `DocumentFilterDrawer` and `DocumentFilterChips` (`src/features/documents/ui/`) — own draft shape, normalization logic in `document-list-filters.ts`.
- **Inventory feature:** `InventoryFilterDrawer` and `InventoryFilterChips` (`src/features/inventory/ui/`) — own draft shape, normalization logic in `inventory-list-filters.ts`.

- **The search field stays on screen.** It identifies one record and is wanted constantly (specification §8).
- **Filter controls live in a `Drawer`,** opened by a "Фільтри" button. A drawer, not a modal: it leaves the table visible, and filtering is iterative — apply, look, adjust.
- **A filter select over user-editable data is searchable; one over a fixed set of options is not.** A catalog, a document or operation type, a status — anything the user can add to — grows past the point where scrolling is reasonable, so the field carries `showSearch={{ optionFilterProp: 'label' }}` and narrows its own already-loaded options. That filtering is local because the lists behind these fields are loaded in full and the chips resolve id → name from those same lists; it is not `SearchSelect`, which exists for the sets that do not fit in memory. «Стан», «Завершеність» and their kind hold two or three literal options defined in code and stay without search.
- **Applied filters render as chips above the table** — `Книга: №7 ×`, `Склад: Основний ×` — plus "Скинути все". The row exists only while something is applied. Chips replace a count badge: a badge says how many filters are on, a chip says which one, and "why is this list empty" stops being a question that requires opening the drawer.

The route is the single owner of applied filters:

- **Never an effect synchronising a filter draft with the route.** Each feature's consumer holds a draft in `useState` — ephemeral UI state under §1 — and "Застосувати" writes it to the route in one navigation. "Скасувати" discards the draft. An effect that re-seeds the draft from the route on every route change would be a second owner of the same value: one change would update both, and you would be duplicating the source of truth.
- Chips read from the route, never from the draft. They are derived during render from search params and the reference lists that give an id its name — not mirrored into state.
- Changing any filter returns to the first page.
- An empty result while filters are applied says so and offers to clear them (§8.7 of the specification), rather than showing the same "нічого не знайдено" as a genuinely empty table.

## 6c. Explaining a screen: hints and guidance

Two shared components in `renderer/lib/components` carry every explanation the interface offers, and the boundary between them is the kind of thing being explained: **a short explanation of a single concept, anchored to one field or heading and carrying no link, is an `InfoHint`; an explanation that needs an action or a link, or that describes the state of a whole screen or section, is a `GuidanceAlert`.**

- **`InfoHint`** (`src/renderer/lib/components/InfoHint/`) — an information icon next to a field label or a section heading, showing its explanation on hover or focus. Props: `text`.
- **`GuidanceAlert`** (`src/renderer/lib/components/GuidanceAlert/`) — an information row that explains the state of a screen or a section and may carry a link. Props: `title`, `action`.

**An `InfoHint` is allowed only where at least one of these holds:**

1. **The consequence is irreversible or invisible at the moment of choosing.** A movement primitive is fixed when the operation type is created; deactivation has no undo; "causes movement" changes what posting is allowed to do.
2. **The term is not everyday and the surrounding text does not explain it** — "маршрут статусів", "завершальний статус", "аркуш", "книга обліку" against "журнал реєстрації".
3. **The field governs another screen's behaviour.** Whether an operation type requires a basis document decides what the operation wizard will offer.

**Never** next to a field whose label already says everything (Назва, Дата, Кількість); never repeating the text of an error message; never instead of a proper label.

**Quantities are part of the rule.** At most one `InfoHint` per section, and at most one `GuidanceAlert` per screen, always at the top of it, carrying an action whenever the state it explains has a way out. A hint that appears everywhere stops meaning "this part is not obvious", which is the only thing it is for.

**A dead end in one field is not a screen state.** When a single field has nothing to offer — an empty allowlist, no active types — the explanation is inline `Typography.Text` with a `Link`, under that field, where the user is already looking. `GuidanceAlert` is for explaining a screen's state as a whole — most often one that cannot be used as it stands, sometimes a standing constraint the whole screen operates under — and it stands above everything else on it.

## 6d. Page layout: one shell, one place for screen-level actions

Every route component renders `renderer/lib`'s `Page` as its outermost element and puts nothing above it. `Page` owns the `<section>`, the `aria-labelledby` wiring, the level-3 heading with zero margin, the optional subtitle line, the back link, the actions row and the single gap between header and body. A screen that draws its own header is a screen whose top edge will drift from every other one.

**The boundary between `actions` and the body is the subject of the screen, not the visual position:**

- **`Page.actions`** carries actions on **what the screen is about** — creating the entity a list lists (`Додати майно`, `Створити операцію`, `Створити документ`), and changing the record a card shows (`Архівувати`, `Провести операцію`, `Редагувати`).
- **The body** carries the controls of the parts inside it — the search field, `Фільтри`, applied-filter chips, a form's own submit buttons, a section's own actions.

The test: would this action still make sense if the block below it were replaced by something else? `Додати майно` would; `Фільтри` would not, because it operates the table it stands next to. Screen-level actions therefore share one row with the title on every screen, and a list's toolbar keeps its own row above its table — the same two rows, in the same order, everywhere.

**At most one `type="primary"` button per header, at most three actions in total.** A header with four actions is a screen that has not decided what it is for; the fourth goes into the body next to what it acts on.

**`Page` never learns about routes, queries, DTOs or business rules.** `title`, `subtitle` and `actions` arrive as ready React nodes built by the screen that owns them; the only thing `Page` knows about routing is the type of its own back link's destination. Loading, error and empty states render _inside_ `Page`, so the heading and the way back never disappear while a query is in flight.

`HomePage` is the sole deliberate loading/error exception: its existing dashboard skeleton owns the whole top edge, and the page has no useful data-backed header to retain until that query succeeds. Every other route keeps transport states inside `Page`.

## 6e. The window chrome belongs to the composition root

The 44 px strip above the working area is not decoration and not a screen's to use. `renderer/app/WindowChrome` owns it, and only the composition root renders it. It carries exactly three things: the two history arrows (back and forward through the routes the user actually visited), a non-clickable line saying where they are — the menu section, plus the current route's own `screenLabel` when the route is not that section's root — and, right after that line, the backup reminder badge while a backup is due (specification §8.6, decision 155).

- **The badge belongs to the `data` feature; only `WindowChrome` renders it.** `BackupReminderBadge` comes through `features/data/index.ts` and decides for itself whether to render; the shell neither reads the reminder state nor passes it props. It pulses three times when it appears and then stays still — never a continuous blink — and does not animate under `prefers-reduced-motion: reduce`.
- **History lives here, the parent list lives in the page header (§6).** The two answer different questions — "take me back to where I was" and "take me up to the list" — and giving each its own control is what makes either predictable.
- **The position line is not a breadcrumb trail and gains no links.** The nesting is two levels deep and its only clickable target would be the section, which the header arrow already reaches; a second control for one action is the defect this codebase removed once already.
- **A route declares its own label** in `staticData` (`screenLabel`, and `sectionKey` where the path does not reveal the section). No feature imports `WindowChrome`, and no lookup table in the shell maps paths to names.
- **Both window control regions stay clear.** The strip is a drag region; only the arrows and the badge opt out with `-webkit-app-region: no-drag`. The group stays left-aligned, because the platform puts its own window buttons over the sidebar (macOS) or in the right edge (Windows, Linux).

## 6f. Long forms: sections, field widths, one action bar

A form with more than a handful of fields is not a column of full-width inputs. Two shared leaf components in `renderer/lib/components` carry its layout:

- **`FormSection`** (`src/renderer/lib/components/FormSection/`) — one named group of fields: title and a one-sentence description on the left, fields on the right; below 760 px of _container_ width the title moves above the fields, so the same form works on a page and in a modal. Props: `title`, `description`, `children`. Sections are separated by a line; no card per section.
- **`FormActions`** (`src/renderer/lib/components/FormActions/`) — the form's finishing buttons in a bar that sticks to the bottom of the window while the form is longer than the screen. Props: `status` (left: "Є незбережені зміни", a link next to the result), `children` (buttons, primary last).

Rules:

- **Group by meaning, not by order of the table columns.** Each section answers one question ("Ідентифікація", "Облік і вартість", "Реєстрація"); its description says why the fields belong together, never repeats their labels.
- **Field width follows the expected value,** through Ant Design `Row`/`Col` inside a section: a name or a reference select takes the full or two-thirds row, a unit, a sheet, a date or a quantity a third. Units and currency are an input `suffix` (`грн`, the item's unit), not part of the label.
- **Required fields carry the Ant Design required mark** (`Form.Item required`), driven by the same configuration as the schema — a document type's requisite flags, an operation type's basis requirement. The schema stays the rule; the mark is feedback. Never "(обов’язковий)" in the label text.
- **The surface belongs to the page.** A page wraps its form in one `Card`; a form reused in a modal or a card tab brings no surface of its own.
- **An edit form shows whether it has unsaved changes** in `FormActions.status` and offers "Скасувати зміни", which resets to the loaded record.
- **A choice of two or three options with consequences** is a visible radio group with a line of explanation per option, not a select and not an `InfoHint`.
- **A modal form submits on Enter** (`Form onFinish`) and focuses its first field.

## 7. React 19 in this project

- `ref` is a normal prop. `forwardRef` is not used.
- Deliberately **not** used, so nobody adds them by reflex: `useActionState`, `useFormStatus`, `useOptimistic` and `use()` for data. They serve server actions and Suspense-based fetching; here IPC plus TanStack Query fills that role, and optimistic accounting updates are forbidden.
- Follow the Rules of React strictly, whether or not the compiler is enabled: render is pure, props and state are never mutated, hooks are called unconditionally at the top level, refs are not read or written during render.
- Render cost is designed, not patched. A component subscribes to the narrowest state it reads: `useWatch` with an exact path, not a whole array — and when it needs something from every row (the item ids for one batched request), `useWatch` with `compute` returning only that plain value, which re-renders only when the value changes; state lives in the lowest component that needs it. A value that changes on every keystroke never sits above a list of rows. Only after that, and only with a recorded profile (Electron DevTools → Performance, React tracks), may `memo`, `useMemo` or `useCallback` be added, with a comment naming the interaction it fixes. The one exception is a referentially stable value that another hook depends on; a comment says why it is needed.
- A list that grows with the data and has no pagination uses `renderer/lib/long-list`: `longTableProps` for an Ant Design `Table`, `LongList` for anything else. No per-screen thresholds or heights. A row of a `LongList` is unmounted when it scrolls out, so its state lives in the form or the route, never in the row.
- `eslint-plugin-react-hooks` (recommended preset) is the machine check for this section. A lint error here is a real defect, not a style opinion.

## 8. Effects

An effect is for synchronising with something outside React. It is not for deriving values, transforming data for rendering, or reacting to a user event — that logic belongs in the event handler.

Legitimate effects in this codebase: subscribing to something external, and following an authoritative value that arrives later (a route change updating an input that mirrors it). Everything else is a smell.

An effect never runs on every render. When it must call something rebuilt during render — a parent's inline handler, form defaults built from a DTO, a debounced callback — it reads that value through `useEffectEvent`, and its dependencies name only what should re-run it. Never drop such a value from the dependencies by hand or disable `react-hooks/exhaustive-deps` for it.

Reacting to a mutation's result — a toast, `setError`, a callback to the parent — happens in the handler after `await`, never in an effect on `mutation.data` or `mutation.error`. A child never reports derived data upward through an effect and a callback: the parent derives it from the same query, and TanStack Query shares the cache entry.

## 9. Renderer validation

- Do not create renderer, DOM, snapshot or E2E tests.
- Keep business rules out of renderer. Put testable rules in domain/application and cover them with backend tests.
- Validate renderer changes with `pnpm typecheck`, `pnpm lint` and manual UI verification.

## 10. Accessibility and copy

- Every interactive control has an accessible name in Ukrainian; treat that name as a UI contract and verify it during manual accessibility review.
- Icon-only buttons carry `aria-label`; decorative icons carry `aria-hidden="true"`.
- A clickable table row is reachable by keyboard and does not swallow Enter or Space aimed at a nested control.
- Cross-entity navigation (specification §8) is a `Link` when the target is another screen, so it is keyboard- and screen-reader-correct and shows its destination. Never a `div` with `onClick`, and never a `Link` nested inside a row that already opens the same entity — that is two controls for one action, and it makes the row's own keyboard handling ambiguous.
- Numbers are formatted with `Intl.NumberFormat('uk-UA')` from integer minor units. Never `toFixed` on a float, never a decimal library.
