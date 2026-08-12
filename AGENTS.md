# Repository Instructions

## Source of truth

- Read `docs/superpowers/specs/2026-08-12-local-property-accounting-design.md`, especially sections 3.1–3.5, before changing application code or structure.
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

## Required manual review

Before marking any implementation step complete, review the changed code for SOLID compliance, dependency direction, Electron privilege boundaries, feature public APIs, React responsibility boundaries, state ownership, side-effect ownership, naming, dead code, and unjustified abstractions. Architectural linters and boundary tests are intentionally out of scope for the MVP; this manual review is mandatory.

## Code Review Rules

- Flag any violation of sections 3.1–3.5 of the architecture specification.
- Flag raw Electron/Node/SQLite access from renderer code, generic preload bridges, unvalidated IPC input, or missing IPC sender validation.
- Flag cross-feature deep imports, dependency cycles, business logic in UI/infrastructure code, god components/services, duplicated derived state, and vague shared folders.
- Permit an exception only when the implementation plan or review records the concrete reason, scope, and condition for revisiting it.
