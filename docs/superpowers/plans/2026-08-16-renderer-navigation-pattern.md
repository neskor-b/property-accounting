# Renderer Navigation Pattern Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Landed. Do not execute — read for history only.** Усі сім задач виконано, останній коміт плану — `ebeab3d`. Перевірено 2026-08-17: `docs/rules/renderer.md` має §3 «Routes» і §3a «Feature layout»; `src/features/inventory/routes.tsx` містить лише `createRoute`; `pages/InventoryPage.tsx` і `pages/InventoryCardPage.tsx` не приймають props і читають маршрут через `getRouteApi`; вкладка картки живе в search params (`model/inventory-card-search-params.ts`); `index.ts` експортує тільки `createInventoryRoutes` та `inventoryNavigationItem`; `src/renderer/lib/navigation-item.ts` типізує пункт меню.
>
> Цей план — чинний опис pattern для наступних фіч. Що з нього нормативне, шукати в `docs/rules/renderer.md`; тут лишилися кроки й обґрунтування.

**Goal:** Зробити Inventory еталонною реалізацією одного навігаційного pattern рендерера й записати цей pattern у правила, щоб наступні CRUD-екрани будувалися без нових архітектурних рішень.

**Architecture:** Маршрут лише оголошує шлях і схему search params. Екран у `pages/` бере свою ідентичність і фільтри з роутера через `getRouteApi`, або делегує це власному `model`-хуку. Частини екрана в `ui/` можуть переходити на інші екрани через `useNavigate`, але не читають route state. Navigation-callbacks через props не передаються.

**Tech Stack:** Electron, TypeScript, React 19, Ant Design 6, TanStack Router 1.170.29 (hash history), TanStack Query, React Hook Form, Zod 4.4.3, Vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-08-16-renderer-navigation-pattern-design.md`

## Global Constraints

- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test` — усі три чисті.
- Один тестовий файл: `pnpm vitest run <path>`.
- Кожен користувацький рядок — українською, поряд із фічею, яка ним володіє. Глобального файлу рядків немає.
- Тести питають за роллю й доступним іменем; `getByLabelText` для полів форми. Ніяких снапшотів, ніякого пошуку за класом.
- Мокається рівно одна межа — `window.accountingApi`. Роутер, query client і React Hook Form не мокаються ніколи.
- Екранні тести монтують справжній роутер через `createMemoryHistory({ initialEntries: [...] })`.
- Кожен тест має коментар `// Catches a production change that …`, який називає регресію.
- Схема search params — `z.object` (не `z.strictObject`), кожне поле `.catch(x).default(x)`; сама схема передається у `validateSearch`.
- Кількість — ціле × 1000, гроші — копійки. Форматування через `Intl.NumberFormat('uk-UA')`.
- Нові залежності не додаються.
- Мова документів: `docs/rules/renderer.md` і `CLAUDE.md` — англійською, `docs/architecture.md` і документи в `docs/superpowers/**` — українською. Кожен файл лишається своєю мовою.
- Автор комітів: `git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit …`, якщо identity не налаштовано.

---

## Порядок і чому саме такий

1. **Task 1** переписує правила. Далі рефакторинг робиться вже за записаним правилом, а не навпаки.
2. **Task 2** дає `App` шов `queryClient` і переводить два тести картки зі прямого монтування на справжній роутер. Це має статися **до** Task 4: щойно картка почне читати маршрут, пряме монтування зламається, і незрозуміло буде, чи це регресія, чи очікуваний наслідок.
3. **Task 3** — форма схем search params. Це передумова Task 4 і Task 5: без `.default(...)` таблиця не зможе відкрити картку, а оболонка — перейти в «Майно», не знаючи чужих параметрів.
4. **Task 4** — список: `model`-хук забирає route state, сторінка лишається без props.
5. **Task 5** — картка: ідентичність із маршруту плюс вкладка в search params (єдина зміна поведінки).
6. **Task 6** — типізований `NavigationItem`, звужений публічний API фічі, проба типобезпеки, ревʼю за чеклістом.
7. **Task 7** — узгодження спека й плану документів та позначка в плані конформансу, щоб наступна фіча не відтворила стару розбіжність, а вкладка не була зроблена двічі у двох стилях.

---

## Task 1: Записати pattern у правила

Документація йде першою, бо решта завдань посилається на неї в code review. Коду ця задача не змінює, тож перевіряється гейтом і читанням.

**Files:**
- Modify: `docs/rules/renderer.md` (§2, §3, новий §3a про сегменти, §9)
- Modify: `CLAUDE.md` (розділ «Features and folders», розділ «Code review»)
- Modify: `docs/architecture.md` (§4.4)

**Interfaces:**
- Consumes: `docs/superpowers/specs/2026-08-16-renderer-navigation-pattern-design.md`, розділи 2, 3, 4.
- Produces: правила, на які посилаються Task 2–7. Формулювання нижче цитуються в code review дослівно.

- [ ] **Step 1: Переписати §3 «Routes» у `docs/rules/renderer.md`**

Замінити повністю блок пунктів §3 на:

```markdown
## 3. Routes

- Each feature exports a route factory, `createXRoutes(parentRoute)`, and its `NavigationItem`. The composition root assembles the tree and owns menu presentation only.
- **A route is a declaration, not a component.** `routes.tsx` contains `createRoute` calls and nothing else — no component definitions, no adapters. A route names its path, its `validateSearch` schema and the page that renders it.
- **A page reads its own identity from the route.** A screen in `pages/` calls `getRouteApi('<its path>')` once at module level and takes no props; it may delegate that call to its own `model` hook. Path params and search params are never handed down as props.
- Search params are validated by a Zod schema passed directly to `validateSearch`. Every field is `.catch(x).default(x)`: `.catch` turns a hand-edited URL into a default instead of an exception, `.default` keeps `search` optional for callers, so navigating to a screen never requires knowing that screen's parameters. Use `z.object`, not `z.strictObject` — an unknown parameter in a URL must not break a screen. No `parseXSearchParams` wrapper: the schema is the contract.
- Update search params with a functional updater — `search: (current) => ({ ...current, ...next })` — so parameters owned by nobody in this change survive.
- Route paths are written as literals. `'/inventory/$inventoryId'` is a typed identifier with autocomplete and a "Did you mean" hint from the registered router; a constant would hide both and duplicate the registry. No route-path constants, and no hand-written typed wrappers over the router API — `getRouteApi` is that wrapper.
- Navigate programmatically with `useNavigate`. Use `Link` when the element is semantically a link, so it is keyboard- and screen-reader-correct for free.
- Hash history only. `file://` in a packaged application has no browser history.
```

- [ ] **Step 2: Додати розмежування в §2 `docs/rules/renderer.md`**

Після рядка «Test for a suspicious prop: …» додати:

```markdown
- The line between a hook and a prop for navigation runs along state ownership, not along the kind of call:
  - **Changing this screen's route-backed state** (query, page, active tab) belongs to the page's `model` hook. A part in `ui/` does not own it, so it reports an event upwards: `onPageChange`, `onQueryChange`.
  - **Going to another screen** a part does itself: `navigate({ to: '/inventory/$inventoryId', params })`. That is not this screen's state.
- Therefore `useNavigate` and `Link` are allowed anywhere inside a feature; `useSearch` and `useParams` (including through `getRouteApi`) appear only in `pages/` and `model/`. A prop named `setParams`, `onXOpen` or anything else whose value is `navigate` in disguise is a defect.
```

- [ ] **Step 3: Додати секцію про сегменти фічі в `docs/rules/renderer.md`**

Вставити новий розділ між §3 і §4:

```markdown
## 3a. Feature layout

```
src/features/<feature>/
  routes.tsx      routes + NavigationItem; imports pages/ only
  pages/          screens a route mounts: one file per route
  model/          route-backed state, schemas, pure screen rules
  api/            the only place touching window.accountingApi; keys stay private
  ui/             parts a page composes; never read route state
  lib/            formatters owned by the feature
  index.ts        createXRoutes + xNavigationItem — nothing else
```

Create only the segments a feature actually needs. Dependencies run `routes → pages → { model, ui, lib }` and `model → api`. Nothing imports backwards; `ui` never imports `pages`.

A feature's public API is its route factory and its navigation item. Pages are mounted by the feature's own routes, so exporting them widens the API for no consumer.
```

- [ ] **Step 4: Доповнити §9 `docs/rules/renderer.md`**

Після пункту «Mount the real router with `createMemoryHistory(...)`» додати:

```markdown
- A test that needs to observe cache effects across a screen boundary injects its own client through `App`'s optional `queryClient` prop, alongside `history`. Mounting a page directly to avoid the router is not an alternative: it tests a wiring that production does not have.
```

- [ ] **Step 5: Додати сегмент `pages` у `CLAUDE.md`**

У розділі «Features and folders» замінити перший пункт:

```markdown
- Organise the renderer by business capability. Create only the segments a feature needs: `pages`, `ui`, `model`, `api`, `lib`, plus `index.ts`. `pages` holds the screens a route mounts, one file per route, and they are the only components — together with their `model` hooks — that read route state; `ui` holds the parts a page composes.
```

- [ ] **Step 6: Доповнити «Code review» у `CLAUDE.md`**

У переліку через крапку з комою додати після «cross-feature deep imports»:

```markdown
navigation passed down as a prop (`setParams`, `onXOpen`); route state read outside `pages` and `model`; a route path hoisted into a constant or wrapped in a hand-written typed hook; a component defined inside `routes.tsx`; a feature `index.ts` exporting anything beyond its route factory and navigation item;
```

- [ ] **Step 7: Дописати §4.4 `docs/architecture.md`**

Наприкінці §4.4, перед `---`, додати українською:

```markdown
**Хто читає маршрут.** Екран бере свою ідентичність і фільтри з маршруту сам — через `getRouteApi('<шлях>')` у `pages/` або у власному `model`-хуку. Проміжний route-компонент-адаптер, що читав параметри й роздавав їх props, прибрано 2026-08-16: він перетворював навігацію на prop, що суперечить правилу «ambient-можливості беруться з хука», і не давав нічого натомість, бо тести й так монтують справжній роутер. Частина екрана може перейти на інший екран через `useNavigate`, але не читає стан поточного маршруту: цим станом володіє `model`.

Схеми search params оголошуються полями `.catch(x).default(x)`, і у `validateSearch` передається сама схема. `.catch` рятує відредагований вручну URL, `.default` лишає `search` необовʼязковим для викликача — завдяки цьому таблиця відкриває картку, не знаючи про її вкладку, а оболонка переходить у розділ, не знаючи про його фільтри.
```

- [ ] **Step 8: Перевірити гейт і закомітити**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add docs/rules/renderer.md CLAUDE.md docs/architecture.md
git commit -m "docs: fix the renderer navigation pattern in the rules"
```

Гейт має бути зеленим: код не змінювався.

---

## Task 2: Шов `queryClient` у `App` і перенесення двох тестів на справжній роутер

Два тести картки монтують `InventoryCardPage` напряму з власним `QueryClient`, щоб спостерігати інвалідацію сусіднього запиту. Після Task 5 сторінці потрібен роутер, тож шов треба зробити зараз — поки поведінка ще не змінилася й падіння означало б справжню регресію.

**Files:**
- Modify: `src/renderer/app/App.tsx`
- Test: `tests/renderer/inventory-page.test.tsx` (тільки допоміжні функції монтування)

**Interfaces:**
- Produces: `App({ history, queryClient }: { readonly history?: RouterHistory; readonly queryClient?: QueryClient })`. Обидва props необовʼязкові; продакшн-виклик у `src/renderer/index.tsx` лишається `<App />` без змін.

- [ ] **Step 1: Переписати два допоміжні монтувальники в тесті**

У `tests/renderer/inventory-page.test.tsx` замінити `renderRefreshableInventoryCard` і `renderInventoryCardWithObservedDashboard` на:

```tsx
function createTestQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

function renderRefreshableInventoryCard(): QueryClient {
  const queryClient = createTestQueryClient();
  render(
    <App
      history={createMemoryHistory({ initialEntries: ['/inventory/inventory-1'] })}
      queryClient={queryClient}
    />,
  );
  return queryClient;
}

function renderInventoryCardWithObservedDashboard(
  loadDashboardSummary: () => Promise<string>,
): void {
  const queryClient = createTestQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <DashboardSummaryObserver loadDashboardSummary={loadDashboardSummary} />
      <App
        history={createMemoryHistory({ initialEntries: ['/inventory/inventory-1'] })}
        queryClient={queryClient}
      />
    </QueryClientProvider>,
  );
}
```

Спостерігач лишається зовні `App`, але всередині провайдера з **тим самим** екземпляром клієнта — інвалідація зсередини `App` доходить до нього. Жодного очікування (`expect`) у тестах не чіпати: вони є контрактом цієї заміни.

- [ ] **Step 2: Прогнати тести й переконатися, що вони падають**

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx`
Expected: FAIL — `App` не приймає prop `queryClient` (помилка типів у тесті й/або клієнт всередині `App` інший, тож спостерігач не оновлюється).

- [ ] **Step 3: Додати шов у `App`**

У `src/renderer/app/App.tsx`:

```tsx
export function App({
  history,
  queryClient,
}: {
  readonly history?: RouterHistory;
  readonly queryClient?: QueryClient;
}) {
  // The fallback client is created once per mount; production passes neither prop.
  const [fallbackQueryClient] = useState(createRendererQueryClient);
  const [router] = useState(() => createAppRouter(history));
  return (
    <QueryClientProvider client={queryClient ?? fallbackQueryClient}>
      <ConfigProvider locale={ukUA} theme={appTheme}>
        <RouterProvider router={router} />
      </ConfigProvider>
    </QueryClientProvider>
  );
}
```

- [ ] **Step 4: Прогнати тести й переконатися, що вони проходять**

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx`
Expected: PASS, усі тести файлу.

- [ ] **Step 5: Гейт і коміт**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/renderer/app/App.tsx tests/renderer/inventory-page.test.tsx
git commit -m "test(renderer): mount the inventory card through the real router"
```

---

## Task 3: Форма схем search params

Передумова для Task 4 і Task 5. Без `.default(...)` перехід на екран вимагає знання його параметрів, і межа «частина не знає чужого екрана» не тримається.

**Files:**
- Modify: `src/features/inventory/model/inventory-search-params.ts`
- Modify: `src/features/inventory/routes.tsx`
- Test: `tests/unit/inventory-search-params.test.ts`

**Interfaces:**
- Produces: `inventorySearchParamsSchema` з виходом `{ query: string; page: number }` і необовʼязковим входом. `parseInventorySearchParams` більше не існує.

- [ ] **Step 1: Переписати юніт-тест схеми**

Замінити вміст `tests/unit/inventory-search-params.test.ts` на:

```ts
import { describe, expect, it } from 'vitest';
import { inventorySearchParamsSchema } from '../../src/features/inventory/model/inventory-search-params';

describe('inventory search params schema', () => {
  it('fills both defaults when the URL carries no parameters', () => {
    // Catches a production change that makes a bare /inventory URL throw or produce undefined filters.
    expect(inventorySearchParamsSchema.parse({})).toEqual({ query: '', page: 1 });
  });

  it('keeps a typed query and coerces the page number from its string form', () => {
    // Catches a production change that passes the page to the query as a string and breaks the offset arithmetic.
    expect(inventorySearchParamsSchema.parse({ query: 'Ноутбук', page: '3' })).toEqual({
      query: 'Ноутбук',
      page: 3,
    });
  });

  it('falls back to defaults instead of throwing on a hand-edited URL', () => {
    // Catches a production change that lets a malformed URL crash the screen instead of showing the first page.
    expect(inventorySearchParamsSchema.parse({ query: 42, page: -7 })).toEqual({
      query: '',
      page: 1,
    });
  });

  it('ignores an unknown parameter rather than rejecting the URL', () => {
    // Catches a production change to strictObject that breaks a screen on a leftover query parameter.
    expect(inventorySearchParamsSchema.parse({ page: 2, sort: 'name' })).toEqual({
      query: '',
      page: 2,
    });
  });
});
```

- [ ] **Step 2: Прогнати тест і переконатися, що він падає**

Run: `pnpm vitest run tests/unit/inventory-search-params.test.ts`
Expected: FAIL — `inventorySearchParamsSchema.parse({})` кидає, бо поля без `.default(...)` обовʼязкові на вході.

- [ ] **Step 3: Додати `.default(...)` і прибрати обгортку**

Замінити вміст `src/features/inventory/model/inventory-search-params.ts` на:

```ts
import { z } from 'zod';

// `.catch` turns a hand-edited URL into a default; `.default` keeps `search` optional for callers,
// so a component may navigate to this screen without knowing its filters.
export const inventorySearchParamsSchema = z.object({
  query: z.string().catch('').default(''),
  page: z.coerce.number().int().positive().catch(1).default(1),
});

export type InventorySearchParams = z.infer<typeof inventorySearchParamsSchema>;
```

- [ ] **Step 4: Передати схему у `validateSearch`**

У `src/features/inventory/routes.tsx` замінити імпорт і поле маршруту:

```tsx
import { inventorySearchParamsSchema } from './model/inventory-search-params';
```

```tsx
    validateSearch: inventorySearchParamsSchema,
```

- [ ] **Step 5: Прогнати тести й переконатися, що вони проходять**

Run: `pnpm vitest run tests/unit/inventory-search-params.test.ts tests/renderer/inventory-page.test.tsx`
Expected: PASS. Поведінка екрана не змінилася — змінився лише вхідний тип схеми.

- [ ] **Step 6: Гейт і коміт**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/features/inventory tests/unit/inventory-search-params.test.ts
git commit -m "refactor(inventory): make search params optional for callers"
```

---

## Task 4: Список — `model`-хук забирає route state

**Files:**
- Modify: `src/features/inventory/model/useInventorySearch.ts`
- Modify: `src/features/inventory/pages/InventoryPage.tsx`
- Modify: `src/features/inventory/routes.tsx`
- Test: `tests/renderer/inventory-page.test.tsx` (без змін у тестах; вони мають пройти як є)

**Interfaces:**
- Consumes: `inventorySearchParamsSchema` з Task 3.
- Produces: `useInventorySearch(): { enteredQuery, setEnteredQuery, page, setPage, pageSize, search }` — без аргументів. `InventoryPage()` — без props.

- [ ] **Step 1: Перенести route state у хук**

Замінити вміст `src/features/inventory/model/useInventorySearch.ts` на:

```ts
import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useDebouncedCallback } from '../../../renderer/lib/use-debounced-callback';
import { useInventorySearchQuery } from '../api/inventory-api';

const inventoryListRoute = getRouteApi('/inventory');
const inventoryPageSize = 20;
const inventorySearchDelayMilliseconds = 300;

export function useInventorySearch() {
  const { query, page } = inventoryListRoute.useSearch();
  const navigate = inventoryListRoute.useNavigate();
  const [enteredQuery, setEnteredQuery] = useState(query);

  // The route is the authority: returning to a filtered list must refill the input.
  useEffect(() => {
    setEnteredQuery(query);
  }, [query]);

  useDebouncedCallback(
    () => {
      if (enteredQuery !== query) {
        navigate({ search: (current) => ({ ...current, query: enteredQuery, page: 1 }) });
      }
    },
    inventorySearchDelayMilliseconds,
    [enteredQuery],
  );

  const offset = (page - 1) * inventoryPageSize;
  const search = useInventorySearchQuery({ query, limit: inventoryPageSize, offset });

  return {
    enteredQuery,
    setEnteredQuery,
    page,
    setPage: (nextPage: number) => navigate({ search: (current) => ({ ...current, page: nextPage }) }),
    pageSize: inventoryPageSize,
    search,
  };
}
```

- [ ] **Step 2: Прибрати props зі сторінки**

У `src/features/inventory/pages/InventoryPage.tsx` видалити тип `InventoryPageProps`, імпорт `InventorySearchParams` і аргументи компонента:

```tsx
export function InventoryPage() {
  const { enteredQuery, page, pageSize, search, setEnteredQuery, setPage } = useInventorySearch();
```

Решта тіла компонента не змінюється.

- [ ] **Step 3: Зробити маршрут списку декларативним**

У `src/features/inventory/routes.tsx` видалити функцію `InventoryListRoute` разом із коментарем про generic narrowing і поставити сторінку напряму:

```tsx
    component: InventoryPage,
```

З імпортів прибрати `useNavigate` і `useSearch`, якщо після Task 5 вони більше не використовуються (на цьому кроці `useParams` ще потрібен картці).

- [ ] **Step 4: Прогнати тести**

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx`
Expected: PASS без жодної правки в тестах. Зокрема тест «restores the typed query and page when returning from a card» і тест дебаунсу, який очікує рівно один виклик пошуку під час набору: якщо запит пішов на кожну літеру — дебаунс опинився не з того боку оновлення маршруту.

- [ ] **Step 5: Гейт і коміт**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/features/inventory
git commit -m "refactor(inventory): let the list model own its route state"
```

---

## Task 5: Картка — ідентичність із маршруту й вкладка в search params

Єдина зміна поведінки в усьому плані: активна вкладка переїжджає з `useState` у маршрут, тож «назад» відновлює вкладку, з якої пішли. Правила рендерера §1 і так відносять активну вкладку до того, чим володіє маршрут.

**Files:**
- Create: `src/features/inventory/model/inventory-card-search-params.ts`
- Create: `tests/unit/inventory-card-search-params.test.ts`
- Modify: `src/features/inventory/pages/InventoryCardPage.tsx`
- Modify: `src/features/inventory/routes.tsx`
- Test: `tests/renderer/inventory-page.test.tsx` (один новий тест)

**Interfaces:**
- Produces:
  - `inventoryCardSearchParamsSchema` з виходом `{ tab: InventoryCardTab }`;
  - `type InventoryCardTab = 'edit' | 'holders' | 'history' | 'documents'`;
  - `toInventoryCardTab(value: string): InventoryCardTab`;
  - `InventoryCardPage()` — без props.

- [ ] **Step 1: Написати юніт-тест схеми вкладки**

Створити `tests/unit/inventory-card-search-params.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  inventoryCardSearchParamsSchema,
  toInventoryCardTab,
} from '../../src/features/inventory/model/inventory-card-search-params';

describe('inventory card search params schema', () => {
  it('opens the requisites tab when the URL names no tab', () => {
    // Catches a production change that leaves the card with no active tab on a bare card URL.
    expect(inventoryCardSearchParamsSchema.parse({})).toEqual({ tab: 'edit' });
  });

  it('keeps a known tab from the URL', () => {
    // Catches a production change that ignores the restored tab and always reopens the requisites tab.
    expect(inventoryCardSearchParamsSchema.parse({ tab: 'history' })).toEqual({ tab: 'history' });
  });

  it('falls back to the requisites tab for an unknown tab name', () => {
    // Catches a production change that renders an empty card body for a hand-edited tab parameter.
    expect(inventoryCardSearchParamsSchema.parse({ tab: 'сміття' })).toEqual({ tab: 'edit' });
    expect(toInventoryCardTab('сміття')).toBe('edit');
  });
});
```

- [ ] **Step 2: Прогнати тест і переконатися, що він падає**

Run: `pnpm vitest run tests/unit/inventory-card-search-params.test.ts`
Expected: FAIL — модуля `inventory-card-search-params` не існує.

- [ ] **Step 3: Створити схему вкладки**

Створити `src/features/inventory/model/inventory-card-search-params.ts`:

```ts
import { z } from 'zod';

export const inventoryCardTabSchema = z.enum(['edit', 'holders', 'history', 'documents']);

export type InventoryCardTab = z.infer<typeof inventoryCardTabSchema>;

// `.default` keeps `search` optional for callers: the list table opens a card without naming a tab.
export const inventoryCardSearchParamsSchema = z.object({
  tab: inventoryCardTabSchema.catch('edit').default('edit'),
});

export type InventoryCardSearchParams = z.infer<typeof inventoryCardSearchParamsSchema>;

// Ant Design reports the activated tab as a plain string; narrowing belongs here, not in JSX.
export function toInventoryCardTab(value: string): InventoryCardTab {
  return inventoryCardTabSchema.catch('edit').parse(value);
}
```

- [ ] **Step 4: Прогнати тест і переконатися, що він проходить**

Run: `pnpm vitest run tests/unit/inventory-card-search-params.test.ts`
Expected: PASS.

- [ ] **Step 5: Написати падаючий екранний тест на відновлення вкладки**

Додати в блок `describe('inventory card page', …)` у `tests/renderer/inventory-page.test.tsx`:

```tsx
  it('opens the tab named by the URL and records a tab switch in the route', async () => {
    // Catches a production change that keeps the active tab in component state and loses it on back navigation.
    installAccountingApi({ getCard: vi.fn(async () => ok(inventoryCard)) });
    const history = createMemoryHistory({ initialEntries: ['/inventory/inventory-1?tab=history'] });
    render(<App history={history} />);

    expect(await screen.findByText(/Надходження/)).toBeTruthy();

    await userEvent.click(screen.getByRole('tab', { name: 'Розподіл' }));
    expect(await screen.findByText(/Кабінет 21/)).toBeTruthy();
    expect(history.location.search).toContain('tab=holders');
  });
```

- [ ] **Step 6: Прогнати тест і переконатися, що він падає**

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx -t 'opens the tab named by the URL'`
Expected: FAIL — картка відкривається на вкладці реквізитів, `tab=history` ігнорується.

- [ ] **Step 7: Навчити маршрут картки схемі вкладки**

У `src/features/inventory/routes.tsx`: додати імпорт `inventoryCardSearchParamsSchema`, додати `validateSearch` у `cardRoute`, видалити функцію `InventoryCardRoute` разом із коментарем про generic narrowing і поставити сторінку напряму. Після цього кроку файл має виглядати так цілком:

```tsx
import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { inventoryCardSearchParamsSchema } from './model/inventory-card-search-params';
import { inventorySearchParamsSchema } from './model/inventory-search-params';
import { InventoryCardPage } from './pages/InventoryCardPage';
import { InventoryPage } from './pages/InventoryPage';

export const inventoryNavigationItem: NavigationItem = {
  key: 'inventory',
  label: 'Майно',
  path: '/inventory',
};

export function createInventoryRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const listRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/inventory',
    validateSearch: inventorySearchParamsSchema,
    component: InventoryPage,
  });

  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/inventory/$inventoryId',
    validateSearch: inventoryCardSearchParamsSchema,
    component: InventoryCardPage,
  });

  return [listRoute, cardRoute] as const;
}
```

- [ ] **Step 8: Перевести картку на маршрут**

У `src/features/inventory/pages/InventoryCardPage.tsx`:

додати імпорт і оголошення на рівні модуля (один виклик `getRouteApi` на модуль — це те, що звіряє літерал із деревом маршрутів):

```tsx
import { getRouteApi } from '@tanstack/react-router';
import { toInventoryCardTab } from '../model/inventory-card-search-params';

const inventoryCardRoute = getRouteApi('/inventory/$inventoryId');
```

замінити сигнатуру, прибрати `useState` і тип `InventoryCardPageProps`:

```tsx
export function InventoryCardPage() {
  const { inventoryId } = inventoryCardRoute.useParams();
  const { tab } = inventoryCardRoute.useSearch();
  const navigate = inventoryCardRoute.useNavigate();
  const card = useInventoryCardQuery(inventoryId);
  const update = useInventoryUpdateMutation(inventoryId);
```

замінити керування вкладками:

```tsx
        activeKey={tab}
        onChange={(nextTab) =>
          navigate({ search: (current) => ({ ...current, tab: toInventoryCardTab(nextTab) }) })
        }
```

Імпорт `useState` з `react` видалити, якщо він більше не використовується.

- [ ] **Step 9: Прогнати тести картки**

Run: `pnpm vitest run tests/renderer/inventory-page.test.tsx`
Expected: PASS, включно з новим тестом і з наявними тестами, що клікають вкладки «Розподіл», «Історія операцій», «Документи».

- [ ] **Step 10: Гейт і коміт**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/features/inventory tests
git commit -m "feat(inventory): keep the card tab in the route"
```

---

## Task 6: Типізований `NavigationItem`, звужений публічний API і проба типобезпеки

**Files:**
- Modify: `src/renderer/lib/navigation-item.ts`
- Modify: `src/features/inventory/index.ts`
- Modify: `tests/renderer/inventory-page.test.tsx` (імпорт `InventoryCardPage` більше не потрібен)
- Test: `tests/renderer/application-shell.test.tsx` (має пройти без змін)

**Interfaces:**
- Produces: `NavigationItem` з полем `path: LinkProps['to'] | null`; `src/features/inventory/index.ts` експортує лише `createInventoryRoutes` і `inventoryNavigationItem`.

- [ ] **Step 1: Типізувати шлях пункту меню**

Замінити вміст `src/renderer/lib/navigation-item.ts` на:

```ts
import type { LinkProps } from '@tanstack/react-router';

// A feature-published shell menu entry. `path: null` marks a section whose screen does
// not exist yet: it stays visible, because the six sections are part of the agreed shell,
// and inert, because navigating to a missing route is worse than doing nothing.
// The path is typed by the registered route tree: a typo is a compile error, not a runtime 404.
export type NavigationItem = {
  readonly key: string;
  readonly label: string;
  readonly path: LinkProps['to'] | null;
};
```

- [ ] **Step 2: Прогнати гейт і тест оболонки**

Run: `pnpm typecheck && pnpm vitest run tests/renderer/application-shell.test.tsx`
Expected: PASS. `ApplicationShell` уже перевіряє `item.path == null` перед `navigate({ to: item.path })`, тож звуження типу проходить без правок. Якщо typecheck скаржиться на порівняння `pathname === item.path` — це очікуване звуження, лишити порівняння як є; воно коректне для `string | null | undefined`.

- [ ] **Step 3: Звузити публічний API фічі**

Замінити вміст `src/features/inventory/index.ts` на:

```ts
export { createInventoryRoutes, inventoryNavigationItem } from './routes';
```

- [ ] **Step 4: Прибрати мертвий імпорт у тесті**

У `tests/renderer/inventory-page.test.tsx` видалити рядок:

```tsx
import { InventoryCardPage } from '../../src/features/inventory';
```

Після Task 2 і Task 5 його ніхто не використовує.

- [ ] **Step 5: Проба типобезпеки — чотири навмисні помилки**

Створити тимчасовий файл `src/features/inventory/__type-safety-probe.tsx`:

```tsx
import { type LinkProps, useNavigate } from '@tanstack/react-router';

export function TypeSafetyProbe() {
  const navigate = useNavigate();
  navigate({ to: '/inventory/$inventoryIdTYPO', params: { inventoryId: 'x' } });
  navigate({ to: '/inventory/$inventoryId', params: { wrongParam: 'x' } });
  navigate({ to: '/inventory', search: { pageTYPO: 2 } });
  const badMenuPath: LinkProps['to'] | null = '/inventoryy';
  return <span>{badMenuPath}</span>;
}
```

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: рівно чотири помилки — TS2820 на `/inventory/$inventoryIdTYPO` з підказкою «Did you mean», TS2353 на `wrongParam`, TS2353 на `pageTYPO`, TS2820 на `/inventoryy`.

Потім перевірити зворотне — що коректна навігація не вимагає чужих параметрів. Замінити вміст файлу на:

```tsx
import { useNavigate } from '@tanstack/react-router';

export function TypeSafetyProbe() {
  const navigate = useNavigate();
  navigate({ to: '/inventory' });
  navigate({ to: '/inventory/$inventoryId', params: { inventoryId: 'x' } });
  return null;
}
```

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: жодної помилки.

- [ ] **Step 6: Видалити пробу**

```bash
rm src/features/inventory/__type-safety-probe.tsx
git status --short
```

Expected: проби немає серед змін.

- [ ] **Step 7: Ревʼю за критеріями приймання спека**

Перевірити командами й очима:

```bash
rg -n "setParams|onInventoryOpen|onXOpen" src/
rg -n "useSearch|useParams|getRouteApi" src/features/
rg -n "function [A-Z]" src/features/*/routes.tsx
```

Expected: перший пошук — порожньо; другий — збіги лише у `pages/` і `model/`; третій — порожньо.

- [ ] **Step 8: Гейт і коміт**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/renderer/lib/navigation-item.ts src/features/inventory/index.ts tests/renderer/inventory-page.test.tsx
git commit -m "refactor(renderer): type navigation paths and narrow the inventory API"
```

---

## Task 7: Узгодити спец і план документів із pattern

Екран документів ще не реалізовано, але його спец кладе сторінки в `ui/` і описує route-адаптер. Якщо цього не виправити, наступна фіча відтворить розбіжність, заради усунення якої писався весь блок.

**Files:**
- Modify: `docs/superpowers/specs/2026-08-15-documents-screen-design.md`
- Modify: `docs/superpowers/plans/2026-08-15-documents-screen.md`
- Modify: `docs/superpowers/plans/2026-08-15-renderer-conformance.md`

**Interfaces:**
- Consumes: правила з Task 1 і структуру з розділу 4 спека.

- [ ] **Step 1: Виправити склад фічі документів у спеці**

У `docs/superpowers/specs/2026-08-15-documents-screen-design.md` у таблиці складу фічі перенести сторінки в `pages/`:

| Було | Стало |
|---|---|
| `ui/DocumentsPage.tsx` | `pages/DocumentsPage.tsx` |
| `ui/DocumentCardPage.tsx` | `pages/DocumentCardPage.tsx` |

`ui/DocumentFilters.tsx` і `ui/DocumentForm.tsx` лишаються в `ui/`.

- [ ] **Step 2: Виправити публічний API документів у спеці**

Замінити блок експорту

```ts
export { DocumentsPage } from './ui/DocumentsPage';
export { DocumentCardPage } from './ui/DocumentCardPage';
```

на

```ts
export { createDocumentRoutes, documentsNavigationItem } from './routes';
```

із поясненням: сторінки монтує власний маршрут фічі, тож поза фічею вони не потрібні.

- [ ] **Step 3: Виправити §5.1 «Маршрут володіє фільтрами»**

У `docs/superpowers/specs/2026-08-15-documents-screen-design.md`, §5.1 (близько рядків 117–125), після абзацу про `createDocumentRoutes` додати:

```markdown
`DocumentsPage` не приймає props: `model/useDocumentSearch.ts` тримає `getRouteApi('/documents')`, читає search і оновлює його функціональним апдейтером. `documentSearchParamsSchema` — `z.object`, кожне поле `.catch(x).default(x)`, і сама схема передається у `validateSearch`; завдяки цьому пункт меню «Документи» й рядок таблиці переходять на екран, не знаючи його фільтрів. Див. `docs/superpowers/specs/2026-08-16-renderer-navigation-pattern-design.md`.
```

Перевірити абзац «Фільтри»: згадка `strictObject` там стосується IPC-запиту `DocumentSearchRequest`, а не search params URL. Якщо читається двозначно — уточнити, що `strictObject` лишається на межі IPC, а схема URL є `z.object`.

- [ ] **Step 4: Пройтися планом документів**

У `docs/superpowers/plans/2026-08-15-documents-screen.md` виправити такі місця (номери рядків станом на 2026-08-16):

| Рядок | Було | Стало |
|---|---|---|
| 977 | `Create: src/features/documents/ui/DocumentsPage.tsx` | `pages/DocumentsPage.tsx` |
| 989 | `DocumentsPage({ params, setParams }: …)` | `DocumentsPage()` — без props; route state читає `useDocumentSearch` |
| 991 | `index.ts` експортує `DocumentsPage`, `DocumentCardPage`, `invalidateDocument`, `createDocumentRoutes`, `documentsNavigationItem` | `index.ts` експортує `createDocumentRoutes`, `documentsNavigationItem` та `invalidateDocument` (його імпортує інша фіча) |
| 1411 | опис `DocumentsPage({ params, setParams })`, що «passes `params` and `setParams` straight into `useDocumentSearch`» | `DocumentsPage()` викликає `useDocumentSearch()` без аргументів |
| 1432, 1443, 1463 | експорт та монтування `DocumentsPage` через inline route-компонент | `component: DocumentsPage` у `createRoute`; inline-компонента немає |
| 1514 | «route component reads the parameter and passes `documentId` as a prop» | сторінка читає `documentId` через `getRouteApi('/documents/$documentId').useParams()` |
| 1518, 1680, 1692 | `ui/DocumentCardPage.tsx` | `pages/DocumentCardPage.tsx` |

Перевірити, що після правок не лишилося збігів:

```bash
rg -n "ui/DocumentsPage|ui/DocumentCardPage|setParams|route component" docs/superpowers/plans/2026-08-15-documents-screen.md
```

Expected: порожньо.

- [ ] **Step 5: Позначити поглинуте завдання в плані конформансу**

`docs/superpowers/plans/2026-08-15-renderer-conformance.md` не виконано повністю, і його Task 3 «The active tab belongs to the route» суперечить цьому плану: він виробляє `InventoryCardPage({ inventoryId, tab, setTab })` і `parseInventoryCardSearchParams(...)`, тобто саме той prop-based інтерфейс, який Task 5 скасовує. Без позначки виконавець зробить вкладку двічі й у двох різних стилях.

Одразу під заголовком `## Task 3: The active tab belongs to the route` вставити:

```markdown
> **Superseded on 2026-08-16.** Виконано в `docs/superpowers/plans/2026-08-16-renderer-navigation-pattern.md`, Task 5, за навігаційним pattern: `InventoryCardPage()` не приймає props, вкладку читає `getRouteApi('/inventory/$inventoryId').useSearch()`, схема живе в `model/inventory-card-search-params.ts` і передається у `validateSearch` як `z.object` з `.catch('edit').default('edit')`. Інтерфейс `InventoryCardPage({ inventoryId, tab, setTab })` нижче більше не дійсний — не реалізовувати. Кроки лишено як історію рішення.
```

Дописати в кінець преамбули плану конформансу (після абзацу `**Architecture:**`) рядок про решту завдань, щоб було видно, що план ще живий:

```markdown
> **Стан на 2026-08-16.** Task 3 поглинуто планом навігаційного pattern. Task 4 виконано частково: `ui/InventoryTable.tsx` виділено, `InventoryNumberCell`, `InventoryCardTabs` і `model/inventory-form-request.ts` — ні. Task 1 (правила хуків у ESLint), Task 2 (сирий ключ `['inventory', 'list']` в `invalidateInventory`) і Task 5 (звіт про звірку) лишаються невиконаними й актуальними.
```

Перевірити, що Task 4 конформансу після цього плану не суперечить структурі сегментів: `InventoryCardTabs` за новим правилом належить до `ui/`, і це збігається з тим, що в ньому написано.

- [ ] **Step 6: Гейт і коміт**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add docs/superpowers
git commit -m "docs: align the documents screen and conformance plans with the navigation pattern"
```

---

## Після плану

Наступна фіча (документи) реалізується вже без архітектурних рішень: структура сегментів, власник route state, форма схеми search params і публічний API описані в `docs/rules/renderer.md` і мають робочий приклад в `src/features/inventory`.
