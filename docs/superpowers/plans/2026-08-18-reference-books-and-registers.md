# Books of Account and Document Registers as Reference Catalogs

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship item 2 of `docs/status.md` — specification §5.6 and decision 19. «Книга обліку» on the inventory card and «журнал реєстрації» on the document stop being free text and become reference records with identifiers, end to end: schema, domain, application, IPC contract, both renderer forms and both list screens.

**Why now:** it is the last cross-cutting schema change before the first creation screens (items 4 and 5). Both creation forms carry these two fields; letting them ship as free text would mean rewriting the forms and migrating stored strings a week later. Item 12 (Excel import) also waits on a settled schema.

**Architecture:**

- Two new reference kinds, `ACCOUNTING_BOOK` and `DOCUMENT_REGISTER`, in two new tables. The reference stack is already parameterised by kind at every level — port, use case dispatch, four IPC channels, one Zod enum — so **no new IPC channel is added by this plan**.
- `inventory_items.book_number TEXT` → `book_id TEXT REFERENCES accounting_books(id)`. `documents.register_name TEXT` → `register_id TEXT REFERENCES document_registers(id)`. Write contracts carry the id; read DTOs carry id **and** the joined name, in the same shape the DTOs already use for `statusId` / `statusName`.
- The document list filter `registerName` (a `LIKE` over free text) becomes `registerId` (equality). The inventory search clause over `book_number` is **deleted**: decision 26 makes an attribute a filter and never a search field, and the inventory filter set arrives in item 6.
- One new renderer feature, `references`, routeless, with the same public shape `document-types` already has: hooks only, no page, no navigation item. The settings screen (item 9) later adds `pages/` and `routes.tsx` to the same folder.
- A deactivated reference may stay on a record that already carries it, but may never be newly chosen. The rule lives in `application`, on a narrow `ReferenceQuery` port, mirroring the `DocumentTypeQuery` port `ManageDocuments` already takes.
- `SCHEMA_STAMP` goes 1 → 2. There is no migration chain: the baseline is edited in place, and an existing development database now fails loudly with the message `createSchema` already carries.

**Tech Stack:** TypeScript, Electron, React 19, Ant Design 6, TanStack Query, TanStack Router, React Hook Form, Zod 4, better-sqlite3, Vitest, Testing Library.

**Business spec:** `docs/spec.md` §4.1, §5.6, §8.2, §8.4, §8.7, §9; decisions 19, 20, 26.
**Rules:** `CLAUDE.md`, `docs/rules/backend.md` (Tasks 1–4), `docs/rules/renderer.md` (Tasks 5–7), `docs/architecture.md`.
**Status this plan starts from:** `docs/status.md`, checklist item 2, with item 1 complete at `a7721b1`.

## Decisions taken before writing this plan

Recorded here because the executor must not relitigate them mid-task. Each moves to `docs/architecture.md` in Task 8 if it is still in force.

1. **`ManageReferences` collapses to kind-generic methods (Task 1).** Five kinds × four operations would be twenty pass-through methods behind four five-case switches in `register-ipc.ts`. The repository port is already generic over kind, the kind is already a validated enum at the IPC boundary, and every one of the twelve current methods has the identical body. A future per-kind rule gets a branch inside the generic method, which is where the rest of this codebase already puts such rules.
2. **The renderer gets one `references` feature, not a hook in `renderer/lib`.** `renderer/lib` holds leaf presentation modules; this one performs IPC, which `CLAUDE.md` places in a feature's `api` segment. `document-types` is the existing precedent for a feature that owns no screen.
3. **Book leaves the inventory search and does not yet become a filter.** Decision 26: an attribute is a filter and only a filter. `docs/status.md` already records the current inventory search as non-conformant with §8; item 6 moves both lists onto the drawer-and-chips pattern at once, and adding a lone select above the inventory table now would be built to be thrown away.
4. **A deactivated reference is rejected only when it is a new choice.** §9 requires a distinct failure for a record «яких більше не існує чи які деактивовано», and §5.6 deactivates instead of deleting precisely so that history keeps rendering. Rejecting an already-stored value would make the price on an old card uneditable until the user re-picks a book. In the UI the same rule appears as a `disabled` option: the stored value still renders with its name, and cannot be newly selected.
5. **The check-then-write is not wrapped in one transaction.** `ManageInventory.update` reads the reference and the stored value, then calls the repository, which owns its own transaction. The application is single-user, single-process and local (`CLAUDE.md`, §1.3 of the specification), so there is no writer to race with. Rule 3 — one business operation, one transaction — governs the write, and the write stays single.
6. **No default books or registers ship with the schema.** Statuses, document types and operation types ship with defaults because every unit has them under roughly the same names. Book and register names are the user's own paper artefacts; inventing «Книга 1» would seed exactly the misspelling decision 19 exists to prevent. Both catalogs start empty, and the empty-catalog path is item 3.

## Global Constraints

- Every user-facing message is Ukrainian. Copy the exact strings from this plan; do not invent new wording.
- The renderer never imports from `src/domain`, never touches Electron, Node.js or SQLite, and reaches main only through `window.accountingApi`.
- A feature imports another feature only through its `index.ts`. `references` exports hooks and nothing else.
- Optional identifiers are `null` when absent, never `''`.
- Business invariants live in `domain` or `application`. The reference-activity check is application code; it does not move into SQL.
- Ant Design `Form` supplies layout only. React Hook Form owns form state, Zod owns validation. Never Ant Design validation rules.
- Query keys describe business resources and include every parameter that changes the result. A feature never exports raw key arrays.
- Every test carries a one-line `// Catches a production change that …` comment stating the regression it prevents.
- Tests come before implementation. A step that says "run the test and watch it fail" is not optional.
- Gate after every task: `pnpm typecheck && pnpm lint && pnpm test`. All three clean before the commit that ends the task. In a Cowork session only the first two can be run over the device bridge — the third is run on the development machine and must not be reported as passing from anywhere else.

---

## Task 1: Collapse `ManageReferences` onto the kind

Twelve identical methods and four switch statements exist only to fan one enum out into per-kind names. Two more kinds turn that into twenty methods and twenty cases. The repository port is already generic; the use case and the IPC registration follow it.

**Files:**
- Modify: `src/application/use-cases/references/manage-references.ts`
- Modify: `src/main/register-ipc.ts` (delete `listReferences`, `createReference`, `updateReference`, `deactivateReference`; the four `register(...)` lines call the service directly)
- Modify: `tests/integration/catalog-services.test.ts`, `tests/integration/ipc-handlers.test.ts` (call sites only)

**Interfaces:**
- Produces: `ManageReferences` with `list(kind, includeInactive?)`, `create(kind, name)`, `update(kind, id, name)`, `deactivate(kind, id)`. `ReferenceKind` comes from `application/ports/catalog-repositories`, as it does today.
- The `IpcServices['references']` `Pick<>` narrows to those four names.

- [ ] **Step 1: Rewrite the call sites in the two integration tests**

Replace `references.listLocations(true)` with `references.list('LOCATION', true)`, `references.createStatus('Закрито')` with `references.create('STATUS', 'Закрито')`, and so on. Change no expectation: the assertions are the contract for the collapse.

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm vitest run tests/integration/catalog-services.test.ts tests/integration/ipc-handlers.test.ts`
Expected: FAIL — `references.list is not a function`.

- [ ] **Step 3: Collapse the use case**

`manage-references.ts` keeps `validateName` unchanged and exposes exactly the four methods. `includeInactive` keeps its `= false` default. Delete the twelve per-kind methods and the two private helpers.

- [ ] **Step 4: Delete the four dispatch functions in `register-ipc.ts`**

The registrations become direct calls:

```ts
register(input, { channel: ipcChannels.referenceList, schema: referenceListRequestSchema, invoke: ({ kind, includeInactive }) => references.list(kind, includeInactive ?? false) });
```

and the same shape for create, update and deactivate. Narrow `IpcServices['references']` to `Pick<ManageReferences, 'list' | 'create' | 'update' | 'deactivate'>`. The `ReferenceKind` type import in `register-ipc.ts` becomes unused — remove it.

- [ ] **Step 5: Verify nothing else called the old names**

Run: `grep -rn "listLocations\|listResponsiblePeople\|listStatuses\|createLocation\|createResponsiblePerson\|createStatus\|updateLocation\|updateResponsiblePerson\|updateStatus\|deactivateLocation\|deactivateResponsiblePerson\|deactivateStatus" src tests`
Expected: no hits.

- [ ] **Step 6: Run the full gate and commit**

---

## Task 2: Two new reference kinds and their tables

Purely additive. Nothing yet points at the new tables, so this task ends with the reference stack able to hold books and registers and the rest of the application untouched.

**Files:**
- Modify: `src/infrastructure/database/create-schema.ts` (two tables, `SCHEMA_STAMP` 1 → 2)
- Modify: `src/application/ports/catalog-repositories.ts` (`ReferenceKind`)
- Modify: `src/shared/schemas.ts` (`referenceKindSchema`)
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts` (`referenceTables`)
- Modify: `tests/integration/database-schema.test.ts`, `tests/integration/catalog-services.test.ts`

**Interfaces:**
- Produces: `ReferenceKind = 'LOCATION' | 'RESPONSIBLE_PERSON' | 'STATUS' | 'ACCOUNTING_BOOK' | 'DOCUMENT_REGISTER'`, in both the port and the boundary schema, and tables `accounting_books` and `document_registers`.

- [ ] **Step 1: Write the tests**

In `tests/integration/database-schema.test.ts`: both tables exist, `is_active` defaults to 1, `name` is `NOT NULL`.
In `tests/integration/catalog-services.test.ts`: `references.create('ACCOUNTING_BOOK', '  Книга №7  ')` trims to `Книга №7`; the record appears in `references.list('ACCOUNTING_BOOK', false)`; after `deactivate` it appears only with `includeInactive: true`; the same four assertions for `DOCUMENT_REGISTER`.

- [ ] **Step 2: Run them and watch them fail**

Expected: FAIL — no such table, and the kind is rejected by the enum.

- [ ] **Step 3: Add the tables to the baseline**

Same shape as `locations` and `statuses`, placed next to them:

```sql
CREATE TABLE accounting_books (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE document_registers (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
```

No `INSERT` of defaults, and no unique index on `name` — the other four reference tables carry none either, and a name collision is the user's own duplicate to resolve on the settings screen.

Set `SCHEMA_STAMP = 2`.

- [ ] **Step 4: Extend the three places that enumerate the kind**

`ReferenceKind` in the port, `referenceKindSchema` in `src/shared/schemas.ts`, and `referenceTables` in `sqlite-catalog-repositories.ts` — `ACCOUNTING_BOOK: 'accounting_books'`, `DOCUMENT_REGISTER: 'document_registers'`.

- [ ] **Step 5: Run the full gate and commit**

Typecheck is the proof that no exhaustive switch over `ReferenceKind` was left behind by Task 1.

---

## Task 3: The inventory card points at a book

**Files:**
- Modify: `src/infrastructure/database/create-schema.ts` (`book_number` → `book_id`)
- Modify: `src/domain/inventory.ts` (`InventoryDetailsInput`)
- Modify: `src/application/ports/catalog-repositories.ts` (`InventorySummaryDto`, `CreateInventoryInput`, `UpdateInventoryInput`, `InventoryError`, new `ReferenceQuery` port)
- Modify: `src/application/use-cases/inventory/manage-inventory.ts`
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts` (inventory search, card, create, update)
- Modify: `src/main/composition-root.ts` (inject the reference query into `ManageInventory`)
- Modify: `src/shared/schemas.ts`, `src/shared/contracts.ts`
- Modify: `tests/integration/catalog-services.test.ts`, `tests/integration/ipc-handlers.test.ts`, `tests/integration/database-schema.test.ts`

**Interfaces:**
- Produces on `catalog-repositories.ts`:

```ts
export type ReferenceInactiveError = {
  readonly code: 'REFERENCE_INACTIVE';
  readonly message: string;
  readonly referenceType: ReferenceKind;
  readonly referenceId: string;
};

export interface ReferenceQuery {
  get(kind: ReferenceKind, id: string): Promise<ReferenceDto | null>;
}
```

  `InventoryError` gains `ReferenceInactiveError` and `RecordNotFoundError<'ACCOUNTING_BOOK'>`. Both codes — `REFERENCE_INACTIVE`, `CATALOG_RECORD_NOT_FOUND` — are already in `PublicErrorCode`, so `src/shared/contracts.ts` needs no new code and the IPC boundary needs no new mapping. Confirm with `grep -n "REFERENCE_INACTIVE" src/shared/contracts.ts` before assuming it.
- `InventorySummaryDto`: `bookNumber: string | null` → `bookId: string | null` and `bookName: string | null`.
- `CreateInventoryInput` / `UpdateInventoryInput` / `InventoryDetailsInput`: `bookNumber` → `bookId: string | null`.
- `ManageInventory` constructor takes `(repository: InventoryRepository, references: ReferenceQuery)`.

- [ ] **Step 1: Write the tests**

In `tests/integration/catalog-services.test.ts`:
- creating a card with a live `bookId` stores it, and `getCard` returns `bookName`;
- creating with `bookId: null` succeeds and both fields read back `null`;
- creating with an unknown `bookId` fails with `CATALOG_RECORD_NOT_FOUND`, `recordType: 'ACCOUNTING_BOOK'`, and writes nothing;
- creating with a deactivated `bookId` fails with `REFERENCE_INACTIVE`;
- **updating another field on a card whose stored book was deactivated succeeds** and leaves the book in place — this is decision 4 above and the reason the check cannot be a plain lookup;
- updating that same card to a *different* deactivated book fails with `REFERENCE_INACTIVE`;
- searching by the book's name returns nothing: book is not a search field.

In `tests/integration/database-schema.test.ts`: `inventory_items.book_id` rejects an id absent from `accounting_books`.

- [ ] **Step 2: Run them and watch them fail**

- [ ] **Step 3: Schema**

`book_number TEXT` → `book_id TEXT REFERENCES accounting_books(id)`. The column stays nullable: §4.1 marks the book optional. `sheet` is untouched — decision 20 keeps it text.

Foreign keys must be enforced for the new constraint to bite. Check `src/infrastructure/database/connection.ts` for `PRAGMA foreign_keys = ON`; if it is absent, stop and resolve it as its own step rather than folding the change into this task silently — every other reference in this schema has been unenforced until now.

- [ ] **Step 4: Domain and ports**

Rename the field through `InventoryDetailsInput`, `CreateInventoryInput`, `UpdateInventoryInput`, `InventorySummaryDto`. `validateInventoryDetails` gains nothing: an identifier's existence is not a domain rule, it is a repository fact, and the domain zone knows no repository.

- [ ] **Step 5: The activity rule in `ManageInventory`**

```ts
private async assertBookSelectable(
  bookId: string | null,
  storedBookId: string | null,
): Promise<Result<void, InventoryError>>
```

`null`, or unchanged from `storedBookId` → `ok`. Otherwise `references.get('ACCOUNTING_BOOK', bookId)`: missing → `CATALOG_RECORD_NOT_FOUND`; `isActive === false` → `REFERENCE_INACTIVE` with message `Книгу обліку деактивовано`. `create` passes `storedBookId: null`; `update` reads the current card first and passes its `bookId`, returning `CATALOG_RECORD_NOT_FOUND` for `INVENTORY_ITEM` if the card is gone.

- [ ] **Step 6: SQL**

`search`: delete the `OR inventory_items.book_number = ?` clause **and its parameter** — leaving the parameter behind silently shifts every following bind. The `SELECT` list gains `LEFT JOIN accounting_books ON accounting_books.id = inventory_items.book_id` with `inventory_items.book_id AS bookId, accounting_books.name AS bookName`. Same join in `getCard`. `create` and `update` bind `input.bookId`.

The search's `GROUP BY inventory_items.id` already covers the joined column: one book per row, so the join adds no rows and the aggregate over `balances` is unaffected. Assert it — the existing test that a card in two locations appears once must still pass.

- [ ] **Step 7: Boundary and composition root**

`inventoryDetailsRequestSchema`: `bookNumber: optionalTextSchema` → `bookId: identifierSchema.nullable()`. `InventorySummaryDto` in `src/shared/contracts.ts` mirrors the port. `composition-root.ts` passes the catalog repository — which already implements `ReferenceRepository` and therefore `ReferenceQuery` once `get` is added — into `ManageInventory`.

Implement `get(kind, id)` on `SqliteCatalogRepositories` by promoting the existing private `read(kind, id)`.

- [ ] **Step 8: Run the full gate and commit**

The renderer does not compile after this task. That is expected and Task 6 fixes it; do not patch the renderer here with a placeholder.

---

## Task 4: The document points at a register

Symmetric to Task 3. The one asymmetry: `registerName` **stays** in the read DTO as the joined name, because the document list and card already display it under that key, while the write contract loses it.

**Files:** the document equivalents of Task 3, plus `src/domain/documents.ts` (the `requiresRegister` check now tests `registerId`), `src/application/use-cases/documents/manage-documents.ts`, and the document search.

**Interfaces:**
- `DocumentDto`: `registerName: string | null` (joined, read-only) **and** new `registerId: string | null`.
- `documentDetailsShape`: `registerName: optionalTextSchema` → `registerId: identifierSchema.nullable()`.
- `documentSearchRequestSchema` / `DocumentSearch`: `registerName?: string` → `registerId?: string`.
- `DocumentCatalogError` gains `ReferenceInactiveError` and `RecordNotFoundError<'DOCUMENT_REGISTER'>`.
- `ManageDocuments` constructor takes a third argument, `references: ReferenceQuery`.

- [ ] **Step 1: Write the tests**

`tests/unit/documents.test.ts`: a type with `requiresRegister` rejects `registerId: null` with the existing code and message; the field rename breaks nothing else.

`tests/integration/catalog-services.test.ts`: create with a live register stores the id and reads back the name; the `registerId` filter returns only documents on that register; **filtering by a register that no longer has documents returns an empty page rather than every document** — the regression a dropped `WHERE` clause produces; the same deactivation pair as Task 3, including "editing a note on a document whose register was deactivated succeeds".

Delete the two `registerName: 'вхідн'` partial-match assertions: partial matching over a register name is exactly what decision 19 removes.

- [ ] **Step 2: Run them and watch them fail**

- [ ] **Step 3: Schema, domain, application, SQL, boundary**

`documents.register_name TEXT` → `register_id TEXT REFERENCES document_registers(id)`. `validateDocumentInput` renames the field it checks; the message «Вкажіть журнал реєстрації» is unchanged. `ManageDocuments.assertRegisterSelectable` mirrors Task 3, message `Журнал реєстрації деактивовано`. The list query replaces the `catalog_casefold(...) LIKE` clause with `documents.register_id = ?` and joins `document_registers` for the name, in both `list` and `getCard`.

`register_entry_number` and `registered_on` are untouched — decision 20 keeps the entry number text.

- [ ] **Step 4: Run the full gate and commit**

---

## Task 5: The `references` renderer feature

**Files:**
- Create: `src/features/references/api/reference-api.ts`
- Create: `src/features/references/index.ts`
- Create: `tests/renderer/reference-api.test.tsx`

**Interfaces:**
- Produces: `useReferenceOptions(kind: ReferenceKind)` returning the TanStack Query result over `readonly ReferenceDto[]`, fetched with `includeInactive: true`.
- `index.ts` exports that hook and nothing else. No route factory, no navigation item — the feature owns no screen until item 9. `ReferencesRendererError` stays internal, exactly as `DocumentTypesRendererError` does.

Why `includeInactive: true` for every consumer: a deactivated book still names an existing card, and a deactivated register still names existing documents. One query serves both needs, and the difference between a form and a filter becomes a rendering decision — the form disables inactive options, the filter offers them — rather than two cache entries of the same catalog. This is the same rule the application enforces in Tasks 3 and 4, expressed in the UI.

- [ ] **Step 1: Write `tests/renderer/reference-api.test.tsx`**

Mirror `tests/renderer/document-type-api.test.tsx`: the hook calls `window.accountingApi.references.list` with `{ kind, includeInactive: true }`; a failed `Result` surfaces its Ukrainian message; the key separates kinds, so books and registers never share a cache entry.

- [ ] **Step 2: Run it and watch it fail**

- [ ] **Step 3: Write the api module**

Key factory `referenceKeys = { all: ['references'], lists: () => [...all, 'list'], list: (kind) => [...lists(), kind] }`. Error wrapper copied in shape from `document-type-api.ts`, failure message `Не вдалося завантажити довідник`. `retry: false`.

- [ ] **Step 4: Write `index.ts` with the comment that states the public surface**

- [ ] **Step 5: Run the full gate and commit**

---

## Task 6: Inventory screens select a book

**Files:**
- Modify: `src/features/inventory/model/inventory-form-schema.ts`, `model/inventory-form-request.ts`
- Modify: `src/features/inventory/ui/InventoryForm.tsx`, `ui/InventoryTable.tsx`
- Modify: `src/features/inventory/pages/InventoryCardPage.tsx`
- Modify: `tests/renderer/inventory-page.test.tsx`, `tests/unit/inventory-form-request.test.ts`

- [ ] **Step 1: Write the tests**

`tests/unit/inventory-form-request.test.ts`: `bookId: ''` maps to `null`; a chosen id passes through.

`tests/renderer/inventory-page.test.tsx`: the card form renders a select labelled «Книга обліку» holding every book the mocked reference list returns; a deactivated book is present but `disabled`; a card whose stored book is deactivated shows that book's name as the current value; saving sends `bookId`; the table column «Книга» shows `bookName`, and `—` when it is `null`; the search box no longer matches a book name.

- [ ] **Step 2: Run them and watch them fail**

- [ ] **Step 3: Form schema and request mapping**

`bookNumber: z.string().transform(blankTextToNull)` → `bookId: z.string().transform(blankTextToNull)`. It stays a string in the form because Ant Design's `Select` holds `''` for "not chosen"; the transform is the single conversion point to `null`. `inventoryFormDefaults` takes `bookId: string | null` and defaults to `''`.

- [ ] **Step 4: The select**

Replace the `Input` at `InventoryForm.tsx:88` with a `Select` inside the existing `Controller`. Label «Книга обліку», `allowClear`, placeholder «Не вказано». Options come from `useReferenceOptions('ACCOUNTING_BOOK')`, imported from `../../references`; map to `{ value: id, label: name, disabled: !isActive }`. While the query is loading the select is `loading`; on failure it renders disabled with the query's Ukrainian message beneath it. An empty catalog renders as an empty select for now — the «створити не виходячи з форми» path of §8.7 is item 3, and this plan must not half-build it.

The form is `ui`, and `ui → api` through another feature's public hook is the arrangement `docs/rules/renderer.md` §3a does not yet describe; `docs/status.md` records that gap against item 3. This task follows the existing precedent (`DocumentForm`) rather than inventing a third arrangement, and Task 8 records that the gap is now load-bearing in two features.

- [ ] **Step 5: Table and card**

`InventoryTable.tsx`: `dataIndex: 'bookNumber'` → `'bookName'`, title «Книга». `InventoryCardPage.tsx`: label «Номер книги» → «Книга обліку», value `inventory.bookName ?? '—'`.

- [ ] **Step 6: Run the full gate and commit**

---

## Task 7: Document screens select a register

**Files:**
- Modify: `src/features/documents/model/document-form-schema.ts`, `model/document-search-params.ts`, `model/useDocumentSearch.ts`
- Modify: `src/features/documents/ui/DocumentForm.tsx`, `ui/DocumentFilters.tsx`, `ui/DocumentTable.tsx`
- Modify: `src/features/documents/pages/DocumentCardPage.tsx`
- Modify: `tests/renderer/documents-page.test.tsx`, `tests/renderer/document-card-page.test.tsx`, `tests/renderer/document-api.test.tsx`, `tests/unit/document-form-schema.test.ts`

- [ ] **Step 1: Write the tests**

`tests/unit/document-form-schema.test.ts`: a type with `requiresRegister` fails on an empty `registerId` with «Вкажіть журнал реєстрації»; the required-field list in the existing assertion swaps `registerName` for `registerId`.

`tests/renderer/documents-page.test.tsx`: choosing a register in the filters calls `list` with `registerId`; the route search param is `registerId`; changing it returns to page 1; the existing text-typing assertions become selections.

`tests/renderer/document-card-page.test.tsx`: the card shows the register's name; the form's select carries its id.

- [ ] **Step 2: Run them and watch them fail**

- [ ] **Step 3: Form**

`registerName: textField(...)` → `registerId: textField(documentType.requiresRegister, 'Вкажіть журнал реєстрації')`. The `Input` at `DocumentForm.tsx:107` becomes a `Select` over `useReferenceOptions('DOCUMENT_REGISTER')` with the same rules as Task 6, label «Журнал реєстрації».

- [ ] **Step 4: Filter and route**

`document-search-params.ts`: `registerName` → `registerId`, still `optionalFilterText()` — an identifier travels through the URL as text, and a stricter schema here would only duplicate the validation main already performs. `useDocumentSearch` renames the field in both directions. `DocumentFilters.tsx` swaps its `Input` for a `Select` listing every register including deactivated ones: a register can be retired while its documents remain, and those documents must stay findable.

- [ ] **Step 5: Table and card**

`DocumentTable.tsx` keeps `dataIndex: 'registerName'` — the DTO still carries the joined name under that key; confirm rather than assume. `DocumentCardPage.tsx` keeps `document.registerName ?? '—'`.

- [ ] **Step 6: Run the full gate and commit**

---

## Task 8: Documentation

The specification already describes the target state — §4.1 says «книга обліку — із довідника книг (§5.6)» and §5.6 names all five catalogs. **Expect no edit to `docs/spec.md`.** Read both sections and confirm; if either still describes free text, that is a conflict to resolve explicitly before closing the task, not to paper over.

**Files:**
- Modify: `docs/architecture.md`, `docs/status.md`
- Delete: this plan

- [ ] **Step 1: `docs/architecture.md`**

Record the four decisions that remain in force and are not derivable from the code: the kind-generic `ManageReferences` (decision 1 above), the check-then-write outside a transaction and why the single-writer environment makes it safe (decision 5), the deactivated-value carve-out (decision 4), and the absence of seeded books and registers (decision 6). Decisions 2 and 3 are already covered by `CLAUDE.md` and specification decision 26 respectively and must not be restated.

- [ ] **Step 2: `docs/status.md`**

Tick item 2 with a one-line summary in the shape item 1 uses. In §2, move «Довідники книг обліку й журналів реєстрації» from "Немає" to "Готово". In §3, note that the inventory search no longer matches the book. In §6, add: the `ui → api` arrangement is now load-bearing in two features, and record that the `REFERENCE_INACTIVE` check for locations and people still sits in `sqlite-operation-repository.ts` rather than the application zone — pre-existing, and item 7 is where the operation path is next opened.

- [ ] **Step 3: Delete this plan file**

`docs/superpowers/plans/README.md` is explicit: an executed plan is deleted, not archived.

- [ ] **Step 4: Commit**

---

## Task 9: Review against the fourteen-point checklist

`CLAUDE.md` makes this manual review mandatory before a step is complete. Answer each point in writing against the actual diff, not from memory of what the plan said.

- [ ] **Step 1: The points this change is most likely to have broken**

2 — no new IPC channel means no new sender check to audit, but confirm the two renamed request schemas are still `z.strictObject` and still validated in main.
3 — `references` is imported only through its `index.ts`; `grep -rn "features/references/" src` returns hits only in `features/inventory` and `features/documents`, and none deeper than the folder root.
5 — `balances` was not written outside the projection; a `rebuildBalances` run over the test database still produces the same numbers.
7 — no fourth movement primitive; the two new kinds are configuration, and no DDL is generated from user input.
9 — book and register names are now user-editable data in tables, which is the point of this plan; confirm no name leaked into code as a literal.
10 — §5.7: changing a book's name updates it everywhere, including on already created cards, because the card stores a reference and not a snapshot. Verify by renaming a book in a test and re-reading a card.
12 — the reference options reach the two forms through a hook, not through props threaded down from a page.

- [ ] **Step 2: Verify the gate on the development machine**

`pnpm typecheck && pnpm lint && pnpm test`, then `pnpm start` and, by hand: create a book, put it on a card, deactivate it, edit that card's price, and confirm the save succeeds and the book still shows. That last sequence is decision 4, and it is the one behaviour in this plan that no automated test can prove is comfortable to use.
