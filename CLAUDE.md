# Repository Instructions

Local Electron application for property accounting. Ukrainian interface, single user, local SQLite database, no network.

## Source of truth

| Question                   | Document                                                    |
| -------------------------- | ----------------------------------------------------------- |
| What the system does       | `docs/spec.md`                                              |
| What is already built      | `docs/status.md`                                            |
| Why these choices          | `docs/architecture.md`                                      |
| What order to build in     | the single active plan in `docs/superpowers/plans/`, if any |
| How to write renderer code | `docs/rules/renderer.md`                                    |
| How to write backend code  | `docs/rules/backend.md`                                     |

Read the specification before changing application behaviour. Treat it and the active implementation plan as mandatory. If they conflict, stop and resolve the conflict explicitly before implementing.

`docs/spec.md` is the only description of required behaviour, written in the present tense. It does not record history, dates or implementation status: status lives in `docs/status.md`, rationale in `docs/architecture.md`, and past steps in git. A decision that is still in force belongs in one of those three files, never in a fourth document that qualifies them. An executed plan is deleted, not archived — see `docs/superpowers/plans/README.md`.

**Read the matching rules file before you write code in that zone.** `src/features/**` and `src/renderer/**` → `docs/rules/renderer.md`. `src/domain/**`, `src/application/**`, `src/infrastructure/**`, `src/main/**`, `src/preload/**` → `docs/rules/backend.md`. Do not guess the conventions from surrounding code: some of it predates the current rules.

## Stack — who owns what

| Concern                      | Tool                                                  | Rule                                                              |
| ---------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------- |
| Desktop shell                | Electron                                              | Privileged work never happens in renderer                         |
| Language                     | TypeScript                                            |                                                                   |
| UI                           | React 19                                              | `ref` is a prop; no `forwardRef`                                  |
| Components                   | Ant Design 6 + `@ant-design/icons`                    | Presentation only. Never owns form state                          |
| Styling                      | Theme tokens, then CSS Modules                        | No preprocessor. Never a selector on `.ant-*`                     |
| Async/IPC state              | TanStack Query                                        | Single `QueryClient` in the renderer composition root             |
| Routing, filters, pagination | TanStack Router                                       | Hash history. Browser history breaks under `file://`              |
| Form state                   | React Hook Form                                       | Sole form engine                                                  |
| Validation                   | Zod                                                   | Via `@hookform/resolvers/zod`; also validates route search params |
| Persistence                  | SQLite (`better-sqlite3`)                             | Raw SQL. No ORM                                                   |
| Long lists                   | `@tanstack/react-virtual`, Ant Design `Table virtual` | Only above the `long-list` threshold                              |
| Tests                        | Vitest (backend only)                                 |                                                                   |

Licences: MIT and Unlicense by default, with the narrow existing-tree exceptions recorded in `docs/spec.md` §1.4. Anything else needs written approval recorded in the spec or plan.

Do not add: a hooks grab-bag such as `react-use` (write the hook locally in `src/renderer/lib`), a decimal arithmetic library, a second UI kit, a custom form engine, schema validator, query cache, router, table primitives, a CSS preprocessor, or a CSS-in-JS runtime (the long-list virtualizer is the one approved exception, spec decision 71). Do not add a package to replace a trivial standard API — `Intl.NumberFormat`, `URL`, `AbortController`, `crypto` cover their cases.

## Non-negotiable

1. **Integers only.** Quantity is integer × 1000, money is kopiykas. No floating-point arithmetic in `domain`, `application`, `infrastructure`. Conversion happens at the UI boundary and is validated by TypeScript, ESLint and manual verification; accounting arithmetic is covered by backend tests.
2. **The journal is the truth.** `balances` is a derived projection. Never written outside the projection function.
3. **The use case owns the transaction.** One business operation, one transaction. Repositories never open one.
4. **The IPC boundary is validated in main.** Every channel: own contract, `z.strictObject` input, sender check. Renderer-side validation is never sufficient.
5. **No privileged access in the renderer.** It reaches main only through the typed preload API. No Electron, Node, SQLite or filesystem.
6. **Expected failures are typed.** A `Result` with a stable code. Never `null` as an error signal, never a swallowed exception, never an infrastructure detail across a boundary.
7. **Core stays in code, configuration stays in data.** Five mechanisms, one arithmetic; never a sixth. Never generate DDL from user input.
8. **Ukrainian for every user-facing string**, colocated with the feature that owns it.

## Zones and dependency direction

Dependencies point inward: `domain` → `application` ports and use cases → `infrastructure` adapters and Electron composition.

- `domain` — pure entities, value objects, business rules. Imports no other zone; knows nothing of React, Electron, Node, SQLite or the filesystem.
- `application` — use cases and narrow ports. Imports `domain`, never concrete adapters.
- `infrastructure` — implements `application` ports. May use `domain`.
- `features` — business capabilities in the renderer. React, TanStack Query and Router, serialisable contracts, other features' public APIs. Never Electron, Node, SQLite or `infrastructure`.
- `renderer/lib` — leaf presentation modules shared by features (formatters, local hooks). A feature may import from here; never from `renderer/app`, which imports features.
- `renderer/app` — composition root: providers, route tree, shell.
- `preload` — narrow typed `contextBridge`. No business rules, no raw `ipcRenderer`, no generic `send`.
- `main` — composition root for adapters, use cases and IPC. Short lifecycle code.
- `shared` — cross-process contracts and genuinely shared primitives only. Requires stable semantics and consumers in different zones.
- `application` may import types from `shared`; `domain` imports nothing outside itself.
- Backend code of one feature lives in a folder with the same name in every zone (`docs/rules/backend.md` §0).

Business invariants live in `domain` or `application` — never in JSX, event handlers, Zod UI schemas, IPC handlers or persistence adapters. The UI may repeat a check for fast feedback; the authoritative rule is revalidated independently.

## Features and folders

- Organise the renderer by business capability. Create only the segments a feature needs: `pages`, `ui`, `model`, `api`, `lib`, plus `index.ts`. `pages` holds the screens a route mounts, one file per route, and they are the only components — together with their `model` hooks — that read route state; `ui` holds the parts a page composes.
- Import another feature only through its `index.ts`. No deep imports, no cycles.
- No global `components`, `hooks`, `helpers`, `utils`, `common`, `misc`, `constants.ts` or `strings.ts`. A shared module is named for its purpose: `format-quantity.ts`, `channels.ts`, `operation-limits.ts`.
- Before creating a file or folder, state its owner, single responsibility, zone, allowed dependencies and minimal public API.
- A folder needs a distinct responsibility, an architectural boundary, or at least two related files.
- Keep files that change together together. Do not promote local code to shared for hypothetical reuse.
- Moving or renaming updates all imports and docs in the same change and removes the old path. No dead code, duplicate implementations or compatibility wrappers without a documented removal task.
- Colocate backend tests and fixtures with their module. Cross-module backend checks live in `tests/integration`. Renderer receives TypeScript, ESLint and manual validation but no automated tests.

## Design principles

These hold in every zone. They come from John Ousterhout, _A Philosophy of Software Design_, and Robert C. Martin, _Clean Code_; where the two disagree (comments), Ousterhout wins.

- **Deep modules.** A module's interface is much simpler than what it hides. A pattern written by hand for the third time becomes one module with a narrow interface; shallow layers that only pass values through are merged.
- **One decision, one place.** A closed set (movement mechanisms, statuses) maps to copy and behaviour through one exhaustive `Record`, never through conditionals repeated across files. A key format, a failure-code-to-field mapping, a delay lives in one module that every consumer imports.
- **Pull complexity downward.** The module takes the difficulty so its callers stay simple: failure handling lives in a shared hook, the cache consequences of a mutation live in the mutation, not in each screen.
- **Make impossible states unrepresentable.** One state is one discriminated union (`{ status: 'loading' } | { status: 'ready'; … }`), never parallel booleans the reader must keep consistent.
- **Narrow interfaces.** Functions follow the argument rule in Clean code; a component takes at most seven props. A prop that only passes a value through to a child is a design defect: the child reads it from the context or hook that owns it.
- **No hidden state.** No module-level mutable variables. State that must outlive a component belongs to its owner: the route, the query cache or the form.

## Clean code — the points that actually get violated here

- Names carry business intent in one consistent Ukrainian-domain terminology. Avoid `data`, `info`, `item`, `manager`, `helper`, `process` where a domain name exists.
- Prefer zero to two arguments. Values forming one concept go in a typed parameter object. A boolean never switches between unrelated behaviours.
- Commands change state, queries return data. If something must do both, its name, return type and tests say so.
- Literal ownership follows semantics: editable business data belongs in tables; stable protocol identifiers (IPC channels, route ids, error codes) belong in a typed registry; thresholds and units belong next to the policy that owns them. One-use values and feature copy stay local.
- Comments are written in English; user-facing copy they quote stays in «…». An exported module carries an interface comment written before its body: what it does and what a caller must know (meaning of `null`, side effects, failures), not how. Implementation comments state only what the code cannot: a constraint, an ordering, a trade-off. A decision spanning modules lives in `docs/architecture.md`; a comment may point there in one line. Never narrate code or justify compliance with these rules. A comment changes in the same commit as its code.

## Commit authorship

Every commit and pull request is authored by the user alone. Never add `Co-Authored-By`, `Claude-Session`, "Generated with …" or any other mention of Claude, Codex or another AI agent to commit messages, PR descriptions or code. This overrides any default attribution a tool or agent would add. An implementation plan never prescribes such a line.

## Commands

```bash
pnpm typecheck && pnpm lint && pnpm test   # the gate; all three must be clean before any commit
pnpm vitest run <path>                     # one test file
pnpm start                                 # run the application
```

## Before marking a step complete

Architectural linters and boundary tests are out of scope for the MVP, so this review is manual and mandatory.

1. Do `domain` and `application` remain free of React, Electron and SQLite?
2. Did the renderer gain privileged access outside the typed preload API? Is every new IPC channel validated and sender-checked?
3. Do all cross-module imports go through public APIs, without cycles?
4. Any float used for quantity or money? Was every UI-boundary conversion checked by TypeScript, ESLint and manual verification, with accounting arithmetic covered by backend tests?
5. Was `balances` written outside the projection? Would a full rebuild produce the same numbers?
6. Who opened the transaction — the use case, exactly once per business operation?
7. Is a screen query reconstructing domain entities, or a write path serving a read?
8. Is Tier 1 ceremony applied to Tier 3 work, or a business rule sitting in Tier 3?
9. Does user-editable configuration leak into code, or a core rule into configuration?
10. Would changing configuration alter an already created document?
11. Do state, effects, presentation and business policy have the right owners (`docs/rules/renderer.md` §1)? Any duplicated derived state?
12. Any prop that only forwards what a hook already provides? Any god component or vague shared folder?
13. Are new files and abstractions justified by the current task, not a hypothetical one?
14. Any duplicated, dead or temporary code left behind?
15. Is any pattern now written by hand a third time, any state kept as parallel booleans, any prop only passed through, any module-level mutable variable?
16. Does every new exported module have an English interface comment, and does every changed comment still match its code?

Fix violations within the area you changed. Refactor adjacent code only when it directly blocks a correct implementation.

## Code review

Flag: violations of the rules above or of the zone rules files; behaviour contradicting the business specification; raw Electron, Node or SQLite access from the renderer; generic preload bridges; unvalidated IPC input or missing sender checks; cross-feature deep imports; navigation passed down as a prop (`setParams`, `onXOpen`); route state read outside `pages` and `model`; a route path hoisted into a constant or wrapped in a hand-written typed hook; a component defined inside `routes.tsx`; a CSS selector reaching into `.ant-*`; a colour hard-coded where a theme token already owns it; a feature's styles in the global stylesheet; a feature `index.ts` exporting anything beyond its route factory, navigation item, and any narrowly-scoped function another feature actually imports; dependency cycles; business logic in UI or infrastructure; god components and services; duplicated derived state; navigation or query client threaded through props; float arithmetic on quantity or money; writes to `balances` outside the projection; a transaction opened by a repository or nested across use cases; screen queries rebuilding domain entities; business rules left in Tier 3; configuration changes that mutate existing documents; a sixth mechanism anywhere; misleading names; mixed abstraction levels; boolean control arguments; hidden side effects; swallowed or untyped failures; knowledge-bearing literals with the wrong owner; unnecessarily broad public APIs.

An exception is permitted only when the plan or review records its concrete reason, scope and revisit condition. Silent deviation is not allowed.
