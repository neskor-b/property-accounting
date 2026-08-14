# Repository Instructions

## Source of truth

| Question | Document |
|---|---|
| What the system does | `docs/superpowers/specs/2026-08-13-property-accounting-business-spec.md` |
| How to write code here | This file |
| Why these choices | `docs/architecture.md` |
| What order to build in | `docs/superpowers/plans/*` |

Read the business specification before changing application behaviour. Treat it and the active implementation plan as mandatory. If they conflict, stop and resolve the conflict explicitly before implementing.

## Stack — who owns what

| Concern | Tool | Rule |
|---|---|---|
| Desktop shell | Electron | Privileged work never happens in renderer |
| Language | TypeScript | |
| UI | React 19 | |
| Components | Ant Design 6 + `@ant-design/icons` | Presentation only. Never owns form state |
| Async/IPC state | TanStack Query | Single `QueryClient` created in renderer composition root |
| Routing, filters, pagination | TanStack Router | Hash history. `BrowserRouter`-style browser history breaks under `file://` |
| Form state | React Hook Form | Sole form engine |
| Validation | Zod | Via `@hookform/resolvers/zod`; also validates route search params |
| Persistence | SQLite (`better-sqlite3`) | Raw SQL. No ORM — Drizzle was removed because no repository used it |
| Tests | Vitest | |

Licences: MIT and Unlicense only. Any other licence needs explicit written approval recorded in the spec or plan.

Do not add: `react-use` or a general hooks grab-bag (write the three needed hooks locally), a decimal arithmetic library (see Numbers), a second UI kit, a custom form engine, schema validator, query cache, router, or table primitives.

Do not reach for a package to replace a trivial standard API. Use `Intl.NumberFormat`, `URL`, `AbortController`, `crypto` where they fully cover the need.

## Numbers — non-negotiable

**All quantities and money are integers in minor units.** Quantity is stored as integer × 1000 (three decimal places). Price and value are stored in kopiykas.

Floating-point arithmetic is forbidden in `domain`, `application`, and `infrastructure`. Conversion happens only at the UI boundary — parsing input and formatting output — and that boundary is covered by tests.

## Core vs configurable layer

The business specification splits the system in two. Code must preserve that split.

**Core — lives in code, never configurable:** the balance formula `(inventory number, location, responsible person) → quantity`; the three movement primitives (INCOMING, TRANSFER, OUTGOING); no-negative-balance; operation atomicity; inventory number uniqueness; the operations journal as source of truth.

**Configurable — lives in data, edited by the user through the UI:** operation types (name + one primitive), document types, signatories, copies, statuses and their routes, required document fields, reference books.

Rules:

- A user-created operation type picks one of the three primitives. It never defines new movement behaviour. Adding a fourth primitive is a specification change, not a feature.
- A type's primitive is immutable once any operation has been posted with it. Historical balances would stop reconciling otherwise.
- Configuration is rows in tables. Never generate DDL at runtime, never create tables or columns from user input.
- Configuration is referenced, never copied. Renaming a document type or a status shows everywhere, including on documents created earlier. There is no configuration snapshot in the first iteration.
- The schema is a single baseline DDL in `src/infrastructure/database/create-schema.ts`. There is no migration chain until the first release: the database is recreated and re-imported from Excel instead.
- The `is_signed` flag on a document warns. It never blocks posting an operation or changing a status.

## Architecture

### Tiers of rigor

Not all code deserves the same ceremony. Rigor follows the cost of a bug. Tiers are assigned by explicit module list, never by judgement.

| Tier | Modules | Required |
|---|---|---|
| **1 — Accounting core** | `domain/*`, `application/use-cases/operations/*`, write paths in `application/use-cases/inventory/*` | Pure functions, zero I/O, persistence behind ports, exhaustive tests. Every rule in specification §4 has a named test |
| **2 — Documents and configuration** | `application/use-cases/documents/*`, `application/use-cases/configuration/*` | Use case + repository, owned transaction, typed `Result`. Tests cover rules, not CRUD plumbing |
| **3 — Simple reference data** | `application/use-cases/references/*` — locations, responsible people, positions, journals, units | Validate and persist. No domain entities, no port interface; call a concrete repository module directly. One test per validation rule |

Promotion rule: the moment a Tier 3 module acquires a rule beyond "name is non-empty, name is unique, deactivate instead of delete", move it to Tier 2 and record why. Never leave a business rule in Tier 3.

Do not apply Tier 1 ceremony to Tier 3 work. A port interface with exactly one implementation and no business rule behind it is noise.

### Journal and projection

The system is a journal with a derived read model. This is the single most important structural fact about it.

- Posted `operations` are the write model and the source of truth.
- `balances` is a **derived projection**, never authoritative.
- Never `INSERT` or `UPDATE` balances outside the projection function.
- The projection is a pure fold over the journal: the same journal always produces the same balances.
- Every journal change recomputes the affected projection inside the same transaction as the change.
- A full rebuild from the journal must be possible at any time and must produce results identical to incremental updates. This equivalence is a test, not an assumption.

### Transactions

- **The use case owns the transaction.** It opens and commits it.
- Repositories never open a transaction. They accept an existing transaction handle.
- A use case never calls another use case that opens its own transaction. Extract the shared part into a function that runs inside the caller's transaction.
- One business operation is one transaction. Partial state never becomes observable — not to another read, not to the renderer.

### Reads and writes

- **Writes** go through domain rules and an owned transaction.
- **Reads for screens** take a separate path: a query module returning DTOs shaped for the screen, straight from an optimised query. No domain entity reconstruction, no N+1.
- A read module never writes. A write use case never serves a screen query.
- Read DTOs live in `shared/contracts.ts` and are serialisable.

### Migrations

The backup is the whole database and travels between machines and application versions, so schema versioning is a correctness concern, not bookkeeping.

- Every schema change is a forward migration. Never edit a migration that has been applied.
- The database stores its schema version; the backup carries it.
- Restore refuses a backup whose schema version is newer than the application.
- A migration that can lose data says so and requires an explicit confirmation step.

### Dependency direction

Dependencies point inward: `domain` → `application` ports/use cases → `infrastructure` adapters and Electron composition.

- `domain` — pure entities, value objects, business rules. Imports no other zone. Knows nothing of React, Electron, Node.js, SQLite, Drizzle, or the filesystem.
- `application` — use cases and narrow ports. Imports `domain`, never concrete adapters.
- `infrastructure` — implements `application` ports. May use `domain`.
- `features` — business capabilities in the renderer. Uses React, TanStack Query/Router, serialisable contracts, and other features' public APIs. Never imports Electron, Node.js, SQLite, or `infrastructure`.
- `preload` — narrow typed `contextBridge`. No business rules. Never exposes raw `ipcRenderer`, the filesystem, or a generic `send`.
- `main` — composition root. Wires adapters, use cases, and IPC. Keep entry-point lifecycle logic short.
- `shared` — cross-process contracts and genuinely shared primitives only. Requires stable semantics and at least two real consumers in different zones.

Every IPC channel has its own contract, input validation, and sender check. Renderer-side validation is never sufficient — main revalidates. Everything crossing the bridge is a serialisable DTO: no classes, prototypes, functions, or infrastructure objects.

Business invariants live in `domain` or `application` — never in JSX, event handlers, Zod UI schemas, IPC handlers, or persistence adapters. The UI may repeat a check for fast feedback; the authoritative rule is revalidated independently.

## Features and folders

- Organise the renderer by business capability. Create only the segments a feature currently needs: `ui`, `model`, `api`, `lib`, plus `index.ts`.
- Import another feature only through its `index.ts`. No deep imports, no cycles.
- No global `components`, `hooks`, `helpers`, `utils`, `common`, `misc`, `constants.ts`, or `strings.ts`. A shared module is named for its purpose: `format-money.ts`, `channels.ts`, `operation-limits.ts`.
- Before creating a file or folder, state its owner, single responsibility, architectural zone, allowed dependencies, and minimal public API.
- A folder needs a distinct responsibility, an architectural boundary, or at least two related files. Single-file folders only as a predefined extension point with a named next consumer.
- Keep files that change together together. Do not promote local code to shared for hypothetical reuse.
- Moving or renaming updates all imports and docs in the same change, and removes the old path. No empty folders, dead code, duplicate implementations, or compatibility wrappers without a documented removal task.
- Colocate tests, fixtures, and local styles with their module. Cross-module checks live in `tests/integration` or `tests/e2e`.
- User-facing Ukrainian text lives beside the feature that owns it. Never one global strings file.

## State ownership

Four owners. They do not overlap, and nothing is duplicated across them.

- **TanStack Router** owns what must survive navigation: entity id, filters, search text, page, active tab. Search params are validated with Zod.
- **TanStack Query** owns async state read through the preload API. Each feature owns its query key factory, query options, and mutation hooks. Keys describe business resources, not transport, and include every parameter that changes the result.
- **React Hook Form** owns unsaved form values, touched/dirty state, field arrays, and submit lifecycle. Never Ant Design `Form` or `Form.List`, never Ant Design validation rules — that would create a second owner.
- **`useState`** owns simple ephemeral UI state: open dialog, wizard step. A pure reducer only for complex UI transitions that do not belong to React Hook Form.

Additional rules:

- Do not sync derived state. If a value can be computed from props or state during render, compute it.
- Do not copy query DTOs into component state. Use a DTO only to `reset` a form on load or after a successful change.
- A feature exposes a narrow invalidation function taking a `QueryClient` and a domain identifier. It never exports raw key arrays, a mutable `QueryClient`, or its transport adapter. Never import another feature's keys or internal hooks.
- Invalidation after a mutation is explicit and targeted, and completes before leaving the pending state. Global `invalidateQueries()` after a normal CRUD operation is forbidden.
- No optimistic updates for accounting mutations: balances, links, and admissibility are decided by the transactional use case.
- `retry: false`. No focus/reconnect refetch. Correctness comes from explicit invalidation.
- Feature API adapters hide the transport and convert typed results into a value or a stable domain-named renderer error. Components never parse transport responses.
- Side effects live at boundaries: feature `api`, application use cases, or a targeted hook. Render functions and reducers stay pure.

## Zod schemas — two modes

- **Static schemas** for core forms whose shape is fixed: inventory card, operation lines, reference books. Types derive via `z.infer`.
- **Dynamic schemas** for forms whose shape comes from configuration: the document form, where required fields and the signature checklist depend on the document type.

Do not mix modes within one form. Build dynamically only where configuration genuinely drives structure.

## React decomposition

A component either composes a screen or renders one understandable part of it. It does not simultaneously fetch data, implement business rules, manage complex form state, and draw a large screen.

Decompose when a component has several independent reasons to change, when a block has its own name, behaviour, state, or test scenario, when boolean flags create incompatible display modes, or when props are threaded through components that do not use them.

Decompose by responsibility, not by line count. Line count is a review signal, not a rule. Do not create wrappers that merely rename an Ant Design component without adding semantics, policy, or repeated composition.

## Clean Code

Standard Clean Code applies — small focused functions, one abstraction level, intention-revealing names, no duplicated knowledge. The project-specific points that actually get violated:

- Names carry business intent and use one consistent Ukrainian-domain terminology. Avoid `data`, `info`, `item`, `manager`, `helper`, `process` where a domain name exists.
- Prefer zero to two arguments. Values forming one concept go in a typed parameter object or domain value. A boolean never switches between unrelated behaviours — use separate named operations or a discriminated union.
- Commands change state, queries return data. If a use case must do both, its name, return type, and tests say so.
- Expected failures return a typed `Result` or a domain/application error with a stable code. Never `null`/`undefined` as an undocumented error signal. Never swallow an exception. Never leak Electron, SQLite, Drizzle, or filesystem details across an architectural boundary.
- Literal ownership follows semantics: business data the user can edit belongs in reference tables; stable protocol identifiers (IPC channels, route ids, error codes, storage keys) belong in a typed, purpose-named registry; thresholds, limits, timeouts, and units belong in named constants next to the policy that owns them. Obvious one-use values and feature-owned copy stay local.
- Comments explain intent, constraints, or non-obvious trade-offs. They do not narrate code, preserve commented-out code, or compensate for unclear names.

## Before marking a step complete

Architectural linters and boundary tests are out of scope for the MVP, so this review is manual and mandatory.

1. Do `domain` and `application` remain free of React, Electron, SQLite, and Drizzle?
2. Did renderer gain any privileged access outside the typed preload API? Is every new IPC channel validated and sender-checked?
3. Do all cross-module imports go through public APIs without cycles?
4. Is any float used for quantity or money? Is every conversion at the UI boundary tested?
5. Was `balances` written outside the projection? Would a full rebuild still produce the same numbers?
6. Who opened the transaction? Is it the use case, and is it exactly one per business operation?
7. Is a screen query reconstructing domain entities, or a write path serving a read?
8. Is Tier 1 ceremony applied to Tier 3 work, or a business rule sitting in Tier 3?
9. Does any user-editable configuration leak into code, or any core rule leak into configuration?
10. Would changing configuration alter an already created document?
11. Do state, side effects, presentation, and business policy have the right owners? Any duplicated derived state?
12. Any god component, god service, universal helper, or vague shared folder?
13. Are the new files, folders, and abstractions justified by the current task — not by a hypothetical one?
14. Any duplicated, dead, or temporary code left behind?

Fix violations within the area you changed. Refactor adjacent code only when it directly blocks a correct implementation.

## Code review

Flag: violations of the rules above; any behaviour contradicting the business specification; raw Electron/Node/SQLite access from renderer; generic preload bridges; unvalidated IPC input or missing sender checks; cross-feature deep imports; dependency cycles; business logic in UI or infrastructure; god components and services; duplicated derived state; float arithmetic on quantity or money; writes to `balances` outside the projection; a transaction opened by a repository or nested across use cases; screen queries rebuilding domain entities; business rules left in Tier 3; configuration changes that mutate existing documents; a fourth movement primitive appearing anywhere; misleading names; mixed abstraction levels; boolean control arguments; hidden side effects; swallowed or untyped failures; knowledge-bearing literals with the wrong owner; global constants dumping grounds; unnecessarily broad public APIs.

An exception is permitted only when the implementation plan or review records its concrete reason, scope, and revisit condition. Silent deviation is not allowed.
