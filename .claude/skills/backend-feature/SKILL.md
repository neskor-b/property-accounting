---
name: backend-feature
description: The standard path for backend code in this repository - channel contract, domain rule, commands and queries, SQLite writer and reader, main module. Use when adding or changing anything under src/domain, src/application, src/infrastructure, src/main, src/preload, src/shared.
---

# Backend feature path

**Read `docs/rules/backend.md` before writing code.** §0 is the full standard path; this is the short version. One feature is one folder name in every zone. `locations` is the worked example for each step.

Adding a command:

1. `shared/<f>/contract.ts` — define the channel once with `defineChannel` (name, `z.strictObject` request, response type) and add the namespace to `accountingChannels` in `shared/ipc/registry.ts`. Preload and `AccountingApi` derive from it; never hand-write them. Example: `src/shared/locations/contract.ts`.
2. `domain/<f>/` — the rule, if any: pure, integer-only, with a unit test. Example: `src/domain/locations/location-assignments.ts`.
3. `application/<f>/<f>-commands.ts` — one `transactions.run` per public method, checks inside `work`, returns `Result`. Ports in `ports.ts`, the failure union in `failures.ts` (always including `StorageFailure`). Examples: `src/application/locations/location-commands.ts`, `ports.ts`, `failures.ts`.
4. `infrastructure/database/<f>/sqlite-<aggregate>-writer.ts` — SQL only, `method(transaction, input)`, no `.transaction(`, no `catch`; plus an integration test. Examples: `src/infrastructure/database/locations/sqlite-location-writer.ts`, `sqlite-location-assignment-writer.ts`; test `tests/integration/locations-flow.test.ts`.
5. `main/modules/<f>.ts` — `create<Feature>Module(context: ModuleContext)` returns `{ commands, queries }`; `register<Feature>Ipc(handle, module)` has one `handle(channel, (request) => …)` line per channel and no rules. Wire it in `composition-root.ts`. Example: `src/main/modules/locations.ts`.

A read is the same with `<f>-queries.ts` returning DTOs from `shared/<f>`, a `<Feature>Reader` port and `sqlite-<f>-reader.ts` wrapping each query in `readOrStorageFailure`.

Vocabulary, one name per role:

- `<Feature>Commands` — each public method is one business operation, one `transactions.run`.
- `<Feature>Queries` — screen reads, DTOs only, no transaction, no domain entities.
- `<Aggregate>Writer<Transaction>` — write port, `(transaction, input)`, no rules, no `catch`.
- `<Feature>Reader` — read port, returns DTOs.
- `<Feature>Failure` — one union per feature.

Never: business rules in a handler or adapter; a repository opening a transaction; a `catch` in `infrastructure/database` outside `readOrStorageFailure` and `SqliteTransactionRunner`; `domain` importing `shared`; `application` importing anything but types from `shared`; changing a channel name or failure code during a move.

Gate before every commit: `pnpm typecheck && pnpm lint && pnpm test`.
