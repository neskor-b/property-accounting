# `SearchSelect` — серверний пошук і пагінація для полів вибору майна й документів

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** поле, що обирає майно або документ, більше не завантажує весь набір у пам'ять — воно шукає на сервері, показує сторінку з 20 збігів і довантажує наступні під час гортання.

**Архітектура:** на бекенді наявні читання `inventory.search` і `documents.list` дістають один необов'язковий фільтр точного збігу `ids` — усе інше (частковий пошук, `limit`/`offset`, `total`) там уже є. У рендерері з'являється пара «хук даних + поле»: `useSearchSelectSource` володіє інфініт-запитом, debounce і резолвом підпису обраного значення, `SearchSelect` — поведінкою поля. Транспорт лишається у фічі: `fetchPage` — аргумент хука в модулі `api`, а не проп компонента (`docs/rules/renderer.md` §2).

**Стек:** TypeScript, React 19, Ant Design 6 (`Select`, `onPopupScroll`, `popupRender`), TanStack Query 5 (`useInfiniteQuery`), Zod, `better-sqlite3`, Vitest.

**Спека:** `docs/spec.md` — §8 (межа між пошуком і фільтром, рішення 26, 27), §8.2 (пошук майна: інвентарний номер і найменування), §8.4 (пошук документів: номер документа й номер запису в журналі), §8.7 (порожні стани), §7.4 (архівна картка лишається доступною). Фіча **поза чек-лістом** `docs/status.md` §5 — окремий невеликий план на прохання користувача (30.08.2026). Пункти 8–13 чек-ліста від нього не залежать і не блокуються.

## Глобальні обмеження

- **Гейт:** `pnpm typecheck && pnpm lint && pnpm test` — усі три чисті перед кожним комітом. З Cowork-сесії доступні лише перші дві ноги (`./node_modules/.bin/tsc --noEmit`, `./node_modules/.bin/eslint --ext .ts,.tsx .`); `vitest` у мостовій VM не запускається (native-пакети зібрані під macOS). Тести запускає користувач на своєму Mac — не оголошувати задачу завершеною без його підтвердження.
- **Жодних нових залежностей.** `useInfiniteQuery` — уже наявний TanStack Query; debounce — уже наявний `useDebouncedCallback` (`src/renderer/lib/hooks`).
- **Українська для кожного рядка інтерфейсу**, колокейтно з фічею, яка ним володіє. Ніякого глобального файла рядків.
- **Межа IPC перевіряється в main:** нові поля лише розширюють наявні `z.strictObject` схеми; `register` уже дає перевірку відправника й контракт на канал. Нових каналів план не додає.
- **Цілі числа:** план не торкається арифметики кількості й грошей.
- **`docs/rules/renderer.md` §2:** транспортний адаптер фічі ніколи не передається пропсом. `fetchPage`/`fetchSelected` — аргументи хука, який викликається в `api` тієї самої фічі.
- **`docs/rules/renderer.md` §9:** renderer-тестів не існує. Перевірка рендерера — `typecheck`, `lint` і названий у задачі ручний прохід.
- **Ключі запитів приватні для фічі.** `renderer/lib` не знає жодного ключа: обидва ключі приходять у конфігу хука.

## Рішення брейншторму (30.08.2026)

1. **Обсяг — майно й документи.** Довідники (`references.list`) лишаються повністю завантаженими. Причина: `InventoryFilterChips` і `DocumentFilterChips` резолвлять `id → назва` саме з повного списку довідника, тож пагінація довідників спершу зламала б чіпи й потягла б окремий механізм резолву. Умова перегляду записана в `architecture.md` (Задача 6).
2. **Гортання — довантаження при прокручуванні** (`onPopupScroll`), плюс рядок «Показано N з M» у підвалі дропдауна.
3. **Підпис обраного значення — фільтр `ids` у наявних каналах**, не новий пакетний канал і не проп від викликача.
4. **Форма — хук + компонент**, а не один компонент із `fetchPage` у пропсах (§2 renderer.md).
5. **Назва — `SearchSelect` / `useSearchSelectSource`.**
6. **YAGNI:** множинний вибір, групи опцій і кастомний рендер опції не робимо.

## Структура файлів

| Файл | Відповідальність |
|---|---|
| `src/shared/schemas.ts` (M) | `ids` у `inventorySearchRequestSchema` і `documentSearchRequestSchema` |
| `src/application/ports/catalog-repositories.ts` (M) | `ids?: readonly string[]` у `InventorySearch` і `DocumentSearch` |
| `src/application/use-cases/inventory/manage-inventory.ts` (M) | нормалізація `ids` (дедуплікація) |
| `src/application/use-cases/documents/manage-documents.ts` (M) | те саме для документів |
| `src/infrastructure/database/sqlite-catalog-repositories.ts` (M) | `IN (…)` у двох читаннях |
| `src/renderer/lib/components/SearchSelect/use-search-select-source.ts` (C) | дані поля: інфініт-запит, debounce, резолв обраного |
| `src/renderer/lib/components/SearchSelect/SearchSelect.tsx` (C) | поведінка поля: пошук, прокрутка, підвал, порожній стан, помилка |
| `src/renderer/lib/components/SearchSelect/SearchSelect.module.css` (C) | лише розкладка підвала й нотаток |
| `src/renderer/lib/components/SearchSelect/index.ts` (C) | публічний вихід пари |
| `src/features/inventory/api/inventory-api.ts` (M) | `useInventorySummaryQuery`, `useInventoryOptionSource`, нові рівні ключів |
| `src/features/inventory/lib/formatInventoryItemLabel.ts` (C) | «номер — назва» одним місцем для поля й майстра операції |
| `src/features/inventory/ui/InventoryItemSelect/InventoryItemSelect.tsx` (M) | обгортка над `SearchSelect` |
| `src/features/inventory/index.ts` (M) | публічний API фічі: замість `useInventoryCardQuery` — `useInventorySummaryQuery` і форматер |
| `src/features/operations/ui/OperationLinesFields.tsx` (M) | зняття N+1: зведення замість повної картки на рядок |
| `src/features/documents/api/document-api.ts` (M) | `useDocumentOptionSource`, `fetchDocumentSummary`, нові рівні ключів |
| `src/features/documents/ui/BasisDocumentSelect/BasisDocumentSelect.tsx` (M) | обгортка над `SearchSelect`, модалка створення лишається |
| `src/features/documents/ui/DocumentCardTabs/DocumentLinksTab.tsx` (M) | поле «Зв'язати з документом» через `SearchSelect` |
| `tests/unit/manage-inventory-search.test.ts` (M) | нормалізація `ids` |
| `tests/unit/documents.test.ts` (M) | нормалізація `ids` для документів |
| `tests/integration/catalog-services.test.ts` (M) | SQL-фільтр обох читань |
| `docs/spec.md`, `docs/architecture.md`, `docs/status.md` (M) | вимога, обґрунтування, стан |

---

### Задача 1: фільтр `ids` у пошуку майна

**Файли:**
- Modify: `src/shared/schemas.ts:24-33`
- Modify: `src/application/ports/catalog-repositories.ts` (тип `InventorySearch`)
- Modify: `src/application/use-cases/inventory/manage-inventory.ts:19-36` (`normalizeSearch`)
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts:169-215` (`SqliteInventoryRepository.search`)
- Test: `tests/unit/manage-inventory-search.test.ts`, `tests/integration/catalog-services.test.ts`

**Interfaces:**
- Produces: `InventorySearch.ids?: readonly string[]`; `InventorySearchRequest.ids?: string[]` (через Zod). Порожній масив за контрактом не повертає нічого; `undefined` означає «без фільтра».

- [ ] **Крок 1: написати падаючі тести нормалізації**

У `tests/unit/manage-inventory-search.test.ts`, всередині наявного `describe('ManageInventory.search — normalizeSearch')`:

```ts
  it('deduplicates the identifier filter', async () => {
    const repository = createRecordingRepository();
    const service = new ManageInventory(repository, createReferences());

    await service.search({ query: '', ids: ['inventory-a', 'inventory-a', 'inventory-b'] });

    expect(repository.lastSearch?.ids).toEqual(['inventory-a', 'inventory-b']);
  });

  it('keeps an empty identifier filter empty: it means "nothing qualifies", not "no filter"', async () => {
    const repository = createRecordingRepository();
    const service = new ManageInventory(repository, createReferences());

    await service.search({ query: '', ids: [] });

    expect(repository.lastSearch?.ids).toEqual([]);
  });

  it('leaves the identifier filter undefined when the caller omits it', async () => {
    const repository = createRecordingRepository();
    const service = new ManageInventory(repository, createReferences());

    await service.search({ query: '' });

    expect(repository.lastSearch?.ids).toBeUndefined();
  });
```

- [ ] **Крок 2: написати падаючі тести SQL-фільтра**

У `tests/integration/catalog-services.test.ts`, всередині `describe('inventory catalog service')`:

```ts
  it('filters by identifiers and ignores the search string beside them', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);

    const byIds = await inventory.search({ query: '', ids: ['inventory-prefix'] });
    const unknownId = await inventory.search({ query: '', ids: ['inventory-missing'] });
    const emptyFilter = await inventory.search({ query: '', ids: [] });

    expect(byIds.items.map(({ id }) => id)).toEqual(['inventory-prefix']);
    expect(byIds.total).toBe(1);
    expect(unknownId.items).toEqual([]);
    expect(emptyFilter.items).toEqual([]);
  });

  it('resolves an archived card by identifier when the state filter is ALL', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    context.sqlite.exec("UPDATE inventory_items SET is_active = 0 WHERE id = 'inventory-main';");
    const inventory = createInventoryService(context);

    const active = await inventory.search({ query: '', ids: ['inventory-main'] });
    const all = await inventory.search({ query: '', ids: ['inventory-main'], state: 'ALL' });

    expect(active.items).toEqual([]);
    expect(all.items.map(({ id }) => id)).toEqual(['inventory-main']);
  });
```

- [ ] **Крок 3: переконатися, що тести падають**

Виконати: `pnpm vitest run tests/unit/manage-inventory-search.test.ts tests/integration/catalog-services.test.ts`
Очікувано: FAIL — `ids` не існує в типі `InventorySearch` (помилка компіляції у vitest) або фільтр ігнорується.

- [ ] **Крок 4: розширити порт**

У `src/application/ports/catalog-repositories.ts`, тип `InventorySearch`, одразу після `query`:

```ts
export type InventorySearch = {
  readonly query: string;
  /**
   * Точний збіг за ідентифікаторами — фільтр, а не пошук: рішення 26 спеки лишається чинним,
   * бо пошуковий рядок і далі приймає лише інвентарний номер і найменування. Поле вибору так
   * дістає підпис уже обраної картки, якої може не бути на завантаженій сторінці. Порожній
   * набір за контрактом не повертає нічого — та сама семантика, що вже має `documentTypeIds`.
   */
  readonly ids?: readonly string[];
  readonly limit?: number;
```

- [ ] **Крок 5: нормалізувати `ids` у use case**

У `normalizeSearch` (`manage-inventory.ts`), в об'єкті, що повертається, після `sheet`:

```ts
    sheet,
    ...(query.ids === undefined ? {} : { ids: [...new Set(query.ids)] }),
  };
```

- [ ] **Крок 6: додати умову в SQL**

У `SqliteInventoryRepository.search`, одразу після блоку `if (query.query.length > 0) { … }`:

```ts
      if (query.ids !== undefined) {
        clauses.push(
          query.ids.length === 0
            ? '0 = 1'
            : `inventory_items.id IN (${query.ids.map(() => '?').join(', ')})`,
        );
        parameters.push(...query.ids);
      }
```

- [ ] **Крок 7: розширити схему межі IPC**

У `src/shared/schemas.ts`, у `inventorySearchRequestSchema`, після `query`:

```ts
  // Межа та сама, що в `operationAvailableBalancesRequestSchema`: поле вибору резолвить підпис
  // одного значення, а не читає каталог пакетами.
  ids: z.array(identifierSchema).max(200).optional(),
```

- [ ] **Крок 8: переконатися, що тести проходять**

Виконати: `pnpm vitest run tests/unit/manage-inventory-search.test.ts tests/integration/catalog-services.test.ts`
Очікувано: PASS.

- [ ] **Крок 9: гейт і коміт**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/shared/schemas.ts src/application/ports/catalog-repositories.ts src/application/use-cases/inventory/manage-inventory.ts src/infrastructure/database/sqlite-catalog-repositories.ts tests/unit/manage-inventory-search.test.ts tests/integration/catalog-services.test.ts
git commit -m "feat: фільтр за ідентифікаторами в пошуку майна"
```

---

### Задача 2: фільтр `ids` у списку документів

**Файли:**
- Modify: `src/shared/schemas.ts` (`documentSearchRequestSchema`)
- Modify: `src/application/ports/catalog-repositories.ts` (тип `DocumentSearch`)
- Modify: `src/application/use-cases/documents/manage-documents.ts:56-70` (`normalizeSearch`)
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts:624-660` (`SqliteDocumentRepository.list`)
- Test: `tests/unit/documents.test.ts`, `tests/integration/catalog-services.test.ts`

**Interfaces:**
- Consumes: семантика порожнього набору, узгоджена в Задачі 1.
- Produces: `DocumentSearch.ids?: readonly string[]`; `DocumentSearchRequest.ids?: string[]`.

- [ ] **Крок 1: написати падаючий тест SQL-фільтра**

У `tests/integration/catalog-services.test.ts`, всередині `describe('document catalog service')`:

```ts
  it('filters documents by identifiers, ignoring the document type filter of the caller', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const documents = createDocumentService(context);

    const byId = await documents.list({ query: '', ids: ['document-b'] });
    const unknownId = await documents.list({ query: '', ids: ['document-missing'] });
    const emptyFilter = await documents.list({ query: '', ids: [] });

    expect(byId.items.map(({ id }) => id)).toEqual(['document-b']);
    expect(byId.total).toBe(1);
    expect(unknownId.items).toEqual([]);
    expect(emptyFilter.items).toEqual([]);
  });

  it('combines the identifier filter with a document type filter when both are given', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const documents = createDocumentService(context);

    const matching = await documents.list({
      query: '',
      ids: ['document-a'],
      documentTypeIds: ['type-receipt'],
    });
    const contradicting = await documents.list({
      query: '',
      ids: ['document-a'],
      documentTypeIds: [],
    });

    expect(matching.items.map(({ id }) => id)).toEqual(['document-a']);
    expect(contradicting.items).toEqual([]);
  });
```

- [ ] **Крок 2: написати падаючий тест нормалізації**

У `tests/unit/documents.test.ts` додати наприкінці файла:

```ts
describe('ManageDocuments.list — normalizeSearch', () => {
  it('deduplicates the identifier filter and keeps an empty one empty', async () => {
    const requests: DocumentSearch[] = [];
    const repository = {
      async list(query: DocumentSearch): Promise<Page<DocumentDto>> {
        requests.push(query);
        return { items: [], total: 0, limit: query.limit ?? 50, offset: query.offset ?? 0 };
      },
    } as unknown as DocumentRepository;
    const service = new ManageDocuments(
      repository,
      { get: async () => null } as unknown as DocumentTypeQuery,
      { get: async () => null } as unknown as ReferenceQuery,
    );

    await service.list({ query: '', ids: ['document-a', 'document-a'] });
    await service.list({ query: '', ids: [] });
    await service.list({ query: '' });

    expect(requests[0]?.ids).toEqual(['document-a']);
    expect(requests[1]?.ids).toEqual([]);
    expect(requests[2]?.ids).toBeUndefined();
  });
});
```

Перед написанням звірити наявні імпорти цього файла й дібрати відсутні (`DocumentSearch`, `DocumentRepository`, `Page`, `DocumentDto`, `DocumentTypeQuery`, `ReferenceQuery` з `../../src/application/ports/catalog-repositories`; `ManageDocuments` з `../../src/application/use-cases/documents/manage-documents`). Якщо у файлі вже є фабрика фейкового репозиторію документів — використати її замість наведеної заглушки й тест переписати під неї.

- [ ] **Крок 3: переконатися, що тести падають**

Виконати: `pnpm vitest run tests/unit/documents.test.ts tests/integration/catalog-services.test.ts`
Очікувано: FAIL — поля `ids` немає в `DocumentSearch`.

- [ ] **Крок 4: розширити порт**

У `src/application/ports/catalog-repositories.ts`, тип `DocumentSearch`, після `query`:

```ts
export type DocumentSearch = {
  readonly query: string;
  /**
   * Точний збіг за ідентифікаторами — той самий фільтр, що й у `InventorySearch`: поле вибору
   * дістає підпис уже обраного документа, якого може не бути на завантаженій сторінці (список
   * упорядкований за датою документа спадно). Порожній набір не повертає нічого.
   */
  readonly ids?: readonly string[];
  readonly documentTypeIds?: readonly string[];
```

- [ ] **Крок 5: нормалізувати `ids`**

У `normalizeSearch` (`manage-documents.ts`), після блоку `documentTypeIds`:

```ts
    ...(query.documentTypeIds === undefined
      ? {}
      : { documentTypeIds: [...new Set(query.documentTypeIds)] }),
    ...(query.ids === undefined ? {} : { ids: [...new Set(query.ids)] }),
  };
```

- [ ] **Крок 6: додати умову в SQL**

У `SqliteDocumentRepository.list`, одразу після блоку `if (query.query.length > 0) { … }`:

```ts
      if (query.ids !== undefined) {
        clauses.push(
          query.ids.length === 0
            ? '0 = 1'
            : `documents.id IN (${query.ids.map(() => '?').join(', ')})`,
        );
        parameters.push(...query.ids);
      }
```

- [ ] **Крок 7: розширити схему межі IPC**

У `documentSearchRequestSchema`, після `query`:

```ts
  // Та сама межа й та сама причина, що в `inventorySearchRequestSchema`.
  ids: z.array(identifierSchema).max(200).optional(),
```

- [ ] **Крок 8: переконатися, що тести проходять**

Виконати: `pnpm vitest run tests/unit/documents.test.ts tests/integration/catalog-services.test.ts`
Очікувано: PASS.

- [ ] **Крок 9: гейт і коміт**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/shared/schemas.ts src/application/ports/catalog-repositories.ts src/application/use-cases/documents/manage-documents.ts src/infrastructure/database/sqlite-catalog-repositories.ts tests/unit/documents.test.ts tests/integration/catalog-services.test.ts
git commit -m "feat: фільтр за ідентифікаторами в списку документів"
```

---

### Задача 3: `SearchSelect` і `useSearchSelectSource`

**Файли:**
- Create: `src/renderer/lib/components/SearchSelect/use-search-select-source.ts`
- Create: `src/renderer/lib/components/SearchSelect/SearchSelect.tsx`
- Create: `src/renderer/lib/components/SearchSelect/SearchSelect.module.css`
- Create: `src/renderer/lib/components/SearchSelect/index.ts`
- Modify: `src/renderer/lib/components/index.ts`

**Interfaces:**
- Consumes: `useDebouncedCallback` з `src/renderer/lib/hooks`.
- Produces: `useSearchSelectSource<Item>(config: SearchSelectSourceConfig<Item>): SearchSelectSource`, `SearchSelect`, типи `SearchSelectOption`, `SearchSelectPage<Item>`, `SearchSelectPageRequest`, `SearchSelectSourceConfig<Item>`, `SearchSelectSource`.

Ця задача не має власного споживача — її перевірка це `typecheck` і `lint`. Візуальна перевірка настає в Задачі 4.

- [ ] **Крок 1: написати хук даних**

`src/renderer/lib/components/SearchSelect/use-search-select-source.ts`:

```ts
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useDebouncedCallback } from '../../hooks';

// Користувач чекає на результат для дописаного слова, а не на запит з кожним натисканням.
const searchDebounceMilliseconds = 300;
// Сторінка дропдауна. Список Ant Design показує близько восьми рядків, тож двадцять — це
// «трохи нижче, ніж видно», а не «перегорни каталог».
const defaultPageSize = 20;

export type SearchSelectOption = {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
};

export type SearchSelectPage<Item> = {
  readonly items: readonly Item[];
  readonly total: number;
};

export type SearchSelectPageRequest = {
  readonly query: string;
  readonly limit: number;
  readonly offset: number;
};

export type SearchSelectSourceConfig<Item> = {
  // Ключі належать фічі (docs/rules/renderer.md §4), тому обидва приходять ззовні: цей модуль
  // не знає жодної сутності й нічого не інвалідує.
  readonly optionsQueryKey: readonly unknown[];
  // Ключ уже обраного запису фіча дає окремо, щоб те саме читання ділило кеш з іншими
  // споживачами того самого зведення (рядок майстра операції — той самий запис).
  readonly selectedQueryKey: readonly unknown[];
  readonly fetchPage: (request: SearchSelectPageRequest) => Promise<SearchSelectPage<Item>>;
  readonly fetchSelected: (id: string) => Promise<Item | null>;
  readonly toOption: (item: Item) => SearchSelectOption;
  // '' означає «нічого не обрано» — той самий сентинел, яким уже користуються всі форми проєкту.
  readonly selectedValue: string;
  readonly pageSize?: number;
};

export type SearchSelectSource = {
  readonly options: readonly SearchSelectOption[];
  readonly total: number;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly errorMessage: string | null;
  readonly isFetchingNextPage: boolean;
  // Порожній каталог, а не порожній результат пошуку: це різні факти, і §8.7 вимагає називати
  // саме перший у мить появи поля.
  readonly isEmptyCatalog: boolean;
  readonly setQuery: (text: string) => void;
  readonly loadMore: () => void;
};

export function useSearchSelectSource<Item>(
  config: SearchSelectSourceConfig<Item>,
): SearchSelectSource {
  const pageSize = config.pageSize ?? defaultPageSize;
  const [enteredQuery, setEnteredQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');

  useDebouncedCallback(
    () => setAppliedQuery(enteredQuery),
    searchDebounceMilliseconds,
    [enteredQuery],
  );

  const pages = useInfiniteQuery({
    queryKey: [...config.optionsQueryKey, { query: appliedQuery, pageSize }],
    queryFn: ({ pageParam }) =>
      config.fetchPage({ query: appliedQuery, limit: pageSize, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage: SearchSelectPage<Item>, loadedPages: SearchSelectPage<Item>[]) => {
      const loadedCount = loadedPages.reduce((count, page) => count + page.items.length, 0);
      return loadedCount < lastPage.total ? loadedCount : undefined;
    },
    retry: false,
  });

  const selected = useQuery({
    queryKey: config.selectedQueryKey,
    queryFn: () => config.fetchSelected(config.selectedValue),
    enabled: config.selectedValue !== '',
    retry: false,
  });

  const loadedOptions = (pages.data?.pages ?? []).flatMap((page) =>
    page.items.map((item) => config.toOption(item)),
  );
  const total = pages.data?.pages[0]?.total ?? 0;
  const isSelectedLoaded =
    config.selectedValue === '' ||
    loadedOptions.some((option) => option.value === config.selectedValue);
  // Обране значення може не бути на завантаженій сторінці: інший пошуковий рядок, старіший
  // документ, заархівована картка. Тоді його підпис приїжджає окремим читанням за
  // ідентифікатором — без нього поле показало б голий ідентифікатор.
  const selectedOption =
    !isSelectedLoaded && selected.data ? config.toOption(selected.data) : null;

  return {
    options: selectedOption ? [selectedOption, ...loadedOptions] : loadedOptions,
    total,
    isLoading: pages.isLoading,
    isError: pages.isError,
    errorMessage: pages.error?.message ?? null,
    isFetchingNextPage: pages.isFetchingNextPage,
    isEmptyCatalog: pages.isSuccess && appliedQuery === '' && total === 0,
    setQuery: setEnteredQuery,
    // Охорона живе тут, щоб компонент лишався дурним: обробник прокрутки викликається часто.
    loadMore: () => {
      if (pages.hasNextPage && !pages.isFetchingNextPage) {
        void pages.fetchNextPage();
      }
    },
  };
}
```

- [ ] **Крок 2: написати компонент**

`src/renderer/lib/components/SearchSelect/SearchSelect.tsx`:

```tsx
import { Divider, Select, Typography } from 'antd';
import type { ReactNode, UIEvent } from 'react';
import type { SearchSelectSource } from './use-search-select-source';
import styles from './SearchSelect.module.css';

// Довантаження починається трохи раніше за фізичний кінець списку, щоб наступна сторінка
// встигла приїхати до того, як користувач упреться в порожнечу.
const loadMoreThresholdPixels = 32;

type SearchSelectProps = {
  readonly id: string;
  readonly label: string;
  readonly placeholder: string;
  readonly source: SearchSelectSource;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
  readonly disabled: boolean;
  // §8.7: порожній каталог названий у мить появи поля, а не лише при відкритті дропдауна.
  readonly emptyNotice: ReactNode;
  // Дія в кінці дропдауна («Створити документ»). `null`, якщо поле нічого не створює.
  readonly popupAction: ReactNode;
};

export function SearchSelect({
  id,
  label,
  placeholder,
  source,
  value,
  onChange,
  onBlur,
  disabled,
  emptyNotice,
  popupAction,
}: SearchSelectProps) {
  function handlePopupScroll(event: UIEvent<HTMLDivElement>): void {
    const popup = event.currentTarget;
    const isNearBottom =
      popup.scrollTop + popup.offsetHeight >= popup.scrollHeight - loadMoreThresholdPixels;
    if (isNearBottom) {
      source.loadMore();
    }
  }

  return (
    <>
      <Select
        id={id}
        aria-label={label}
        allowClear
        showSearch
        // Пошук виконує бекенд. Клієнтський фільтр Ant Design додатково сховав би результати,
        // чий підпис не містить введеного тексту буквально — збіг за інвентарним номером, коли
        // введено частину назви, і навпаки.
        filterOption={false}
        placeholder={placeholder}
        loading={source.isLoading}
        disabled={disabled || source.isError}
        // Ant Design показує placeholder лише для null/undefined; сентинел '' форми не чіпаємо —
        // це відображення локальне для пропсів Select.
        value={value === '' ? null : value}
        onChange={(next: string | null) => onChange(next ?? '')}
        onSearch={source.setQuery}
        onBlur={onBlur}
        onPopupScroll={handlePopupScroll}
        options={[...source.options]}
        popupRender={(menu) => {
          if (source.isEmptyCatalog) {
            // Речення про порожній каталог уже показане під полем; повторювати його в дропдауні
            // означало б дві однакові фрази на екрані водночас.
            return popupAction ? <div className={styles.popupAction}>{popupAction}</div> : menu;
          }
          return (
            <>
              {menu}
              <Divider style={{ margin: '4px 0' }} />
              <div className={styles.popupFooter}>
                <Typography.Text type="secondary">
                  {source.isFetchingNextPage
                    ? 'Завантаження…'
                    : `Показано ${source.options.length} з ${source.total}`}
                </Typography.Text>
                {popupAction}
              </div>
            </>
          );
        }}
      />
      {source.isEmptyCatalog ? emptyNotice : null}
      {source.errorMessage ? (
        <Typography.Text type="danger" className={styles.notice}>
          {source.errorMessage}
        </Typography.Text>
      ) : null}
    </>
  );
}
```

- [ ] **Крок 3: написати стилі й вихід**

`src/renderer/lib/components/SearchSelect/SearchSelect.module.css` — лише розкладка, жодного кольору (кольорами володіють токени теми, `docs/rules/renderer.md` §6a):

```css
.popupFooter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 12px;
}

.popupAction {
  padding: 4px 12px;
}

.notice {
  display: block;
  margin-top: 4px;
}
```

`src/renderer/lib/components/SearchSelect/index.ts`:

```ts
export { SearchSelect } from './SearchSelect';
export { useSearchSelectSource } from './use-search-select-source';
export type {
  SearchSelectOption,
  SearchSelectPage,
  SearchSelectPageRequest,
  SearchSelectSource,
  SearchSelectSourceConfig,
} from './use-search-select-source';
```

У `src/renderer/lib/components/index.ts` додати рядком нижче наявних:

```ts
export * from './SearchSelect';
```

- [ ] **Крок 4: перевірити збірку**

Виконати: `pnpm typecheck && pnpm lint`
Очікувано: чисто. Якщо `onPopupScroll` не типізується — звірити фактичний тип у `node_modules/@rc-component/select/lib/BaseSelect/index.d.ts` (там він оголошений як `React.UIEventHandler<HTMLDivElement>`) і привести сигнатуру обробника до нього.

- [ ] **Крок 5: коміт**

```bash
git add src/renderer/lib/components/SearchSelect src/renderer/lib/components/index.ts
git commit -m "feat: SearchSelect і useSearchSelectSource у renderer/lib"
```

---

### Задача 4: майно на `SearchSelect`, зняття N+1 у рядку операції

**Файли:**
- Create: `src/features/inventory/lib/formatInventoryItemLabel.ts`
- Modify: `src/features/inventory/api/inventory-api.ts`
- Modify: `src/features/inventory/ui/InventoryItemSelect/InventoryItemSelect.tsx`
- Modify: `src/features/inventory/index.ts`
- Modify: `src/features/operations/ui/OperationLinesFields.tsx`

**Interfaces:**
- Consumes: `useSearchSelectSource`, `SearchSelect`, `SearchSelectOption` (Задача 3); фільтр `ids` (Задача 1).
- Produces: `formatInventoryItemLabel(item: InventorySummaryDto): string`; `useInventorySummaryQuery(inventoryItemId: string)` → `UseQueryResult<InventorySummaryDto | null>`; `useInventoryOptionSource(parameters: { selectedValue: string; toOption: (item: InventorySummaryDto) => SearchSelectOption }): SearchSelectSource`. `InventoryItemSelect` більше **не** приймає `fallbackLabel`.

- [ ] **Крок 1: винести форматер підпису**

`src/features/inventory/lib/formatInventoryItemLabel.ts` (назва файла в стилі сусіда `formatInventoryHryvnia.ts`):

```ts
import type { InventorySummaryDto } from '../../../shared/contracts';

/**
 * Два способи назвати картку (§8.2) в одному рядку. Живе тут, а не в полі вибору, бо той самий
 * підпис показує майстер операції в таблиці наслідків.
 */
export function formatInventoryItemLabel(item: InventorySummaryDto): string {
  return `${item.inventoryNumber} — ${item.name}`;
}
```

- [ ] **Крок 2: додати рівні ключів і читання зведення в `inventory-api.ts`**

Розширити фабрику ключів:

```ts
const inventoryKeys = {
  all: ['inventory'] as const,
  lists: () => [...inventoryKeys.all, 'list'] as const,
  list: (parameters: InventorySearchParameters) => [...inventoryKeys.lists(), parameters] as const,
  // Під `lists()` навмисно: наявний `invalidateInventory` інвалідує саме цей рівень, тож
  // сторінки поля оновлюються тим самим викликом, що й таблиця списку.
  options: () => [...inventoryKeys.lists(), 'options'] as const,
  details: () => [...inventoryKeys.all, 'detail'] as const,
  detail: (inventoryId: string) => [...inventoryKeys.details(), inventoryId] as const,
  summaries: () => [...inventoryKeys.all, 'summary'] as const,
  summary: (inventoryItemId: string) => [...inventoryKeys.summaries(), inventoryItemId] as const,
};
```

Додати читання (імпортувати `useSearchSelectSource` і тип `SearchSelectOption` з `../../../renderer/lib/components`):

```ts
async function fetchInventorySummary(
  inventoryItemId: string,
): Promise<InventorySummaryDto | null> {
  const page = await invokeAccountingApi(
    () =>
      window.accountingApi.inventory.search({
        query: '',
        ids: [inventoryItemId],
        // 'ALL' навмисно: картку могли заархівувати вже після того, як вона потрапила в
        // операцію, а §7.4 обіцяє, що така картка лишається доступною — підпис обраного
        // значення мусить лишатися видимим.
        state: 'ALL',
        limit: 1,
      }),
    'Не вдалося завантажити майно',
  );
  return page.items[0] ?? null;
}

/**
 * Легке читання одного зведення: `inventoryNumber`, `name` і `unit` — усе, що потрібно рядку
 * майстра операції та підпису обраного значення. Замінює `useInventoryCardQuery` у цих ролях:
 * повна картка тягла ще розподіл, історію операцій і документи, яких рядок не показує.
 */
export function useInventorySummaryQuery(inventoryItemId: string) {
  return useQuery(queryOptions({
    queryKey: inventoryKeys.summary(inventoryItemId),
    queryFn: () => fetchInventorySummary(inventoryItemId),
    enabled: inventoryItemId !== '',
    retry: false,
  }));
}

export function useInventoryOptionSource(parameters: {
  readonly selectedValue: string;
  readonly toOption: (item: InventorySummaryDto) => SearchSelectOption;
}) {
  return useSearchSelectSource<InventorySummaryDto>({
    optionsQueryKey: inventoryKeys.options(),
    selectedQueryKey: inventoryKeys.summary(parameters.selectedValue),
    fetchPage: ({ query, limit, offset }) =>
      invokeAccountingApi(
        () =>
          window.accountingApi.inventory.search({
            query,
            limit,
            offset,
            // §7.4: заархівована картка не пропонується при створенні й редагуванні операції.
            state: 'ACTIVE',
          }),
        'Не вдалося завантажити майно',
      ),
    fetchSelected: fetchInventorySummary,
    toOption: parameters.toOption,
    selectedValue: parameters.selectedValue,
  });
}
```

- [ ] **Крок 3: переписати `InventoryItemSelect`**

Повний вміст `src/features/inventory/ui/InventoryItemSelect/InventoryItemSelect.tsx`:

```tsx
import { Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { SearchSelect } from '../../../../renderer/lib/components';
import { useInventoryOptionSource } from '../../api/inventory-api';
import { formatInventoryItemLabel } from '../../lib/formatInventoryItemLabel';
import styles from './InventoryItemSelect.module.css';

type InventoryItemSelectProps = {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
  readonly disabled: boolean;
};

export function InventoryItemSelect({
  id,
  label,
  value,
  onChange,
  onBlur,
  disabled,
}: InventoryItemSelectProps) {
  const source = useInventoryOptionSource({
    selectedValue: value,
    toOption: (item) => ({ value: item.id, label: formatInventoryItemLabel(item) }),
  });

  return (
    <SearchSelect
      id={id}
      label={label}
      placeholder="Не вказано"
      source={source}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
      disabled={disabled}
      emptyNotice={
        <Typography.Text type="secondary" className={styles.notice}>
          Карток майна ще немає. <Link to="/inventory/new">Створити першу картку</Link>
        </Typography.Text>
      }
      popupAction={null}
    />
  );
}
```

- [ ] **Крок 4: оновити публічний API фічі майна**

У `src/features/inventory/index.ts` замінити експорт `useInventoryCardQuery` (він лишається в `api` для власного екрана картки, але міжфічевого викликача більше не має):

```ts
// Майстер операції резолвить підпис і одиницю виміру обраного рядка тим самим легким
// зведенням, яким користується поле вибору майна — не повною карткою (див. architecture.md
// §5.1, «Доступний залишок — один запит на тримача»).
export { useInventorySummaryQuery } from './api/inventory-api';
export { formatInventoryItemLabel } from './lib/formatInventoryItemLabel';
```

- [ ] **Крок 5: зняти N+1 у рядку операції**

У `src/features/operations/ui/OperationLinesFields.tsx`:

1. Імпорт: `import { InventoryItemSelect, formatInventoryItemLabel, useInventorySummaryQuery } from '../../inventory';`
2. Замінити рядок 98 і коментар над ним:

```tsx
  // Легке зведення замість повної картки: рядку потрібні лише «номер — назва» й одиниця виміру.
  // Це закриття винятку, записаного в architecture.md §5.1 («Доступний залишок — один запит на
  // тримача»): пакетного каналу не знадобилось — фільтр `ids` наявного пошуку віддає ту саму
  // `InventorySummaryDto`, а TanStack Query ділить її кеш із полем вибору цього ж рядка.
  const summary = useInventorySummaryQuery(inventoryItemId);
  const summaryData = summary.data ?? null;
```

3. Прибрати `const fallbackLabel = …` і проп `fallbackLabel` з `<InventoryItemSelect …>`.
4. Ефект резолву підпису:

```tsx
  useEffect(() => {
    if (summaryData) {
      onResolveLabel(inventoryItemId, formatInventoryItemLabel(summaryData));
    }
  }, [summaryData, inventoryItemId, onResolveLabel]);
```

5. Замінити решту вживань `card.data` на `summaryData` (`availableText` і `addonAfter={summaryData?.unit}`).
6. У `src/features/operations/ui/OperationForm.tsx:100` виправити коментар: `useInventoryCardQuery` → `useInventorySummaryQuery`.

- [ ] **Крок 6: перевірити збірку**

Виконати: `pnpm typecheck && pnpm lint && pnpm test`
Очікувано: чисто. Помилка «`fallbackLabel` не існує» в іншому місці означає ще одного викликача `InventoryItemSelect` — прибрати проп і там.

- [ ] **Крок 7: ручна перевірка (`pnpm start`)**

- `/operations/new` → поле «Майно»: список відкривається з 20 позиціями, підвал каже «Показано 20 з N».
- Прокрутка списку донизу довантажує наступні 20; підвал оновлює N.
- Введення частини найменування й частини інвентарного номера повертає різні набори; порожній каталог показує речення з посиланням на створення першої картки.
- Обране майно лишається підписаним після закриття дропдауна й після зміни пошукового рядка.
- Одиниця виміру в полі «Кількість» і «Доступно у джерела» показуються, як і раніше.
- `/operations/$operationId/edit` для операції з карткою, заархівованою після проведення: рядок показує «номер — назва», а не голий ідентифікатор.

- [ ] **Крок 8: коміт**

```bash
git add src/features/inventory src/features/operations/ui/OperationLinesFields.tsx src/features/operations/ui/OperationForm.tsx
git commit -m "feat: поле вибору майна на SearchSelect, зведення замість картки в рядку операції"
```

---

### Задача 5: документи на `SearchSelect`

**Файли:**
- Modify: `src/features/documents/api/document-api.ts`
- Modify: `src/features/documents/ui/BasisDocumentSelect/BasisDocumentSelect.tsx`
- Modify: `src/features/documents/ui/DocumentCardTabs/DocumentLinksTab.tsx`

**Interfaces:**
- Consumes: Задачі 2 і 3.
- Produces: `useDocumentOptionSource(parameters: { selectedValue: string; toOption: (document: DocumentDto) => SearchSelectOption; documentTypeIds?: readonly string[]; excludedId?: string }): SearchSelectSource`.

- [ ] **Крок 1: додати джерело опцій у `document-api.ts`**

Розширити фабрику ключів тими самими рівнями:

```ts
  options: () => [...documentKeys.lists(), 'options'] as const,
  summaries: () => [...documentKeys.all, 'summary'] as const,
  summary: (documentId: string) => [...documentKeys.summaries(), documentId] as const,
```

Додати читання:

```ts
async function fetchDocumentSummary(documentId: string): Promise<DocumentDto | null> {
  const page = await invokeAccountingApi(
    // Без `documentTypeIds` навмисно: збережене значення не перевіряється заново (той самий
    // принцип, що й `assertBookSelectable` на бекенді). Документ-підстава, тип якого відтоді
    // прибрали з дозволених для цього типу операції, мусить лишатися підписаним на своїй
    // операції, а не перетворюватись на голий ідентифікатор.
    () => window.accountingApi.documents.list({ query: '', ids: [documentId], limit: 1 }),
    'Не вдалося завантажити документи',
  );
  return page.items[0] ?? null;
}

export function useDocumentOptionSource(parameters: {
  readonly selectedValue: string;
  readonly toOption: (document: DocumentDto) => SearchSelectOption;
  readonly documentTypeIds?: readonly string[];
  readonly excludedId?: string;
}) {
  return useSearchSelectSource<DocumentDto>({
    optionsQueryKey: [
      ...documentKeys.options(),
      {
        documentTypeIds: parameters.documentTypeIds ?? null,
        excludedId: parameters.excludedId ?? null,
      },
    ],
    selectedQueryKey: documentKeys.summary(parameters.selectedValue),
    fetchPage: async ({ query, limit, offset }) => {
      const page = await invokeAccountingApi(
        () =>
          window.accountingApi.documents.list({
            query,
            limit,
            offset,
            ...(parameters.documentTypeIds === undefined
              ? {}
              : { documentTypeIds: [...parameters.documentTypeIds] }),
          }),
        'Не вдалося завантажити документи',
      );
      // Картка документа не пропонує зв'язати документ сам із собою. Рядок відкидається після
      // читання, а не окремим полем контракту: одна виключена позиція не варта поля в схемі
      // IPC, і «Показано N з M» через неї розходиться щонайбільше на одиницю.
      return parameters.excludedId === undefined
        ? page
        : {
            items: page.items.filter((document) => document.id !== parameters.excludedId),
            total: page.total,
          };
    },
    fetchSelected: fetchDocumentSummary,
    toOption: parameters.toOption,
    selectedValue: parameters.selectedValue,
  });
}
```

- [ ] **Крок 2: переписати `BasisDocumentSelect` на `SearchSelect`**

Зміни в `src/features/documents/ui/BasisDocumentSelect/BasisDocumentSelect.tsx`, решта файла (модалка створення, `saveDocument`, попередження про дублікат) лишається як є:

1. Прибрати `useDocumentSearchQuery`, константу `basisDocumentPageSize` і **весь** стан `createdEntries` разом із фільтрацією `items`: створений документ тепер підписується читанням за ідентифікатором, і другого власника цього знання більше немає.
2. Джерело опцій:

```tsx
  const documents = useDocumentOptionSource({
    selectedValue: value,
    documentTypeIds: allowedDocumentTypeIds,
    toOption: (document) => ({ value: document.id, label: basisDocumentLabel(document) }),
  });
```

3. `chooseCreated` спрощується до:

```tsx
  function chooseCreated(document: DocumentDto): void {
    onChange(document.id);
    setIsCreating(false);
  }
```

4. Замість `<Select …>` — `<SearchSelect …>`:

```tsx
      <SearchSelect
        id={id}
        label={label}
        placeholder="Не вказано"
        source={documents}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        disabled={disabled || hasNoAllowedTypes}
        emptyNotice={
          <>
            <Typography.Text type="secondary" className={styles.notice}>
              Документів цього типу ще немає
            </Typography.Text>
            {createAction}
          </>
        }
        popupAction={createAction}
      />
```

5. Речення «Для цього типу операції не налаштовано допустимих типів документів» лишається окремим блоком під полем, як зараз, і показується за `hasNoAllowedTypes`. Блок `isEmptyList` під полем видаляється — його роль перебрав `emptyNotice`.

- [ ] **Крок 3: перевести поле зв'язування документів**

У `src/features/documents/ui/DocumentCardTabs/DocumentLinksTab.tsx`:

1. Прибрати `linkPickerSearchRequest`, `useDocumentSearchQuery` і клієнтську фільтрацію `linkableDocuments`.
2. Стан вибору звести до сентинела `''`, як в решті полів проєкту: `const [targetDocumentId, setTargetDocumentId] = useState('');`, кнопка вимикається за `targetDocumentId === ''`, після успіху — `setTargetDocumentId('')`.
3. Поле:

```tsx
  const candidates = useDocumentOptionSource({
    selectedValue: targetDocumentId,
    excludedId: document.id,
    toOption: (candidate) => ({
      value: candidate.id,
      label: candidate.number
        ? `${candidate.documentTypeName} · ${candidate.number}`
        : candidate.documentTypeName,
    }),
  });
```

```tsx
        <SearchSelect
          id="document-link-target"
          label="Зв’язати з документом"
          placeholder="Оберіть документ"
          source={candidates}
          value={targetDocumentId}
          onChange={setTargetDocumentId}
          onBlur={() => undefined}
          disabled={false}
          emptyNotice={
            <Typography.Text type="secondary">Інших документів ще немає</Typography.Text>
          }
          popupAction={null}
        />
```

Ширину поля (`style={{ flex: '1 1 360px', minWidth: 240 }}`) перенести на обгортковий елемент у цьому файлі — `SearchSelect` не приймає `style`, бо розкладкою володіє екран, а не поле.

- [ ] **Крок 4: перевірити збірку**

Виконати: `pnpm typecheck && pnpm lint && pnpm test`
Очікувано: чисто.

- [ ] **Крок 5: ручна перевірка (`pnpm start`)**

- `/inventory/new` → «З початковим залишком» → поле документа-підстави: пошук за номером документа звужує список серверно, гортання довантажує.
- Створення документа з модалки під полем: створений документ одразу обраний і підписаний, без перезавантаження екрана.
- Тип операції без дозволених типів документів: поле вимкнене й пояснює причину, як і раніше.
- `/operations/$operationId/edit` для операції зі старим документом-підставою (не з перших 20 за датою): поле показує підпис, а не ідентифікатор.
- Картка документа → вкладка зв'язків: поле шукає серверно, себе в списку не пропонує, зв'язування працює й очищає поле.

- [ ] **Крок 6: коміт**

```bash
git add src/features/documents
git commit -m "feat: поля вибору документа на SearchSelect"
```

---

### Задача 6: документація й закриття плану

**Файли:**
- Modify: `docs/spec.md` (§8, після абзацу про межу пошуку й фільтра)
- Modify: `docs/architecture.md` (§5.1)
- Modify: `docs/status.md` (§3 і §6)
- Modify: `docs/rules/renderer.md` (§6b — перелік спільних листових компонентів)
- Delete: `docs/superpowers/plans/2026-08-30-search-select.md`

- [ ] **Крок 1: записати вимогу в спеку**

У `docs/spec.md` §8, після абзацу «Список, у якого немає жодного поля-ідентифікатора…», додати:

```markdown
**Поле, що обирає запис із набору, який зростає з обліком** (майно, документ), показує перші двадцять збігів і довантажує наступні під час гортання. Пошук у такому полі приймає рівно ті самі ознаки, що й пошук у списку тієї самої сутності: інвентарний номер і найменування для майна, номер документа й номер запису в журналі для документа. Уже обране значення поле показує завжди — навіть коли воно не належить до поточного набору: заархівовану картку (§7.4), документ, старіший за поточну сторінку, документ типу, якого більше не дозволяє тип операції.
```

- [ ] **Крок 2: записати обґрунтування в архітектуру**

У `docs/architecture.md` §5.1 додати два підрозділи наприкінці:

```markdown
### `SearchSelect` — хук даних і поле окремо

Поле вибору майна або документа не може завантажити весь набір: карток майна тисячі, і клієнтський фільтр Ant Design шукав би лише в тому, що вже приїхало. Спільна основа — пара в `renderer/lib/components/SearchSelect`: `useSearchSelectSource` володіє інфініт-запитом, debounce і резолвом підпису обраного значення, `SearchSelect` — поведінкою поля. Той самий поділ, що вже діє для `FilterDrawer`/`FilterChips`: листовий модуль не знає ні сутності, ні маршруту, ні транспорту.

Транспорт лишається у фічі навмисно. `fetchPage` і `fetchSelected` — аргументи хука, який викликається в `api` тієї самої фічі, а не пропси компонента: `docs/rules/renderer.md` §2 забороняє передавати транспортний адаптер фічі пропсом, і саме ця межа не дає полю почати володіти чужим читанням. Ключі запитів так само приходять із фічі — обидва, включно з ключем обраного запису, щоб те саме зведення ділило кеш із рештою його споживачів.

### Фільтр `ids` замість пакетного каналу зведень

Підпис уже обраного значення дістається фільтром точного збігу `ids` у наявних читаннях `inventory.search` і `documents.list`, а не новим каналом. Рішення 26 спеки не зачіпається: пошуковий рядок і далі приймає лише ознаки, названі в §8.2 і §8.4, а `ids` — фільтр, як `bookId` чи `documentTypeIds`. Новий пакетний канал, який передбачав запис «Доступний залишок — один запит на тримача», виявився зайвим: `search` уже повертає рівно `InventorySummaryDto`, а другий читальний шлях до тих самих рядків з часом розійшовся б із першим — та сама причина, з якої в пункті 7b не з'явився окремий «редакційний» канал операції.

Наслідок: виняток, записаний у «Доступний залишок — один запит на тримача», закрито. `OperationLineRow` більше не читає повну картку на рядок — він бере `inventoryNumber`, `name` і `unit` з того самого зведення, яким підписується поле вибору цього ж рядка, тож обидва споживачі ділять одне читання за ідентифікатором.

Довідники (`references.list`) свідомо лишаються повністю завантаженими: `InventoryFilterChips` і `DocumentFilterChips` резолвлять `id → назва` саме з повного списку, і пагінація довідників спершу зламала б чіпи. Привід переглянути: перший довідник, що перевалить за кілька сотень записів, або перше поле довідника на екрані без чіпів.
```

- [ ] **Крок 3: оновити абзац про виняток N+1**

У `docs/architecture.md`, підрозділ «Доступний залишок — один запит на тримача», речення від «Виняток, задокументований навмисно:» до кінця абзацу замінити на:

```markdown
Виняток для міток, який тут стояв, закрито: `OperationLineRow` резолвить «номер — назва» й одиницю виміру легким зведенням за ідентифікатором (`inventory.search` з фільтром `ids`), спільним з полем вибору майна того самого рядка — див. «Фільтр `ids` замість пакетного каналу зведень».
```

- [ ] **Крок 4: оновити стан**

У `docs/status.md`:

- у таблиці §3 доповнити рядок «§8.3 Операції — створення» і рядок «§8.7 Порожні стани й глухі кути» згадкою, що поля вибору майна й документа шукають на сервері й гортаються сторінками;
- додати до §3 окремий рядок: `| §8 Поля вибору з великих наборів | Готово. `SearchSelect` (`renderer/lib/components`): серверний пошук з debounce, сторінка 20 з довантаженням при гортанні, підпис обраного значення читанням за ідентифікатором. Застосовано до майна (рядок операції) і документів (підстава, зв'язування). Довідники свідомо лишені повністю завантаженими |`;
- у §6 прибрати нічого не потрібно — виняток N+1 жив у `architecture.md` і закритий там.

- [ ] **Крок 5: доповнити правила рендерера**

У `docs/rules/renderer.md` §6b, у переліку спільних листових компонентів `renderer/lib/components`, додати третій пункт:

```markdown
- **`SearchSelect`** (`src/renderer/lib/components/SearchSelect/`) — поле вибору з набору, який не влазить у пам'ять: серверний пошук з debounce, сторінка з довантаженням при гортанні, підпис уже обраного значення. Дані приходять з `useSearchSelectSource`, який фіча конфігурує своїми ключами й читаннями; сам компонент не знає ні сутності, ні транспорту.
```

- [ ] **Крок 6: гейт, видалення плану, коміт**

```bash
pnpm typecheck && pnpm lint && pnpm test
rm docs/superpowers/plans/2026-08-30-search-select.md
git add docs
git commit -m "docs: SearchSelect у спеці, архітектурі й стані; план виконано"
```

---

## Порядок і залежності

1 і 2 незалежні між собою. 3 незалежна від 1–2. 4 потребує 1 і 3. 5 потребує 2 і 3. 6 — останньою.
