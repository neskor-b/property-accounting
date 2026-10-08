# Backend rules — domain, application, infrastructure, main

Read this before writing or changing anything in `src/domain/**`, `src/application/**`, `src/infrastructure/**`, `src/main/**` or `src/preload/**`.

## 1. Core versus configurable

The business specification splits the system in two, and the code preserves that split.

**Core — in code, never configurable:** the balance formula `(inventory number, location, responsible person, service calendar date or storage) → quantity`; the five movement mechanisms (`INCOMING`, `TRANSFER`, `OUTGOING`, `COMMISSION`, `DECOMMISSION`); no-negative-balance; operation atomicity; inventory number uniqueness; the operations journal as source of truth.

**Configurable — rows in tables, edited by the user:** operation types (name plus one primitive), document types with their required requisites, statuses and their routes, reference books.

- A user-created operation type picks one of the five mechanisms. It never defines new movement behaviour. Five mechanisms share one arithmetic; never add a sixth.
- A type's primitive is immutable once an operation has been posted with it, otherwise historical balances stop reconciling.
- Never generate DDL at runtime. Never create tables or columns from user input.
- Configuration is referenced, never copied: renaming a type or a status shows everywhere, including on documents created earlier. No configuration snapshot in the first iteration.
- The schema is a single baseline DDL in `src/infrastructure/database/create-schema.ts`. No migration chain until the first release: new databases use the current baseline; incompatible databases are refused without conversion.
- The `is_signed` flag warns. It never blocks posting an operation or changing a status.

## 2. Tiers of rigor

Rigor follows the cost of a bug. Tiers are assigned by explicit module list, never by judgement.

| Tier                                | Modules                                                                                                                                                                                                                                                                                                         | Required                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **1 — Accounting core**             | `domain/*`, `application/use-cases/operations/*`, write paths in `application/use-cases/inventory/*`                                                                                                                                                                                                            | Pure functions, zero I/O, persistence behind ports, exhaustive tests. Every rule in specification §4 has a named test                 |
| **2 — Documents and configuration** | `application/use-cases/documents/*`, `application/use-cases/document-templates/*`, `application/use-cases/configuration/*`, `application/use-cases/data/*`, `application/use-cases/tags/*`, `application/use-cases/export/*`, `application/use-cases/responsible-people/*`, `application/use-cases/locations/*` | Use case plus repository, owned transaction, typed `Result`. Tests cover rules, not CRUD plumbing                                     |
| **3 — Simple reference data**       | `application/use-cases/references/*`                                                                                                                                                                                                                                                                            | Validate and persist. No domain entities, no port interface; call a concrete repository module directly. One test per validation rule |

Значення реквізитів осіб мають правила понад назву (рішення 47), тому модуль `responsible-people` на рівні 2. Місце зберігання здобуло правило закріплення осіб (рішення 56), тому модуль `locations` теж на рівні 2; звичайні довідникові операції над місцем (створення, швидке перейменування, деактивація) лишаються в `references` рівня 3.

Promotion rule: the moment a Tier 3 module acquires a rule beyond "name is non-empty, name is unique, deactivate instead of delete", move it to Tier 2 and record why. Never leave a business rule in Tier 3. Never apply Tier 1 ceremony to Tier 3 work — a port with one implementation and no rule behind it is noise.

The backup's safety rules (the order of snapshot steps, refusing to seal an unverified snapshot) are rules, not CRUD, so they get a use case, a port, and a typed `Result` — but they never touch accounting arithmetic, so they stay at Tier 2 rather than Tier 1's ceremony.

## 3. Journal and projection

The single most important structural fact about this system: it is a journal with a derived read model.

- Posted `operations` are the write model and the source of truth.
- `balances` is a derived projection, never authoritative.
- Never `INSERT` or `UPDATE` balances outside the projection function.
- The projection is a pure fold over the journal: the same journal always produces the same balances.
- Every journal change recomputes the affected projection inside the same transaction as the change.
- A full rebuild must be possible at any time and must produce results identical to incremental updates. This equivalence is a test, not an assumption.

## 4. Transactions

- The use case owns the transaction: it opens and commits it.
- Repositories never open a transaction; they accept an existing handle.
- A use case never calls another use case that opens its own transaction. Extract the shared part into a function that runs inside the caller's transaction.
- One business operation is one transaction. Partial state never becomes observable — not to another read, not to the renderer.

## 5. Reads and writes

- Writes go through domain rules and an owned transaction.
- Screen reads take a separate path: a query module returning DTOs shaped for the screen, straight from an optimised query. No domain entity reconstruction, no N+1.
- A read module never writes. A write use case never serves a screen query.
- Read DTOs live in `src/shared/contracts.ts` and are serialisable.
- **A read DTO never reuses a request type.** `OperationDto.lines` typed as `OperationPostRequest['lines']` is the current example of the defect: the write shape carries `inventoryItemId` and a quantity, which is everything posting needs and not enough for any screen — a card built on it would list identifiers instead of inventory numbers. Give the read its own type, shaped by what the screen renders.
- **A name in a read DTO implies an identifier next to it,** whenever that entity has a screen of its own. The specification requires every on-screen mention of inventory, a document or an operation to be a link (§8), and a name without an id makes that link impossible. `LinkedOperationLineDto` is the shape to copy: `inventoryItemId` alongside `inventoryNumber` and `inventoryName`.

## 6. The IPC boundary

- Every channel has its own contract, `z.strictObject` input validation, and a sender check. Renderer-side validation is never sufficient; main revalidates.
- Everything crossing the bridge is a serialisable DTO: no classes, prototypes, functions or infrastructure objects.
- Preload exposes a narrow typed API built from a typed channel registry. Never a generic `send`, never raw `ipcRenderer`, never the filesystem.
- Expected failures return a typed `Result` with a stable code. Electron, SQLite and filesystem details never cross an architectural boundary.
- Diagnostics around a handler can never change its result.

## 7. Migrations and backups

The backup is the whole database and travels between machines and versions, so schema versioning is a correctness concern.

- Once the first release ships, every schema change is a forward migration and an applied migration is never edited.
- The database stores its schema version; the backup carries it.
- Restore refuses a backup whose schema version is newer than the application.
- A migration that can lose data says so and requires explicit confirmation.

## 8. Numbers

All quantities and money are integers in minor units: quantity is integer × 1000, money is kopiykas. Floating-point arithmetic is forbidden in `domain`, `application` and `infrastructure`. Conversion happens only at the UI boundary, and that boundary is covered by tests. No decimal arithmetic library — integers give the same guarantee without the dependency.

## 9. Naming and failures

- Names carry business intent in one consistent Ukrainian-domain terminology. Avoid `data`, `info`, `item`, `manager`, `helper`, `process` where a domain name exists.
- Prefer zero to two arguments; values forming one concept travel in a typed parameter object. A boolean never switches between unrelated behaviours.
- Commands change state, queries return data. If a use case must do both, its name, return type and tests say so.
- Expected failures return a typed `Result` or a domain error with a stable code. Never `null` as an undocumented error signal. Never swallow an exception.
