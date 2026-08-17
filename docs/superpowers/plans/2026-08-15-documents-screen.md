# Documents Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship §8.4 of the business specification — a documents list with search and filters, and a document card with requisites, status route, the signed flag, links and related operations — on top of IPC channels that already exist.

**Architecture:** Two renderer features. `document-types` exposes read-only access to document types and their status route through its `index.ts`; `documents` consumes that public API and owns the list, the card and the form. The form's validation schema is built from the selected `DocumentTypeDto`, so required requisites are configuration, not hard-coded fields. Quantity formatting moves out of the inventory feature into `src/renderer/lib/format-quantity.ts` because two features now need it. One backend change: a `registerName` filter in the document search.

**Tech Stack:** TypeScript, Electron, React 19, Ant Design 6, TanStack Query, React Hook Form, Zod 4, better-sqlite3, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-08-15-documents-screen-design.md`
**Business spec:** `docs/superpowers/specs/2026-08-13-property-accounting-business-spec.md` §8.4
**Rules:** `CLAUDE.md`, `docs/rules/renderer.md` (normative for the renderer), `docs/rules/backend.md` (for Task 2), `docs/architecture.md`

> **Status as of 2026-08-17.** Not started; no `src/features/documents` or `src/features/document-types` exists. The backend this plan sits on is in place: `documents` and `documentTypes` are published in `src/shared/contracts.ts` and handled in `src/main/register-ipc.ts`. Tasks 6 and 7 were already realigned to the navigation pattern on 2026-08-16; Task 1 was corrected on 2026-08-17 for the `pages/` layout.

## Global Constraints

- Every user-facing message is Ukrainian. Copy the exact strings from this plan; do not invent new wording.
- The renderer never imports from `src/domain`, never touches Electron, Node.js or SQLite, and reaches main only through `window.accountingApi`.
- A feature imports another feature only through its `index.ts`. A feature may import a leaf module from `src/renderer/lib`, never anything from `src/renderer/app` — the shell imports features, and the reverse import would create a cycle.
- Quantities cross IPC as integers in milli-units, money as integers in kopiykas. No floating-point arithmetic on either in the renderer.
- Ant Design `Form` supplies layout only. React Hook Form owns form state; Zod owns validation. Never Ant Design validation rules — that would create a second owner.
- Optional text requisites are `null` when empty, never `''`. `documentCreateRequestSchema` types them as `z.string().nullable()`.
- Query keys describe business resources and include every parameter that changes the result. A feature never exports raw key arrays.
- Every test carries a one-line `// Catches a production change that …` comment stating the regression it prevents, matching `tests/renderer/inventory-page.test.tsx`.
- Gate after every task: `pnpm typecheck && pnpm lint && pnpm test`. All three must be clean before the commit that ends the task.
- Tests come before implementation. A step that says "run the test and watch it fail" is not optional — a test that passes before the implementation exists is a broken test.

---

## Task 1: Promote quantity formatting to a shared renderer module

`formatQuantity` lives inside the inventory feature and is not part of its public API. The documents feature needs it, deep cross-feature imports are forbidden, and duplicating the implementation is forbidden too. It moves to a purpose-named renderer module.

> **Corrected on 2026-08-17.** The consumers moved: `formatQuantity` is imported by `ui/InventoryTable.tsx` and `pages/InventoryCardPage.tsx`. `pages/InventoryPage.tsx` no longer formats anything. The rule this task wanted to write is already in `CLAUDE.md` («Zones and dependency direction», the `renderer/lib` bullet) and in `docs/rules/renderer.md` §3a, so Step 5 is now a verification, not an edit.

**Files:**
- Create: `src/renderer/lib/format-quantity.ts`
- Delete: `src/features/inventory/lib/formatQuantity.ts`
- Modify: `src/features/inventory/ui/InventoryTable.tsx` (the `formatQuantity` import)
- Modify: `src/features/inventory/pages/InventoryCardPage.tsx` (the `formatQuantity` import)
- Modify: `tests/renderer/format-quantity.test.ts` (import path only)

**Interfaces:**
- Produces: `formatQuantity(quantityMilli: number, unit: string): string` from `src/renderer/lib/format-quantity.ts`. Behaviour is unchanged: `2000, 'шт.'` → `'2 шт.'`, `2500, 'кг'` → `'2,5 кг'`.

- [ ] **Step 1: Point the existing test at the new path**

In `tests/renderer/format-quantity.test.ts` replace the import with:

```ts
import { formatQuantity } from '../../src/renderer/lib/format-quantity';
```

Change nothing else in that file. Its expectations are the contract for the move.

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run tests/renderer/format-quantity.test.ts`
Expected: FAIL — cannot resolve `../../src/renderer/lib/format-quantity`.

- [ ] **Step 3: Move the module**

Create `src/renderer/lib/format-quantity.ts` with the exact current contents of `src/features/inventory/lib/formatQuantity.ts`:

```ts
/**
 * Quantities cross the IPC boundary as integer thousandths. The scale is
 * restated here because the renderer must not import from the domain zone.
 */
const quantityScale = 1000;

const quantityFormat = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3,
});

export function formatQuantity(quantityMilli: number, unit: string): string {
  const whole = Math.trunc(quantityMilli / quantityScale);
  const fraction = Math.abs(quantityMilli % quantityScale);
  const value =
    fraction === 0
      ? quantityFormat.format(whole)
      : quantityFormat.format(quantityMilli / quantityScale);
  return `${value} ${unit}`;
}
```

Delete `src/features/inventory/lib/formatQuantity.ts`. Keep `src/features/inventory/lib/formatInventoryHryvnia.ts` where it is — hryvnia formatting has one consumer.

- [ ] **Step 4: Update the inventory imports**

In `src/features/inventory/ui/InventoryTable.tsx` and `src/features/inventory/pages/InventoryCardPage.tsx` replace:

```ts
import { formatQuantity } from '../lib/formatQuantity';
```

with:

```ts
import { formatQuantity } from '../../../renderer/lib/format-quantity';
```

The depth is the same from both segments — `ui/` and `pages/` sit at the same level — so the specifier is identical in the two files.

Run `grep -rn "lib/formatQuantity" src tests` — expected: no hits.

- [ ] **Step 5: Verify the rule that makes this legal is already written**

No documentation edit. Confirm both statements are still there, and stop to resolve it if either is missing:

```bash
grep -n "renderer/lib" CLAUDE.md docs/rules/renderer.md
```

Expected: the `CLAUDE.md` zone bullet «`renderer/lib` — leaf presentation modules shared by features … A feature may import from here; never from `renderer/app`» and the `docs/rules/renderer.md` §3a feature-layout block.

- [ ] **Step 6: Run the full gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: all pass. The inventory tests must pass without any change to their expectations — if they needed editing, something beyond the move was changed.

- [ ] **Step 7: Commit**

```bash
git add src/renderer/lib/format-quantity.ts src/features/inventory tests/renderer/format-quantity.test.ts
git commit -m "refactor(renderer): share quantity formatting between features"
```

---

## Task 2: Filter documents by registration register

§8.4 lists the register as a filter. Today `documentSearchRequestSchema` has no such field and the free-text `query` searches only number, type name and status name.

**Files:**
- Modify: `src/shared/schemas.ts` (`documentSearchRequestSchema`)
- Modify: `src/application/ports/catalog-repositories.ts:191-200` (`DocumentSearch`)
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts:592-650` (`list`)
- Test: `tests/integration/catalog-services.test.ts`

**Interfaces:**
- Produces: `DocumentSearch` gains `readonly registerName?: string`. `documents.list({ query: '', registerName: 'Книга-7', limit: 20, offset: 0 })` returns only documents whose `register_name` contains the value, case-insensitively.

- [ ] **Step 1: Write the failing integration test**

Append to the `describe('document catalog service', …)` block in `tests/integration/catalog-services.test.ts`:

```ts
  it('filters documents by a partial registration register without touching other filters', async () => {
    // Catches a production change that widens the free-text query instead of filtering the register, or drops other filters when the register is present.
    const context = openTestDatabase();
    const references = createReferenceService(context);
    const documentTypes = createDocumentTypeService(context);
    const documents = createDocumentService(context);
    const documentType = documentTypes.create({
      name: 'Накладна',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.createStatus('Зареєстровано');
    if (!documentType.ok || !status.ok) {
      throw new Error('Register filter fixture could not be created');
    }
    documentTypes.replaceStatusRoute(documentType.value.id, [status.value.id]);

    const registered = await documents.create(documentInput({
      documentTypeId: documentType.value.id,
      number: 'RG-1',
      documentDate: '2026-08-14',
      statusId: status.value.id,
      registerName: 'Журнал вхідних',
      note: null,
    }));
    const otherRegister = await documents.create(documentInput({
      documentTypeId: documentType.value.id,
      number: 'RG-2',
      documentDate: '2026-08-14',
      statusId: status.value.id,
      registerName: 'Журнал вихідних',
      note: null,
    }));
    if (!registered.ok || !otherRegister.ok) {
      throw new Error('Register filter documents could not be created');
    }

    const byRegister = await documents.list({ query: '', registerName: 'вхідн', limit: 20, offset: 0 });
    const byRegisterAndNumber = await documents.list({ query: 'RG-2', registerName: 'вхідн', limit: 20, offset: 0 });

    expect(byRegister.items.map(({ number }) => number)).toEqual(['RG-1']);
    expect(byRegisterAndNumber.items).toEqual([]);
  });
```

If the local `documentInput` helper does not accept `registerName`, extend the helper — do not inline a raw object; the helper is what keeps these fixtures readable.

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run tests/integration/catalog-services.test.ts -t 'registration register'`
Expected: FAIL — TypeScript rejects `registerName` on `DocumentSearch`, or the filter is ignored and both documents come back.

- [ ] **Step 3: Extend the request schema**

In `src/shared/schemas.ts`, inside `documentSearchRequestSchema`, add after `statusId`:

```ts
  registerName: z.string().optional(),
```

- [ ] **Step 4: Extend the port**

In `src/application/ports/catalog-repositories.ts`, inside `DocumentSearch`, add after `statusId`:

```ts
  readonly registerName?: string;
```

- [ ] **Step 5: Extend the SQL filter**

In `src/infrastructure/database/sqlite-catalog-repositories.ts`, inside `list`, add after the `statusId` block and before the `dateFrom` block:

```ts
      if (query.registerName) {
        conditions.push('catalog_casefold(documents.register_name) LIKE catalog_casefold(?)');
        parameters.push(`%${query.registerName}%`);
      }
```

Match the surrounding code exactly: the same `conditions`/`parameters` names and the same ordering discipline, so parameters keep lining up with placeholders.

- [ ] **Step 6: Run the test to verify it passes**

Run: `pnpm vitest run tests/integration/catalog-services.test.ts -t 'registration register'`
Expected: PASS.

- [ ] **Step 7: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/shared/schemas.ts src/application/ports/catalog-repositories.ts src/infrastructure/database/sqlite-catalog-repositories.ts tests/integration/catalog-services.test.ts
git commit -m "feat(documents): filter the document list by registration register"
```

---

## Task 3: The `document-types` feature

A read-only renderer feature over the document type aggregate. It has `api` and `index.ts` and nothing else, because nothing else is needed yet; §8.5 will add `ui` later.

**Files:**
- Create: `src/features/document-types/api/document-type-api.ts`
- Create: `src/features/document-types/index.ts`
- Test: `tests/renderer/document-type-api.test.tsx`

**Interfaces:**
- Consumes: `window.accountingApi.documentTypes.list(includeInactive?: boolean)` and `.listStatuses({ documentTypeId })` from `src/shared/contracts.ts`.
- Produces, from `src/features/document-types/index.ts`:
  - `useDocumentTypes(): UseQueryResult<readonly DocumentTypeDto[], Error>` — active types only.
  - `useDocumentTypeStatuses(documentTypeId: string | null): UseQueryResult<readonly DocumentTypeStatusDto[], Error>` — disabled while `documentTypeId` is `null`.
  - `class DocumentTypesRendererError extends Error` with a `publicError: PublicError` field.

- [ ] **Step 1: Write the failing test**

Create `tests/renderer/document-type-api.test.tsx`:

```tsx
// @vitest-environment jsdom

import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDocumentTypes, useDocumentTypeStatuses } from '../../src/features/document-types';
import type { AccountingApi, DocumentTypeDto, DocumentTypeStatusDto, Result } from '../../src/shared/contracts';

const documentType: DocumentTypeDto = {
  id: 'type-1', name: 'Накладна', causesMovement: true,
  requiresNumber: true, requiresDocumentDate: true, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-15T10:00:00.000Z',
};

const routeStatuses: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-1', statusId: 'status-1', statusName: 'Чернетка', statusIsActive: true, sortOrder: 0, isFinal: false },
  { documentTypeId: 'type-1', statusId: 'status-2', statusName: 'Проведено', statusIsActive: true, sortOrder: 1, isFinal: true },
];

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installDocumentTypesApi(documentTypes: Partial<AccountingApi['documentTypes']>): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {}, operations: {}, operationTypes: {}, documents: {},
      documentTypes: { list: vi.fn(), create: vi.fn(), rename: vi.fn(), setRequiredFields: vi.fn(), setCausesMovement: vi.fn(), listStatuses: vi.fn(), setStatusRoute: vi.fn(), setStatusFinality: vi.fn(), deactivate: vi.fn(), ...documentTypes },
      references: {}, data: {},
    } as unknown as AccountingApi,
  });
}

function withQueryClient() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

afterEach(() => { vi.restoreAllMocks(); });

describe('document types api', () => {
  it('reads active document types only', async () => {
    // Catches a production change that lists inactive types in pickers meant for new documents.
    const list = vi.fn(async () => ok([documentType]));
    installDocumentTypesApi({ list });

    const { result } = renderHook(() => useDocumentTypes(), { wrapper: withQueryClient() });

    await waitFor(() => expect(result.current.data).toEqual([documentType]));
    expect(list).toHaveBeenCalledWith(false);
  });

  it('does not request statuses until a document type is chosen', async () => {
    // Catches a production change that queries the status route with an empty identifier.
    const listStatuses = vi.fn(async () => ok(routeStatuses));
    installDocumentTypesApi({ listStatuses });

    const { rerender, result } = renderHook(
      ({ documentTypeId }: { readonly documentTypeId: string | null }) => useDocumentTypeStatuses(documentTypeId),
      { initialProps: { documentTypeId: null }, wrapper: withQueryClient() },
    );

    expect(listStatuses).not.toHaveBeenCalled();
    rerender({ documentTypeId: 'type-1' });
    await waitFor(() => expect(result.current.data).toEqual(routeStatuses));
    expect(listStatuses).toHaveBeenCalledWith({ documentTypeId: 'type-1' });
  });

  it('reports a Ukrainian message when the preload rejects unexpectedly', async () => {
    // Catches a production change that leaks a raw preload rejection into the renderer.
    installDocumentTypesApi({ list: vi.fn(async () => Promise.reject(new Error('SQLite details must not reach the renderer'))) });

    const { result } = renderHook(() => useDocumentTypes(), { wrapper: withQueryClient() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe('Не вдалося завантажити типи документів');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run tests/renderer/document-type-api.test.tsx`
Expected: FAIL — cannot resolve `src/features/document-types`.

- [ ] **Step 3: Write the adapter**

Create `src/features/document-types/api/document-type-api.ts`:

```ts
import { queryOptions, useQuery } from '@tanstack/react-query';
import type {
  DocumentTypeDto,
  DocumentTypeStatusDto,
  PublicError,
  Result,
} from '../../../shared/contracts';

export class DocumentTypesRendererError extends Error {
  public constructor(readonly publicError: PublicError) {
    super(publicError.message);
    this.name = 'DocumentTypesRendererError';
  }
}

async function invokeDocumentTypeApi<Value>(
  operation: () => Promise<Result<Value>>,
  failureMessage: string,
): Promise<Value> {
  try {
    const result = await operation();
    if (!result.ok) {
      throw new DocumentTypesRendererError(result.error);
    }
    return result.value;
  } catch (error) {
    if (error instanceof DocumentTypesRendererError) {
      throw error;
    }
    throw new DocumentTypesRendererError({ code: 'INTERNAL_ERROR', message: failureMessage });
  }
}

function documentTypeListQueryKey(includeInactive: boolean) {
  return ['document-types', 'list', { includeInactive }] as const;
}

function documentTypeStatusesQueryKey(documentTypeId: string) {
  return ['document-types', 'statuses', documentTypeId] as const;
}

export function useDocumentTypes() {
  return useQuery(queryOptions({
    queryKey: documentTypeListQueryKey(false),
    queryFn: (): Promise<readonly DocumentTypeDto[]> =>
      invokeDocumentTypeApi(
        () => window.accountingApi.documentTypes.list(false),
        'Не вдалося завантажити типи документів',
      ),
    retry: false,
  }));
}

export function useDocumentTypeStatuses(documentTypeId: string | null) {
  return useQuery(queryOptions({
    queryKey: documentTypeStatusesQueryKey(documentTypeId ?? ''),
    queryFn: (): Promise<readonly DocumentTypeStatusDto[]> =>
      invokeDocumentTypeApi(
        () => window.accountingApi.documentTypes.listStatuses({ documentTypeId: documentTypeId ?? '' }),
        'Не вдалося завантажити статуси типу документа',
      ),
    enabled: documentTypeId !== null,
    retry: false,
  }));
}
```

Create `src/features/document-types/index.ts`:

```ts
export {
  DocumentTypesRendererError,
  useDocumentTypeStatuses,
  useDocumentTypes,
} from './api/document-type-api';
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm vitest run tests/renderer/document-type-api.test.tsx`
Expected: PASS, all three tests.

- [ ] **Step 5: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/features/document-types tests/renderer/document-type-api.test.tsx
git commit -m "feat(renderer): read document types and their status route"
```

---

## Task 4: The documents API adapter

Everything the documents feature needs from the preload, behind one module: query options, mutations, invalidation, typed errors.

**Files:**
- Create: `src/features/documents/api/document-api.ts`
- Test: `tests/renderer/document-api.test.tsx`

**Interfaces:**
- Consumes: `window.accountingApi.documents.*` from `src/shared/contracts.ts`.
- Produces, from `src/features/documents/api/document-api.ts`:
  - `class DocumentsRendererError extends Error` with `publicError: PublicError`.
  - `useDocumentSearchQuery(parameters: DocumentSearchParameters)` where `type DocumentSearchParameters = DocumentSearchRequest`.
  - `useDocumentCardQuery(documentId: string)`.
  - `useDocumentCreateMutation()` — variables `DocumentCreateRequest`, result `DocumentSaveDto`.
  - `useDocumentUpdateMutation(documentId: string)` — variables `DocumentCreateRequest`, result `DocumentSaveDto`.
  - `useDocumentStatusMutation(documentId: string)` — variables `string` (the status identifier).
  - `useDocumentSignedMutation(documentId: string)` — variables `boolean`.
  - `useDocumentLinkMutation(documentId: string)` — variables `string` (the other document identifier).
  - `invalidateDocument(queryClient: QueryClient, documentId: string): Promise<void>`.

- [ ] **Step 1: Write the failing test**

Create `tests/renderer/document-api.test.tsx`:

```tsx
// @vitest-environment jsdom

import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  useDocumentCardQuery,
  useDocumentSearchQuery,
  useDocumentSignedMutation,
} from '../../src/features/documents/api/document-api';
import type { AccountingApi, DocumentCardDto, DocumentDto, Result } from '../../src/shared/contracts';

const documentSummary: DocumentDto = {
  id: 'document-1', documentTypeId: 'type-1', documentTypeName: 'Накладна',
  number: 'НК-42', documentDate: '2026-08-14', statusId: 'status-1', statusName: 'Чернетка',
  registerName: 'Журнал вхідних', registerEntryNumber: '17', registeredOn: '2026-08-14',
  isSigned: false, note: null, createdAt: '2026-08-14T09:00:00.000Z', updatedAt: '2026-08-14T09:00:00.000Z',
};

const documentCard: DocumentCardDto = { ...documentSummary, linkedDocuments: [], linkedOperations: [] };

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installDocumentsApi(documents: Partial<AccountingApi['documents']>): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {}, operations: {}, operationTypes: {}, documentTypes: {}, references: {}, data: {},
      documents: { list: vi.fn(), getCard: vi.fn(), create: vi.fn(), update: vi.fn(), setStatus: vi.fn(), setSigned: vi.fn(), link: vi.fn(), ...documents },
    } as unknown as AccountingApi,
  });
}

function renderWithClient<HookResult>(useHook: () => HookResult) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, ...renderHook(useHook, { wrapper }) };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('documents api', () => {
  it('sends every filter that narrows the result to the search channel', async () => {
    // Catches a production change that drops a filter from the request while still showing it in the interface.
    const list = vi.fn(async () => ok({ items: [documentSummary], total: 1, limit: 20, offset: 0 }));
    installDocumentsApi({ list });
    const parameters = {
      query: 'НК', documentTypeId: 'type-1', statusId: 'status-1', registerName: 'вхідн',
      dateFrom: '2026-08-01', dateTo: '2026-08-31', completion: 'UNFINISHED' as const, limit: 20, offset: 0,
    };

    const { result } = renderWithClient(() => useDocumentSearchQuery(parameters));

    await waitFor(() => expect(result.current.data?.items).toEqual([documentSummary]));
    expect(list).toHaveBeenCalledWith(parameters);
  });

  it('refreshes the card and the list after the signed flag changes', async () => {
    // Catches a production change that mutates the signed flag without invalidating what the user is looking at.
    const setSigned = vi.fn(async () => ok({ ...documentSummary, isSigned: true }));
    const getCard = vi.fn()
      .mockResolvedValueOnce(ok(documentCard))
      .mockResolvedValueOnce(ok({ ...documentCard, isSigned: true }));
    installDocumentsApi({ getCard, setSigned, list: vi.fn(async () => ok({ items: [documentSummary], total: 1, limit: 20, offset: 0 })) });

    const { result, queryClient } = renderWithClient(() => ({
      card: useDocumentCardQuery('document-1'),
      sign: useDocumentSignedMutation('document-1'),
    }));

    await waitFor(() => expect(result.current.card.data?.isSigned).toBe(false));
    await result.current.sign.mutateAsync(true);
    await waitFor(() => expect(getCard).toHaveBeenCalledTimes(2));
    expect(setSigned).toHaveBeenCalledWith({ id: 'document-1', isSigned: true });
    expect(queryClient.getQueryState(['documents', 'detail', 'document-1'])?.isInvalidated).toBe(false);
  });

  it('converts an expected failure into a typed renderer error', async () => {
    // Catches a production change that surfaces a raw Result object to components instead of a typed error.
    installDocumentsApi({
      getCard: vi.fn(async (): Promise<Result<DocumentCardDto | null>> => ({
        ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
      })),
    });

    const { result } = renderWithClient(() => useDocumentCardQuery('document-1'));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe('Сховище недоступне');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run tests/renderer/document-api.test.tsx`
Expected: FAIL — cannot resolve `src/features/documents/api/document-api`.

- [ ] **Step 3: Write the adapter**

Create `src/features/documents/api/document-api.ts`:

```ts
import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  DocumentCardDto,
  DocumentDto,
  DocumentSaveDto,
  PageDto,
  PublicError,
  Result,
} from '../../../shared/contracts';
import type { DocumentCreateRequest, DocumentSearchRequest } from '../../../shared/schemas';

export class DocumentsRendererError extends Error {
  public constructor(readonly publicError: PublicError) {
    super(publicError.message);
    this.name = 'DocumentsRendererError';
  }
}

export type DocumentSearchParameters = DocumentSearchRequest;

async function invokeDocumentApi<Value>(
  operation: () => Promise<Result<Value>>,
  failureMessage: string,
): Promise<Value> {
  try {
    const result = await operation();
    if (!result.ok) {
      throw new DocumentsRendererError(result.error);
    }
    return result.value;
  } catch (error) {
    if (error instanceof DocumentsRendererError) {
      throw error;
    }
    throw new DocumentsRendererError({ code: 'INTERNAL_ERROR', message: failureMessage });
  }
}

function documentSearchQueryKey(parameters: DocumentSearchParameters) {
  return ['documents', 'list', parameters] as const;
}

function documentCardQueryKey(documentId: string) {
  return ['documents', 'detail', documentId] as const;
}

export function useDocumentSearchQuery(parameters: DocumentSearchParameters) {
  return useQuery(queryOptions({
    queryKey: documentSearchQueryKey(parameters),
    queryFn: (): Promise<PageDto<DocumentDto>> =>
      invokeDocumentApi(() => window.accountingApi.documents.list(parameters), 'Не вдалося завантажити документи'),
    retry: false,
  }));
}

export function useDocumentCardQuery(documentId: string) {
  return useQuery(queryOptions({
    queryKey: documentCardQueryKey(documentId),
    queryFn: (): Promise<DocumentCardDto | null> =>
      invokeDocumentApi(() => window.accountingApi.documents.getCard(documentId), 'Не вдалося завантажити картку документа'),
    retry: false,
  }));
}

export async function invalidateDocument(queryClient: QueryClient, documentId: string): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['documents', 'list'] }),
    queryClient.invalidateQueries({ queryKey: documentCardQueryKey(documentId) }),
  ]);
}

export function useDocumentCreateMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentCreateRequest): Promise<DocumentSaveDto> =>
      invokeDocumentApi(() => window.accountingApi.documents.create(request), 'Не вдалося створити документ'),
    onSuccess: async (saved) => invalidateDocument(queryClient, saved.document.id),
    retry: false,
  });
}

export function useDocumentUpdateMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: DocumentCreateRequest): Promise<DocumentSaveDto> =>
      invokeDocumentApi(() => window.accountingApi.documents.update(documentId, request), 'Не вдалося зберегти документ'),
    onSuccess: async () => invalidateDocument(queryClient, documentId),
    retry: false,
  });
}

export function useDocumentStatusMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (statusId: string): Promise<DocumentDto> =>
      invokeDocumentApi(() => window.accountingApi.documents.setStatus(documentId, statusId), 'Не вдалося змінити статус документа'),
    onSuccess: async () => invalidateDocument(queryClient, documentId),
    retry: false,
  });
}

export function useDocumentSignedMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (isSigned: boolean): Promise<DocumentDto> =>
      invokeDocumentApi(
        () => window.accountingApi.documents.setSigned({ id: documentId, isSigned }),
        'Не вдалося змінити ознаку «підписано»',
      ),
    onSuccess: async () => invalidateDocument(queryClient, documentId),
    retry: false,
  });
}

export function useDocumentLinkMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (targetDocumentId: string): Promise<void> =>
      invokeDocumentApi(
        () => window.accountingApi.documents.link({ sourceDocumentId: documentId, targetDocumentId }),
        'Не вдалося зв’язати документи',
      ),
    onSuccess: async (_value, targetDocumentId) => {
      await Promise.all([
        invalidateDocument(queryClient, documentId),
        invalidateDocument(queryClient, targetDocumentId),
      ]);
    },
    retry: false,
  });
}
```

Check the exact preload signatures in `src/shared/contracts.ts` before writing: `setStatus(id, statusId)` takes two arguments, while `setSigned` and `link` take a single request object.

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm vitest run tests/renderer/document-api.test.tsx`
Expected: PASS, all three tests.

- [ ] **Step 5: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/features/documents/api/document-api.ts tests/renderer/document-api.test.tsx
git commit -m "feat(renderer): add the documents api adapter"
```

---

## Task 5: Build the form schema from the document type

The rule "which requisites are required" lives in configuration. This module turns a `DocumentTypeDto` into a validation schema. It is pure: no React, no TanStack Query, no preload.

**Files:**
- Create: `src/features/documents/model/document-form-schema.ts`
- Test: `tests/unit/document-form-schema.test.ts`

**Interfaces:**
- Consumes: `DocumentTypeDto` from `src/shared/contracts.ts`.
- Produces:
  - `type DocumentFormInput` — every text field is a `string`, `isSigned` a `boolean`.
  - `type DocumentFormValues` — text fields are `string | null`, `documentTypeId` and `statusId` are `string`, `isSigned` a `boolean`.
  - `buildDocumentFormSchema(documentType: DocumentTypeDto): z.ZodType<DocumentFormValues, DocumentFormInput>`.
  - `documentFormDefaults(document: DocumentDto | null, documentTypeId: string): DocumentFormInput`.
  - `documentFormValuesToRequest(values: DocumentFormValues): DocumentCreateRequest`.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/document-form-schema.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  buildDocumentFormSchema,
  documentFormDefaults,
  documentFormValuesToRequest,
} from '../../src/features/documents/model/document-form-schema';
import type { DocumentTypeDto } from '../../src/shared/contracts';

function documentType(requirements: Partial<DocumentTypeDto> = {}): DocumentTypeDto {
  return {
    id: 'type-1', name: 'Накладна', causesMovement: true,
    requiresNumber: false, requiresDocumentDate: false, requiresRegister: false, requiresRegisterEntryNumber: false,
    isActive: true, updatedAt: '2026-08-15T10:00:00.000Z',
    ...requirements,
  };
}

const emptyForm = {
  documentTypeId: 'type-1', number: '', documentDate: '', statusId: 'status-1',
  registerName: '', registerEntryNumber: '', registeredOn: '', isSigned: false, note: '',
};

describe('document form schema', () => {
  it('requires exactly the requisites the document type marks as required', () => {
    // Catches a production change that hard-codes required requisites instead of reading them from configuration.
    const schema = buildDocumentFormSchema(documentType({
      requiresNumber: true, requiresDocumentDate: true, requiresRegister: true, requiresRegisterEntryNumber: true,
    }));

    const parsed = schema.safeParse(emptyForm);

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((issue) => issue.message).sort()).toEqual([
      'Вкажіть дату документа',
      'Вкажіть журнал реєстрації',
      'Вкажіть номер документа',
      'Вкажіть номер запису в журналі',
    ].sort());
  });

  it('accepts an empty form when the type requires nothing and turns blanks into null', () => {
    // Catches a production change that sends empty strings where the IPC contract expects null.
    const schema = buildDocumentFormSchema(documentType());

    const parsed = schema.parse({ ...emptyForm, note: '  ' });

    expect(parsed).toEqual({
      documentTypeId: 'type-1', number: null, documentDate: null, statusId: 'status-1',
      registerName: null, registerEntryNumber: null, registeredOn: null, isSigned: false, note: null,
    });
  });

  it('rejects whitespace as a value for a required requisite', () => {
    // Catches a production change that accepts spaces as a document number and stores a blank requisite.
    const schema = buildDocumentFormSchema(documentType({ requiresNumber: true }));

    const parsed = schema.safeParse({ ...emptyForm, number: '   ' });

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe('Вкажіть номер документа');
  });

  it('trims stored values and rejects a malformed date', () => {
    // Catches a production change that forwards untrimmed text or a free-form date to the IPC boundary.
    const schema = buildDocumentFormSchema(documentType({ requiresNumber: true, requiresDocumentDate: true }));

    const parsed = schema.parse({ ...emptyForm, number: ' НК-42 ', documentDate: '2026-08-14' });
    const malformed = schema.safeParse({ ...emptyForm, number: 'НК-42', documentDate: '14.08.2026' });

    expect(parsed.number).toBe('НК-42');
    expect(malformed.success).toBe(false);
    expect(malformed.error?.issues[0]?.message).toBe('Вкажіть дату у форматі РРРР-ММ-ДД');
  });

  it('fills the form from an existing document and keeps nulls as empty text', () => {
    // Catches a production change that renders "null" in an input or loses a saved requisite when editing.
    const defaults = documentFormDefaults({
      id: 'document-1', documentTypeId: 'type-1', documentTypeName: 'Накладна',
      number: 'НК-42', documentDate: '2026-08-14', statusId: 'status-2', statusName: 'Проведено',
      registerName: null, registerEntryNumber: null, registeredOn: null, isSigned: true, note: 'Примітка',
      createdAt: '2026-08-14T09:00:00.000Z', updatedAt: '2026-08-14T09:00:00.000Z',
    }, 'type-1');

    expect(defaults).toEqual({
      documentTypeId: 'type-1', number: 'НК-42', documentDate: '2026-08-14', statusId: 'status-2',
      registerName: '', registerEntryNumber: '', registeredOn: '', isSigned: true, note: 'Примітка',
    });
  });

  it('maps parsed values onto the create request shape', () => {
    // Catches a production change that sends a field the strict IPC schema does not declare.
    const request = documentFormValuesToRequest({
      documentTypeId: 'type-1', number: 'НК-42', documentDate: '2026-08-14', statusId: 'status-1',
      registerName: null, registerEntryNumber: null, registeredOn: null, isSigned: false, note: null,
    });

    expect(Object.keys(request).sort()).toEqual([
      'documentDate', 'documentTypeId', 'isSigned', 'note', 'number', 'registerEntryNumber', 'registerName', 'registeredOn', 'statusId',
    ]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run tests/unit/document-form-schema.test.ts`
Expected: FAIL — cannot resolve `document-form-schema`.

- [ ] **Step 3: Write the module**

Create `src/features/documents/model/document-form-schema.ts`:

```ts
import { z } from 'zod';
import type { DocumentDto, DocumentTypeDto } from '../../../shared/contracts';
import type { DocumentCreateRequest } from '../../../shared/schemas';

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

function blankTextToNull(value: string): string | null {
  const trimmedValue = value.trim();
  return trimmedValue.length === 0 ? null : trimmedValue;
}

function textField(isRequired: boolean, requiredMessage: string): z.ZodType<string | null, string> {
  return isRequired
    ? z.string().trim().min(1, requiredMessage).transform((value): string | null => value)
    : z.string().transform(blankTextToNull);
}

function dateField(isRequired: boolean, requiredMessage: string): z.ZodType<string | null, string> {
  return textField(isRequired, requiredMessage).refine(
    (value) => value === null || isoDatePattern.test(value),
    { message: 'Вкажіть дату у форматі РРРР-ММ-ДД' },
  );
}

export function buildDocumentFormSchema(documentType: DocumentTypeDto) {
  return z.strictObject({
    documentTypeId: z.string().min(1, 'Оберіть тип документа'),
    statusId: z.string().min(1, 'Оберіть статус документа'),
    number: textField(documentType.requiresNumber, 'Вкажіть номер документа'),
    documentDate: dateField(documentType.requiresDocumentDate, 'Вкажіть дату документа'),
    registerName: textField(documentType.requiresRegister, 'Вкажіть журнал реєстрації'),
    registerEntryNumber: textField(documentType.requiresRegisterEntryNumber, 'Вкажіть номер запису в журналі'),
    registeredOn: dateField(false, ''),
    isSigned: z.boolean(),
    note: textField(false, ''),
  });
}

export type DocumentFormSchema = ReturnType<typeof buildDocumentFormSchema>;

export type DocumentFormInput = z.input<DocumentFormSchema>;

export type DocumentFormValues = z.output<DocumentFormSchema>;

export function documentFormDefaults(
  document: DocumentDto | null,
  documentTypeId: string,
): DocumentFormInput {
  return {
    documentTypeId: document?.documentTypeId ?? documentTypeId,
    statusId: document?.statusId ?? '',
    number: document?.number ?? '',
    documentDate: document?.documentDate ?? '',
    registerName: document?.registerName ?? '',
    registerEntryNumber: document?.registerEntryNumber ?? '',
    registeredOn: document?.registeredOn ?? '',
    isSigned: document?.isSigned ?? false,
    note: document?.note ?? '',
  };
}

export function documentFormValuesToRequest(values: DocumentFormValues): DocumentCreateRequest {
  return {
    documentTypeId: values.documentTypeId,
    number: values.number,
    documentDate: values.documentDate,
    statusId: values.statusId,
    registerName: values.registerName,
    registerEntryNumber: values.registerEntryNumber,
    registeredOn: values.registeredOn,
    isSigned: values.isSigned,
    note: values.note,
  };
}
```

Dates are plain text inputs with an explicit `РРРР-ММ-ДД` format, not an Ant Design `DatePicker`: the string that crosses IPC is exactly what the database stores, and a text field keeps the tests free of a date-picker widget. The real calendar check stays in the domain, which already answers `DOCUMENT_DATE_INVALID` for 29 February in a non-leap year.

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm vitest run tests/unit/document-form-schema.test.ts`
Expected: PASS, all six tests.

- [ ] **Step 5: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/features/documents/model/document-form-schema.ts tests/unit/document-form-schema.test.ts
git commit -m "feat(documents): build the form schema from the document type"
```

---

## Task 6: The documents list screen

**Files:**
- Create: `src/features/documents/model/useDocumentSearch.ts`
- Create: `src/features/documents/model/document-search-params.ts`
- Create: `src/features/documents/ui/DocumentFilters.tsx`
- Create: `src/features/documents/pages/DocumentsPage.tsx`
- Create: `src/features/documents/routes.tsx`
- Create: `src/features/documents/index.ts`
- Modify: `src/renderer/app/router.tsx` (register `createDocumentRoutes`)
- Modify: `src/renderer/app/ApplicationShell.tsx` (add `documentsNavigationItem`)
- Test: `tests/renderer/documents-page.test.tsx`

**Interfaces:**
- Consumes: `useDocumentSearchQuery`, `DocumentsRendererError` (Task 4); `useDocumentTypes`, `useDocumentTypeStatuses` (Task 3); `useDebouncedCallback` and `NavigationItem` from `src/renderer/lib`.
- Produces:
  - `documentSearchParamsSchema` from `document-search-params.ts`.
  - `useDocumentSearch()` — reads route state via `getRouteApi('/documents')`, returns `{ enteredQuery, setEnteredQuery, filters, setFilter, page, setPage, pageSize, search }` where `setFilter<Key extends keyof DocumentFilterValues>(key: Key, value: DocumentFilterValues[Key]): void`.
  - `DocumentsPage()` — no props; calls `useDocumentSearch()` to read and update route search params.
  - `createDocumentRoutes<TParent extends AnyRoute>(parentRoute: TParent)` and `documentsNavigationItem: NavigationItem` from `src/features/documents/routes.tsx`.
  - `src/features/documents/index.ts` exporting `createDocumentRoutes`, `documentsNavigationItem`, and `invalidateDocument` (imported by other features).

> **Corrected on 2026-08-17.** `invalidateDocument` is not exported from `index.ts`: `docs/renderer-conformance-2026-08-17.md` found no caller outside `src/features/documents/api/document-api.ts` and `docs/rules/renderer.md` §3a forbids an export with no real cross-feature caller regardless of an anticipated future one — the same resolution this plan's own Task 2 correction in `2026-08-15-renderer-conformance.md` already applied to `invalidateInventory`. Add the export back in the change that introduces the first real importer (expected to be the operations wizard, per the design spec's rationale below).

> **Corrected on 2026-08-17.** This task's `DocumentsPage` never grew a creation button, so `useDocumentCreateMutation` (Task 4) has no caller here or anywhere else in `src` or `tests`. That is the same dropped-scope gap the design spec's §1.1/§3 correction notes record: not a bug in this task, a named follow-up. `useDocumentCreateMutation` and `documentFormDefaults`'s null-document branch (Task 5) stay in place as pre-existing groundwork for it.

- [ ] **Step 1: Write the failing test**

Create `tests/renderer/documents-page.test.tsx`. Reuse the jsdom preamble from `tests/renderer/inventory-page.test.tsx` verbatim — `window.getComputedStyle`, `matchMedia`, and `ResizeObserver` stubs — because Ant Design needs all three:

```tsx
// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app/App';
import type { AccountingApi, DocumentDto, DocumentTypeDto, DocumentTypeStatusDto, Result } from '../../src/shared/contracts';

const getComputedStyleWithoutPseudoElements = window.getComputedStyle;
window.getComputedStyle = ((element: Element) => getComputedStyleWithoutPseudoElements(element)) as typeof window.getComputedStyle;
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
});
class TestResizeObserver {
  public observe(): void { return undefined; }
  public unobserve(): void { return undefined; }
  public disconnect(): void { return undefined; }
}
Object.assign(globalThis, { ResizeObserver: TestResizeObserver });

const documentType: DocumentTypeDto = {
  id: 'type-1', name: 'Накладна', causesMovement: true,
  requiresNumber: true, requiresDocumentDate: true, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-15T10:00:00.000Z',
};

const routeStatuses: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-1', statusId: 'status-1', statusName: 'Чернетка', statusIsActive: true, sortOrder: 0, isFinal: false },
  { documentTypeId: 'type-1', statusId: 'status-2', statusName: 'Проведено', statusIsActive: true, sortOrder: 1, isFinal: true },
];

const documents: readonly DocumentDto[] = [
  {
    id: 'document-1', documentTypeId: 'type-1', documentTypeName: 'Накладна', number: 'НК-42',
    documentDate: '2026-08-14', statusId: 'status-1', statusName: 'Чернетка', registerName: 'Журнал вхідних',
    registerEntryNumber: '17', registeredOn: '2026-08-14', isSigned: false, note: null,
    createdAt: '2026-08-14T09:00:00.000Z', updatedAt: '2026-08-14T09:00:00.000Z',
  },
  {
    id: 'document-2', documentTypeId: 'type-1', documentTypeName: 'Накладна', number: null,
    documentDate: null, statusId: 'status-2', statusName: 'Проведено', registerName: null,
    registerEntryNumber: null, registeredOn: null, isSigned: true, note: null,
    createdAt: '2026-08-13T09:00:00.000Z', updatedAt: '2026-08-13T09:00:00.000Z',
  },
];

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installApi(overrides: {
  readonly documents?: Partial<AccountingApi['documents']>;
  readonly documentTypes?: Partial<AccountingApi['documentTypes']>;
}): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: { search: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })), getCard: vi.fn() },
      operations: {}, operationTypes: {}, references: {}, data: {},
      documents: {
        list: vi.fn(async () => ok({ items: documents, total: documents.length, limit: 20, offset: 0 })),
        getCard: vi.fn(), create: vi.fn(), update: vi.fn(), setStatus: vi.fn(), setSigned: vi.fn(), link: vi.fn(),
        ...overrides.documents,
      },
      documentTypes: {
        list: vi.fn(async () => ok([documentType])),
        listStatuses: vi.fn(async () => ok(routeStatuses)),
        create: vi.fn(), rename: vi.fn(), setRequiredFields: vi.fn(), setCausesMovement: vi.fn(),
        setStatusRoute: vi.fn(), setStatusFinality: vi.fn(), deactivate: vi.fn(),
        ...overrides.documentTypes,
      },
    } as unknown as AccountingApi,
  });
}

function renderDocumentsPage(): void {
  render(<App history={createMemoryHistory({ initialEntries: ['/documents'] })} />);
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('documents list page', () => {
  it('debounces the text search and omits empty filters from the request', async () => {
    // Catches a production change that searches on every keystroke or sends empty strings the strict IPC schema rejects.
    const list = vi.fn(async () => ok({ items: documents, total: 2, limit: 20, offset: 0 }));
    installApi({ documents: { list } });
    renderDocumentsPage();

    const searchField = await screen.findByRole('searchbox', { name: 'Пошук документів' });
    await userEvent.type(searchField, 'НК');
    expect(list).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: 'НК', limit: 20, offset: 0 }));
  });

  it('enables the status filter only after a type is chosen and resets it when the type changes', async () => {
    // Catches a production change that keeps a status from another type's route and silently returns nothing.
    const list = vi.fn(async () => ok({ items: documents, total: 2, limit: 20, offset: 0 }));
    installApi({
      documents: { list },
      documentTypes: { list: vi.fn(async () => ok([documentType, { ...documentType, id: 'type-2', name: 'Акт' }])) },
    });
    renderDocumentsPage();

    expect(await screen.findByRole('combobox', { name: 'Статус' })).toBeDisabled();
    await userEvent.click(screen.getByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByText('Накладна'));
    await userEvent.click(await screen.findByRole('combobox', { name: 'Статус' }));
    await userEvent.click(await screen.findByText('Проведено'));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', documentTypeId: 'type-1', statusId: 'status-2', limit: 20, offset: 0 }));

    await userEvent.click(screen.getByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByText('Акт'));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', documentTypeId: 'type-2', limit: 20, offset: 0 }));
  });

  it('sends the register filter as its own field', async () => {
    // Catches a production change that folds the register into the free-text query.
    const list = vi.fn(async () => ok({ items: [documents[0]], total: 1, limit: 20, offset: 0 }));
    installApi({ documents: { list } });
    renderDocumentsPage();

    await userEvent.type(await screen.findByRole('textbox', { name: 'Журнал реєстрації' }), 'вхідн');
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', registerName: 'вхідн', limit: 20, offset: 0 }));
  });

  it('renders missing number and date as a dash and shows the signed flag', async () => {
    // Catches a production change that renders "null" for requisites the document type does not require.
    installApi({});
    renderDocumentsPage();

    expect(await screen.findByText('НК-42')).toBeTruthy();
    const secondRow = screen.getAllByRole('row')[2];
    expect(secondRow.textContent).toContain('—');
    expect(screen.getByLabelText('Документ підписано')).toBeTruthy();
  });

  it('renders loading, empty and typed error outcomes without retrying', async () => {
    // Catches a production change that hides query lifecycle outcomes or silently retries storage failures.
    const list = vi.fn(async (): Promise<Result<{ readonly items: readonly DocumentDto[]; readonly total: number; readonly limit: number; readonly offset: number }>> => ({
      ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
    }));
    installApi({ documents: { list } });
    renderDocumentsPage();

    expect(await screen.findByText('Сховище недоступне')).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('requests the next page and returns to the first page when a filter changes', async () => {
    // Catches a production change that leaves the user on a stale offset after narrowing the result.
    const list = vi.fn(async ({ offset = 0 }: { readonly offset?: number }) => ok({
      items: offset === 20 ? [documents[1]] : [documents[0]], total: 21, limit: 20, offset,
    }));
    installApi({ documents: { list } });
    renderDocumentsPage();

    expect(await screen.findByText('НК-42')).toBeTruthy();
    await userEvent.click(screen.getByTitle('Наступна сторінка'));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', limit: 20, offset: 20 }));

    await userEvent.type(screen.getByRole('textbox', { name: 'Журнал реєстрації' }), 'вхідн');
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', registerName: 'вхідн', limit: 20, offset: 0 }));
  });

  it('opens the document card from a row', async () => {
    // Catches a production change that breaks navigation from the list to the card, or that keeps
    // filters and page in the component instead of the route and loses them on the way back.
    const list = vi.fn(async ({ offset = 0 }: { readonly offset?: number }) => ok({
      items: offset === 20 ? [documents[1]] : [documents[0]], total: 21, limit: 20, offset,
    }));
    installApi({
      documents: {
        list,
        getCard: vi.fn(async () => ok({ ...documents[1], linkedDocuments: [], linkedOperations: [] })),
      },
    });
    const history = createMemoryHistory({ initialEntries: ['/documents'] });
    render(<App history={history} />);

    await userEvent.type(await screen.findByRole('textbox', { name: 'Журнал реєстрації' }), 'вхідн');
    await waitFor(() => expect(Object.fromEntries(new URLSearchParams(history.location.search))).toMatchObject({ registerName: 'вхідн' }));
    await userEvent.click(screen.getByTitle('Наступна сторінка'));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', registerName: 'вхідн', limit: 20, offset: 20 }));

    await userEvent.click(screen.getAllByRole('row')[1]);
    expect(await screen.findByRole('heading', { name: 'Накладна' })).toBeTruthy();
    history.back();

    expect(await screen.findByRole('textbox', { name: 'Журнал реєстрації' })).toHaveValue('вхідн');
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', registerName: 'вхідн', limit: 20, offset: 20 }));
  });
});
```

The last test needs Task 7's card. Write it now and expect it to stay red until Task 7 — mark it `it.skip` at the end of this task with the comment `// Unskipped in Task 7 once the card exists.` and unskip it there.

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run tests/renderer/documents-page.test.tsx`
Expected: FAIL — the route renders the welcome page, so `Пошук документів` is never found.

- [ ] **Step 3: Write the search params schema and the search state hook**

Create `src/features/documents/model/document-search-params.ts`:

```ts
import { z } from 'zod';

function optionalFilterText() {
  return z.string().trim().min(1).optional().catch(undefined);
}

export const documentSearchParamsSchema = z.object({
  query: z.string().catch('').default(''),
  documentTypeId: optionalFilterText(),
  statusId: optionalFilterText(),
  registerName: optionalFilterText(),
  dateFrom: optionalFilterText(),
  dateTo: optionalFilterText(),
  completion: z.enum(['UNFINISHED', 'FINAL']).optional().catch(undefined),
  page: z.coerce.number().int().positive().catch(1).default(1),
});

export type DocumentSearchParams = z.infer<typeof documentSearchParamsSchema>;
```

An empty or hand-edited filter fails `min(1)` and falls back to `undefined` through `.catch(…)` — the value `buildSearchParameters` below needs to keep it out of the request, for the same reason §5 of the design spec keeps an empty filter out of `documents.list`: `strictObject` only accepts declared fields, and an empty `registerName` would otherwise mean "filter by an empty register" rather than "no register filter".

Create `src/features/documents/model/useDocumentSearch.ts`, following `useInventorySearch`: the route owns the query, the six filters and the page, and the hook keeps only the text being typed before the debounce fires.

```ts
import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useDebouncedCallback } from '../../../renderer/lib/use-debounced-callback';
import { useDocumentSearchQuery, type DocumentSearchParameters } from '../api/document-api';

const documentsRoute = getRouteApi('/documents');
const documentsPageSize = 20;
const documentSearchDelayMilliseconds = 300;

export type DocumentFilterValues = {
  readonly documentTypeId: string | null;
  readonly statusId: string | null;
  readonly registerName: string;
  readonly dateFrom: string;
  readonly dateTo: string;
  readonly completion: 'UNFINISHED' | 'FINAL' | null;
};

function filterValuesFromParams(params: ReturnType<typeof documentsRoute.useSearch>): DocumentFilterValues {
  return {
    documentTypeId: params.documentTypeId ?? null,
    statusId: params.statusId ?? null,
    registerName: params.registerName ?? '',
    dateFrom: params.dateFrom ?? '',
    dateTo: params.dateTo ?? '',
    completion: params.completion ?? null,
  };
}

function buildSearchParameters(params: ReturnType<typeof documentsRoute.useSearch>, offset: number): DocumentSearchParameters {
  return {
    query: params.query,
    ...(params.documentTypeId ? { documentTypeId: params.documentTypeId } : {}),
    ...(params.statusId ? { statusId: params.statusId } : {}),
    ...(params.registerName ? { registerName: params.registerName } : {}),
    ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
    ...(params.dateTo ? { dateTo: params.dateTo } : {}),
    ...(params.completion ? { completion: params.completion } : {}),
    limit: documentsPageSize,
    offset,
  };
}

export function useDocumentSearch() {
  const { query, page, documentTypeId, statusId, registerName, dateFrom, dateTo, completion } = documentsRoute.useSearch();
  const navigate = documentsRoute.useNavigate();
  const [enteredQuery, setEnteredQuery] = useState(query);

  useEffect(() => {
    setEnteredQuery(query);
  }, [query]);

  useDebouncedCallback(
    () => {
      if (enteredQuery !== query) {
        navigate({ search: (current) => ({ ...current, query: enteredQuery, page: 1 }) });
      }
    },
    documentSearchDelayMilliseconds,
    [enteredQuery],
  );

  function setFilter<Key extends keyof DocumentFilterValues>(key: Key, value: DocumentFilterValues[Key]): void {
    const nextValue = value === null || value === '' ? undefined : value;
    navigate({
      search: (current) => ({
        ...current,
        ...(key === 'documentTypeId' ? { statusId: undefined } : {}),
        [key]: nextValue,
        page: 1,
      }),
    });
  }

  const params = { query, page, documentTypeId, statusId, registerName, dateFrom, dateTo, completion };
  const offset = (page - 1) * documentsPageSize;
  const search = useDocumentSearchQuery(buildSearchParameters(params, offset));

  return {
    enteredQuery,
    setEnteredQuery,
    filters: filterValuesFromParams(params),
    setFilter,
    page,
    setPage: (nextPage: number) => navigate({ search: (current) => ({ ...current, page: nextPage }) }),
    pageSize: documentsPageSize,
    search,
  };
}
```

`DocumentFilterValues` keeps the same `null`/`''`-based shape it always had, so `DocumentFilters` (Step 4) and `useDocumentTypeStatuses(documentTypeId: string | null)` (Task 3) need no changes; only this hook converts at the boundary between the route's `undefined`-based `DocumentSearchParams` and the component-facing filter values.

The `useEffect` is what makes the back button restore a typed-but-not-yet-applied query, exactly as it does for inventory. The status reset on type change (§5 of the design spec) survives as the one special case inside `setFilter`.

The register field, and every other filter besides the free-text query, is not debounced: `setFilter` writes through to the route immediately, which is why the test in Step 1 can assert the request right after typing. Only the free-text query goes through `useDebouncedCallback`, because it is the one field a user fills in by typing continuously.

- [ ] **Step 4: Write the filters component**

Create `src/features/documents/ui/DocumentFilters.tsx`:

```tsx
import { Input, Select, Space } from 'antd';
import { useDocumentTypeStatuses, useDocumentTypes } from '../../document-types';
import type { DocumentFilterValues } from '../model/useDocumentSearch';

type DocumentFiltersProps = {
  readonly filters: DocumentFilterValues;
  readonly setFilter: <Key extends keyof DocumentFilterValues>(key: Key, value: DocumentFilterValues[Key]) => void;
};

export function DocumentFilters({ filters, setFilter }: DocumentFiltersProps) {
  const documentTypes = useDocumentTypes();
  const statuses = useDocumentTypeStatuses(filters.documentTypeId);

  return (
    <Space size="middle" wrap>
      <Select
        aria-label="Тип документа"
        allowClear
        placeholder="Тип документа"
        value={filters.documentTypeId}
        options={(documentTypes.data ?? []).map((type) => ({ value: type.id, label: type.name }))}
        onChange={(value) => setFilter('documentTypeId', value ?? null)}
      />
      <Select
        aria-label="Статус"
        allowClear
        disabled={filters.documentTypeId === null}
        placeholder={filters.documentTypeId === null ? 'Спершу оберіть тип документа' : 'Статус'}
        value={filters.statusId}
        options={(statuses.data ?? []).map((status) => ({ value: status.statusId, label: status.statusName }))}
        onChange={(value) => setFilter('statusId', value ?? null)}
      />
      <Input
        aria-label="Журнал реєстрації"
        placeholder="Журнал реєстрації"
        value={filters.registerName}
        onChange={(event) => setFilter('registerName', event.target.value)}
      />
      <Input
        aria-label="Дата з"
        placeholder="РРРР-ММ-ДД"
        value={filters.dateFrom}
        onChange={(event) => setFilter('dateFrom', event.target.value)}
      />
      <Input
        aria-label="Дата до"
        placeholder="РРРР-ММ-ДД"
        value={filters.dateTo}
        onChange={(event) => setFilter('dateTo', event.target.value)}
      />
      <Select
        aria-label="Завершеність"
        allowClear
        placeholder="Завершеність"
        value={filters.completion}
        options={[
          { value: 'UNFINISHED', label: 'Без завершального статусу' },
          { value: 'FINAL', label: 'У завершальному статусі' },
        ]}
        onChange={(value) => setFilter('completion', value ?? null)}
      />
    </Space>
  );
}
```

- [ ] **Step 5: Write the page**

Create `src/features/documents/pages/DocumentsPage.tsx` following `InventoryPage` exactly in structure: a `DocumentsPage()` component with a `section` and an `h1` «Документи», the search input labelled `Пошук документів`, `DocumentFilters`, loading text «Завантаження документів…», an `Alert` for a typed error, `Empty` with «Документи не знайдено», and an Ant `Table` with `rowKey="id"`. It calls `useDocumentSearch()` without arguments — the hook reads route state internally via `getRouteApi('/documents')` and provides state accessors and updaters that map to route search-param changes.

Columns, in order: номер (`value ?? '—'`), тип (`documentTypeName`), дата документа (`value ?? '—'`), статус (`statusName`), журнал (`registerName ?? '—'`), «підписано», оновлено (`updatedAt`). The signed column renders a `Tag`:

```tsx
{
  title: 'Підписано',
  render: (_: unknown, document: DocumentDto) => (
    document.isSigned
      ? <Tag color="green" aria-label="Документ підписано">Так</Tag>
      : <Tag color="orange" aria-label="Документ не підписано">Ні</Tag>
  ),
}
```

Rows open the card exactly as `InventoryPage` does: `onRow` with `tabIndex`, an `aria-label` «Відкрити картку документа …; натисніть Enter або Пробіл», the nested-control guard in `onKeyDown`, and `onClick: () => navigate({ to: '/documents/$documentId', params: { documentId: document.id } })` — no `openDocumentCard` prop. Pagination uses `page`, `pageSize`, `total` from the query and `showSizeChanger: false`; changing the page calls `setPage`, which now writes through to the route.

Update `src/features/documents/index.ts` (created in Task 4) to add route factory and navigation item:

```ts
export { createDocumentRoutes, documentsNavigationItem } from './routes';
export { invalidateDocument } from './api/document-api';
```

- [ ] **Step 6: Give the feature its own routes and publish the navigation item**

Create `src/features/documents/routes.tsx`, mirroring `src/features/inventory/routes.tsx`:

```tsx
import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { documentSearchParamsSchema } from './model/document-search-params';
import { DocumentsPage } from './pages/DocumentsPage';

export const documentsNavigationItem: NavigationItem = {
  key: 'documents',
  label: 'Документи',
  path: '/documents',
};

export function createDocumentRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const listRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/documents',
    validateSearch: documentSearchParamsSchema,
    component: DocumentsPage,
  });

  return [listRoute] as const;
}
```

Task 7 extends this factory with the `/documents/$documentId` card route, exactly as `createInventoryRoutes` carries both routes for inventory.

Add to `src/features/documents/index.ts`:

```ts
export { createDocumentRoutes, documentsNavigationItem } from './routes';
```

In `src/renderer/app/router.tsx`, add documents to the route tree next to inventory:

```tsx
const routeTree = rootRoute.addChildren([
  homeRoute,
  ...createInventoryRoutes(rootRoute),
  ...createDocumentRoutes(rootRoute),
]);
```

In `src/renderer/app/ApplicationShell.tsx`, replace the placeholder documents entry in `navigationItems` — `{ key: 'documents', label: 'Документи', path: null }` — with `documentsNavigationItem`. The icon map already has a `documents` entry, so nothing else in the shell changes.

- [ ] **Step 7: Run the tests to verify they pass**

Run: `pnpm vitest run tests/renderer/documents-page.test.tsx`
Expected: PASS for every test except the skipped card-navigation one.

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx`
Expected: PASS — the menu change must not break inventory navigation or its routing test.

- [ ] **Step 8: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/features/documents src/renderer/app tests/renderer/documents-page.test.tsx
git commit -m "feat(documents): add the documents list screen"
```

---

## Task 7: The document card

> **Superseded in part**, same as Task 6: the card is reached through the feature's own `/documents/$documentId` route; the page reads `documentId` via `getRouteApi('/documents/$documentId').useParams()`. Links to other documents use `Link` or `useNavigate`, never a prop threaded from the shell.

**Files:**
- Create: `src/features/documents/ui/DocumentForm.tsx`
- Create: `src/features/documents/pages/DocumentCardPage.tsx`
- Modify: `src/features/documents/index.ts`
- Modify: `src/features/documents/routes.tsx`
- Modify: `tests/renderer/documents-page.test.tsx` (unskip the navigation test)
- Test: `tests/renderer/document-card-page.test.tsx`

**Interfaces:**
- Consumes: `useDocumentCardQuery`, `useDocumentUpdateMutation`, `useDocumentStatusMutation`, `useDocumentSignedMutation`, `useDocumentLinkMutation`, `DocumentsRendererError` (Task 4); `buildDocumentFormSchema`, `documentFormDefaults`, `documentFormValuesToRequest` (Task 5); `useDocumentTypes`, `useDocumentTypeStatuses` (Task 3); `formatQuantity` (Task 1).
- Produces: `DocumentCardPage()` — no props; reads `documentId` via `getRouteApi('/documents/$documentId').useParams()` — and `DocumentForm`, exported from `src/features/documents/index.ts`.

> **Corrected on 2026-08-17.** `DocumentForm` here only ever renders bound to an existing `DocumentCardDto` (`document={document}` from `DocumentCardPage`). The null-document branch `documentFormDefaults(document: DocumentDto | null, documentTypeId: string)` supports — a form for a document that does not exist yet — has no caller: this task never grew a route or page that mounts `DocumentForm` without a loaded card. Same dropped-scope follow-up as Task 6's note above and the design spec's §1.1/§3 notes; the branch stays as prepared groundwork.

- [ ] **Step 1: Write the failing test**

Create `tests/renderer/document-card-page.test.tsx` with the same jsdom preamble and `installApi` helper as Task 6 (copy them; the two files are read independently), a card fixture with one linked document and one linked operation, and these tests:

```tsx
const documentCard: DocumentCardDto = {
  id: 'document-1', documentTypeId: 'type-1', documentTypeName: 'Накладна', number: 'НК-42',
  documentDate: '2026-08-14', statusId: 'status-1', statusName: 'Чернетка', registerName: 'Журнал вхідних',
  registerEntryNumber: '17', registeredOn: '2026-08-14', isSigned: false, note: null,
  createdAt: '2026-08-14T09:00:00.000Z', updatedAt: '2026-08-14T09:00:00.000Z',
  linkedDocuments: [{
    id: 'document-2', documentTypeId: 'type-1', documentTypeName: 'Накладна', number: 'НК-43',
    documentDate: '2026-08-15', statusId: 'status-2', statusName: 'Проведено', registerName: null,
    registerEntryNumber: null, registeredOn: null, isSigned: true, note: null,
    createdAt: '2026-08-15T09:00:00.000Z', updatedAt: '2026-08-15T09:00:00.000Z',
  }],
  linkedOperations: [{
    id: 'operation-1', operationTypeId: 'receipt-external', operationTypeName: 'Надходження ззовні',
    state: 'POSTED', operationDate: '2026-08-14', note: null,
    lines: [{ inventoryItemId: 'inventory-1', inventoryNumber: 'INV-1', inventoryName: 'Ноутбук', unit: 'шт.', quantityMilli: 2500 }],
  }],
};

describe('document card page', () => {
  it('shows requisites, registration, links and related operations with the operation type name', async () => {
    // Catches a production change that omits linked records or leaks the raw movement primitive as copy.
    installApi({ documents: { getCard: vi.fn(async () => ok(documentCard)) } });
    renderDocumentCard();

    expect(await screen.findByRole('heading', { name: 'Накладна НК-42' })).toBeTruthy();
    expect(screen.getByText('Журнал вхідних')).toBeTruthy();
    expect(screen.getByText('НК-43')).toBeTruthy();
    expect(screen.getByText('Надходження ззовні')).toBeTruthy();
    expect(screen.getByText('2,5 шт.')).toBeTruthy();
    expect(screen.queryByText(/INCOMING/)).toBeNull();
  });

  it('offers every status of the route, marks the final one, and posts the chosen transition', async () => {
    // Catches a production change that blocks transitions in the renderer and turns a registry of facts into a workflow engine.
    const setStatus = vi.fn(async () => ok({ ...documentCard, statusId: 'status-2', statusName: 'Проведено' }));
    installApi({ documents: { getCard: vi.fn(async () => ok(documentCard)), setStatus } });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Статус документа' }));
    expect(await screen.findByText('Проведено')).toBeTruthy();
    expect(screen.getByLabelText('Завершальний статус')).toBeTruthy();
    await userEvent.click(screen.getByText('Проведено'));
    await waitFor(() => expect(setStatus).toHaveBeenCalledWith('document-1', 'status-2'));
  });

  it('toggles the signed flag without blocking anything else', async () => {
    // Catches a production change that makes the signed flag a precondition instead of a warning.
    const setSigned = vi.fn(async () => ok({ ...documentCard, isSigned: true }));
    installApi({ documents: { getCard: vi.fn(async () => ok(documentCard)), setSigned } });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('switch', { name: 'Підписано' }));
    await waitFor(() => expect(setSigned).toHaveBeenCalledWith({ id: 'document-1', isSigned: true }));
    expect(screen.getByRole('combobox', { name: 'Статус документа' })).not.toBeDisabled();
  });

  it('requires only the requisites the document type marks as required', async () => {
    // Catches a production change that hard-codes required fields instead of reading the type configuration.
    installApi({
      documents: { getCard: vi.fn(async () => ok({ ...documentCard, number: null })), update: vi.fn(async () => ok({ document: documentCard, warnings: [] })) },
      documentTypes: { list: vi.fn(async () => ok([{ ...documentType, requiresNumber: true, requiresRegister: false }])) },
    });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('button', { name: 'Зберегти зміни' }));
    expect(await screen.findByText('Вкажіть номер документа')).toBeTruthy();
    expect(screen.queryByText('Вкажіть журнал реєстрації')).toBeNull();
  });

  it('keeps entered values and shows a Ukrainian message after a failed save', async () => {
    // Catches a production change that resets the form after an expected mutation failure.
    installApi({
      documents: {
        getCard: vi.fn(async () => ok(documentCard)),
        update: vi.fn(async () => ({ ok: false, error: { code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE', message: 'Статус не належить типу документа' } })),
      },
    });
    renderDocumentCard();

    const noteField = await screen.findByRole('textbox', { name: 'Примітка' });
    await userEvent.type(noteField, 'Чернетка після відмови');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

    expect(await screen.findByText('Статус не належить типу документа')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Примітка' }) as HTMLInputElement).value).toBe('Чернетка після відмови');
  });

  it('shows the duplicate warning after a successful save without undoing it', async () => {
    // Catches a production change that treats a warning as a failure and hides the saved document.
    installApi({
      documents: {
        getCard: vi.fn(async () => ok(documentCard)),
        update: vi.fn(async () => ok({
          document: documentCard,
          warnings: [{ code: 'POSSIBLE_DUPLICATE_DOCUMENT', message: 'Можливий дублікат документа' }],
        })),
      },
    });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('button', { name: 'Зберегти зміни' }));
    expect(await screen.findByText('Можливий дублікат документа')).toBeTruthy();
  });

  it('excludes the open document from the link picker', async () => {
    // Catches a production change that lets a document be linked to itself.
    const link = vi.fn(async () => ok(undefined));
    installApi({
      documents: {
        getCard: vi.fn(async () => ok(documentCard)), link,
        list: vi.fn(async () => ok({ items: [documentCard, documentCard.linkedDocuments[0]], total: 2, limit: 20, offset: 0 })),
      },
    });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Зв’язати з документом' }));
    expect(screen.queryByText('НК-42')).toBeNull();
    await userEvent.click(await screen.findByText('НК-43'));
    await waitFor(() => expect(link).toHaveBeenCalledWith({ sourceDocumentId: 'document-1', targetDocumentId: 'document-2' }));
  });
});
```

`renderDocumentCard` renders `<MemoryRouter initialEntries={['/documents/document-1']}><App /></MemoryRouter>`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm vitest run tests/renderer/document-card-page.test.tsx`
Expected: FAIL — no card route, so the heading is never found.

- [ ] **Step 3: Write the form**

Create `src/features/documents/ui/DocumentForm.tsx` modelled on `InventoryForm`: React Hook Form with `zodResolver(buildDocumentFormSchema(documentType))`, Ant `Form layout="vertical"` for layout only, `Controller` per field, and the same `useRef` guard that keeps a dirty form intact when a background refresh delivers a new `updatedAt`.

Fields and labels, in order: «Тип документа» (`Select`, disabled while editing an existing document — the type decides the schema and the status route, and changing it on a saved document is a different operation this iteration does not offer), «Номер документа», «Дата документа», «Журнал реєстрації», «Номер запису в журналі», «Дата реєстрації», «Примітка». The submit button reads «Зберегти зміни».

The resolver schema is rebuilt whenever the selected type changes:

```tsx
const documentType = documentTypes.data?.find((type) => type.id === selectedDocumentTypeId) ?? null;
const schema = useMemo(() => (documentType ? buildDocumentFormSchema(documentType) : null), [documentType]);
```

Render nothing but a loading line until `documentType` is known — the schema is not knowable before it.

- [ ] **Step 4: Write the card page**

Create `src/features/documents/pages/DocumentCardPage.tsx` with, in order:

1. `Typography.Title level={1}` reading `` `${card.documentTypeName} ${card.number ?? ''}`.trim() ``.
2. A status row: `Select` labelled «Статус документа», options from `useDocumentTypeStatuses(card.documentTypeId)` ordered by `sortOrder`, each final status carrying `aria-label="Завершальний статус"` on its tag; choosing an option calls the status mutation. When the route is empty, render «Для цього типу не налаштовано статусів» instead of the select.
3. A `Switch` labelled «Підписано» bound to the signed mutation, and, when the document is unsigned, a `Tag` «Підписи не зібрано».
4. `DocumentForm` with the update mutation; on success show the warnings from `DocumentSaveDto` as an `Alert` per warning message.
5. «Пов'язані документи» — a list of `linkedDocuments` with links to their cards, plus a `Select` labelled «Зв'язати з документом» whose options come from a document search excluding `card.id`.
6. «Пов'язані операції» — for each entry the operation type name, date, and its lines rendered as `` `${line.inventoryNumber} · ${line.inventoryName} · ${formatQuantity(line.quantityMilli, line.unit)}` ``.

Extend `src/features/documents/routes.tsx`'s `createDocumentRoutes` (from Task 6) with the card route, exactly as `createInventoryRoutes` carries both routes for inventory:

```tsx
const cardRoute = createRoute({
  getParentRoute: () => parentRoute,
  path: '/documents/$documentId',
  component: DocumentCardPage,
});

return [listRoute, cardRoute] as const;
```

Ensure `DocumentCardPage` is imported from `./pages/DocumentCardPage`.

- [ ] **Step 5: Unskip the navigation test from Task 6**

Remove `.skip` from the «opens the document card from a row» test in `tests/renderer/documents-page.test.tsx` and delete the `// Unskipped in Task 7 …` comment.

- [ ] **Step 6: Run the tests to verify they pass**

Run: `pnpm vitest run tests/renderer/document-card-page.test.tsx tests/renderer/documents-page.test.tsx`
Expected: PASS, every test, nothing skipped.

- [ ] **Step 7: Run the full gate and commit**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/features/documents src/renderer/app tests/renderer
git commit -m "feat(documents): add the document card screen"
```

---

## Task 8: Verify the block against the specification

No new behaviour. This task proves the block is done and leaves the repository tidy.

> **Exception recorded on 2026-08-17.** "No new behaviour" held for nine of ten criteria. Verifying criterion 9 ("Помилка будь-якого каналу показується українським текстом") against the running code found it literally false: `DocumentCardPage.tsx` (Task 7) rendered only `update.error`; `setStatus`, `setSigned` and `link` failures were swallowed even though `document-api.ts` (Task 4) already built a Ukrainian `DocumentsRendererError` message for each — unreachable dead code, not a deliberate omission. This is CLAUDE.md non-negotiable #6 ("never a swallowed exception") violated by the shipped code, not a style question, so Step 1's own instruction to close a real gap before continuing extended to a small, scoped production fix: a shared `mutationErrorMessage` helper and one `Alert` per mutation, matching the existing `InventoryForm`/`InventoryCardPage` error-display idiom. Reviewed and approved as a task-review finding; ratified here as the plan's own record of the exception, its reason and its scope. Revisit condition: none — this closes the gap permanently, it does not defer it.

**Files:**
- Modify: `docs/architecture.md` (renderer section)
- Verify: everything built in Tasks 1-7

**Interfaces:**
- Produces: a documented renderer structure and a green gate.

- [ ] **Step 1: Check every acceptance criterion from the spec**

Walk §12 of `docs/superpowers/specs/2026-08-15-documents-screen-design.md`, all ten criteria, against the running application (`pnpm start`) or the tests that cover them. Write down which test covers each criterion. Any criterion with no cover is a missing test — add it before continuing.

- [ ] **Step 2: Check the architectural boundaries mechanically**

```bash
grep -rn "src/domain" src/features && echo "VIOLATION: renderer imports the domain zone"
grep -rn "accountingApi.documentTypes" src/features/documents && echo "VIOLATION: documents bypasses the document-types feature"
grep -rn "renderer/app" src/features && echo "VIOLATION: a feature imports the shell"
grep -rn "features/inventory/lib/formatQuantity" src tests && echo "VIOLATION: the moved module is still referenced"
```

Expected: no output from any of the four commands.

- [ ] **Step 3: Document the renderer structure**

In `docs/architecture.md`, in the renderer section, add a short paragraph: the renderer is organised by business capability; `document-types` is read-only in this iteration and grows a `ui` segment when the accounting settings screen (§8.5) arrives; `renderer/lib` holds leaf presentation modules shared by features, and features never import from `renderer/app`.

- [ ] **Step 4: Run the full gate one last time**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add docs/architecture.md
git commit -m "docs: describe the renderer structure after the documents screen"
```

---

## Self-review notes

**Spec coverage.** §1.1 list → Task 6; card → Task 7; form from configuration → Tasks 5 and 7; status route and signed flag → Task 7; links and related operations → Task 7; register filter → Task 2; routes and menu → Task 6. §6.1 (shared formatter) → Task 1. §9 (keys and invalidation) → Task 4. §11 (tests) → distributed across every task. §12 (acceptance) → Task 8.

**Known sequencing.** Task 6 writes one test that cannot pass until Task 7; it is skipped at the end of Task 6 and unskipped in Task 7. This is deliberate and stated in both tasks — a reviewer seeing a skipped test elsewhere should treat it as a defect.

**Naming consistency.** `formatQuantity`, `buildDocumentFormSchema`, `documentFormDefaults`, `documentFormValuesToRequest`, `useDocumentSearch`, `useDocumentSearchQuery`, `useDocumentCardQuery`, `useDocumentCreateMutation`, `useDocumentUpdateMutation`, `useDocumentStatusMutation`, `useDocumentSignedMutation`, `useDocumentLinkMutation`, `invalidateDocument`, `useDocumentTypes`, `useDocumentTypeStatuses` are used with the same spelling in every task that mentions them.
