# Repository Instructions

## Source of truth

- Read `docs/superpowers/specs/2026-08-12-local-property-accounting-design.md`, especially sections 3.1–3.6, before changing application code or structure.
- Treat that specification and the active implementation plan as mandatory. If they conflict, stop and resolve the conflict explicitly before implementation.

## Architecture rules

- Use the approved modular feature-first architecture with inward dependencies: `domain` → `application` ports/use cases → `infrastructure` adapters and Electron composition.
- Keep `domain` independent of React, Electron, Node.js, SQLite, Drizzle, filesystem, and UI concerns.
- Keep the renderer sandboxed. Renderer features may use only serializable shared contracts and the narrow typed preload API; never expose raw Electron or generic IPC methods.
- Organize renderer code by business feature. Create only the `ui`, `model`, `api`, or `lib` segments a feature currently needs.
- Import another feature only through its public `index.ts`. Do not deep-import another feature's internals or introduce circular dependencies.
- Do not create global `components`, `hooks`, `helpers`, `utils`, `common`, or `misc` dumping grounds. Shared code must have a specific name, stable meaning, and at least two real cross-zone consumers.
- Keep one primary responsibility per file, module, component, hook, use case, and adapter. Do not introduce god components, god services, broad ports, or speculative abstractions.
- Keep business invariants in `domain` or `application`, not JSX, event handlers, Ant Design validators, IPC handlers, or persistence adapters.
- Keep render functions and reducers pure. Place side effects in feature API adapters, targeted hooks, application use cases, or infrastructure adapters.
- Decompose React by responsibility and state ownership, not by arbitrary line counts. Do not create wrappers that merely rename one Ant Design component without adding semantics or policy.

## File and folder changes

- Before creating a file or folder, state its owner, single responsibility, architectural zone, allowed dependencies, and minimal public API.
- Keep files that change together together. Do not promote local code to shared code for hypothetical reuse.
- When moving or renaming code, update imports and documentation in the same change and remove the obsolete path.
- Do not leave empty folders, dead code, duplicate implementations, or temporary compatibility wrappers without a documented removal task.

## Clean Code rules

- Use names that reveal business intent and are easy to search. Avoid vague names such as `data`, `info`, `item`, `manager`, `helper`, `process`, or unexplained abbreviations when a more precise domain name exists.
- Keep functions small and focused on one operation at one level of abstraction. Extract a function when a block has a distinct policy or name, not merely to reduce line count.
- Prefer zero to two arguments. When several values form one concept, pass a typed parameter object or domain value. Do not use boolean arguments to switch unrelated modes; use separate named operations or an explicit discriminated type.
- Avoid hidden mutation, temporal coupling, and surprising side effects. A command changes state; a query returns data. If an operation must do both, make that contract explicit in its name and return type.
- Do not duplicate business knowledge, validation policy, mapping rules, or protocol identifiers. Do not abstract coincidentally similar syntax unless there is one shared concept and a current consumer.
- Handle expected failures with explicit typed results or domain/application errors. Do not silently swallow exceptions, use `null`/`undefined` as an undocumented error signal, or expose infrastructure exception details across boundaries.
- Comments explain intent, constraints, or non-obvious trade-offs that the code cannot express. Do not narrate obvious code, keep commented-out code, or use comments to compensate for unclear names and structure.
- Replace unexplained literals only when they encode knowledge. Business-configurable values belong in persisted reference data or configuration; stable protocol identifiers such as IPC channels, route definitions, error codes, and storage keys belong in typed, semantically named registries or local constants; policy thresholds, limits, timeouts, and units belong in named constants near their owner.
- Keep obvious one-use literals and feature-owned copy local when extracting them would add indirection without meaning. Do not create a global `constants.ts`, strings catalog, or other dumping ground.
- Keep public APIs minimal, delete unused code, and leave every changed area cleaner without performing unrelated refactors.

## Required manual review

Before marking any implementation step complete, review the changed code for SOLID and Clean Code compliance, dependency direction, Electron privilege boundaries, feature public APIs, React responsibility boundaries, state ownership, side-effect ownership, naming, dead code, and unjustified abstractions. Architectural linters and boundary tests are intentionally out of scope for the MVP; this manual review is mandatory.

## Code Review Rules

- Flag any violation of sections 3.1–3.6 of the architecture specification.
- Flag raw Electron/Node/SQLite access from renderer code, generic preload bridges, unvalidated IPC input, or missing IPC sender validation.
- Flag cross-feature deep imports, dependency cycles, business logic in UI/infrastructure code, god components/services, duplicated derived state, and vague shared folders.
- Flag misleading or vague names, mixed abstraction levels, excessive or boolean control arguments, hidden side effects, duplicated knowledge, swallowed or untyped failures, obsolete/narrative comments, unexplained knowledge-bearing literals, global constants dumping grounds, and unnecessarily broad public APIs.
- Permit an exception only when the implementation plan or review records the concrete reason, scope, and condition for revisiting it.
