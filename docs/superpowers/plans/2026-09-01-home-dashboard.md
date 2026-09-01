# Home Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Замінити заглушку маршруту `/` на dashboard зі статистикою всіх поточних залишків, повними розподілами вартості, чотирма переліками нагадувань, швидкими діями та read-only перевіркою узгодженості журналу із проєкцією `balances`.

**Architecture:** Один coarse-grained IPC-канал `accounting:home:get-dashboard` викликає application use case `ViewHome`. Use case об’єднує screen-specific `HomeQueryRepository` з вузьким `BalanceConsistencyRepository`; SQLite-адаптери читають оптимізовані read-моделі без N+1 і не дублюють replay домену. Renderer-фіча `home` володіє маршрутом, TanStack Query cache, UI та вузьким публічним інвалідатором.

**Tech Stack:** TypeScript, Electron IPC/contextBridge, SQLite (`better-sqlite3`), React 19, TanStack Query/Router, Ant Design 6.6 (`Statistic`, `Table`, `Listy`, `Alert`, `Skeleton`, `Empty`), Zod, Vitest.

**Spec:** [docs/spec.md](../../spec.md) §8.1; [approved design](../specs/2026-09-01-home-dashboard-design.md); [architecture](../../architecture.md) «Головна як screen-specific read model».

## Global Constraints

- `docs/spec.md`, `CLAUDE.md`, `docs/rules/backend.md` і `docs/rules/renderer.md` мають перевагу над цим планом.
- У backend quantity та money обчислюються тільки цілими числами; `bigint` переходить у `number` лише після safe-integer check.
- `balances` лишається похідною проєкцією журналу; dashboard і consistency check її не змінюють.
- Новий IPC-запит приймає тільки `undefined`, проходить sender check і доступний renderer лише як `window.accountingApi.home.getDashboard()`.
- Renderer не отримує автоматизованих тестів. Його перевірка: TypeScript, ESLint і ручний UI-чекліст.
- Backend-кроки виконуються test-first. Перед кожним commit обов’язковий `pnpm typecheck && pnpm lint && pnpm test`.
- Не додавати пакети, materialized views, фонові процеси, generic query endpoint, top-N, графіки, `Progress`, deprecated `List` або команди в dashboard IPC.
- Після виконання всього плану оновити `docs/status.md` і видалити цей план за правилами [README](README.md).

---

## Task 1: Єдина точна алокація вартості картки між тримачами

**Files:**

- Modify: `src/domain/inventory.ts`
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts`
- Modify: `tests/unit/quantity.test.ts`
- Modify: `tests/integration/catalog-services.test.ts`

**Interfaces:** Consumes `unitPriceMinor` і позитивні holder quantities; produces integer `valueMinor` per holder, сума яких точно дорівнює `calculateLineTotal` для всієї картки.

- [ ] **Step 1: Додати failing unit-тести largest-remainder policy**

У `tests/unit/quantity.test.ts` імпортувати `allocateLineValue` та додати:

```ts
it('allocates the rounded line total by largest remainder and stable holder id', () => {
  expect(allocateLineValue({
    unitPriceMinor: 1,
    holders: [
      { locationId: 'b', personId: null, quantityMilli: 500 },
      { locationId: 'a', personId: null, quantityMilli: 500 },
    ],
  })).toEqual({
    ok: true,
    value: [
      { locationId: 'b', personId: null, quantityMilli: 500, valueMinor: 0 },
      { locationId: 'a', personId: null, quantityMilli: 500, valueMinor: 1 },
    ],
  });
});

it('keeps a zero-price holder visible and zero-valued', () => {
  const result = allocateLineValue({
    unitPriceMinor: 0,
    holders: [{ locationId: 'warehouse', personId: null, quantityMilli: 1250 }],
  });
  expect(result.ok && result.value[0]?.valueMinor).toBe(0);
});

it('returns an empty allocation for a zero-balance card', () => {
  expect(allocateLineValue({ unitPriceMinor: 100, holders: [] })).toEqual({
    ok: true,
    value: [],
  });
});

it('rejects an unsafe allocated total', () => {
  const result = allocateLineValue({
    unitPriceMinor: Number.MAX_SAFE_INTEGER,
    holders: [{ locationId: 'warehouse', personId: null, quantityMilli: 2000 }],
  });
  expect(result.ok === false && result.error.code).toBe('LINE_TOTAL_OVERFLOW');
});
```

Додати case з однаковими remainders, де tie-break: `locationId`, потім `personId ?? ''`, і case, де сума allocations дорівнює half-up total.

- [ ] **Step 2: Запустити unit-тест**

Run: `pnpm vitest run tests/unit/quantity.test.ts`

Expected: FAIL — `allocateLineValue` ще не експортовано.

- [ ] **Step 3: Реалізувати чисту доменну функцію**

У `src/domain/inventory.ts` додати:

```ts
export type LineValueHolder = Holder & { readonly quantityMilli: number };
export type AllocatedLineValue = LineValueHolder & { readonly valueMinor: number };

export function allocateLineValue(input: {
  readonly unitPriceMinor: number;
  readonly holders: readonly LineValueHolder[];
}): Result<readonly AllocatedLineValue[], LineTotalError>;
```

Алгоритм: validate price та кожну positive quantity; empty holders повертають `ok([])`; non-empty quantity safe-sum; отримати full total через `calculateLineTotal`; для кожного holder порахувати `exactNumerator`, floor і remainder у `bigint`; residual копійки роздати за remainder descending, `locationId`, `personId ?? ''`; результат повернути у вхідному order; перевірити кожен result і sum як safe integer.

- [ ] **Step 4: Прибрати дубльоване округлення з catalog adapter**

У `sqlite-catalog-repositories.ts` видалити локальні `scale`, `roundHalfUp`, `totalValueMinor`. `inventorySummary` повертає `0` для zero quantity, а positive quantity рахує через `calculateLineTotal`; `readHolders` один раз викликає `allocateLineValue` для всіх rows. Domain failure мапиться у `CatalogQueryError('CATALOG_VALUE_OVERFLOW', ...)`. N+1 не додавати.

- [ ] **Step 5: Додати integration-регресію**

У `catalog-services.test.ts` створити item ціною 1 копійка і два balances по 500 milli:

```ts
const card = await inventory.getCard('fractional-item');
expect(card?.totalValueMinor).toBe(1);
expect(card?.holderDistribution.map((holder) => holder.valueMinor)).toEqual([1, 0]);
expect(card?.holderDistribution.reduce((sum, holder) => sum + holder.valueMinor, 0)).toBe(1);
```

- [ ] **Step 6: Verify and commit**

Run: `pnpm vitest run tests/unit/quantity.test.ts tests/integration/catalog-services.test.ts`

Expected: PASS.

Run: `pnpm typecheck && pnpm lint && pnpm test`

Expected: PASS; no new lint warnings.

```bash
git add src/domain/inventory.ts src/infrastructure/database/sqlite-catalog-repositories.ts tests/unit/quantity.test.ts tests/integration/catalog-services.test.ts
git commit -m "fix: allocate inventory value exactly"
```

---

## Task 2: Screen-specific dashboard content read model

**Files:**

- Create: `src/application/ports/home-query-repository.ts`
- Create: `src/infrastructure/database/sqlite-home-queries.ts`
- Create: `tests/integration/home-queries.test.ts`

**Interfaces:** Consumes positive balances, current prices/names, documents/status routes/types, operations/types; produces `HomeDashboardContentDto` with full summary/distributions, four exact-count reminder groups and all active quick actions.

- [ ] **Step 1: Створити application read contract**

```ts
export type HomeSummaryDto = {
  readonly positionCount: number;
  readonly totalValueMinor: number;
  readonly locationCount: number;
  readonly responsiblePersonCount: number;
};
export type HomeValueDistributionDto = {
  readonly referenceId: string | null;
  readonly name: string;
  readonly valueMinor: number;
};
export type HomeDocumentReminderDto = {
  readonly documentId: string;
  readonly documentTypeName: string;
  readonly number: string | null;
  readonly documentDate: string | null;
  readonly statusName: string;
};
export type HomeOperationReminderDto = {
  readonly operationId: string;
  readonly operationTypeName: string;
  readonly operationDate: string;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
};
export type HomeReminderGroupDto<Value> = {
  readonly totalCount: number;
  readonly items: readonly Value[];
};
export type HomeQuickActionDto = {
  readonly operationTypeId: string;
  readonly name: string;
  readonly primitive: MovementPrimitive;
};
export type HomeDashboardContentDto = {
  readonly summary: HomeSummaryDto;
  readonly valueByLocation: readonly HomeValueDistributionDto[];
  readonly valueByResponsiblePerson: readonly HomeValueDistributionDto[];
  readonly reminders: {
    readonly unsignedDocuments: HomeReminderGroupDto<HomeDocumentReminderDto>;
    readonly signedWithoutPostedOperation: HomeReminderGroupDto<HomeDocumentReminderDto>;
    readonly unfinishedDocuments: HomeReminderGroupDto<HomeDocumentReminderDto>;
    readonly draftOperations: HomeReminderGroupDto<HomeOperationReminderDto>;
  };
  readonly quickActions: readonly HomeQuickActionDto[];
};
export interface HomeQueryRepository {
  getDashboardContent(): Promise<HomeDashboardContentDto>;
}
```

- [ ] **Step 2: Написати failing overview tests**

У `home-queries.test.ts` використати `openTestDatabase()` і наявні seed patterns. Окремі cases: empty DB; exact four KPI; multiple holders; null person bucket; zero-price visible category; sums of both distributions equal total; full categories without top-N; sorting by value descending, Ukrainian name, id.

```ts
const dashboard = await new SqliteHomeQueries(context.sqlite).getDashboardContent();
expect(dashboard.summary).toEqual({
  positionCount: 2,
  totalValueMinor: 151,
  locationCount: 2,
  responsiblePersonCount: 1,
});
expect(dashboard.valueByResponsiblePerson).toContainEqual({
  referenceId: null,
  name: 'Не закріплено',
  valueMinor: 50,
});
```

Run: `pnpm vitest run tests/integration/home-queries.test.ts`

Expected: FAIL — adapter ще не існує.

- [ ] **Step 3: Реалізувати overview одним set-based read**

`SqliteHomeQueries implements HomeQueryRepository`. Один query читає всі `balances.quantity_milli > 0` з inventory id/price, location id/name, person id/name. У TypeScript: group by inventory; один `allocateLineValue` per item; aggregate integer values per location/person. KPI рахуються з positive rows, без `is_active`. Safe sums виконати через `bigint`; overflow кидає `CatalogQueryError('CATALOG_VALUE_OVERFLOW', ...)`.

Public `getDashboardContent()` зберігає `CatalogQueryError`, а unexpected SQLite exception переводить у `CatalogQueryError('STORAGE_FAILURE', 'Не вдалося завантажити головну сторінку')`, щоб IPC не отримав infrastructure details.

- [ ] **Step 4: Написати failing reminder/quick-action tests**

Створити 6 records кожної category і перевірити exact count, limit 5, `created_at DESC, id DESC`:

```ts
expect(content.reminders.unsignedDocuments.totalCount).toBe(6);
expect(content.reminders.unsignedDocuments.items).toHaveLength(5);
expect(content.reminders.unsignedDocuments.items.map((item) => item.documentId))
  .toEqual(['unsigned-f', 'unsigned-e', 'unsigned-d', 'unsigned-c', 'unsigned-b']);
```

Окремо: categories overlap; `causes_movement=0` excluded; DRAFT не закриває signed reminder, POSTED закриває; unfinished використовує current `is_final=0`; business date не впливає на order; all active quick actions present, inactive absent, minimal shape only.

- [ ] **Step 5: Реалізувати bounded reminder queries і quick actions**

Кожна category — один query з `COUNT(*) OVER() AS totalCount`, `ORDER BY created_at DESC, id DESC LIMIT 5`; empty mapper повертає `{totalCount: 0, items: []}`. Signed-without-posted predicate:

```sql
documents.is_signed = 1
AND document_types.causes_movement = 1
AND NOT EXISTS (
  SELECT 1 FROM operations
  WHERE operations.document_id = documents.id
    AND operations.state = 'POSTED'
)
```

Unfinished join-ить current `(document_type_id, status_id)` до `document_type_statuses` і `is_final=0`. Quick actions: `operation_types.is_active=1`, stable primitive/name/id order.

- [ ] **Step 6: Verify and commit**

Run: `pnpm vitest run tests/integration/home-queries.test.ts`

Expected: PASS для empty, overview, distributions, reminders, limit/order, quick actions.

Run: `pnpm typecheck && pnpm lint && pnpm test`

Expected: PASS.

```bash
git add src/application/ports/home-query-repository.ts src/infrastructure/database/sqlite-home-queries.ts tests/integration/home-queries.test.ts
git commit -m "feat: add home dashboard read model"
```

---

## Task 3: Read-only balance health і application use case

**Files:**

- Modify: `src/application/ports/operation-repository.ts`
- Create: `src/application/use-cases/home/view-home.ts`
- Modify: `src/infrastructure/database/sqlite-balance-store.ts`
- Modify: `src/infrastructure/database/sqlite-operation-repository.ts`
- Create: `tests/unit/view-home.test.ts`
- Modify: `tests/integration/operation-service.test.ts`

**Interfaces:** Consumes posted journal and stored balances; produces `CONSISTENT`, `MISMATCH` or `UNREPLAYABLE`. Only existing `RebuildBalances` may mutate projection.

- [ ] **Step 1: Додати failing repository tests**

У `operation-service.test.ts` додати consistent, mismatch, unreplayable та read-only cases:

```ts
const repository = new SqliteOperationRepository(context.sqlite);
expect(await repository.checkBalances()).toEqual({
  ok: true,
  value: { wasConsistent: true, operationCount: 3, balanceCount: 2 },
});

context.sqlite.prepare('UPDATE balances SET quantity_milli = 999000').run();
const before = readAllBalances(context);
expect(await repository.checkBalances()).toMatchObject({
  ok: true,
  value: { wasConsistent: false },
});
expect(readAllBalances(context)).toEqual(before);
```

Для journal, який replay зробив би negative, очікувати `INCONSISTENT_JOURNAL` і незмінні balances. Після mismatch викликати existing rebuild і перевірити наступний consistent check.

Run: `pnpm vitest run tests/integration/operation-service.test.ts`

Expected: FAIL — `checkBalances` відсутній.

- [ ] **Step 2: Реалізувати read-only comparison**

У operation port додати:

```ts
export interface BalanceConsistencyRepository {
  checkBalances(): Promise<Result<BalanceCheckDto, AppError>>;
}
```

`SqliteBalanceStore.matches(balances)` створює temp rebuilt table, робить `EXCEPT` в обидва боки й завжди drop-ить temp table у `finally`, але ніколи не виконує `DELETE/INSERT balances`.

`SqliteOperationRepository` implement-ить новий port. Приватний `replayBalanceProjection()` спільно використовується `checkBalances()` і `rebuildInTransaction()`. Check повертає counts та `wasConsistent`; rebuild лишається єдиним викликом `replaceFromRebuild`.

`checkBalances()` перехоплює unexpected database exception як typed `STORAGE_FAILURE`, але не перетворює expected replay errors на storage failure.

- [ ] **Step 3: Написати failing unit tests `ViewHome`**

Створити stub content та consistency ports. Перевірити exact union:

```ts
expect(await viewHomeWith({ ok: true, value: consistentCheck }).execute())
  .toMatchObject({ ok: true, value: { balanceHealth: { status: 'CONSISTENT' } } });
expect(await viewHomeWith({ ok: true, value: mismatchCheck }).execute())
  .toMatchObject({ ok: true, value: { balanceHealth: { status: 'MISMATCH' } } });
expect(await viewHomeWith({
  ok: false,
  error: {
    code: 'INCONSISTENT_JOURNAL',
    message: 'Журнал операцій неможливо відтворити без від’ємного залишку',
    operationId: 'broken-operation',
  },
}).execute()).toMatchObject({
  ok: true,
  value: { balanceHealth: {
    status: 'UNREPLAYABLE',
    message: 'Журнал операцій неможливо відтворити без від’ємного залишку',
  } },
});
```

`STORAGE_FAILURE` лишається `{ok:false}`, а не partial dashboard.

- [ ] **Step 4: Реалізувати `ViewHome`**

```ts
export type HomeBalanceHealthDto =
  | { readonly status: 'CONSISTENT' }
  | { readonly status: 'MISMATCH' }
  | { readonly status: 'UNREPLAYABLE'; readonly message: string };
export type HomeDashboardDto = HomeDashboardContentDto & {
  readonly balanceHealth: HomeBalanceHealthDto;
};
export class ViewHome {
  public constructor(
    private readonly homeQueries: HomeQueryRepository,
    private readonly balanceConsistency: BalanceConsistencyRepository,
  ) {}
  public async execute(): Promise<Result<HomeDashboardDto, AppError>>;
}
```

Use case читає content і check; only expected `INCONSISTENT_JOURNAL` стає `UNREPLAYABLE`; інші typed errors повертає. Не відкриває transaction і не запускає rebuild.

- [ ] **Step 5: Verify and commit**

Run: `pnpm vitest run tests/unit/view-home.test.ts tests/integration/operation-service.test.ts`

Expected: PASS.

Run: `pnpm typecheck && pnpm lint && pnpm test`

Expected: PASS.

```bash
git add src/application/ports/operation-repository.ts src/application/use-cases/home/view-home.ts src/infrastructure/database/sqlite-balance-store.ts src/infrastructure/database/sqlite-operation-repository.ts tests/unit/view-home.test.ts tests/integration/operation-service.test.ts
git commit -m "feat: expose read-only balance health"
```

---

## Task 4: Типізована home IPC boundary

**Files:**

- Modify: `src/shared/contracts.ts`
- Modify: `src/shared/ipc/channels.ts`
- Modify: `src/preload/accounting-api.ts`
- Modify: `src/main/register-ipc.ts`
- Modify: `src/main/composition-root.ts`
- Modify: `tests/integration/ipc-handlers.test.ts`

**Interfaces:** Consumes only `undefined`; produces `Result<HomeDashboardDto>` via frozen `accountingApi.home.getDashboard()`.

- [ ] **Step 1: Написати failing preload/API shape tests**

Оновити expected root keys, додавши `home`, і перевірити:

```ts
expect(Object.keys(api.home)).toEqual(['getDashboard']);
expect(Object.isFrozen(api.home)).toBe(true);
await api.home.getDashboard();
expect(invocations.at(-1)).toEqual({
  channel: ipcChannels.homeGetDashboard,
  request: undefined,
});
```

У `createStubIpcServices()` додати `home.execute` з valid empty DTO.

- [ ] **Step 2: Написати failing handler tests**

Перевірити: channel у exact allowlist; trusted sender + `undefined` serializes DTO; `{}` дає `INVALID_REQUEST`; untrusted sender дає `UNAUTHORIZED_IPC_SENDER` до service invocation; `STORAGE_FAILURE` стабільний і logged; `createIpcServices(sqlite).home.execute()` працює на empty DB.

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts`

Expected: FAIL — home capability/channel/service відсутні.

- [ ] **Step 3: Додати transport DTO та preload method**

У `shared/contracts.ts` відтворити serializable `Home*Dto` application shape, включно з health union, і додати:

```ts
home: Readonly<{
  getDashboard(): Promise<Result<HomeDashboardDto>>;
}>;
```

У channel registry:

```ts
homeGetDashboard: 'accounting:home:get-dashboard',
```

У preload:

```ts
const home: AccountingApi['home'] = Object.freeze({
  getDashboard: () => call(ipcChannels.homeGetDashboard),
});
```

- [ ] **Step 4: Зареєструвати handler і composition**

`IpcServices` отримує `home: Pick<ViewHome, 'execute'>`. Handler використовує `z.undefined()` і existing `command(ipcChannels.homeGetDashboard)` для Result mapping.

У composition root створити один `SqliteOperationRepository`; передати його в operation commands, rebuild і `new ViewHome(new SqliteHomeQueries(sqlite), operationRepository)`.

- [ ] **Step 5: Verify and commit**

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts`

Expected: PASS.

Run: `pnpm typecheck && pnpm lint && pnpm test`

Expected: PASS.

```bash
git add src/shared/contracts.ts src/shared/ipc/channels.ts src/preload/accounting-api.ts src/main/register-ipc.ts src/main/composition-root.ts tests/integration/ipc-handlers.test.ts
git commit -m "feat: expose home dashboard IPC"
```

---

## Task 5: Home feature ownership, query і shared currency formatter

**Files:**

- Create: `src/renderer/lib/utils/format-hryvnia.ts`
- Modify: `src/renderer/lib/utils/index.ts`
- Delete: `src/features/inventory/lib/formatInventoryHryvnia.ts`
- Modify: three inventory consumers of the formatter
- Create: `src/features/home/api/home-api.ts`
- Create: `src/features/home/routes.tsx`
- Create: `src/features/home/pages/HomePage/HomePage.tsx`
- Create: `src/features/home/pages/HomePage/index.ts`
- Create: `src/features/home/ui/HomeDashboardSkeleton/HomeDashboardSkeleton.tsx`
- Create: `src/features/home/ui/HomeDashboardSkeleton/index.ts`
- Create: `src/features/home/index.ts`
- Modify: `src/renderer/app/router.tsx`
- Modify: `src/renderer/app/ApplicationShell/ApplicationShell.tsx`
- Delete: `src/renderer/app/WelcomePage/**`

**Interfaces:** Consumes typed home API; produces `createHomeRoutes`, `homeNavigationItem`, `invalidateHome`. Home query key remains private.

- [ ] **Step 1: Перенести formatter у shared renderer leaf**

Створити `format-hryvnia.ts` з чинною integer-safe реалізацією, перейменованою на `formatHryvnia`, і export з utils index. Оновити imports у `InventorySummary`, `InventoryTable`, `InventoryAllocationTab`; видалити старий formatter без wrapper.

- [ ] **Step 2: Створити home API adapter**

```ts
const homeKeys = {
  all: ['home'] as const,
  dashboard: () => [...homeKeys.all, 'dashboard'] as const,
};
export function useHomeDashboardQuery() {
  return useQuery(queryOptions({
    queryKey: homeKeys.dashboard(),
    queryFn: (): Promise<HomeDashboardDto> => invokeAccountingApi(
      () => window.accountingApi.home.getDashboard(),
      'Не вдалося завантажити головну сторінку',
    ),
    retry: false,
  }));
}
export async function invalidateHome(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: homeKeys.all });
}
```

- [ ] **Step 3: Створити route, page і structural loading**

`routes.tsx` оголошує `homeNavigationItem` та `createHomeRoutes(parentRoute)` для literal `/`. `HomePage` читає query: loading → `HomeDashboardSkeleton`; error/missing data → `AlertState`; success → `<section aria-labelledby="home-title">` з `PageTitle` та UI components Task 6. До завершення Task 6 success branch може показувати той самий structural skeleton; commit робиться лише після Task 6.

`src/features/home/index.ts` експортує тільки route factory, navigation item та `invalidateHome`.

- [ ] **Step 4: Перемкнути composition root**

`router.tsx` імпортує `createHomeRoutes` і більше не визначає app-owned home route. `defaultNotFoundComponent` стає невеликою app-owned not-found view, не Home page. `ApplicationShell` імпортує `homeNavigationItem`. Видалити `WelcomePage`.

- [ ] **Step 5: Статично перевірити ownership**

Run: `pnpm typecheck && pnpm lint`

Expected: PASS.

Run: `rg -n "formatInventoryHryvnia|WelcomePage|renderer/app/WelcomePage" src tests`

Expected: no matches.

---

## Task 6: Dashboard UI згідно з Ant Design hierarchy

**Files:**

- Create: `src/features/home/ui/HomeSummary/HomeSummary.tsx` and `index.ts`
- Create: `src/features/home/ui/HomeValueDistributions/HomeValueDistributions.tsx` and `index.ts`
- Create: `src/features/home/ui/HomeReminders/HomeReminders.tsx`, `HomeReminders.module.css`, `index.ts`
- Create: `src/features/home/ui/HomeQuickActions/HomeQuickActions.tsx`, `HomeQuickActions.module.css`, `index.ts`
- Create: `src/features/home/ui/HomeBalanceHealthAlert/HomeBalanceHealthAlert.tsx` and `index.ts`
- Create: `src/features/home/pages/HomePage/HomePage.module.css`
- Modify: `src/features/home/pages/HomePage/HomePage.tsx`
- Create: `src/features/data/api/rebuild-balances-api.ts`
- Create: `src/features/data/index.ts`
- Create: `src/renderer/lib/balance-rebuild/BalanceRebuildContext.tsx` and `index.ts`
- Create: `src/renderer/app/BalanceRebuildProvider/BalanceRebuildProvider.tsx` and `index.ts`
- Modify: `src/renderer/app/App/App.tsx`
- Modify: `src/features/inventory/api/inventory-api.ts` and `index.ts`
- Modify: `src/features/operations/api/operation-api.ts` and `index.ts`

**Interfaces:** Consumes `HomeDashboardDto`; produces accessible Ukrainian UI. Navigation/query client come from hooks, not props. Only percentage display may use float, at renderer boundary.

- [ ] **Step 1: KPI summary**

Один `Card` з Ant `Row/Col` і чотирма `Statistic`: «Позицій із залишком», «Загальна вартість» via `formatHryvnia`, «Місць зберігання», «Відповідальних осіб». Breakpoints: `xs=24`, `md=12`, `xl=6`. Не показувати total natural quantity.

- [ ] **Step 2: Повні distribution tables**

Дві cards з `Table size="small" pagination={false}`. Columns: назва; right-aligned money; right-aligned percentage. Назва location/person — `Link` на `/inventory` з `{locationId}`/`{personId}`; null person — plain «Не закріплено». Percentage:

```ts
const percentage = totalValueMinor === 0
  ? 0
  : valueMinor / totalValueMinor * 100;
```

Empty: «Залишків ще немає». Не додавати pagination, top-N, «Інші», chart чи `Progress`.

- [ ] **Step 3: Чотири reminder cards через `Listy`**

Cards: «Непідписані документи», «Підписані без проведення», «Документи без завершального статусу», «Чернетки операцій». Для кожної group:

```tsx
<Listy
  items={[...group.items]}
  rowKey={(item) => item.documentId}
  virtual={false}
  itemRender={(item) => <DocumentReminderRow reminder={item} />}
/>
{group.totalCount > group.items.length && (
  <Typography.Text type="secondary">
    Показано {group.items.length} із {group.totalCount}
  </Typography.Text>
)}
```

Operation group використовує `operationId`. Кожен row має рівно один semantic `Link` на card; без дубльованої «Відкрити». Порожня group — compact category-specific `Empty`. Grid 2×2 wide, 1 column narrow.

- [ ] **Step 4: Quick actions**

Згрупувати всі DTO за fixed primitives лише для presentation labels «Надходження», «Переміщення», «Вибуття». Кожен button:

```ts
navigate({
  to: '/operations/new',
  search: { operationTypeId: action.operationTypeId },
});
```

Groups use `Flex wrap`. Empty: «Активних типів операцій ще немає».

- [ ] **Step 5: Створити cycle-free ambient rebuild capability**

Додати public owner invalidators `invalidateAllInventory(queryClient)` для lists/details/summaries і `invalidateAvailableBalances(queryClient)` для всіх available-balance queries; raw key factories лишаються private.

`features/data/api/rebuild-balances-api.ts` — єдине місце виклику `window.accountingApi.data.rebuildBalances()`; export only `useRebuildBalancesMutation` через data index.

У renderer leaf оголосити context:

```ts
export type BalanceRebuildCapability = {
  readonly rebuild: () => Promise<void>;
  readonly isPending: boolean;
  readonly error: Error | null;
};
export const BalanceRebuildContext = createContext<BalanceRebuildCapability | null>(null);
export function useBalanceRebuild(): BalanceRebuildCapability {
  const capability = useContext(BalanceRebuildContext);
  if (capability === null) throw new Error('Balance rebuild provider is missing');
  return capability;
}
```

App-owned `BalanceRebuildProvider` imports data mutation and public home/inventory/operations invalidators. Після successful mutation:

```ts
await Promise.all([
  invalidateHome(queryClient),
  invalidateAllInventory(queryClient),
  invalidateAvailableBalances(queryClient),
]);
```

`App.tsx` mounts provider inside `QueryClientProvider`. Dependency direction: `renderer/app → features → renderer/lib`; home не імпортує inventory/operations/data orchestration.

- [ ] **Step 6: Health alert UI**

`HomeBalanceHealthAlert` consumes `useBalanceRebuild()`. `CONSISTENT` → `null`; `MISMATCH` → warning «Залишки не відповідають журналу операцій» та button «Відновити залишки» with pending state; `UNREPLAYABLE` → warning with reason, no action. Failure rebuild appears in the same block. No automatic command.

- [ ] **Step 7: Зібрати hierarchy і responsive layout**

Order: `PageTitle`; health alert; summary; distributions; heading «Потребує уваги» + reminders; quick actions. CSS Modules own only gap/grid. Colors/radius/typography/surfaces use Ant props/tokens. No `.ant-*` selectors.

- [ ] **Step 8: Перевірити renderer slice**

Run: `pnpm typecheck && pnpm lint`

Expected: PASS; no renderer tests.

Run: `rg -n "\\bProgress\\b|from 'antd'.*\\bList\\b|\\.ant-" src/features/home`

Expected: no matches.

- [ ] **Step 9: Full gate and commit Tasks 5–6**

Run: `pnpm typecheck && pnpm lint && pnpm test`

Expected: PASS; complete health action and cache refresh are present.

```bash
git add src/renderer/lib/utils src/features/inventory/ui src/features/home src/features/data src/renderer/app/router.tsx src/renderer/app/ApplicationShell src/renderer/app/WelcomePage
git add src/renderer/lib/balance-rebuild src/renderer/app/BalanceRebuildProvider src/renderer/app/App/App.tsx src/features/inventory/api src/features/inventory/index.ts src/features/operations/api src/features/operations/index.ts
git commit -m "feat: build home dashboard UI"
```

---

## Task 7: Валідований quick-action preselection у формі операції

**Files:**

- Create: `src/features/operations/model/operation-create-search-params.ts`
- Modify: `src/features/operations/routes.tsx`
- Modify: `src/features/operations/pages/OperationCreatePage/OperationCreatePage.tsx`
- Modify: `src/features/operations/model/operation-form-schema.ts`

**Interfaces:** Consumes optional URL `operationTypeId`; produces one-time initial form value. Later URL changes do not overwrite unsaved values.

- [ ] **Step 1: Додати Zod route contract**

```ts
import { z } from 'zod';
export const operationCreateSearchParamsSchema = z.object({
  operationTypeId: z.string().min(1).optional().catch(undefined),
});
```

Підключити як `validateSearch` route `/operations/new`.

- [ ] **Step 2: Застосувати value рівно один раз**

На module level:

```ts
const operationCreateRoute = getRouteApi('/operations/new');
```

У page:

```ts
const { operationTypeId } = operationCreateRoute.useSearch();
const [defaultValues] = useState(() =>
  emptyOperationForm(todayIsoDate(), operationTypeId ?? ''),
);
```

Змінити `emptyOperationForm(today, operationTypeId = '')`. Не додавати effect/reset: React Hook Form лишається sole owner після mount.

- [ ] **Step 3: Verify and commit**

Run: `pnpm typecheck && pnpm lint`

Expected: PASS; invalid/empty hand-edited value becomes `undefined`, normal callers may omit search.

Run: `pnpm typecheck && pnpm lint && pnpm test`

Expected: PASS.

```bash
git add src/features/operations/model/operation-create-search-params.ts src/features/operations/model/operation-form-schema.ts src/features/operations/pages/OperationCreatePage/OperationCreatePage.tsx src/features/operations/routes.tsx
git commit -m "feat: preselect dashboard operation type"
```

---

## Task 8: Точна mutation matrix для dashboard cache

**Files:**

- Modify: `src/features/inventory/api/inventory-api.ts`
- Modify: `src/features/operations/api/operation-api.ts`
- Modify: `src/features/documents/api/document-api.ts`
- Modify: `src/features/references/api/reference-api.ts`
- Modify: `src/features/document-types/api/document-type-api.ts`
- Modify: `src/features/operation-types/api/operation-type-api.ts`

**Interfaces:** Each mutation owner imports only public `invalidateHome`; home imports none of these features, so the dependency is one-way. Rebuild invalidation is already composed at app level in Task 6.

- [ ] **Step 1: Додати `invalidateHome` до exact mutation matrix**

Після successful mutation, разом із current owner invalidation, викликати home invalidation у:

- inventory: create, update, archive;
- operations: post/create draft, update/post draft, delete draft. Renderer delete-posted path зараз відсутній, тому цей план не додає позаспекову UI-дію; коли такий mutation hook з’явиться, він зобов’язаний викликати `invalidateHome` тим самим owner pattern;
- documents: create, update, setStatus, setSigned; не link;
- references: rename only for `LOCATION`, `RESPONSIBLE_PERSON`, `STATUS`; не create/deactivate;
- document types: create, rename, setCausesMovement, setStatusFinality, deactivate; не required fields/status route;
- operation types: create, rename, deactivate; не basis-required/allowed-document-types.

Async `onSuccess` await-ить `Promise.all` чинної owner invalidation + `invalidateHome`; unsuccessful mutation нічого не invalidates. Не дублювати invalidation в pages/models.

- [ ] **Step 2: Перевірити matrix та dependency direction**

Run: `rg -n "invalidateHome" src/features`

Expected: exact mutation owners plus app provider; `src/features/home` не імпортує mutation features.

Run: `rg -n "renderer/app" src/features src/renderer/lib`

Expected: no matches.

- [ ] **Step 3: Full gate and commit**

Run: `pnpm typecheck && pnpm lint && pnpm test`

Expected: PASS.

```bash
git add src/features/inventory/api/inventory-api.ts src/features/operations/api/operation-api.ts src/features/documents/api/document-api.ts src/features/references/api/reference-api.ts src/features/document-types/api/document-type-api.ts src/features/operation-types/api/operation-type-api.ts
git commit -m "fix: keep home dashboard cache current"
```

---

## Task 9: Фінальна backend, manual UI та документаційна перевірка

**Files:**

- Modify: `docs/status.md`
- Modify only if implementation exposes a real correction: `docs/spec.md`, `docs/architecture.md`
- Delete after every prior checkbox passes: `docs/superpowers/plans/2026-09-01-home-dashboard.md`

- [ ] **Step 1: Запустити цільові backend suites**

```bash
pnpm vitest run tests/unit/quantity.test.ts tests/unit/view-home.test.ts tests/integration/home-queries.test.ts tests/integration/operation-service.test.ts tests/integration/ipc-handlers.test.ts
```

Expected: PASS; allocation, all content semantics, three health states, read-only check, rebuild, preload та IPC security covered.

- [ ] **Step 2: Запустити повний gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`

Expected: all PASS. Не переходити до manual verification із failing gate.

- [ ] **Step 3: Запустити застосунок і пройти manual checklist**

Run: `pnpm start`

Перевірити:

- empty DB: four zero statistics, Empty states, quick actions available;
- понад п’ять records у кожній reminder category: exactly 5 rows і exact «Показано 5 із N»;
- повні location/person lists, including «Не закріплено», without pagination/top-N;
- wide та minimum window width без overlap;
- distribution links відкривають filtered inventory; reminders — correct document/operation cards;
- quick action preselects type; later form edits are not reset;
- `CONSISTENT` no warning;
- injected `MISMATCH` warning + rebuild loading; after success warning disappears and inventory/available balances refetch;
- `UNREPLAYABLE` reason without rebuild button and without DB mutation;
- keyboard focus/Enter працює на links/buttons; accessible names Ukrainian;
- DevTools console no home errors/warnings.

- [ ] **Step 4: Архітектурний self-review**

Підтвердити: one screen-specific read IPC plus separate rebuild command; `ViewHome` depends on ports; overview one set-based balance read; reminders bounded and no N+1; journal replay not duplicated; backend integer-only and distribution sums exact; strict schema/sender/preload boundary; no feature cycles/deep imports; renderer route/query/form ownership correct; no renderer tests, `.ant-*`, hard-coded theme colors, charts or deprecated `List`.

- [ ] **Step 5: Оновити status і прибрати active plan**

У `docs/status.md` позначити §8.1 реалізованим: content, health/rebuild, IPC, navigation/quick actions, verification. Не дублювати design spec. Якщо реалізація не суперечить погодженому рішенню, `docs/spec.md` і `docs/architecture.md` не змінювати.

Після виконання всіх попередніх checkbox видалити цей plan, не архівувати.

- [ ] **Step 6: Фінальний gate і commit**

Run: `pnpm typecheck && pnpm lint && pnpm test`

Run: `git diff --check`

Run: `git status --short`

Expected: gate PASS, diff check empty, status only expected docs changes/plan deletion.

```bash
git add docs/status.md docs/superpowers/plans/2026-09-01-home-dashboard.md
git commit -m "docs: complete home dashboard"
```

Якщо `docs/spec.md` або `docs/architecture.md` справді змінено через погоджену correction, додати їх явно; інакше не stage.
