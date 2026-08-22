# Створення картки майна з початковим залишком — план виконання

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** дати застосунку перший шлях створення — форму «Створити майно», яка зберігає картку і, за вибором користувача, одразу створює операцію надходження (чернетку або проведену).

**Підхід:** уся робота в рендерері, крім однієї зміни контракту пошуку документів. Форма — окремий маршрут `/inventory/new` з одним `useForm` і розвилкою `entry: CARD_ONLY | WITH_BALANCE`. Збереження двофазне (рішення 23): спершу `inventory.create`, потім `operations.post`; фаза читається з `data` мутації картки, тому повторна спроба фізично не може створити картку вдруге. Два нові канали рендерера отримують дві мінімальні фічі-обгортки за прецедентом `document-types`.

**Стек:** TypeScript, React 19, Ant Design 6, TanStack Query і Router, React Hook Form, Zod, Vitest + Testing Library, better-sqlite3.

**Спека:** `docs/spec.md` §8.2.1 (форма й розвилка), §4.1 і §4.3–4.5 (реквізити, кількість, отримувач, правила руху), §6.2 (склад операції), §8.7 (порожні стани й глухі кути), §9 (перевірки й повідомлення), рішення 22, 23, 24 у §12, критерії приймання §15.5 і §15.6. Дизайн узгоджено в брейнштормі 22.08.2026; окремого документа дизайну немає свідомо — `CLAUDE.md` і `docs/superpowers/plans/README.md` забороняють четвертий документ, що уточнює спеку, тож цей план і є артефактом, а чинні рішення після виконання переїжджають у `docs/architecture.md`.

## Global Constraints

- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test` — усі три чисті.
- Ціла арифметика: кількість — ціле × 1000, гроші — копійки. Жодного float у `domain`, `application`, `infrastructure`; перетворення лише на межі UI і покрите тестом.
- Кожен канал IPC: власний контракт, `z.strictObject`, перевірка відправника. Валідації в рендерері недостатньо ніколи.
- Рендерер не має привілейованого доступу: лише типізований preload API. `api`-сегмент фічі — єдине місце, що торкається `window.accountingApi`.
- Ключі кешу приватні для фічі. Жодна фіча не інвалідує чужого ключа; крос-фічевий імпорт лише через `index.ts`.
- Українська для кожного рядка, який бачить користувач; текст живе поруч із фічею, яка ним володіє.
- React Hook Form — єдиний рушій форм; валідація через `@hookform/resolvers/zod`. `rules` і `Form.List` Ant Design не використовуються.
- Невдале збереження ніколи не скидає введених значень (`docs/rules/renderer.md` §5).
- Порожній необов'язковий текст стає `null` перед перетином IPC, ніколи `''`.
- Маршрути пишуться літералами; `useSearch`/`useParams` — лише в `pages/` і `model/`.
- Жодного селектора на `.ant-*`; кольори — з токенів теми; стилі фічі — у колокованому CSS Module.
- Тести: мок рівно на одній межі — `window.accountingApi`; справжній роутер із `createMemoryHistory`; запит по ролі й доступній назві; один тест — одна поведінка, з коментарем `// Catches a production change that …`.

---

## Структура файлів

**Змінюються (бекенд, одна зміна контракту):**

- `src/shared/schemas.ts` — `documentSearchRequestSchema`: `documentTypeId` → `documentTypeIds?: string[]`.
- `src/application/ports/catalog-repositories.ts` — те саме поле в `DocumentSearch`.
- `src/application/use-cases/documents/manage-documents.ts` — дедуплікація переліку в `normalizeSearch`.
- `src/infrastructure/database/sqlite-catalog-repositories.ts` — `IN (…)` у білдері `list`; повідомлення `REFERENCE_INACTIVE`.
- `src/infrastructure/database/sqlite-operation-repository.ts` — повідомлення `REFERENCE_INACTIVE` називає довідник.

**Створюються (рендерер):**

- `src/features/operation-types/{api/operation-type-api.ts,index.ts}` — читання типів операцій.
- `src/features/operations/{api/operation-api.ts,index.ts}` — мутація проведення.
- `src/renderer/lib/parse-quantity.ts` — текст → цілі тисячні.
- `src/features/documents/ui/BasisDocumentSelect.tsx` (+ `.module.css`) — поле документа-підстави.
- `src/features/inventory/ui/InventoryDetailsFields.tsx` — шість реквізитів картки, спільні для створення й редагування.
- `src/features/inventory/ui/InventoryCreateForm.tsx`, `src/features/inventory/ui/InitialBalanceFields.tsx`.
- `src/features/inventory/pages/InventoryCreatePage.tsx`.
- `src/features/inventory/model/{inventory-create-schema.ts,inventory-create-request.ts,initial-balance-policy.ts,operation-save-failure.ts,useInventoryCreation.ts}`.

**Змінюються (рендерер):** `src/features/inventory/{routes.tsx,ui/InventoryForm.tsx,pages/InventoryPage.tsx,api/inventory-api.ts}`, `src/features/documents/{index.ts,model/useDocumentSearch.ts}`.

**Тести:** `tests/unit/{parse-quantity,inventory-create-schema,initial-balance-policy,operation-save-failure}.test.ts`, `tests/renderer/{operation-type-api,operation-api,basis-document-select,inventory-create-page}.test.tsx`, доповнення в `tests/integration/catalog-services.test.ts`, `tests/integration/ipc-handlers.test.ts`, `tests/renderer/documents-page.test.tsx`.

---

### Task 1: Пошук документів відбирає за множиною типів

**Files:**
- Modify: `src/shared/schemas.ts` (`documentSearchRequestSchema`)
- Modify: `src/application/ports/catalog-repositories.ts` (`DocumentSearch`)
- Modify: `src/application/use-cases/documents/manage-documents.ts` (`normalizeSearch`)
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts` (`SqliteDocumentRepository.list`)
- Modify: `src/features/documents/model/useDocumentSearch.ts` (`buildSearchParameters`)
- Modify: `tests/renderer/documents-page.test.tsx` (два наявні очікування запиту)
- Test: `tests/integration/catalog-services.test.ts`

**Interfaces:**
- Consumes: нічого.
- Produces: `DocumentSearchRequest['documentTypeIds']?: string[]`. Семантика: `undefined` — фільтра за типом немає; `[]` — не підходить жоден документ; непорожній перелік — `IN (…)`. Використає Task 5.

- [ ] **Step 1: Написати падючі інтеграційні тести**

Додати в `tests/integration/catalog-services.test.ts`, у той самий `describe`, де живе тест «configures final statuses per type and lists only unfinished documents»:

```ts
  it('filters documents by a set of type ids', async () => {
    // Catches a production change that narrows the basis-document field to one allowed type
    // instead of every type in the operation type's allowed list (spec §8.2.1).
    const context = openTestDatabase();
    const documentTypes = createDocumentTypeService(context);
    const references = createReferenceService(context);
    const documents = createDocumentService(context);
    const requirements = {
      requiresNumber: true,
      requiresDocumentDate: true,
      requiresRegister: false,
      requiresRegisterEntryNumber: false,
    };
    const invoice = documentTypes.create({ name: 'Накладна-вимога', causesMovement: true, requirements });
    const act = documentTypes.create({ name: 'Акт приймання', causesMovement: true, requirements });
    const request = documentTypes.create({ name: 'Заявка', causesMovement: false, requirements });
    const status = await references.create('STATUS', 'В роботі');
    if (!invoice.ok || !act.ok || !request.ok || !status.ok) throw new Error('fixture');
    documentTypes.replaceStatusRoute(invoice.value.id, [status.value.id]);
    documentTypes.replaceStatusRoute(act.value.id, [status.value.id]);
    documentTypes.replaceStatusRoute(request.value.id, [status.value.id]);
    await documents.create(documentInput({ documentTypeId: invoice.value.id, number: 'НВ-1', documentDate: '2026-08-10', statusId: status.value.id, note: null }));
    await documents.create(documentInput({ documentTypeId: act.value.id, number: 'АП-1', documentDate: '2026-08-11', statusId: status.value.id, note: null }));
    await documents.create(documentInput({ documentTypeId: request.value.id, number: 'ЗЯ-1', documentDate: '2026-08-12', statusId: status.value.id, note: null }));

    const allowed = await documents.list({
      query: '',
      documentTypeIds: [invoice.value.id, act.value.id, invoice.value.id],
    });

    expect(allowed.items.map(({ number }) => number).sort()).toEqual(['АП-1', 'НВ-1']);
    expect(allowed.total).toBe(2);
  });

  it('treats an empty type set as "no document qualifies", not as "no filter"', async () => {
    // Catches a production change that turns an operation type with an empty allowed-basis list
    // into a field offering every document in the database (spec §5.1, decision 22).
    const context = openTestDatabase();
    const documentTypes = createDocumentTypeService(context);
    const references = createReferenceService(context);
    const documents = createDocumentService(context);
    const type = documentTypes.create({
      name: 'Накладна-вимога',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });
    const status = await references.create('STATUS', 'В роботі');
    if (!type.ok || !status.ok) throw new Error('fixture');
    documentTypes.replaceStatusRoute(type.value.id, [status.value.id]);
    await documents.create(documentInput({ documentTypeId: type.value.id, number: 'НВ-1', documentDate: '2026-08-10', statusId: status.value.id, note: null }));

    const none = await documents.list({ query: '', documentTypeIds: [] });
    const unfiltered = await documents.list({ query: '' });

    expect(none.items).toEqual([]);
    expect(none.total).toBe(0);
    expect(unfiltered.total).toBe(1);
  });
```

- [ ] **Step 2: Прогнати тести й переконатися, що вони падають**

Run: `pnpm vitest run tests/integration/catalog-services.test.ts`
Expected: FAIL — TypeScript не знає поля `documentTypeIds` у `DocumentSearch`.

- [ ] **Step 3: Замінити поле в контракті IPC**

У `src/shared/schemas.ts`, у `documentSearchRequestSchema`, рядок `documentTypeId: identifierSchema.optional(),` замінити на:

```ts
  // A set, never a single id: the basis-document field narrows to every type in an operation
  // type's allowed list (§8.2.1). `undefined` means "no type filter"; `[]` means "no document
  // qualifies", which is exactly what an empty allowed list means in PostOperation.
  documentTypeIds: z.array(identifierSchema).optional(),
```

- [ ] **Step 4: Замінити поле в порту застосунку**

У `src/application/ports/catalog-repositories.ts`, у типі `DocumentSearch`, рядок `readonly documentTypeId?: string;` замінити на `readonly documentTypeIds?: readonly string[];`.

- [ ] **Step 5: Дедуплікувати перелік у use case**

У `src/application/use-cases/documents/manage-documents.ts`, у `normalizeSearch`, після `offset: Math.max(...)` додати:

```ts
    ...(query.documentTypeIds === undefined
      ? {}
      : { documentTypeIds: [...new Set(query.documentTypeIds)] }),
```

- [ ] **Step 6: Перевести SQL-білдер на IN**

У `src/infrastructure/database/sqlite-catalog-repositories.ts`, у `SqliteDocumentRepository.list`, блок

```ts
      if (query.documentTypeId) {
        clauses.push('documents.document_type_id = ?');
        parameters.push(query.documentTypeId);
      }
```

замінити на:

```ts
      if (query.documentTypeIds !== undefined) {
        // An empty set excludes everything on purpose: it is how an operation type with no
        // allowed basis types is expressed, and degrading it into "no filter" would offer the
        // user documents the posting would then refuse.
        clauses.push(
          query.documentTypeIds.length === 0
            ? '0 = 1'
            : `documents.document_type_id IN (${query.documentTypeIds.map(() => '?').join(', ')})`,
        );
        parameters.push(...query.documentTypeIds);
      }
```

- [ ] **Step 7: Оновити виклик у списку документів**

У `src/features/documents/model/useDocumentSearch.ts`, у `buildSearchParameters`, рядок
`...(params.documentTypeId ? { documentTypeId: params.documentTypeId } : {}),`
замінити на:

```ts
    ...(params.documentTypeId ? { documentTypeIds: [params.documentTypeId] } : {}),
```

Параметр маршруту лишається одиничним `documentTypeId` — це власний фільтр екрана списку; на масив перетворюється лише запит.

- [ ] **Step 8: Оновити наявні очікування запиту в тесті списку документів**

У `tests/renderer/documents-page.test.tsx` рядки з `toHaveBeenLastCalledWith` замінити:

```ts
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', documentTypeIds: ['type-1'], statusId: 'status-2', limit: 20, offset: 0 }));
```

```ts
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', documentTypeIds: ['type-2'], limit: 20, offset: 0 }));
```

- [ ] **Step 9: Прогнати гейт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS. Якщо `tests/integration/ipc-handlers.test.ts` шле `documentTypeId` — виправити на `documentTypeIds: [...]` там само.

- [ ] **Step 10: Коміт**

```bash
git add src/shared/schemas.ts src/application src/infrastructure src/features/documents/model/useDocumentSearch.ts tests
git commit -m "feat(documents): filter the document list by a set of type ids"
```

---

### Task 2: Фіча operation-types — читання типів операцій

**Files:**
- Create: `src/features/operation-types/api/operation-type-api.ts`
- Create: `src/features/operation-types/index.ts`
- Test: `tests/renderer/operation-type-api.test.tsx`

**Interfaces:**
- Consumes: `window.accountingApi.operationTypes.list(false)`.
- Produces: `useOperationTypes(): UseQueryResult<readonly OperationTypeDto[], OperationTypesRendererError>` — активні типи операцій. Експортується з `src/features/operation-types/index.ts`. Використають Task 9c і Task 9e.

- [ ] **Step 1: Написати падючий тест**

Створити `tests/renderer/operation-type-api.test.tsx` за зразком `tests/renderer/document-type-api.test.tsx`:

```tsx
// @vitest-environment jsdom

import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useOperationTypes } from '../../src/features/operation-types';
import type { OperationTypeDto, Result } from '../../src/shared/contracts';

const incoming: OperationTypeDto = {
  id: 'type-1', name: 'Початковий залишок', primitive: 'INCOMING',
  basisDocumentRequired: false, allowedDocumentTypeIds: [], isActive: true,
  updatedAt: '2026-08-13T10:00:00.000Z',
};

function wrapper({ children }: { readonly children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useOperationTypes', () => {
  it('asks the boundary for active types only', async () => {
    // Catches a production change that offers a deactivated operation type in the creation form
    // (spec §8.2.1 lists active types).
    const list = vi.fn(async (): Promise<Result<readonly OperationTypeDto[]>> => ({ ok: true, value: [incoming] }));
    Object.defineProperty(window, 'accountingApi', { configurable: true, value: { operationTypes: { list } } });

    const { result } = renderHook(() => useOperationTypes(), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual([incoming]));
    expect(list).toHaveBeenCalledWith(false);
  });

  it('surfaces a refusal as a Ukrainian renderer error', async () => {
    // Catches a production change that leaks a transport Result into a component.
    const list = vi.fn(async (): Promise<Result<readonly OperationTypeDto[]>> => ({
      ok: false, error: { code: 'STORAGE_FAILURE', message: 'База недоступна' },
    }));
    Object.defineProperty(window, 'accountingApi', { configurable: true, value: { operationTypes: { list } } });

    const { result } = renderHook(() => useOperationTypes(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe('База недоступна');
  });
});
```

- [ ] **Step 2: Прогнати тест і переконатися, що він падає**

Run: `pnpm vitest run tests/renderer/operation-type-api.test.tsx`
Expected: FAIL — модуль `src/features/operation-types` не існує.

- [ ] **Step 3: Написати адаптер**

Створити `src/features/operation-types/api/operation-type-api.ts`:

```ts
import { queryOptions, useQuery } from '@tanstack/react-query';
import type { OperationTypeDto, PublicError, Result } from '../../../shared/contracts';

export class OperationTypesRendererError extends Error {
  public constructor(readonly publicError: PublicError) {
    super(publicError.message);
    this.name = 'OperationTypesRendererError';
  }
}

async function invokeOperationTypeApi<Value>(
  operation: () => Promise<Result<Value>>,
  failureMessage: string,
): Promise<Value> {
  try {
    const result = await operation();
    if (!result.ok) {
      throw new OperationTypesRendererError(result.error);
    }
    return result.value;
  } catch (error) {
    if (error instanceof OperationTypesRendererError) {
      throw error;
    }
    throw new OperationTypesRendererError({ code: 'INTERNAL_ERROR', message: failureMessage });
  }
}

// Hierarchical so invalidation can target a level once the settings screen (roadmap item 9) makes
// this configuration editable. Private to the feature — the hook is its API.
const operationTypeKeys = {
  all: ['operation-types'] as const,
  lists: () => [...operationTypeKeys.all, 'list'] as const,
  list: (includeInactive: boolean) => [...operationTypeKeys.lists(), { includeInactive }] as const,
};

export function useOperationTypes() {
  return useQuery(queryOptions({
    queryKey: operationTypeKeys.list(false),
    queryFn: (): Promise<readonly OperationTypeDto[]> =>
      invokeOperationTypeApi(
        () => window.accountingApi.operationTypes.list(false),
        'Не вдалося завантажити типи операцій',
      ),
    retry: false,
  }));
}
```

Створити `src/features/operation-types/index.ts`:

```ts
// Operation types are configuration read by other features; this feature owns no screen yet
// (roadmap item 9, §8.5 adds one). Its public API is the single read hook the inventory creation
// form actually calls. The "active, INCOMING primitive" rule of §8.2.1 is a decision of that
// screen and lives in its `model`, not here.
export { useOperationTypes } from './api/operation-type-api';
```

- [ ] **Step 4: Прогнати тест**

Run: `pnpm vitest run tests/renderer/operation-type-api.test.tsx`
Expected: PASS.

- [ ] **Step 5: Коміт**

```bash
git add src/features/operation-types tests/renderer/operation-type-api.test.tsx
git commit -m "feat(operation-types): read active operation types in the renderer"
```

---

### Task 3: Фіча operations — проведення операції

**Files:**
- Create: `src/features/operations/api/operation-api.ts`
- Create: `src/features/operations/index.ts`
- Test: `tests/renderer/operation-api.test.tsx`

**Interfaces:**
- Consumes: `window.accountingApi.operations.post(request)`.
- Produces: `usePostOperationMutation(): UseMutationResult<OperationDto, OperationsRendererError, OperationPostRequest>` і клас `OperationsRendererError` із полем `publicError`. Обидва експортуються з `src/features/operations/index.ts`. Використає Task 9c.

- [ ] **Step 1: Написати падючий тест**

Створити `tests/renderer/operation-api.test.tsx`:

```tsx
// @vitest-environment jsdom

import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OperationsRendererError, usePostOperationMutation } from '../../src/features/operations';
import type { OperationDto, Result } from '../../src/shared/contracts';
import type { OperationPostRequest } from '../../src/shared/schemas';

const request: OperationPostRequest = {
  operationTypeId: 'type-1',
  state: 'POSTED',
  operationDate: '2026-08-22',
  note: null,
  documentId: null,
  source: null,
  destination: { locationId: 'location-1', personId: null },
  lines: [{ inventoryItemId: 'inventory-1', quantityMilli: 1500 }],
};

function wrapper({ children }: { readonly children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('usePostOperationMutation', () => {
  it('hands the request to the boundary unchanged', async () => {
    // Catches a production change that reshapes quantities or holders on their way to the use case.
    const posted: OperationDto = {
      id: 'operation-1', operationTypeId: 'type-1', primitive: 'INCOMING', state: 'POSTED',
      operationDate: '2026-08-22', note: null, documentId: null, source: null,
      destination: { locationId: 'location-1', personId: null },
      lines: request.lines, editedAt: null, createdAt: '2026-08-22T10:00:00.000Z',
      updatedAt: '2026-08-22T10:00:00.000Z',
    } as OperationDto;
    const post = vi.fn(async (): Promise<Result<OperationDto>> => ({ ok: true, value: posted }));
    Object.defineProperty(window, 'accountingApi', { configurable: true, value: { operations: { post } } });

    const { result } = renderHook(() => usePostOperationMutation(), { wrapper });
    await result.current.mutateAsync(request);

    expect(post).toHaveBeenCalledWith(request);
  });

  it('rejects with a typed renderer error carrying the refusal code', async () => {
    // Catches a production change that drops the code the creation form needs to place the
    // refusal next to the field that fixes it (§9).
    const post = vi.fn(async (): Promise<Result<OperationDto>> => ({
      ok: false,
      error: { code: 'BASIS_DOCUMENT_REQUIRED', message: 'Для проведення операції потрібен документ-підстава' },
    }));
    Object.defineProperty(window, 'accountingApi', { configurable: true, value: { operations: { post } } });

    const { result } = renderHook(() => usePostOperationMutation(), { wrapper });
    const failure = await result.current.mutateAsync(request).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(OperationsRendererError);
    expect((failure as OperationsRendererError).publicError.code).toBe('BASIS_DOCUMENT_REQUIRED');
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
```

- [ ] **Step 2: Прогнати тест і переконатися, що він падає**

Run: `pnpm vitest run tests/renderer/operation-api.test.tsx`
Expected: FAIL — модуль `src/features/operations` не існує.

- [ ] **Step 3: Написати адаптер**

Створити `src/features/operations/api/operation-api.ts`:

```ts
import { useMutation } from '@tanstack/react-query';
import type { OperationDto, PublicError, Result } from '../../../shared/contracts';
import type { OperationPostRequest } from '../../../shared/schemas';

export class OperationsRendererError extends Error {
  public constructor(readonly publicError: PublicError) {
    super(publicError.message);
    this.name = 'OperationsRendererError';
  }
}

async function invokeOperationApi<Value>(
  operation: () => Promise<Result<Value>>,
  failureMessage: string,
): Promise<Value> {
  try {
    const result = await operation();
    if (!result.ok) {
      throw new OperationsRendererError(result.error);
    }
    return result.value;
  } catch (error) {
    if (error instanceof OperationsRendererError) {
      throw error;
    }
    throw new OperationsRendererError({ code: 'INTERNAL_ERROR', message: failureMessage });
  }
}

// No invalidation here on purpose: this feature owns no query yet (roadmap item 7 adds the
// journal), and posting changes balances that belong to the inventory feature — whose own
// `invalidateInventory` its screen calls. A feature never invalidates a key it does not own.
export function usePostOperationMutation() {
  return useMutation({
    mutationFn: (request: OperationPostRequest): Promise<OperationDto> =>
      invokeOperationApi(
        () => window.accountingApi.operations.post(request),
        'Не вдалося зберегти операцію',
      ),
    retry: false,
  });
}
```

Створити `src/features/operations/index.ts`:

```ts
// Operations own no screen yet (roadmap item 7 adds the journal, card and wizard). The public API
// is the posting mutation the inventory creation form calls, plus the typed error it narrows on
// to place a refusal next to the field that fixes it (§9).
export { OperationsRendererError, usePostOperationMutation } from './api/operation-api';
```

- [ ] **Step 4: Прогнати тест**

Run: `pnpm vitest run tests/renderer/operation-api.test.tsx`
Expected: PASS.

- [ ] **Step 5: Коміт**

```bash
git add src/features/operations tests/renderer/operation-api.test.tsx
git commit -m "feat(operations): post an operation from the renderer"
```

---

### Task 4: Кількість із поля вводу стає цілими тисячними

**Files:**
- Create: `src/renderer/lib/parse-quantity.ts`
- Test: `tests/unit/parse-quantity.test.ts`

**Interfaces:**
- Consumes: нічого.
- Produces: `parseQuantityMilli(value: string): number | null` — `null` для будь-якого запису, що не є кількістю з не більш ніж трьома знаками після коми або виходить за безпечну межу. Використають Task 7 і Task 9c.

- [ ] **Step 1: Написати падючий тест**

Створити `tests/unit/parse-quantity.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { parseQuantityMilli } from '../../src/renderer/lib/parse-quantity';

describe('parseQuantityMilli', () => {
  it('converts up to three decimals into integer thousandths', () => {
    // Catches a production change that lets float arithmetic decide a quantity (CLAUDE.md §1).
    expect(parseQuantityMilli('1')).toBe(1000);
    expect(parseQuantityMilli('0,5')).toBe(500);
    expect(parseQuantityMilli('0.001')).toBe(1);
    expect(parseQuantityMilli('1234,567')).toBe(1234567);
    expect(parseQuantityMilli(' 2,25 ')).toBe(2250);
  });

  it('refuses anything that is not such a quantity', () => {
    // Catches a production change that silently rounds a fourth decimal away instead of refusing.
    expect(parseQuantityMilli('')).toBeNull();
    expect(parseQuantityMilli('1,2345')).toBeNull();
    expect(parseQuantityMilli('-1')).toBeNull();
    expect(parseQuantityMilli('дві')).toBeNull();
    expect(parseQuantityMilli('1e3')).toBeNull();
    expect(parseQuantityMilli('99999999999999')).toBeNull();
  });
});
```

- [ ] **Step 2: Прогнати тест і переконатися, що він падає**

Run: `pnpm vitest run tests/unit/parse-quantity.test.ts`
Expected: FAIL — модуль не існує.

- [ ] **Step 3: Написати модуль**

Створити `src/renderer/lib/parse-quantity.ts`:

```ts
/**
 * The inverse of `format-quantity`: the one place where a typed quantity becomes the integer
 * thousandths the IPC boundary carries. The scale is restated here for the same reason it is
 * restated there — the renderer must not import from the domain zone.
 */
const quantityScale = 1000;
const quantityFractionDigits = 3;
// Mirrors `operationLineSchema` in `src/shared/schemas.ts`: a larger quantity is refused at the
// boundary anyway, and refusing it here keeps the message next to the field (§9).
const maximumQuantityMilli = 1_000_000_000_000;
const quantityLiteral = /^(\d+)(?:[.,](\d{1,3}))?$/u;

export function parseQuantityMilli(value: string): number | null {
  const matched = quantityLiteral.exec(value.trim());
  if (!matched) {
    return null;
  }
  const [, wholeUnits, fractionalUnits = ''] = matched;
  const quantityMilli =
    Number(wholeUnits) * quantityScale + Number(fractionalUnits.padEnd(quantityFractionDigits, '0'));
  return Number.isSafeInteger(quantityMilli) && quantityMilli <= maximumQuantityMilli
    ? quantityMilli
    : null;
}
```

- [ ] **Step 4: Прогнати тест**

Run: `pnpm vitest run tests/unit/parse-quantity.test.ts`
Expected: PASS.

- [ ] **Step 5: Коміт**

```bash
git add src/renderer/lib/parse-quantity.ts tests/unit/parse-quantity.test.ts
git commit -m "feat(renderer): parse a typed quantity into integer thousandths"
```

---

### Task 5: Поле документа-підстави у фічі документів

**Files:**
- Create: `src/features/documents/ui/BasisDocumentSelect.tsx`
- Create: `src/features/documents/ui/BasisDocumentSelect.module.css`
- Modify: `src/features/documents/index.ts`
- Test: `tests/renderer/basis-document-select.test.tsx`

**Interfaces:**
- Consumes: `useDocumentSearchQuery` (той самий фіча-адаптер), `documentTypeIds` із Task 1.
- Produces: `BasisDocumentSelect` із пропсами `{ id: string; label: string; allowedDocumentTypeIds: readonly string[]; value: string; onChange: (value: string) => void; onBlur: () => void; disabled: boolean }`, експортований із `src/features/documents/index.ts`. `''` — «не обрано», той самий сентинел, що в `ReferenceSelect`. Використає Task 9c.

- [ ] **Step 1: Написати падючий тест**

Створити `tests/renderer/basis-document-select.test.tsx` (преамбула зі стабами jsdom — скопіювати з `tests/renderer/reference-select.test.tsx`, рядки до `function ok`):

```tsx
// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BasisDocumentSelect } from '../../src/features/documents';
import type { AccountingApi, DocumentDto, PageDto, Result } from '../../src/shared/contracts';

// (jsdom stubs for Ant Design's Select: copy the getComputedStyle / matchMedia / ResizeObserver
// block from tests/renderer/reference-select.test.tsx verbatim.)

const invoice: DocumentDto = {
  id: 'document-1', documentTypeId: 'type-1', documentTypeName: 'Накладна-вимога', number: 'НВ-42',
  documentDate: '2026-08-20', statusId: 'status-1', statusName: 'В роботі', registerId: null,
  registerName: null, registerEntryNumber: null, registeredOn: null, isSigned: false, note: null,
  createdAt: '2026-08-20T10:00:00.000Z', updatedAt: '2026-08-20T10:00:00.000Z',
};

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installDocumentsApi(list: AccountingApi['documents']['list']): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {}, operations: {}, operationTypes: {},
      documents: { list }, documentTypes: {}, references: {}, data: {},
    } as unknown as AccountingApi,
  });
}

function BasisField({ allowedDocumentTypeIds }: { readonly allowedDocumentTypeIds: readonly string[] }) {
  const [value, setValue] = useState('');
  return (
    <BasisDocumentSelect
      id="initial-basis-document"
      label="Документ-підстава"
      allowedDocumentTypeIds={allowedDocumentTypeIds}
      value={value}
      onChange={setValue}
      onBlur={() => undefined}
      disabled={false}
    />
  );
}

function renderField(allowedDocumentTypeIds: readonly string[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <BasisField allowedDocumentTypeIds={allowedDocumentTypeIds} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('BasisDocumentSelect', () => {
  it('asks only for documents of the allowed types', async () => {
    // Catches a production change that offers a document the posting would then refuse
    // (§8.2.1: the list narrows to the operation type's allowed basis types).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> => ok({ items: [invoice], total: 1 }));
    installDocumentsApi(list);

    renderField(['type-1', 'type-2']);

    await waitFor(() =>
      expect(list).toHaveBeenCalledWith({ query: '', documentTypeIds: ['type-1', 'type-2'], limit: 50, offset: 0 }),
    );
  });

  it('says the catalog is empty instead of showing a silent empty dropdown', async () => {
    // Catches a production change that leaves the user before an empty field with no explanation
    // (§8.7).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> => ok({ items: [], total: 0 }));
    installDocumentsApi(list);

    renderField(['type-1']);

    expect(await screen.findByText('Документів цього типу ще немає')).toBeTruthy();
  });

  it('explains an operation type with no allowed basis types', async () => {
    // Catches a production change that turns "this type can never be posted with a document" into
    // a field that merely looks broken (§8.7).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> => ok({ items: [], total: 0 }));
    installDocumentsApi(list);

    renderField([]);

    expect(
      await screen.findByText('Для цього типу операції не налаштовано допустимих типів документів'),
    ).toBeTruthy();
  });
});
```

- [ ] **Step 2: Прогнати тест і переконатися, що він падає**

Run: `pnpm vitest run tests/renderer/basis-document-select.test.tsx`
Expected: FAIL — `BasisDocumentSelect` не експортується.

- [ ] **Step 3: Написати компонент**

Створити `src/features/documents/ui/BasisDocumentSelect.module.css`:

```css
.notice {
  display: block;
  margin-top: 4px;
}
```

Створити `src/features/documents/ui/BasisDocumentSelect.tsx`:

```tsx
import { Select, Typography } from 'antd';
import type { DocumentDto } from '../../../shared/contracts';
import { useDocumentSearchQuery } from '../api/document-api';
import styles from './BasisDocumentSelect.module.css';

// One page is enough to choose from: the field is for picking a paper that was registered days
// ago, not for browsing the archive. A user who cannot find it here has the documents screen.
const basisDocumentPageSize = 50;

function basisDocumentLabel(document: DocumentDto): string {
  return `${document.documentTypeName} ${document.number ?? 'без номера'} від ${document.documentDate ?? 'без дати'}`;
}

type BasisDocumentSelectProps = {
  readonly id: string;
  readonly label: string;
  // Empty means the operation type allows no basis type at all — which is why the query still
  // runs: `documentTypeIds: []` returns nothing by contract (Task 1), and the message below says
  // why rather than showing an unexplained empty list.
  readonly allowedDocumentTypeIds: readonly string[];
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
  readonly disabled: boolean;
};

export function BasisDocumentSelect({
  id, label, allowedDocumentTypeIds, value, onChange, onBlur, disabled,
}: BasisDocumentSelectProps) {
  const documents = useDocumentSearchQuery({
    query: '',
    documentTypeIds: [...allowedDocumentTypeIds],
    limit: basisDocumentPageSize,
    offset: 0,
  });
  const items = documents.data?.items ?? [];
  const hasNoAllowedTypes = allowedDocumentTypeIds.length === 0;
  const isEmptyList = documents.isSuccess && items.length === 0;

  return (
    <>
      <Select
        id={id}
        aria-label={label}
        allowClear
        showSearch
        optionFilterProp="label"
        placeholder="Не вказано"
        loading={documents.isLoading}
        disabled={disabled || documents.isError || hasNoAllowedTypes}
        // Ant Design's Select shows its placeholder only for a null/undefined value; the form's
        // own '' sentinel is untouched — this mapping is local to the Select's props.
        value={value === '' ? null : value}
        onChange={(next: string | null) => onChange(next ?? '')}
        onBlur={onBlur}
        options={items.map((document) => ({ value: document.id, label: basisDocumentLabel(document) }))}
      />
      {/* §8.7: the obstacle is visible the moment the field appears. Creating the document without
          leaving the form arrives with roadmap item 5, which adds the first document creation path;
          it belongs here, in the feature that owns documents. */}
      {hasNoAllowedTypes ? (
        <Typography.Text type="secondary" className={styles.notice}>
          Для цього типу операції не налаштовано допустимих типів документів
        </Typography.Text>
      ) : null}
      {!hasNoAllowedTypes && isEmptyList ? (
        <Typography.Text type="secondary" className={styles.notice}>
          Документів цього типу ще немає
        </Typography.Text>
      ) : null}
      {documents.isError ? (
        <Typography.Text type="danger" className={styles.notice}>
          {documents.error?.message ?? 'Не вдалося завантажити документи'}
        </Typography.Text>
      ) : null}
    </>
  );
}
```

- [ ] **Step 4: Розширити публічний API фічі документів**

У `src/features/documents/index.ts`:

```ts
export { createDocumentRoutes, documentsNavigationItem } from './routes';
// The field that picks a basis document is exported for the same reason `ReferenceSelect` is
// (docs/rules/renderer.md §3a): the feature that owns documents owns the one field that chooses
// one, and roadmap item 5 will add in-place creation inside it rather than in a consumer.
export { BasisDocumentSelect } from './ui/BasisDocumentSelect';
```

- [ ] **Step 5: Прогнати тест**

Run: `pnpm vitest run tests/renderer/basis-document-select.test.tsx`
Expected: PASS.

- [ ] **Step 6: Коміт**

```bash
git add src/features/documents tests/renderer/basis-document-select.test.tsx
git commit -m "feat(documents): add the basis-document field narrowed to allowed types"
```

---

### Task 6: Реквізити картки — один компонент для обох форм

**Files:**
- Create: `src/features/inventory/ui/InventoryDetailsFields.tsx`
- Modify: `src/features/inventory/ui/InventoryForm.tsx`
- Test: наявні `tests/renderer/inventory-page.test.tsx` (редагування картки) мають лишитися зеленими без змін

**Interfaces:**
- Consumes: `inventoryFormSchema`, `inventorySaveFailureField`, `ReferenceSelect`.
- Produces: `InventoryDetailsFields<TValues extends InventoryFormInput>({ control, errors, saveFailure })` — шість `Form.Item` за §4.1 із підсвічуванням поля, що виправляє відмову. Використає Task 9b.

- [ ] **Step 1: Переконатися, що наявні тести зелені перед рефакторингом**

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx`
Expected: PASS (це базова лінія: рефакторинг не має змінити жодної поведінки).

- [ ] **Step 2: Створити компонент полів**

Створити `src/features/inventory/ui/InventoryDetailsFields.tsx`, перенісши шість `Form.Item` із `InventoryForm.tsx` без змін розмітки, ідентифікаторів і текстів:

```tsx
import { Form, Input } from 'antd';
import { Controller, type Control, type Path } from 'react-hook-form';
import type { PublicError } from '../../../shared/contracts';
import { ReferenceSelect } from '../../references';
import type { InventoryFormInput } from '../model/inventory-form-schema';
import { inventorySaveFailureField } from '../model/inventory-save-failure';

// The card's edit form and the creation form render exactly these six requisites (§4.1), so they
// live in one place. The generic parameter is what lets the creation form add its own fields on
// top: React Hook Form's `Control<T>` is invariant, so `Control<InventoryCreateFormInput>` is not
// assignable to `Control<InventoryFormInput>`; this one cast helper is the price of not
// duplicating six fields and their refusal wiring.
function detailsFieldName<TValues extends InventoryFormInput>(
  name: keyof InventoryFormInput,
): Path<TValues> {
  return name as Path<TValues>;
}

type InventoryDetailsFieldsProps<TValues extends InventoryFormInput> = {
  readonly control: Control<TValues>;
  readonly errors: Partial<Record<keyof InventoryFormInput, { readonly message?: string }>>;
  readonly saveFailure: PublicError | null;
};

export function InventoryDetailsFields<TValues extends InventoryFormInput>({
  control,
  errors,
  saveFailure,
}: InventoryDetailsFieldsProps<TValues>) {
  const failedField = saveFailure ? inventorySaveFailureField(saveFailure.code) : null;
  return (
    <>
      <Form.Item
        label="Інвентарний номер"
        htmlFor="inventory-number"
        validateStatus={errors.inventoryNumber || failedField === 'inventoryNumber' ? 'error' : ''}
        help={errors.inventoryNumber?.message ?? (failedField === 'inventoryNumber' ? saveFailure?.message : undefined)}
      >
        <Controller
          control={control}
          name={detailsFieldName<TValues>('inventoryNumber')}
          render={({ field }) => <Input id="inventory-number" {...field} value={String(field.value ?? '')} />}
        />
      </Form.Item>
      {/* Решта п'ять Form.Item — «Назва», «Одиниця виміру», «Ціна за одиницю, грн»,
          «Книга обліку» (ReferenceSelect kind="ACCOUNTING_BOOK"), «Аркуш» — переносяться
          з InventoryForm.tsx дослівно, з тією самою заміною name={...} на
          detailsFieldName<TValues>('...') і тим самим value={String(field.value ?? '')}. */}
    </>
  );
}
```

- [ ] **Step 3: Перевести форму редагування на цей компонент**

У `src/features/inventory/ui/InventoryForm.tsx` видалити шість `Form.Item` і замість них поставити:

```tsx
      <InventoryDetailsFields control={control} errors={errors} saveFailure={saveFailure} />
```

Решта форми — `useForm`, ефект слідування за `updatedAt`, попередження про зміну ціни чи номера, загальний `Alert`, кнопка «Зберегти зміни» — лишається без змін. Прибрати імпорти, які стали зайвими (`Input`, `Controller`, `ReferenceSelect`, `inventorySaveFailureField`), і додати імпорт `InventoryDetailsFields`.

- [ ] **Step 4: Прогнати тести редагування**

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx`
Expected: PASS — рефакторинг без зміни поведінки.

- [ ] **Step 5: Прогнати гейт і закомітити**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/features/inventory/ui
git commit -m "refactor(inventory): extract the card requisites into one field group"
```

---

### Task 7: Схема форми створення й правило проведення

**Files:**
- Create: `src/features/inventory/model/inventory-create-schema.ts`
- Create: `src/features/inventory/model/inventory-create-request.ts`
- Create: `src/features/inventory/model/initial-balance-policy.ts`
- Test: `tests/unit/inventory-create-schema.test.ts`
- Test: `tests/unit/initial-balance-policy.test.ts`

**Interfaces:**
- Consumes: `inventoryFormSchema`, `inventoryFormValuesToRequest`, `parseQuantityMilli`.
- Produces:
  - `inventoryCreateSchema`, `InventoryCreateFormInput`, `InventoryCreateFormValues`, `inventoryCreateDefaults(today: string): InventoryCreateFormInput`;
  - `initialBalanceRequest(values: InventoryCreateFormValues, inventoryItemId: string, state: 'DRAFT' | 'POSTED'): OperationPostRequest`;
  - `incomingOperationTypes(types: readonly OperationTypeDto[]): readonly OperationTypeDto[]` і `canPostInitialBalance(input: { operationType: OperationTypeDto | null; documentId: string }): boolean`.
  Використає Task 9b і Task 9c.

- [ ] **Step 1: Написати падючі тести схеми**

Створити `tests/unit/inventory-create-schema.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  inventoryCreateDefaults,
  inventoryCreateSchema,
} from '../../src/features/inventory/model/inventory-create-schema';
import { initialBalanceRequest } from '../../src/features/inventory/model/inventory-create-request';

const filledCard = {
  ...inventoryCreateDefaults('2026-08-22'),
  inventoryNumber: '0000000000000000000000000000042',
  name: 'Ноутбук',
  unit: 'шт.',
  unitPrice: '1525,00',
};

describe('inventoryCreateSchema', () => {
  it('accepts a card with no balance and no operation fields', () => {
    // Catches a production change that demands operation fields from a user who chose
    // "card only" (§8.2.1, first branch).
    const parsed = inventoryCreateSchema.safeParse(filledCard);

    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.unitPrice).toBe(152_500);
  });

  it('requires the operation type, the location and the quantity for an initial balance', () => {
    // Catches a production change that lets an initial balance be saved without saying where the
    // property landed or how much of it (§8.2.1, second branch; §4.4).
    const parsed = inventoryCreateSchema.safeParse({ ...filledCard, entry: 'WITH_BALANCE' });

    expect(parsed.success).toBe(false);
    const paths = parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join('.'));
    expect(paths).toContain('operationTypeId');
    expect(paths).toContain('locationId');
    expect(paths).toContain('quantity');
  });

  it('refuses a quantity with a fourth decimal and a non-positive one', () => {
    // Catches a production change that rounds a quantity instead of refusing it (§4.3).
    const withBalance = {
      ...filledCard, entry: 'WITH_BALANCE', operationTypeId: 'type-1', locationId: 'location-1',
    };

    const tooPrecise = inventoryCreateSchema.safeParse({ ...withBalance, quantity: '1,2345' });
    const zero = inventoryCreateSchema.safeParse({ ...withBalance, quantity: '0' });

    expect(tooPrecise.success).toBe(false);
    expect(zero.success).toBe(false);
    expect(zero.success ? [] : zero.error.issues.map((issue) => issue.message)).toContain(
      'Кількість має бути більшою за нуль',
    );
  });

  it('leaves an empty responsible person and an empty basis document as "not specified"', () => {
    // Catches a production change that invents a person for a warehouse (§4.4) or sends '' where
    // the boundary expects null.
    const parsed = inventoryCreateSchema.safeParse({
      ...filledCard, entry: 'WITH_BALANCE', operationTypeId: 'type-1',
      locationId: 'location-1', quantity: '2,5',
    });
    if (!parsed.success) throw new Error('fixture');

    const request = initialBalanceRequest(parsed.data, 'inventory-1', 'POSTED');

    expect(request).toEqual({
      operationTypeId: 'type-1',
      state: 'POSTED',
      operationDate: '2026-08-22',
      note: null,
      documentId: null,
      source: null,
      destination: { locationId: 'location-1', personId: null },
      lines: [{ inventoryItemId: 'inventory-1', quantityMilli: 2500 }],
    });
  });
});
```

- [ ] **Step 2: Написати падючий тест правила проведення**

Створити `tests/unit/initial-balance-policy.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { OperationTypeDto } from '../../src/shared/contracts';
import {
  canPostInitialBalance,
  incomingOperationTypes,
} from '../../src/features/inventory/model/initial-balance-policy';

function operationType(overrides: Partial<OperationTypeDto> = {}): OperationTypeDto {
  return {
    id: 'type-1', name: 'Початковий залишок', primitive: 'INCOMING', basisDocumentRequired: false,
    allowedDocumentTypeIds: [], isActive: true, updatedAt: '2026-08-22T10:00:00.000Z', ...overrides,
  };
}

describe('incomingOperationTypes', () => {
  it('keeps only active types that bring property in', () => {
    // Catches a production change that offers a write-off as a way to put property on the books
    // (§8.2.1: active types with the INCOMING primitive).
    const types = [
      operationType(),
      operationType({ id: 'type-2', primitive: 'OUTGOING' }),
      operationType({ id: 'type-3', isActive: false }),
    ];

    expect(incomingOperationTypes(types).map(({ id }) => id)).toEqual(['type-1']);
  });
});

describe('canPostInitialBalance', () => {
  it('refuses to post a type that requires a basis document while none is chosen', () => {
    // Catches a production change that creates the card, then fails the posting for a reason the
    // screen already knew (decision 23 makes that state cheap, not free).
    expect(canPostInitialBalance({
      operationType: operationType({ basisDocumentRequired: true, allowedDocumentTypeIds: ['doc-type-1'] }),
      documentId: '',
    })).toBe(false);
    expect(canPostInitialBalance({
      operationType: operationType({ basisDocumentRequired: true, allowedDocumentTypeIds: ['doc-type-1'] }),
      documentId: 'document-1',
    })).toBe(true);
  });

  it('refuses a type that requires a basis but allows no document type at all', () => {
    // Catches a production change that offers "save and post" for a configuration where posting
    // can never succeed (§5.1).
    expect(canPostInitialBalance({
      operationType: operationType({ basisDocumentRequired: true, allowedDocumentTypeIds: [] }),
      documentId: '',
    })).toBe(false);
  });

  it('allows posting without a document when the type does not require one', () => {
    // Catches a production change that makes every initial balance wait for a paper (§15.6).
    expect(canPostInitialBalance({ operationType: operationType(), documentId: '' })).toBe(true);
  });

  it('refuses while no type is chosen', () => {
    // Catches a production change that posts an operation with no type.
    expect(canPostInitialBalance({ operationType: null, documentId: '' })).toBe(false);
  });
});
```

- [ ] **Step 3: Прогнати тести й переконатися, що вони падають**

Run: `pnpm vitest run tests/unit/inventory-create-schema.test.ts tests/unit/initial-balance-policy.test.ts`
Expected: FAIL — модулі не існують.

- [ ] **Step 4: Написати схему**

Створити `src/features/inventory/model/inventory-create-schema.ts`:

```ts
import { z } from 'zod';
import { parseQuantityMilli } from '../../../renderer/lib/parse-quantity';
import {
  inventoryFormSchema,
  type InventoryFormInput,
} from './inventory-form-schema';

// The calendar itself is the backend's business (OPERATION_DATE_INVALID); the renderer only keeps
// obvious nonsense out of the request, exactly as the document form does.
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/u;

export const inventoryCreateSchema = inventoryFormSchema
  .extend({
    // The fork of §8.2.1. Which operation types fill it is configuration, not code (decision 24) —
    // that list arrives from the operation-types catalog, and only this two-way choice is fixed.
    entry: z.enum(['CARD_ONLY', 'WITH_BALANCE']),
    operationTypeId: z.string(),
    documentId: z.string(),
    locationId: z.string(),
    personId: z.string(),
    quantity: z.string(),
    operationDate: z.string(),
  })
  .superRefine((values, context) => {
    if (values.entry === 'CARD_ONLY') {
      return;
    }
    if (values.operationTypeId === '') {
      context.addIssue({ code: 'custom', path: ['operationTypeId'], message: 'Оберіть тип операції' });
    }
    if (values.locationId === '') {
      context.addIssue({ code: 'custom', path: ['locationId'], message: 'Оберіть місце зберігання' });
    }
    if (!isoDatePattern.test(values.operationDate)) {
      context.addIssue({ code: 'custom', path: ['operationDate'], message: 'Вкажіть дату у форматі РРРР-ММ-ДД' });
    }
    const quantityMilli = parseQuantityMilli(values.quantity);
    if (quantityMilli === null) {
      context.addIssue({
        code: 'custom',
        path: ['quantity'],
        message: 'Вкажіть кількість числом, не більш як з трьома знаками після коми',
      });
      return;
    }
    if (quantityMilli <= 0) {
      context.addIssue({ code: 'custom', path: ['quantity'], message: 'Кількість має бути більшою за нуль' });
    }
  });

export type InventoryCreateFormInput = z.input<typeof inventoryCreateSchema> & InventoryFormInput;

export type InventoryCreateFormValues = z.output<typeof inventoryCreateSchema>;

export function inventoryCreateDefaults(today: string): InventoryCreateFormInput {
  return {
    inventoryNumber: '',
    name: '',
    unit: '',
    unitPrice: '',
    bookId: '',
    sheet: '',
    entry: 'CARD_ONLY',
    operationTypeId: '',
    documentId: '',
    locationId: '',
    personId: '',
    quantity: '',
    // §8.2.1 does not list the date among the fields, but an operation without one does not exist
    // (§6.2), and §4.6 expects entries made days later — so the field is visible with today as a
    // default rather than silently stamped.
    operationDate: today,
  };
}
```

- [ ] **Step 5: Написати перетворювач у запит**

Створити `src/features/inventory/model/inventory-create-request.ts`:

```ts
import { parseQuantityMilli } from '../../../renderer/lib/parse-quantity';
import type { OperationPostRequest } from '../../../shared/schemas';
import type { InventoryCreateFormValues } from './inventory-create-schema';

/**
 * The single conversion point between the form and the operation contract: empty optional text
 * becomes null, and the quantity becomes integer thousandths. The schema has already refused
 * anything `parseQuantityMilli` cannot read, so a null here would be a programming error.
 */
export function initialBalanceRequest(
  values: InventoryCreateFormValues,
  inventoryItemId: string,
  state: OperationPostRequest['state'],
): OperationPostRequest {
  const quantityMilli = parseQuantityMilli(values.quantity);
  if (quantityMilli === null) {
    throw new Error('initialBalanceRequest called with a quantity the schema should have refused');
  }
  return {
    operationTypeId: values.operationTypeId,
    state,
    operationDate: values.operationDate,
    note: null,
    documentId: values.documentId === '' ? null : values.documentId,
    // An incoming movement has no source: the primitive decides the shape (§3.2, §6.2).
    source: null,
    destination: {
      locationId: values.locationId,
      personId: values.personId === '' ? null : values.personId,
    },
    lines: [{ inventoryItemId, quantityMilli }],
  };
}
```

- [ ] **Step 6: Написати правило проведення**

Створити `src/features/inventory/model/initial-balance-policy.ts`:

```ts
import type { OperationTypeDto } from '../../../shared/contracts';

/**
 * §8.2.1: the fork offers active types that bring property in. The rule belongs to this screen,
 * not to the operation-types feature, which serves the same catalog to every consumer.
 */
export function incomingOperationTypes(
  types: readonly OperationTypeDto[],
): readonly OperationTypeDto[] {
  return types.filter((type) => type.isActive && type.primitive === 'INCOMING');
}

/**
 * The authoritative rule lives in `PostOperation`; this repeats it for fast feedback (CLAUDE.md),
 * so the screen does not create a card and only then discover a refusal it could already see.
 */
export function canPostInitialBalance({
  operationType,
  documentId,
}: {
  readonly operationType: OperationTypeDto | null;
  readonly documentId: string;
}): boolean {
  if (operationType === null) {
    return false;
  }
  if (!operationType.basisDocumentRequired) {
    return true;
  }
  return documentId !== '' && operationType.allowedDocumentTypeIds.length > 0;
}
```

- [ ] **Step 7: Прогнати тести**

Run: `pnpm vitest run tests/unit/inventory-create-schema.test.ts tests/unit/initial-balance-policy.test.ts`
Expected: PASS.

- [ ] **Step 8: Коміт**

```bash
git add src/features/inventory/model tests/unit
git commit -m "feat(inventory): add the creation form schema and its initial-balance rules"
```

---

### Task 8: Відмова проведення знаходить своє поле

**Files:**
- Create: `src/features/inventory/model/operation-save-failure.ts`
- Test: `tests/unit/operation-save-failure.test.ts`

**Interfaces:**
- Consumes: `InventoryCreateFormInput`.
- Produces: `operationSaveFailureField(code: string): keyof InventoryCreateFormInput | null`. Використає Task 9c і Task 9d.

- [ ] **Step 1: Написати падючий тест**

Створити `tests/unit/operation-save-failure.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { operationSaveFailureField } from '../../src/features/inventory/model/operation-save-failure';

describe('operationSaveFailureField', () => {
  it('points every basis-document refusal at the basis field', () => {
    // Catches a production change that leaves the user reading "this document is not allowed"
    // without saying which field fixes it (§9).
    expect(operationSaveFailureField('BASIS_DOCUMENT_REQUIRED')).toBe('documentId');
    expect(operationSaveFailureField('BASIS_DOCUMENT_TYPE_NOT_ALLOWED')).toBe('documentId');
    expect(operationSaveFailureField('DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT')).toBe('documentId');
    expect(operationSaveFailureField('DOCUMENT_NOT_FOUND')).toBe('documentId');
  });

  it('points quantity and destination refusals at their own fields', () => {
    // Catches a production change that hides a quantity refusal in the footer alert.
    expect(operationSaveFailureField('QUANTITY_NOT_POSITIVE')).toBe('quantity');
    expect(operationSaveFailureField('QUANTITY_TOO_LARGE')).toBe('quantity');
    expect(operationSaveFailureField('DESTINATION_REQUIRED')).toBe('locationId');
    expect(operationSaveFailureField('OPERATION_DATE_INVALID')).toBe('operationDate');
  });

  it('leaves an ambiguous refusal to the general alert', () => {
    // Catches a production change that guesses a field for a code that cannot name one:
    // PublicError carries {code, message} only, so REFERENCE_INACTIVE cannot say whether the
    // location or the responsible person is the deactivated one.
    expect(operationSaveFailureField('REFERENCE_INACTIVE')).toBeNull();
    expect(operationSaveFailureField('STORAGE_FAILURE')).toBeNull();
  });
});
```

- [ ] **Step 2: Прогнати тест і переконатися, що він падає**

Run: `pnpm vitest run tests/unit/operation-save-failure.test.ts`
Expected: FAIL — модуль не існує.

- [ ] **Step 3: Написати мапінг**

Створити `src/features/inventory/model/operation-save-failure.ts`:

```ts
import type { InventoryCreateFormInput } from './inventory-create-schema';

// Which field fixes which refusal of the posting step (§9). Deliberately absent:
// REFERENCE_INACTIVE and REFERENCE_NOT_FOUND — `PublicError` is {code, message}, and the two
// catalog fields of this form (location, responsible person) are indistinguishable at this layer,
// so both fall through to the general alert whose message names the catalog (Task 10).
const fieldByFailureCode: Readonly<Record<string, keyof InventoryCreateFormInput>> = {
  BASIS_DOCUMENT_REQUIRED: 'documentId',
  BASIS_DOCUMENT_TYPE_NOT_ALLOWED: 'documentId',
  DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT: 'documentId',
  DOCUMENT_NOT_ALLOWED: 'documentId',
  DOCUMENT_NOT_FOUND: 'documentId',
  QUANTITY_NOT_POSITIVE: 'quantity',
  QUANTITY_NOT_INTEGER: 'quantity',
  QUANTITY_TOO_LARGE: 'quantity',
  OPERATION_LINES_REQUIRED: 'quantity',
  DESTINATION_REQUIRED: 'locationId',
  OPERATION_DATE_INVALID: 'operationDate',
  OPERATION_TYPE_NOT_FOUND: 'operationTypeId',
};

export function operationSaveFailureField(code: string): keyof InventoryCreateFormInput | null {
  return fieldByFailureCode[code] ?? null;
}
```

- [ ] **Step 4: Прогнати тест**

Run: `pnpm vitest run tests/unit/operation-save-failure.test.ts`
Expected: PASS.

- [ ] **Step 5: Коміт**

```bash
git add src/features/inventory/model/operation-save-failure.ts tests/unit/operation-save-failure.test.ts
git commit -m "feat(inventory): map a posting refusal onto the field that fixes it"
```

---

### Task 9: Маршрут створення і вхід зі списку

**Files:**
- Create: `src/features/inventory/pages/InventoryCreatePage.tsx`
- Modify: `src/features/inventory/routes.tsx`
- Modify: `src/features/inventory/pages/InventoryPage.tsx`
- Modify: `src/features/inventory/ui/InventoryTable.tsx` (лише коментар біля `emptyAction`)
- Test: `tests/renderer/inventory-create-page.test.tsx`

**Interfaces:**
- Consumes: нічого з попередніх задач.
- Produces: маршрут `/inventory/new` із компонентом `InventoryCreatePage`, спільну тестову преамбулу `installApi` / `renderAt`. Використають Task 10–13.

- [ ] **Step 1: Написати падючі тести входу**

Створити `tests/renderer/inventory-create-page.test.tsx`. Стаби jsdom (`getComputedStyle`, `matchMedia`, `ResizeObserver`) скопіювати з `tests/renderer/inventory-page.test.tsx` дослівно:

```tsx
// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app/App';
import type {
  AccountingApi, DocumentDto, InventorySummaryDto, OperationDto, OperationTypeDto,
  PageDto, ReferenceDto, Result,
} from '../../src/shared/contracts';

// (jsdom stubs: copy the getComputedStyle / matchMedia / ResizeObserver block from
// tests/renderer/inventory-page.test.tsx verbatim.)

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

const emptyPage: PageDto<InventorySummaryDto> = { items: [], total: 0 };

function installApi(overrides: {
  readonly inventory?: Partial<AccountingApi['inventory']>;
  readonly operations?: Partial<AccountingApi['operations']>;
  readonly operationTypes?: Partial<AccountingApi['operationTypes']>;
  readonly documents?: Partial<AccountingApi['documents']>;
  readonly references?: Partial<AccountingApi['references']>;
} = {}): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {
        search: vi.fn(async () => ok(emptyPage)),
        getCard: vi.fn(async () => ok(null)),
        create: vi.fn(),
        update: vi.fn(),
        archive: vi.fn(),
        ...overrides.inventory,
      },
      operations: { post: vi.fn(), ...overrides.operations },
      operationTypes: { list: vi.fn(async () => ok([] as OperationTypeDto[])), ...overrides.operationTypes },
      documents: {
        list: vi.fn(async () => ok({ items: [] as DocumentDto[], total: 0 })),
        ...overrides.documents,
      },
      documentTypes: {},
      references: {
        list: vi.fn(async () => ok([] as ReferenceDto[])),
        create: vi.fn(),
        ...overrides.references,
      },
      data: {},
    } as unknown as AccountingApi,
  });
}

function renderAt(path: string) {
  return render(<App history={createMemoryHistory({ initialEntries: [path] })} />);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('вхід у створення майна', () => {
  it('opens the creation screen from the inventory list', async () => {
    // Catches a production change that leaves the application with no path to create property at
    // all (§8.2.1: one entry, the "Створити майно" action on the list).
    installApi();
    renderAt('/inventory');

    await userEvent.click(await screen.findByRole('link', { name: 'Створити майно' }));

    expect(await screen.findByRole('heading', { name: 'Створення майна', level: 1 })).toBeTruthy();
  });

  it('offers the first card from an empty list', async () => {
    // Catches a production change that turns the empty list back into a dead end (§8.7: an empty
    // list is a sentence and an action, not an empty table).
    installApi();
    renderAt('/inventory');

    await userEvent.click(await screen.findByRole('link', { name: 'Створити першу картку' }));

    expect(await screen.findByRole('heading', { name: 'Створення майна', level: 1 })).toBeTruthy();
  });
});
```

- [ ] **Step 2: Прогнати тести й переконатися, що вони падають**

Run: `pnpm vitest run tests/renderer/inventory-create-page.test.tsx`
Expected: FAIL — посилань немає, маршруту немає.

- [ ] **Step 3: Додати сторінку-каркас**

Створити `src/features/inventory/pages/InventoryCreatePage.tsx`:

```tsx
import { Typography } from 'antd';

export function InventoryCreatePage() {
  return (
    <section aria-labelledby="inventory-create-title">
      <Typography.Title id="inventory-create-title" level={1}>
        Створення майна
      </Typography.Title>
    </section>
  );
}
```

- [ ] **Step 4: Оголосити маршрут**

У `src/features/inventory/routes.tsx` додати імпорт `InventoryCreatePage` і між `listRoute` та `cardRoute`:

```tsx
  const createCardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/inventory/new',
    component: InventoryCreatePage,
  });
```

Повернути `[listRoute, createCardRoute, cardRoute] as const`. Пошукових параметрів у маршруту немає: форма нічого не тримає в URL. Статичний шлях TanStack Router ранжує вище за `/inventory/$inventoryId`, тож конфлікту немає.

- [ ] **Step 5: Додати вхід у список**

У `src/features/inventory/pages/InventoryPage.tsx` імпортувати `Button` з `antd` і `Link` з `@tanstack/react-router`, поставити дію першим елементом у `Space`:

```tsx
        <Link to="/inventory/new">
          <Button type="primary">Створити майно</Button>
        </Link>
```

і передати таблиці порожню дію:

```tsx
            emptyAction={<Link to="/inventory/new">Створити першу картку</Link>}
```

У `src/features/inventory/ui/InventoryTable.tsx` замінити коментар `{/* Дію створення додає пункт 4: до нього кнопка вела б у нікуди. */}` на `{/* §8.7: створення першої картки; викликач — InventoryPage. */}`.

- [ ] **Step 6: Прогнати тести**

Run: `pnpm vitest run tests/renderer/inventory-create-page.test.tsx`
Expected: PASS.

- [ ] **Step 7: Коміт**

```bash
git add src/features/inventory tests/renderer/inventory-create-page.test.tsx
git commit -m "feat(inventory): open a creation screen from the list"
```

---

### Task 10: Збереження самої картки

**Files:**
- Modify: `src/features/inventory/api/inventory-api.ts`
- Create: `src/features/inventory/model/useInventoryCreation.ts`
- Create: `src/features/inventory/ui/InventoryCreateForm.tsx`
- Create: `src/features/inventory/ui/InventoryCreateForm.module.css`
- Modify: `src/features/inventory/pages/InventoryCreatePage.tsx`
- Modify: `src/features/inventory/model/inventory-create-schema.ts` (додати `todayIsoDate`)
- Test: `tests/renderer/inventory-create-page.test.tsx`

**Interfaces:**
- Consumes: `InventoryDetailsFields` (Task 6), `inventoryCreateSchema` і `inventoryCreateDefaults` (Task 7).
- Produces:
  - `useInventoryCreateMutation()` і експортовану `invalidateInventory(queryClient, inventoryId)` в `api/inventory-api.ts`;
  - `useInventoryCreation(): { createdInventory: InventorySummaryDto | null; cardFailure: PublicError | null; postingFailure: PublicError | null; isSaving: boolean; saveCardOnly(values: InventoryCreateFormValues): Promise<void>; saveWithInitialBalance(values: InventoryCreateFormValues, state: 'DRAFT' | 'POSTED'): Promise<void> }`;
  - `todayIsoDate(): string`.
  Використають Task 11–13.

- [ ] **Step 1: Написати падючі тести**

Додати в `tests/renderer/inventory-create-page.test.tsx`:

```tsx
describe('збереження лише картки', () => {
  it('sends the requisites exactly as typed and opens the new card', async () => {
    // Catches a production change that loses digits of a long inventory number or turns kopiykas
    // into a float on the way to the boundary (§9, §4.2).
    const created: InventorySummaryDto = {
      id: 'inventory-1', inventoryNumber: '0000000000000000000000000000042', name: 'Ноутбук',
      unit: 'шт.', unitPriceMinor: 152_500, bookId: null, bookName: null, sheet: null,
      isActive: true, totalQuantityMilli: 0, totalValueMinor: 0,
      createdAt: '2026-08-22T10:00:00.000Z', updatedAt: '2026-08-22T10:00:00.000Z',
    };
    const create = vi.fn(async () => ok(created));
    installApi({
      inventory: {
        create,
        getCard: vi.fn(async () => ok({ ...created, holderDistribution: [], operationHistory: [], documents: [] })),
      },
    });
    renderAt('/inventory/new');

    await userEvent.type(await screen.findByLabelText('Інвентарний номер'), '0000000000000000000000000000042');
    await userEvent.type(screen.getByLabelText('Назва'), 'Ноутбук');
    await userEvent.type(screen.getByLabelText('Одиниця виміру'), 'шт.');
    await userEvent.type(screen.getByLabelText('Ціна за одиницю, грн'), '1525,00');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти картку' }));

    await waitFor(() => expect(create).toHaveBeenCalledWith({
      inventoryNumber: '0000000000000000000000000000042',
      name: 'Ноутбук',
      unit: 'шт.',
      unitPriceMinor: 152_500,
      bookId: null,
      sheet: null,
    }));
    expect(await screen.findByRole('heading', { name: 'Ноутбук', level: 1 })).toBeTruthy();
  });

  it('keeps the entered values and names the field when the card is refused', async () => {
    // Catches a production change that clears the form on refusal or hides which field fixes it
    // (§9: a failed save never resets the form and names the place of correction).
    const create = vi.fn(async () => ({
      ok: false as const,
      error: { code: 'ACTIVE_INVENTORY_NUMBER_EXISTS' as const, message: 'Такий інвентарний номер уже існує' },
    }));
    installApi({ inventory: { create } });
    renderAt('/inventory/new');

    await userEvent.type(await screen.findByLabelText('Інвентарний номер'), 'INV-1');
    await userEvent.type(screen.getByLabelText('Назва'), 'Ноутбук');
    await userEvent.type(screen.getByLabelText('Одиниця виміру'), 'шт.');
    await userEvent.type(screen.getByLabelText('Ціна за одиницю, грн'), '10,00');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти картку' }));

    expect(await screen.findByText('Такий інвентарний номер уже існує')).toBeTruthy();
    expect((screen.getByLabelText('Інвентарний номер') as HTMLInputElement).value).toBe('INV-1');
  });
});
```

- [ ] **Step 2: Прогнати тести й переконатися, що вони падають**

Run: `pnpm vitest run tests/renderer/inventory-create-page.test.tsx`
Expected: FAIL — форми на сторінці немає.

- [ ] **Step 3: Додати мутацію створення**

У `src/features/inventory/api/inventory-api.ts` додати після `useInventoryCardQuery`:

```ts
export function useInventoryCreateMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: InventoryCreateRequest) =>
      invokeInventoryApi(
        () => window.accountingApi.inventory.create(request),
        'Не вдалося створити картку майна',
      ),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: inventoryKeys.lists() }),
    retry: false,
  });
}
```

і зробити наявну `invalidateInventory` експортованою (`export async function invalidateInventory(...)`): її кличе модель створення після проведення операції — у межах цієї ж фічі. З `index.ts` вона не експортується: крос-фічевого викликача немає.

- [ ] **Step 4: Написати модель створення**

Створити `src/features/inventory/model/useInventoryCreation.ts`:

```ts
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { InventorySummaryDto, PublicError } from '../../../shared/contracts';
import type { OperationPostRequest } from '../../../shared/schemas';
import { OperationsRendererError, usePostOperationMutation } from '../../operations';
import {
  InventoryRendererError,
  invalidateInventory,
  useInventoryCreateMutation,
} from '../api/inventory-api';
import { initialBalanceRequest } from './inventory-create-request';
import type { InventoryCreateFormValues } from './inventory-create-schema';
import { inventoryFormValuesToRequest } from './inventory-form-request';

function publicErrorOf(error: Error | null, failureMessage: string): PublicError | null {
  if (!error) {
    return null;
  }
  return error instanceof InventoryRendererError || error instanceof OperationsRendererError
    ? error.publicError
    : { code: 'INTERNAL_ERROR', message: failureMessage };
}

/**
 * Decision 23: the card and the posting are two business operations in two transactions. The
 * "card already exists" phase is read from the create mutation's own data instead of mirrored
 * into state — which is why retrying a refused posting cannot create the card twice.
 */
export function useInventoryCreation() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const createInventory = useInventoryCreateMutation();
  const postOperation = usePostOperationMutation();
  const createdInventory: InventorySummaryDto | null = createInventory.data ?? null;

  async function ensureCard(values: InventoryCreateFormValues): Promise<InventorySummaryDto> {
    return createdInventory ?? createInventory.mutateAsync(inventoryFormValuesToRequest(values));
  }

  function openCard(inventoryId: string): void {
    navigate({ to: '/inventory/$inventoryId', params: { inventoryId } });
  }

  async function saveCardOnly(values: InventoryCreateFormValues): Promise<void> {
    try {
      const card = await ensureCard(values);
      openCard(card.id);
    } catch {
      // The refusal already lives in the mutation state, and the form reads it from there (§9).
      return;
    }
  }

  async function saveWithInitialBalance(
    values: InventoryCreateFormValues,
    state: OperationPostRequest['state'],
  ): Promise<void> {
    try {
      const card = await ensureCard(values);
      await postOperation.mutateAsync(initialBalanceRequest(values, card.id, state));
      await invalidateInventory(queryClient, card.id);
      openCard(card.id);
    } catch {
      // Either step can be refused; a card that was already created stays (decision 23).
      return;
    }
  }

  return {
    createdInventory,
    cardFailure: publicErrorOf(createInventory.error, 'Не вдалося створити картку майна'),
    postingFailure: publicErrorOf(postOperation.error, 'Не вдалося зберегти операцію'),
    isSaving: createInventory.isPending || postOperation.isPending,
    saveCardOnly,
    saveWithInitialBalance,
  };
}
```

- [ ] **Step 5: Додати `todayIsoDate` у схему**

У кінець `src/features/inventory/model/inventory-create-schema.ts`:

```ts
/**
 * The local calendar date, not the UTC one: `toISOString` in Kyiv names yesterday for three hours
 * every night. `sv-SE` is the locale whose short date format already is `YYYY-MM-DD`.
 */
export function todayIsoDate(): string {
  return new Intl.DateTimeFormat('sv-SE').format(new Date());
}
```

- [ ] **Step 6: Написати форму (поки лише блок 1)**

Створити `src/features/inventory/ui/InventoryCreateForm.module.css`:

```css
.actions {
  margin-top: 16px;
}
```

Створити `src/features/inventory/ui/InventoryCreateForm.tsx`:

```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Form, Space } from 'antd';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { InventorySummaryDto, PublicError } from '../../../shared/contracts';
import type { OperationPostRequest } from '../../../shared/schemas';
import {
  inventoryCreateDefaults,
  inventoryCreateSchema,
  todayIsoDate,
  type InventoryCreateFormInput,
  type InventoryCreateFormValues,
} from '../model/inventory-create-schema';
import { inventorySaveFailureField } from '../model/inventory-save-failure';
import { InventoryDetailsFields } from './InventoryDetailsFields';
import styles from './InventoryCreateForm.module.css';

type InventoryCreateFormProps = {
  readonly createdInventory: InventorySummaryDto | null;
  readonly cardFailure: PublicError | null;
  readonly postingFailure: PublicError | null;
  readonly isSaving: boolean;
  readonly saveCardOnly: (values: InventoryCreateFormValues) => Promise<void>;
  readonly saveWithInitialBalance: (
    values: InventoryCreateFormValues,
    state: OperationPostRequest['state'],
  ) => Promise<void>;
};

export function InventoryCreateForm({
  createdInventory, cardFailure, postingFailure, isSaving, saveCardOnly, saveWithInitialBalance,
}: InventoryCreateFormProps) {
  // The default date is read once per mount: a form that quietly changed its own date at midnight
  // would be a second owner of the value the user is looking at.
  const [defaultValues] = useState(() => inventoryCreateDefaults(todayIsoDate()));
  const {
    control,
    formState: { errors },
    handleSubmit,
  } = useForm<InventoryCreateFormInput, undefined, InventoryCreateFormValues>({
    resolver: zodResolver(inventoryCreateSchema),
    defaultValues,
  });

  // Ant Design's Form supplies layout only. Three finishing actions (§8.2.1) mean each button
  // carries its own intent instead of one `onFinish` — the intent is the operation's state, a
  // domain value, not a boolean switch.
  return (
    <Form layout="vertical">
      <InventoryDetailsFields control={control} errors={errors} saveFailure={cardFailure} />
      {cardFailure && inventorySaveFailureField(cardFailure.code) === null ? (
        <Alert type="error" showIcon title={cardFailure.message} />
      ) : null}
      <Space className={styles.actions}>
        <Button
          type="primary"
          loading={isSaving}
          onClick={handleSubmit((values) => saveCardOnly(values))}
        >
          Зберегти картку
        </Button>
      </Space>
    </Form>
  );
}
```

`postingFailure` і `saveWithInitialBalance` тут ще не використовуються — їх підключає Task 11; якщо лінтер відмовиться від невикористаних пропсів, додати блок 2 у тій же задачі, а не глушити правило.

- [ ] **Step 7: Підключити форму до сторінки**

`src/features/inventory/pages/InventoryCreatePage.tsx`:

```tsx
import { Typography } from 'antd';
import { useInventoryCreation } from '../model/useInventoryCreation';
import { InventoryCreateForm } from '../ui/InventoryCreateForm';

export function InventoryCreatePage() {
  const creation = useInventoryCreation();
  return (
    <section aria-labelledby="inventory-create-title">
      <Typography.Title id="inventory-create-title" level={1}>
        Створення майна
      </Typography.Title>
      <InventoryCreateForm
        createdInventory={creation.createdInventory}
        cardFailure={creation.cardFailure}
        postingFailure={creation.postingFailure}
        isSaving={creation.isSaving}
        saveCardOnly={creation.saveCardOnly}
        saveWithInitialBalance={creation.saveWithInitialBalance}
      />
    </section>
  );
}
```

- [ ] **Step 8: Прогнати тести**

Run: `pnpm vitest run tests/renderer/inventory-create-page.test.tsx`
Expected: PASS.

- [ ] **Step 9: Коміт**

```bash
git add src/features/inventory tests/renderer/inventory-create-page.test.tsx
git commit -m "feat(inventory): save a card from the creation screen"
```

---

### Task 11: Розвилка й проведення початкового залишку

**Files:**
- Create: `src/features/inventory/ui/InitialBalanceFields.tsx`
- Modify: `src/features/inventory/ui/InventoryCreateForm.tsx`
- Test: `tests/renderer/inventory-create-page.test.tsx`

**Interfaces:**
- Consumes: `useOperationTypes` (Task 2), `usePostOperationMutation` через модель (Task 3, 10), `BasisDocumentSelect` (Task 5), `initialBalanceRequest`, `incomingOperationTypes`, `canPostInitialBalance` (Task 7), `operationSaveFailureField` (Task 8).
- Produces: блок 2 форми і дію «Зберегти й провести»; тестові фікстури `incomingType`, `location`, `createdCard`, `fillCardRequisites`. Використають Task 12 і 13.

- [ ] **Step 1: Написати падючий тест**

Додати в `tests/renderer/inventory-create-page.test.tsx`:

```tsx
const incomingType: OperationTypeDto = {
  id: 'type-1', name: 'Початковий залишок', primitive: 'INCOMING', basisDocumentRequired: false,
  allowedDocumentTypeIds: [], isActive: true, updatedAt: '2026-08-22T10:00:00.000Z',
};

const location: ReferenceDto = {
  id: 'location-1', name: 'Склад №1', isActive: true,
  createdAt: '2026-08-22T10:00:00.000Z', updatedAt: '2026-08-22T10:00:00.000Z',
};

const createdCard: InventorySummaryDto = {
  id: 'inventory-1', inventoryNumber: 'INV-1', name: 'Дріт', unit: 'кг',
  unitPriceMinor: 10_000, bookId: null, bookName: null, sheet: null, isActive: true,
  totalQuantityMilli: 0, totalValueMinor: 0,
  createdAt: '2026-08-22T10:00:00.000Z', updatedAt: '2026-08-22T10:00:00.000Z',
};

const postedOperation = { id: 'operation-1' } as OperationDto;

async function fillCardRequisites(): Promise<void> {
  await userEvent.type(await screen.findByLabelText('Інвентарний номер'), 'INV-1');
  await userEvent.type(screen.getByLabelText('Назва'), 'Дріт');
  await userEvent.type(screen.getByLabelText('Одиниця виміру'), 'кг');
  await userEvent.type(screen.getByLabelText('Ціна за одиницю, грн'), '100,00');
}

async function chooseInitialBalance(): Promise<void> {
  await userEvent.click(screen.getByRole('radio', { name: 'З початковим залишком' }));
  await userEvent.click(await screen.findByRole('combobox', { name: 'Тип операції' }));
  await userEvent.click(await screen.findByTitle('Початковий залишок'));
  await userEvent.click(screen.getByRole('combobox', { name: 'Місце зберігання' }));
  await userEvent.click(await screen.findByTitle('Склад №1'));
}

describe('створення з початковим залишком', () => {
  it('creates the card, then posts the operation, in that order', async () => {
    // Catches a production change that merges two business operations into one request, or sends
    // a fractional quantity as a float instead of integer thousandths (decision 23; §4.3).
    const create = vi.fn(async () => ok(createdCard));
    const post = vi.fn(async () => ok(postedOperation));
    installApi({
      inventory: {
        create,
        getCard: vi.fn(async () => ok({ ...createdCard, holderDistribution: [], operationHistory: [], documents: [] })),
      },
      operations: { post },
      operationTypes: { list: vi.fn(async () => ok([incomingType])) },
      references: { list: vi.fn(async () => ok([location])) },
    });
    renderAt('/inventory/new');

    await fillCardRequisites();
    await chooseInitialBalance();
    await userEvent.type(screen.getByLabelText('Кількість'), '2,5');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти й провести' }));

    await waitFor(() => expect(post).toHaveBeenCalledWith({
      operationTypeId: 'type-1',
      state: 'POSTED',
      operationDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      note: null,
      documentId: null,
      source: null,
      destination: { locationId: 'location-1', personId: null },
      lines: [{ inventoryItemId: 'inventory-1', quantityMilli: 2500 }],
    }));
    expect(create.mock.invocationCallOrder[0]).toBeLessThan(post.mock.invocationCallOrder[0]);
  });
});
```

- [ ] **Step 2: Прогнати тест і переконатися, що він падає**

Run: `pnpm vitest run tests/renderer/inventory-create-page.test.tsx`
Expected: FAIL — перемикача й полів блоку 2 немає.

- [ ] **Step 3: Написати поля блоку 2**

Створити `src/features/inventory/ui/InitialBalanceFields.tsx`:

```tsx
import { Form, Input, Select, Typography } from 'antd';
import { Controller, useWatch, type Control } from 'react-hook-form';
import type { PublicError } from '../../../shared/contracts';
import { BasisDocumentSelect } from '../../documents';
import { useOperationTypes } from '../../operation-types';
import { ReferenceSelect } from '../../references';
import { incomingOperationTypes } from '../model/initial-balance-policy';
import type { InventoryCreateFormInput } from '../model/inventory-create-schema';
import { operationSaveFailureField } from '../model/operation-save-failure';

type InitialBalanceFieldsProps = {
  readonly control: Control<InventoryCreateFormInput>;
  readonly errors: Partial<Record<keyof InventoryCreateFormInput, { readonly message?: string }>>;
  readonly postingFailure: PublicError | null;
};

export function InitialBalanceFields({ control, errors, postingFailure }: InitialBalanceFieldsProps) {
  // Configuration shared by the whole application arrives through a hook, not through a prop the
  // page would have to thread (docs/rules/renderer.md §3a).
  const operationTypes = useOperationTypes();
  const selectedOperationTypeId = useWatch({ control, name: 'operationTypeId' });
  const unit = useWatch({ control, name: 'unit' });
  const incoming = incomingOperationTypes(operationTypes.data ?? []);
  const selectedOperationType = incoming.find((type) => type.id === selectedOperationTypeId) ?? null;
  const failedField = postingFailure ? operationSaveFailureField(postingFailure.code) : null;

  function helpFor(field: keyof InventoryCreateFormInput): string | undefined {
    return errors[field]?.message ?? (failedField === field ? postingFailure?.message : undefined);
  }

  return (
    <>
      <Form.Item
        label="Тип операції"
        htmlFor="initial-operation-type"
        validateStatus={errors.operationTypeId || failedField === 'operationTypeId' ? 'error' : ''}
        help={helpFor('operationTypeId')}
      >
        <Controller
          control={control}
          name="operationTypeId"
          render={({ field }) => (
            <Select
              id="initial-operation-type"
              aria-label="Тип операції"
              allowClear
              placeholder="Не вказано"
              loading={operationTypes.isLoading}
              value={field.value === '' ? null : field.value}
              onChange={(next: string | null) => field.onChange(next ?? '')}
              onBlur={field.onBlur}
              options={incoming.map((type) => ({ value: type.id, label: type.name }))}
            />
          )}
        />
        {/* §8.7: the obstacle is visible at once. Creating an operation type belongs to the
            settings screen (roadmap item 9, §8.5), so this is a sentence without an action — the
            same deliberate deviation item 3 recorded, revisited when that screen exists. */}
        {operationTypes.isSuccess && incoming.length === 0 ? (
          <Typography.Text type="secondary">
            Активних типів надходження ще немає. Їх налаштовують в обліковій конфігурації.
          </Typography.Text>
        ) : null}
      </Form.Item>
      <Form.Item
        label={selectedOperationType?.basisDocumentRequired ? 'Документ-підстава (обов’язковий)' : 'Документ-підстава'}
        htmlFor="initial-basis-document"
        validateStatus={failedField === 'documentId' ? 'error' : ''}
        help={helpFor('documentId')}
      >
        <Controller
          control={control}
          name="documentId"
          render={({ field }) => (
            <BasisDocumentSelect
              id="initial-basis-document"
              label="Документ-підстава"
              allowedDocumentTypeIds={selectedOperationType?.allowedDocumentTypeIds ?? []}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              disabled={selectedOperationType === null}
            />
          )}
        />
      </Form.Item>
      <Form.Item
        label="Місце зберігання"
        htmlFor="initial-location"
        validateStatus={errors.locationId || failedField === 'locationId' ? 'error' : ''}
        help={helpFor('locationId')}
      >
        <Controller
          control={control}
          name="locationId"
          render={({ field }) => (
            <ReferenceSelect
              kind="LOCATION"
              id="initial-location"
              label="Місце зберігання"
              createLabel="Створити місце зберігання"
              emptyMessage="Місць зберігання ще немає"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </Form.Item>
      {/* §4.4: a place with nobody personally responsible keeps an empty person, not an invented
          user. The field is therefore optional and its empty value is legitimate. */}
      <Form.Item label="Відповідальна особа" htmlFor="initial-person">
        <Controller
          control={control}
          name="personId"
          render={({ field }) => (
            <ReferenceSelect
              kind="RESPONSIBLE_PERSON"
              id="initial-person"
              label="Відповідальна особа"
              createLabel="Створити відповідальну особу"
              emptyMessage="Відповідальних осіб ще немає"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </Form.Item>
      <Form.Item
        label={unit === '' ? 'Кількість' : `Кількість, ${unit}`}
        htmlFor="initial-quantity"
        validateStatus={errors.quantity || failedField === 'quantity' ? 'error' : ''}
        help={helpFor('quantity')}
      >
        <Controller
          control={control}
          name="quantity"
          render={({ field }) => (
            <Input id="initial-quantity" aria-label="Кількість" inputMode="decimal" {...field} />
          )}
        />
      </Form.Item>
      {/* §8.2.1 does not list the date, but §6.2 has no operation without one and §4.6 expects
          entries made days after the fact — so it is a visible field defaulted to today, never a
          silent stamp. */}
      <Form.Item
        label="Дата операції"
        htmlFor="initial-operation-date"
        validateStatus={errors.operationDate || failedField === 'operationDate' ? 'error' : ''}
        help={helpFor('operationDate')}
      >
        <Controller
          control={control}
          name="operationDate"
          render={({ field }) => (
            <Input id="initial-operation-date" placeholder="РРРР-ММ-ДД" {...field} />
          )}
        />
      </Form.Item>
    </>
  );
}
```

- [ ] **Step 4: Додати розвилку й дію проведення у форму**

У `src/features/inventory/ui/InventoryCreateForm.tsx`:

1. Додати імпорти: `Radio` з `antd`, `Controller` і `useWatch` з `react-hook-form`, `useOperationTypes` з `../../operation-types`, `canPostInitialBalance` і `incomingOperationTypes` з `../model/initial-balance-policy`, `InitialBalanceFields` з `./InitialBalanceFields`.
2. Після `useForm` додати спостережувані значення й правило кнопки:

```tsx
  const entry = useWatch({ control, name: 'entry' });
  const operationTypeId = useWatch({ control, name: 'operationTypeId' });
  const documentId = useWatch({ control, name: 'documentId' });
  // The same cached query the fields below use: configuration comes from a hook, never from a
  // prop that forwards what a hook already provides (docs/rules/renderer.md §2).
  const operationTypes = useOperationTypes();
  const selectedOperationType =
    incomingOperationTypes(operationTypes.data ?? []).find((type) => type.id === operationTypeId) ?? null;
  const canPost = canPostInitialBalance({ operationType: selectedOperationType, documentId });
```

3. Після `InventoryDetailsFields` вставити розвилку §8.2.1:

```tsx
      <Form.Item label="Як майно потрапляє в облік">
        <Controller
          control={control}
          name="entry"
          render={({ field }) => (
            <Radio.Group
              {...field}
              options={[
                { value: 'CARD_ONLY', label: 'Поки лише картка' },
                { value: 'WITH_BALANCE', label: 'З початковим залишком' },
              ]}
            />
          )}
        />
      </Form.Item>
      {entry === 'WITH_BALANCE' ? (
        <InitialBalanceFields control={control} errors={errors} postingFailure={postingFailure} />
      ) : null}
      {postingFailure && operationSaveFailureField(postingFailure.code) === null ? (
        <Alert type="error" showIcon title={postingFailure.message} />
      ) : null}
```

4. Замінити блок дій:

```tsx
      <Space className={styles.actions}>
        {entry === 'CARD_ONLY' ? (
          <Button type="primary" loading={isSaving} onClick={handleSubmit((values) => saveCardOnly(values))}>
            Зберегти картку
          </Button>
        ) : (
          <Button
            type="primary"
            disabled={!canPost}
            loading={isSaving}
            onClick={handleSubmit((values) => saveWithInitialBalance(values, 'POSTED'))}
          >
            Зберегти й провести
          </Button>
        )}
      </Space>
```

Імпортувати `operationSaveFailureField` із `../model/operation-save-failure`.

- [ ] **Step 5: Прогнати тести**

Run: `pnpm vitest run tests/renderer/inventory-create-page.test.tsx`
Expected: PASS.

- [ ] **Step 6: Коміт**

```bash
git add src/features/inventory tests/renderer/inventory-create-page.test.tsx
git commit -m "feat(inventory): create a card together with its initial balance"
```

---

### Task 12: Картка створена, проведення відхилено

**Files:**
- Modify: `src/features/inventory/ui/InventoryCreateForm.tsx`
- Test: `tests/renderer/inventory-create-page.test.tsx`

**Interfaces:**
- Consumes: `createdInventory` і `postingFailure` з `useInventoryCreation` (Task 10).
- Produces: замкнений блок 1 і дію «Повторити проведення».

- [ ] **Step 1: Написати падючий тест**

Додати в `describe('створення з початковим залишком')`:

```tsx
  it('keeps the created card and retries only the posting', async () => {
    // Catches a production change that creates a second card when the user retries a refused
    // posting (decision 23: two transactions, and the card that was saved stays saved).
    const create = vi.fn(async () => ok(createdCard));
    const post = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'REFERENCE_INACTIVE', message: 'Місце зберігання деактивовано' },
      })
      .mockResolvedValueOnce(ok(postedOperation));
    installApi({
      inventory: {
        create,
        getCard: vi.fn(async () => ok({ ...createdCard, holderDistribution: [], operationHistory: [], documents: [] })),
      },
      operations: { post },
      operationTypes: { list: vi.fn(async () => ok([incomingType])) },
      references: { list: vi.fn(async () => ok([location])) },
    });
    renderAt('/inventory/new');

    await fillCardRequisites();
    await chooseInitialBalance();
    await userEvent.type(screen.getByLabelText('Кількість'), '2,5');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти й провести' }));

    expect(await screen.findByText('Місце зберігання деактивовано')).toBeTruthy();
    expect(await screen.findByText('Картку створено')).toBeTruthy();
    expect(screen.queryByLabelText('Інвентарний номер')).toBeNull();
    expect(screen.getByRole('link', { name: 'Перейти до картки' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Повторити проведення' }));

    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(create).toHaveBeenCalledTimes(1);
  });
```

- [ ] **Step 2: Прогнати тест і переконатися, що він падає**

Run: `pnpm vitest run tests/renderer/inventory-create-page.test.tsx`
Expected: FAIL — блок 1 лишається редагованим, кнопки «Повторити проведення» немає.

- [ ] **Step 3: Замкнути блок 1 у підсумок**

У `src/features/inventory/ui/InventoryCreateForm.tsx` замінити безумовний `InventoryDetailsFields` на розвилку за фазою (імпортувати `Link` з `@tanstack/react-router`):

```tsx
      {createdInventory ? (
        // Decision 23: the card is saved and stays saved, so block 1 becomes a summary and the
        // only thing left to retry is the posting. The card cannot be created twice because
        // nothing here can call the create mutation again.
        <Alert
          type="success"
          showIcon
          title="Картку створено"
          description={
            <Link to="/inventory/$inventoryId" params={{ inventoryId: createdInventory.id }}>
              {`${createdInventory.inventoryNumber} · ${createdInventory.name}`}
            </Link>
          }
        />
      ) : (
        <InventoryDetailsFields control={control} errors={errors} saveFailure={cardFailure} />
      )}
```

Розвилку «Як майно потрапляє в облік» після створення картки не показувати — варіант «поки лише картка» вже стався; поля блоку 2 показувати завжди, коли `createdInventory !== null`:

```tsx
      {createdInventory === null ? (
        <Form.Item label="Як майно потрапляє в облік">{/* Radio.Group як у Task 11 */}</Form.Item>
      ) : null}
      {createdInventory !== null || entry === 'WITH_BALANCE' ? (
        <InitialBalanceFields control={control} errors={errors} postingFailure={postingFailure} />
      ) : null}
```

- [ ] **Step 4: Перейменувати дію й дати вихід**

У блоці дій головна кнопка отримує назву за фазою, а поруч з'являється вихід із форми:

```tsx
        <Button
          type="primary"
          disabled={!canPost}
          loading={isSaving}
          onClick={handleSubmit((values) => saveWithInitialBalance(values, 'POSTED'))}
        >
          {createdInventory ? 'Повторити проведення' : 'Зберегти й провести'}
        </Button>
        {createdInventory ? (
          <Link to="/inventory/$inventoryId" params={{ inventoryId: createdInventory.id }}>
            Перейти до картки
          </Link>
        ) : null}
```

Кнопка «Зберегти картку» показується лише коли `createdInventory === null && entry === 'CARD_ONLY'`.

- [ ] **Step 5: Прогнати тести**

Run: `pnpm vitest run tests/renderer/inventory-create-page.test.tsx`
Expected: PASS.

- [ ] **Step 6: Коміт**

```bash
git add src/features/inventory tests/renderer/inventory-create-page.test.tsx
git commit -m "feat(inventory): retry only the posting when the card is already saved"
```

---

### Task 13: Чернетка і порожній перелік типів надходження

**Files:**
- Modify: `src/features/inventory/ui/InventoryCreateForm.tsx`
- Test: `tests/renderer/inventory-create-page.test.tsx`

**Interfaces:**
- Consumes: `saveWithInitialBalance(values, 'DRAFT')` (Task 10), `canPostInitialBalance` (Task 7).
- Produces: дію «Зберегти чернетку».

- [ ] **Step 1: Написати падючі тести**

Додати в той самий `describe`:

```tsx
  it('saves a draft even when the type requires a basis document nobody has yet', async () => {
    // Catches a production change that blocks a draft on a basis check the specification defers
    // to posting (decision 22) — the escape §8.7 offers while no suitable document exists.
    const requiresBasis: OperationTypeDto = {
      ...incomingType, basisDocumentRequired: true, allowedDocumentTypeIds: ['doc-type-1'],
    };
    const create = vi.fn(async () => ok(createdCard));
    const post = vi.fn(async () => ok(postedOperation));
    installApi({
      inventory: {
        create,
        getCard: vi.fn(async () => ok({ ...createdCard, holderDistribution: [], operationHistory: [], documents: [] })),
      },
      operations: { post },
      operationTypes: { list: vi.fn(async () => ok([requiresBasis])) },
      references: { list: vi.fn(async () => ok([location])) },
    });
    renderAt('/inventory/new');

    await fillCardRequisites();
    await chooseInitialBalance();
    await userEvent.type(screen.getByLabelText('Кількість'), '1');

    expect((screen.getByRole('button', { name: 'Зберегти й провести' }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти чернетку' }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(expect.objectContaining({ state: 'DRAFT', documentId: null })),
    );
  });

  it('explains an empty list of incoming operation types', async () => {
    // Catches a production change that shows an empty dropdown with no explanation on a fresh
    // database (§8.7: the obstacle is visible the moment the field appears).
    installApi({
      operationTypes: { list: vi.fn(async () => ok([] as OperationTypeDto[])) },
      references: { list: vi.fn(async () => ok([location])) },
    });
    renderAt('/inventory/new');

    await fillCardRequisites();
    await userEvent.click(screen.getByRole('radio', { name: 'З початковим залишком' }));

    expect(
      await screen.findByText('Активних типів надходження ще немає. Їх налаштовують в обліковій конфігурації.'),
    ).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Зберегти й провести' }) as HTMLButtonElement).disabled).toBe(true);
  });
```

- [ ] **Step 2: Прогнати тести й переконатися, що вони падають**

Run: `pnpm vitest run tests/renderer/inventory-create-page.test.tsx`
Expected: FAIL — кнопки «Зберегти чернетку» немає.

- [ ] **Step 3: Додати дію чернетки**

У блок дій `InventoryCreateForm.tsx`, перед головною кнопкою, коли `entry === 'WITH_BALANCE' || createdInventory !== null`:

```tsx
          {/* Decision 22: a draft is validated for neither basis nor balance, so this action is
              never disabled by `canPost` — it is the way out §8.7 promises when the paper the
              posting needs does not exist yet. */}
          <Button
            loading={isSaving}
            onClick={handleSubmit((values) => saveWithInitialBalance(values, 'DRAFT'))}
          >
            Зберегти чернетку
          </Button>
```

- [ ] **Step 4: Прогнати весь гейт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 5: Коміт**

```bash
git add src/features/inventory tests/renderer/inventory-create-page.test.tsx
git commit -m "feat(inventory): save an initial balance as a draft"
```

---

### Task 14: Відмова називає деактивований довідник

**Files:**
- Modify: `src/infrastructure/database/sqlite-operation-repository.ts`
- Test: `tests/integration/operation-service.test.ts` (наявний `it.each('rejects a newly selected inactive $referenceType')`)

**Interfaces:**
- Consumes: наявний `referenceInactive(referenceType, referenceId)`.
- Produces: повідомлення, що називає довідник. Код `REFERENCE_INACTIVE`, `referenceType` і `referenceId` не змінюються.

- [ ] **Step 1: Розширити наявний параметризований тест**

У `tests/integration/operation-service.test.ts` додати полю `message` в кожен із трьох випадків `it.each` і перевірити його в очікуванні:

```ts
    {
      referenceType: 'INVENTORY_ITEM',
      message: 'Картку майна заархівовано',
      deactivate: "UPDATE inventory_items SET is_active = 0 WHERE id = 'inventory-a'",
      draft: postedDraft({ /* без змін */ }),
    },
    {
      referenceType: 'LOCATION',
      message: 'Місце зберігання деактивовано',
      deactivate: "UPDATE locations SET is_active = 0 WHERE id = 'warehouse'",
      draft: postedDraft({ /* без змін */ }),
    },
    {
      referenceType: 'RESPONSIBLE_PERSON',
      message: 'Відповідальну особу деактивовано',
      deactivate: "UPDATE responsible_people SET is_active = 0 WHERE id = 'person-a'",
      draft: postedDraft({ /* без змін */ }),
    },
  ])('rejects a newly selected inactive $referenceType', async ({
    referenceType,
    message,
    deactivate,
    draft,
  }) => {
```

і в тілі тесту:

```ts
    // Catches a production change that leaves the user reading "Пов'язаний запис деактивовано"
    // with no way to tell which field fixes it: PublicError carries {code, message} only, so the
    // message is the only place that can name the catalog (§9).
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'REFERENCE_INACTIVE', referenceType, message },
    });
```

- [ ] **Step 2: Прогнати тест і переконатися, що він падає**

Run: `pnpm vitest run tests/integration/operation-service.test.ts`
Expected: FAIL — усі три випадки приходять із «Пов'язаний запис деактивовано».

- [ ] **Step 3: Назвати довідник у повідомленні**

У `src/infrastructure/database/sqlite-operation-repository.ts` замінити `referenceInactive`:

```ts
type InactiveReferenceType = Extract<AppError, { code: 'REFERENCE_INACTIVE' }>['referenceType'];

// The renderer cannot tell one catalog field from another — PublicError is {code, message} — so
// the message is what names the place of correction (§9). Exhaustive by type: a fourth reference
// type would not compile without its own sentence.
const inactiveReferenceMessages: Readonly<Record<InactiveReferenceType, string>> = {
  INVENTORY_ITEM: 'Картку майна заархівовано',
  LOCATION: 'Місце зберігання деактивовано',
  RESPONSIBLE_PERSON: 'Відповідальну особу деактивовано',
};

function referenceInactive(
  referenceType: InactiveReferenceType,
  referenceId: string,
): AppError {
  return {
    code: 'REFERENCE_INACTIVE',
    message: inactiveReferenceMessages[referenceType],
    referenceType,
    referenceId,
  };
}
```

- [ ] **Step 4: Прогнати гейт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS. Будь-який інший тест, що очікував старе повідомлення, оновити в цьому ж кроці.

- [ ] **Step 5: Коміт**

```bash
git add src/infrastructure/database/sqlite-operation-repository.ts tests/integration/operation-service.test.ts
git commit -m "fix(operations): name the deactivated catalog in the refusal"
```

---

### Task 15: Документація і закриття пункту

**Files:**
- Modify: `docs/architecture.md`
- Modify: `docs/status.md`
- Delete: `docs/superpowers/plans/2026-08-22-inventory-creation-with-initial-balance.md`

**Interfaces:**
- Consumes: усе виконане вище.
- Produces: закритий пункт 4 чек-ліста; чинні рішення живуть в `architecture.md`, а не в плані.

- [ ] **Step 1: Записати рішення в `docs/architecture.md` §5.1**

Чотири абзаци — рішення й причина, без переказу коду:

1. **Дві фічі-обгортки.** `operation-types` і `operations` існують із самим сегментом `api`, за прецедентом `document-types`: канал потрібен рендереру раніше, ніж екран, а покласти його у фічу майна означало б віддати їй чужу здатність. Пункт 7 доллє в `operations` решту сегментів.
2. **`BasisDocumentSelect` живе у фічі документів.** Поле, що обирає документ, належить власнику документів; коли пункт 5 додасть створення документа, інлайн-створення (§8.7) з'явиться всередині цього компонента, а не гачком у фічі майна.
3. **`documentTypeIds: []` означає «жоден документ не підходить»,** а не «фільтра немає»: дзеркалить `PostOperation`, де порожній перелік допустимих підстав забороняє будь-яку.
4. **Фаза «картку створено» читається з мутації.** Рішення 23 виконується структурою: окремого стану, який міг би розійтися з дійсністю, немає, тож повторне проведення не може створити картку вдруге.

Там само — свідомі відступи: поле «Дата операції» додане понад перелік §8.2.1 (операції без дати не існує, §6.2; §4.6 очікує внесення заднім числом); примітка операції не додана (пункт 7); порожній перелік типів надходження дає речення без дії, доки немає екрана налаштувань (пункт 9); інлайн-створення документа-підстави відкладене до пункту 5.

- [ ] **Step 2: Оновити `docs/status.md`**

- §3, рядок «§8.2 Майно — створення, архівування, архівні картки»: створення картки з початковим залишком є (`/inventory/new`), архівування й архівні картки лишаються пункту 6;
- §3, рядок §8.7: місце зберігання й відповідальна особа стали довідниковими полями, порожній список майна має дію, документ-підстава обирається з наявних;
- §5: пункт 4 позначити `[x]` з одним абзацом «що зроблено» і посиланням на `architecture.md`;
- §6: прибрати техборг про `emptyAction` без викликача (знято); додати два нових — `PublicError` не розводить `REFERENCE_INACTIVE` на місце проти особи (структурована відмова на межі IPC, якщо це знадобиться більш ніж одному екрану) та інлайн-створення документа-підстави → пункт 5;
- §4: критерії §15.5 і §15.6 переходять у «виконано», §15.3 — у «частково» (перше майно з першим складом і першою книгою без виходу з форми тепер можливе).

- [ ] **Step 3: Прогнати повний гейт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS — усі три чисті.

- [ ] **Step 4: Пройти чекліст «Before marking a step complete» із CLAUDE.md**

Чотирнадцять питань, письмово. Особлива увага: 2 (кожен новий виклик іде через типізований preload, кожен канал валідований), 3 (жодного глибокого імпорту між фічами й жодного циклу), 4 (кількість і ціна — цілі, перетворення покриті тестами), 7 (запит екрана не відновлює доменних сутностей), 12 (жодного пропа, що лише передає те, що вже дає хук), 13 (кожен новий файл виправданий цією задачею, а не майбутньою).

- [ ] **Step 5: Видалити план і закомітити**

```bash
git rm docs/superpowers/plans/2026-08-22-inventory-creation-with-initial-balance.md
git add docs/status.md docs/architecture.md
git commit -m "docs: record item 4 done, delete executed plan"
```
