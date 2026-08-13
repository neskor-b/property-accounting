# Task 7 implementation report

## Scope and durable boundary decisions

- `AccountingApi` contains the complete `inventory`, `operations`, `documents`, `references`, and `data` namespaces. Every method returns a serializable `Result<T>` whose failure is the stable public `{ code, message }` shape.
- Shared code contains only serializable DTO/contracts, strict Zod request schemas, and the single IPC channel registry. It is consumed across preload/main/renderer typing/tests and has no Electron, Node, SQLite, or infrastructure dependency.
- Unknown request keys are rejected consistently through `z.strictObject`. Quantities and price-minor values must be safe integers at the transport boundary; operation quantities must be positive.
- The preload exposes one frozen capability object. Raw `ipcRenderer`, generic `send`, and generic renderer-accessible `invoke` are not exposed.
- Each main-process handler validates the exact active window and its main frame before parsing input or calling a use case. Only channel constants from `src/shared/ipc/channels.ts` are registered.
- Known application command failures and typed catalog query failures are reduced to stable public code/message fields. Unexpected exceptions are converted to `INTERNAL_ERROR`; request payloads and infrastructure exception details do not cross IPC.
- Diagnostics never serialize request payloads or exception messages. Records contain timestamp, severity, stable error code, module/channel, and message-free stack frames. Rotation occurs before an append would reach 5 MiB and retains three files total: current plus two rotations.

## Pre-creation ownership and boundaries

Ownership was recorded in `progress.md` before creating Task 7 files:

| Path | Owner and single responsibility | Zone and allowed dependencies | Minimal public API |
| --- | --- | --- | --- |
| `src/main/register-ipc.ts` | Main IPC boundary: sender/input validation, use-case invocation, result/error translation, allowlisted registration | Main; Electron event types, shared transport, application use-case types, injected diagnostics | `registerHandlers`, dependency types used by composition/tests |
| `src/infrastructure/logging.ts` | Redacted local diagnostic records and rotation/retention | Infrastructure; Node filesystem/path and shared stable identifiers | `createDiagnosticsLogger`, `DiagnosticsLogger`, `DiagnosticsError` |
| `tests/integration/ipc-handlers.test.ts` | Executable Task 7 boundary verification | Integration test; public production APIs and real SQLite for composition | None |
| `.superpowers/sdd/2026-08-12-property-accounting-mvp/task-7-report.md` | Task evidence and manual gates | Process documentation | None |

Existing `shared`, `preload`, and composition-root files retained their existing owners and received only their brief-scoped responsibilities. No new folder was needed.

## Strict TDD evidence

### RED/GREEN 1 — strict request schemas

- RED: `pnpm vitest run tests/integration/ipc-handlers.test.ts` exited 1 because `src/shared/schemas.ts` did not exist.
- Mutation targets: accepting quantity `-1`; silently accepting an unknown privilege-like key.
- GREEN: 2/2 focused tests passed. Strict schemas reject unknown keys; safe positive integer transport policies reject negative operation quantities.

### RED/GREEN 2 — preload/channel allowlist

- RED: the focused suite exited 1 because `src/preload/accounting-api.ts` did not exist. Typecheck also showed the old empty preload object could not satisfy the complete API.
- Mutation targets: adding raw `ipcRenderer`/generic invoke, omitting a capability, leaving nested namespaces mutable, or routing a capability through the wrong channel/payload.
- GREEN: 4/4 tests and typecheck passed with the deep-frozen namespace object and centralized typed channel registry.

### RED/GREEN 3 — secured main handlers

- RED: the focused suite exited 1 because `src/main/register-ipc.ts` did not exist.
- Mutation targets: registering a non-registry channel, calling a service before sender/schema validation, leaking detail fields such as operation IDs, or allowing an unexpected exception to reject across IPC.
- GREEN: 9/9 tests and typecheck passed. Registration equals the registry exactly; sender/input failures precede service calls; errors are projected; unexpected exceptions are contained and diagnosed.

### RED/GREEN 4 — redacted diagnostics

- RED: the focused suite exited 1 because `src/infrastructure/logging.ts` did not exist.
- Mutation targets: logging inventory/document/person content, numeric quantity/price content, notes, or retaining more than current plus two rotations.
- GREEN: 11/11 tests and typecheck passed using real temporary files and a 5 MiB fixture.

### RED/GREEN 5 — real composition root

- RED: after removing the test-name shadow, the focused composition test failed because exported `createIpcServices` did not exist.
- Mutation target: failing to wire the existing SQLite repositories into inventory/reference/data application capabilities.
- GREEN: 12/12 tests and typecheck passed against a migrated in-memory SQLite database.

### RED/GREEN 6 — typed query exceptions

- RED: a `CatalogQueryError('CATALOG_VALUE_OVERFLOW', ...)` returned `INTERNAL_ERROR` instead of its stable public code/message.
- Mutation target: treating an expected typed query failure as an unexpected infrastructure exception or exposing its stack.
- GREEN: 13/13 focused tests, typecheck, and lint passed after explicit typed-query translation.

### RED/GREEN 7 — rotate before crossing 5 MiB

- RED: a log one byte below 5 MiB accepted another record and exceeded the threshold; the prior `.1` remained only 12 bytes.
- Mutation target: checking only the current file size instead of current plus pending UTF-8 record bytes.
- GREEN: 13/13 focused tests, typecheck, and lint passed after pre-append byte-aware rotation.

## Final verification

Fresh completion evidence:

```text
pnpm lint && pnpm typecheck && pnpm test && pnpm vitest run tests/integration/ipc-handlers.test.ts && pnpm package && git diff --check
```

- lint: exit 0, no warnings;
- typecheck: exit 0;
- full non-E2E suite: exit 0, 5 files and 133/133 tests passed;
- focused Task 7 suite: exit 0, 13/13 passed;
- package: sandboxed run built all Vite targets but GitHub DNS was blocked; the approved network-enabled rerun completed the arm64 Electron package with exit 0;
- `git diff --check`: exit 0.

## Mandatory manual SOLID, architecture, and Clean Code review

- **SRP:** transport contracts, schemas, channel IDs, preload construction, handler policy, diagnostics, and dependency composition each have one owner. `register-ipc.ts` is a boundary registry, not a business service; it delegates all policy to existing use cases.
- **OCP/ISP:** renderer capabilities are grouped by the five requested namespaces. Adding a capability requires one contract/schema/channel/handler route without exposing unrelated Electron powers. Application services remain narrow existing use cases.
- **LSP/typed outcomes:** every preload method returns the declared public `Result`. Known application errors preserve their stable code/message semantics; detail-bearing fields and exception objects never cross the bridge.
- **DIP/direction:** domain/application were not modified and contain no Electron/Node/SQLite dependency. Infrastructure implements existing application ports. Main alone creates concrete repositories/use cases and registers Electron handlers.
- **Electron privilege boundary:** preload has one internal `ipcRenderer.invoke` adapter and exposes only `accountingApi`; no renderer import/access to Electron, Node, SQLite, filesystem, or generic IPC exists. Each handler authenticates both active `webContents` and its main frame before schema parsing.
- **Input authority:** every payload object is strict Zod-validated before service invocation. Negative/non-safe quantities and price-minor values fail at IPC; business invariants remain authoritative in domain/application.
- **Serializable boundary:** DTOs contain primitives, arrays, records, and nulls only. No class, prototype, function, SQLite row, Electron object, Zod error, or infrastructure exception is returned.
- **Diagnostics:** call sites pass only stable code, channel/module, and exception; logger discards exception messages and stores stack frames only. Tests use distinctive inventory number/name/person/document/quantity/price/note values and prove none appear.
- **Lifecycle:** macOS window recreation goes through `startApplication`, so sender identity follows the current window. Disposal removes every registered allowlist handler and closes the database.
- **Clean Code:** protocol identifiers have one typed registry; policy sizes/counts are named by their owner; reference dispatch helpers use parameter objects; no boolean mode argument, global helper/constants dump, compatibility wrapper, empty folder, `TODO`, commented implementation, `Record<string, unknown>`, or dead API remains in the changed area.
- **Tests:** assertions exercise schemas, real capability objects, registered handlers, real filesystem rotation/redaction, and real migrated SQLite composition. Mocks are limited to injected Electron/service seams and are asserted only to prove forbidden service calls did not occur before validation.

## Concerns

The Task 7 API intentionally covers only existing application capabilities. Backup/restore/export/import operations belong to their later application task; adding placeholder data methods now would create broad speculative contracts and handlers without a use case.

No Task 7 correctness, architecture, security, or verification concern remains open.
