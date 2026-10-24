# Balance Analytics Relationships Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the home page's «Структура залишків» card with one «Аналітика залишків» tool that preserves the current distribution view and adds exact, drillable relationships between any two current-balance dimensions.

**Architecture:** Keep `home.getOverview` as the eager source for KPI and one-dimensional distributions, and add a lazy `home.getRelationships({ primaryDimension, secondaryDimension })` read for exactly one selected pair. Both reads share the same positive-balance row shape and `allocateLineValue`; the renderer stores both modes' choices in the home route and renders relationships as standard Ant Design tree data.

**Tech Stack:** TypeScript 5.9, Electron IPC, Better SQLite3, Zod 4, React 19, TanStack Router/Query, Ant Design 6.6.7, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-10-24-balance-analytics-relationships-design.md`

## Global Constraints

- Analyze only current `balances` rows where `quantity_milli > 0`; do not read historical ownership or configuration-only assignments.
- Support exactly `SOURCE`, `CATEGORY`, `BOOK`, `LOCATION`, `PERSON`, and `SERVICE`; primary and secondary dimensions must differ.
- Money and quantities remain safe integers; every card is allocated once with the existing `allocateLineValue`, and child values must reconcile exactly to parents and overview total.
- `Не зазначено` and `Не закріплено` remain visible but do not increment `relatedCount`; `STORED` and `IN_SERVICE` are real non-missing categories despite `referenceId: null`.
- The new interface uses only documented `antd@6.6.7` components, `@ant-design/icons`, and the existing `@ant-design/plots`; add no dependency, custom visual primitive, CSS selector, theme override, color, border, shadow, gradient, typography, table override, or custom icon.
- Delete `DistributionPanel.module.css`; do not create replacement CSS. A plain `style` is permitted only for unavoidable container geometry already allowed by the design spec.
- Do not add renderer, DOM, snapshot, or E2E tests. Renderer validation is `pnpm typecheck`, `pnpm lint`, and the named manual checks in Tasks 4–6.
- Add no table, migration, materialized view, persisted cache, or accounting write path.
- Keep the minimum supported content width at 1024 px without page-level horizontal scrolling.

## Review Focus

- One card appearing in several shares and related groups: Task 1 pins distinct parent/child position counts and exact money reconciliation with backend tests.
- Missing reference values versus `SERVICE`'s intentional null identifier: Task 1 pins `isMissing` and `relatedCount` behavior with backend tests.
- Malformed or equal-dimension route state and user-selected collisions: Task 4 pins URL fallback and immediate swap behavior in its manual route checklist.
- A slow or failed relationship request after changing pairs: Tasks 4 and 5 pin query-key isolation, no cross-pair placeholder, local `Skeleton`/`Table.loading`/`Alert`, and retry behavior in manual checks.
- Long Ukrainian labels, more than ten parents, expanded trees, keyboard use, and 1024 px width: Tasks 5 and 6 pin these conditions in the manual accessibility/layout pass.

---

### Task 1: Aggregate exact relationships from current balance shares

**Files:**
- Create: `src/infrastructure/database/home/home-balance-row.ts`
- Create: `src/infrastructure/database/home/aggregate-home-relationships.ts`
- Modify: `src/infrastructure/database/home/aggregate-home-balances.ts`
- Modify: `src/shared/home/contract.ts`
- Create: `tests/unit/aggregate-home-relationships.test.ts`
- Modify: `tests/integration/home-distributions.test.ts`

**Interfaces:**
- Consumes: `allocateLineValue(input)` from `src/domain/inventory/inventory.ts` and the existing six `HomeDistributionDimension` values.
- Produces: `HomeBalanceRow`, `homeBalanceDimensionValue(row, dimension)`, and `aggregateHomeRelationships(rows, primaryDimension, secondaryDimension): HomeRelationshipsDto` for Task 2.

- [ ] **Step 1: Write failing relationship aggregation tests**

Create `tests/unit/aggregate-home-relationships.test.ts` with focused fixtures and these exact assertions:

```ts
it('counts distinct related references and positions while reconciling allocated value', () => {
  const result = aggregateHomeRelationships(rows, 'SOURCE', 'PERSON');
  expect(result).toMatchObject({
    primaryDimension: 'SOURCE',
    secondaryDimension: 'PERSON',
    groups: [
      {
        key: 'source-a',
        isMissing: false,
        relatedCount: 2,
        positionCount: 2,
        valueMinor: 300,
      },
    ],
  });
  expect(result.groups[0].children).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ key: 'person-a', positionCount: 1, valueMinor: 200 }),
      expect.objectContaining({ key: 'person-b', positionCount: 1, valueMinor: 0 }),
      expect.objectContaining({ key: 'MISSING', isMissing: true, positionCount: 1, valueMinor: 100 }),
    ]),
  );
  expect(result.groups[0].children.reduce((sum, child) => sum + child.valueMinor, 0)).toBe(300);
});

it('does not count missing references but counts both service categories', () => {
  const people = aggregateHomeRelationships(rows, 'SOURCE', 'PERSON');
  expect(people.groups[0].relatedCount).toBe(2);
  const onlyMissing = aggregateHomeRelationships(onlyMissingRows, 'SOURCE', 'PERSON');
  expect(onlyMissing.groups[0]).toMatchObject({ relatedCount: 0 });
  expect(onlyMissing.groups[0].children).toEqual([
    expect.objectContaining({ key: 'MISSING', isMissing: true }),
  ]);
  const service = aggregateHomeRelationships(rows, 'SOURCE', 'SERVICE');
  expect(service.groups[0].relatedCount).toBe(2);
  expect(service.groups[0].children).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ key: 'STORED', referenceId: null, isMissing: false }),
      expect.objectContaining({ key: 'IN_SERVICE', referenceId: null, isMissing: false }),
    ]),
  );
});

it('transposes the same pairs without changing their values', () => {
  const forward = aggregateHomeRelationships(rows, 'SOURCE', 'PERSON');
  const reverse = aggregateHomeRelationships(rows, 'PERSON', 'SOURCE');
  expect(normalizePairs(forward)).toEqual(normalizePairs(reverse));
});

it('rejects an unsafe allocated total', () => {
  expect(() => aggregateHomeRelationships(overflowRows, 'SOURCE', 'PERSON')).toThrow(
    CatalogValueOverflowError,
  );
});
```

Use rows where one item has two shares for `person-a`, one missing-person share, and an exact total of `300`; a zero-price second item makes `person-b` visible without adding value. Ensure the duplicate `person-a` shares prove one child position, not two.

- [ ] **Step 2: Run the new test and verify the missing module failure**

Run: `pnpm test -- tests/unit/aggregate-home-relationships.test.ts`

Expected: FAIL because `aggregate-home-relationships.ts` does not exist.

- [ ] **Step 3: Extract the shared positive-balance row and dimension mapping**

Create `src/infrastructure/database/home/home-balance-row.ts` with:

```ts
export type HomeBalanceRow = { /* move the existing fields unchanged */ };

export type HomeBalanceDimensionValue = {
  readonly key: string;
  readonly referenceId: string | null;
  readonly name: string;
  readonly isMissing: boolean;
};

export function homeBalanceDimensionValue(
  row: HomeBalanceRow,
  dimension: HomeDistributionDimension,
): HomeBalanceDimensionValue;
```

Map missing source/category/book to `Не зазначено`, missing person to `Не закріплено`, and service to `STORED`/`IN_SERVICE` with Ukrainian labels. `LOCATION` and both service values always return `isMissing: false`; only absent reference-backed values return `true`.

- [ ] **Step 4: Define serializable relationship DTOs**

In `src/shared/home/contract.ts`, add the exact shapes from the design spec:

```ts
export type HomeRelationshipChildDto = HomeValueDistributionDto & {
  readonly key: string;
  readonly isMissing: boolean;
};

export type HomeRelationshipGroupDto = HomeValueDistributionDto & {
  readonly key: string;
  readonly isMissing: boolean;
  readonly relatedCount: number;
  readonly children: readonly HomeRelationshipChildDto[];
};

export type HomeRelationshipsDto = {
  readonly primaryDimension: HomeDistributionDimension;
  readonly secondaryDimension: HomeDistributionDimension;
  readonly groups: readonly HomeRelationshipGroupDto[];
};
```

Do not add the IPC channel in this task.

- [ ] **Step 5: Implement `aggregateHomeRelationships`**

Implement:

```ts
export function aggregateHomeRelationships(
  rows: readonly HomeBalanceRow[],
  primaryDimension: HomeDistributionDimension,
  secondaryDimension: HomeDistributionDimension,
): HomeRelationshipsDto;
```

Group rows by `inventoryItemId`, call `allocateLineValue` once per card, use `Set<string>` for parent and child positions, sum allocated shares, derive both keys through `homeBalanceDimensionValue`, exclude only `secondary.isMissing` keys from `relatedCount`, and throw `CatalogValueOverflowError` before any unsafe number leaves the function.

- [ ] **Step 6: Make one-dimensional aggregation use the shared mapping and stop producing the special location/person tree**

Move `HomeBalanceRow` out of `aggregate-home-balances.ts`, replace its local reference map with `homeBalanceDimensionValue`, delete `peopleByLocation`, and return flat `groups` for every distribution. Keep the optional `children` property in the DTO temporarily so the renderer compiles; Task 5 removes it after the table is flat.

Update `tests/integration/home-distributions.test.ts` to assert `warehouseA?.children` is `undefined` while retaining all reconciliation, inactive-reference, zero-price, and overflow assertions.

- [ ] **Step 7: Run focused backend verification**

Run: `pnpm test -- tests/unit/aggregate-home-relationships.test.ts tests/integration/home-distributions.test.ts`

Expected: PASS.

Run: `pnpm typecheck`

Expected: PASS.

- [ ] **Step 8: Commit the aggregation slice**

```bash
git add src/shared/home/contract.ts src/infrastructure/database/home/home-balance-row.ts src/infrastructure/database/home/aggregate-home-balances.ts src/infrastructure/database/home/aggregate-home-relationships.ts tests/unit/aggregate-home-relationships.test.ts tests/integration/home-distributions.test.ts
git commit -m "feat: aggregate current balance relationships"
```

### Task 2: Expose one selected relationship pair through the typed home read path

**Files:**
- Modify: `src/shared/home/contract.ts`
- Modify: `src/application/home/ports.ts`
- Modify: `src/application/home/home-queries.ts`
- Modify: `src/infrastructure/database/home/sqlite-home-reader.ts`
- Modify: `src/main/modules/home.ts`
- Modify: `tests/unit/view-home.test.ts`
- Modify: `tests/integration/home-queries.test.ts`
- Modify: `tests/integration/home-reader-failures.test.ts`
- Modify: `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: `aggregateHomeRelationships` and `HomeBalanceRow` from Task 1.
- Produces: `homeChannels.getRelationships`, `HomeRelationshipsRequest`, `HomeReader.getRelationships(request)`, and `HomeQueries.getRelationships(request)` for the renderer query in Task 4.

- [ ] **Step 1: Write failing delegation, failure, and IPC boundary tests**

Extend `tests/unit/view-home.test.ts` with a `getRelationships` reader stub and:

```ts
it('delegates one selected relationship pair without composing overview data', async () => {
  await expect(
    queries.getRelationships({ primaryDimension: 'SOURCE', secondaryDimension: 'PERSON' }),
  ).resolves.toEqual({
    ok: true,
    value: { primaryDimension: 'SOURCE', secondaryDimension: 'PERSON', groups: [] },
  });
  expect(getRelationships).toHaveBeenCalledWith({
    primaryDimension: 'SOURCE',
    secondaryDimension: 'PERSON',
  });
});
```

Extend `home-reader-failures.test.ts` so a closed database returns `STORAGE_FAILURE` for `getRelationships({ primaryDimension: 'SOURCE', secondaryDimension: 'PERSON' })` and a mocked `TypeError` still propagates.

Extend `home-queries.test.ts` so an empty configured database returns exactly `{ primaryDimension: 'SOURCE', secondaryDimension: 'PERSON', groups: [] }`.

In `ipc-handlers.test.ts`, update the generated `home` API expectation to include `getRelationships`, verify the preload forwards the exact request, and add boundary cases:

```ts
expect(await handler(event, { primaryDimension: 'SOURCE', secondaryDimension: 'PERSON' }))
  .toMatchObject({ ok: trusted });
expect(await handler(event, { primaryDimension: 'SOURCE', secondaryDimension: 'SOURCE' }))
  .toMatchObject({ ok: false });
expect(await handler(event, {
  primaryDimension: 'SOURCE', secondaryDimension: 'PERSON', extra: true,
})).toMatchObject({ ok: false });
```

- [ ] **Step 2: Run the focused tests and verify interface failures**

Run: `pnpm test -- tests/unit/view-home.test.ts tests/integration/home-queries.test.ts tests/integration/home-reader-failures.test.ts tests/integration/ipc-handlers.test.ts`

Expected: FAIL because the request, channel, and methods do not exist.

- [ ] **Step 3: Add the strict request and channel contract**

Move the six-value dimension enum to a reusable Zod schema above `homeChannels`, infer `HomeDistributionDimension` from it, and add:

```ts
export const homeRelationshipsRequestSchema = z
  .strictObject({
    primaryDimension: homeDistributionDimensionSchema,
    secondaryDimension: homeDistributionDimensionSchema,
  })
  .refine((value) => value.primaryDimension !== value.secondaryDimension);

export type HomeRelationshipsRequest = z.infer<typeof homeRelationshipsRequestSchema>;
```

Register `getRelationships: defineChannel<HomeRelationshipsDto>()({ name: 'accounting:home:get-relationships', request: homeRelationshipsRequestSchema })` in `homeChannels`.

- [ ] **Step 4: Add the application port and pass-through query**

Add to `HomeReader`:

```ts
getRelationships(
  request: HomeRelationshipsRequest,
): Promise<Result<HomeRelationshipsDto, HomeFailure>>;
```

Add the identical public method to `HomeQueries`, delegating without loading setup progress or balance health.

- [ ] **Step 5: Share the SQL row read and implement the SQLite relationship read**

In `SqliteHomeReader`, extract the existing positive-balance SQL into:

```ts
private readPositiveBalanceRows(): readonly HomeBalanceRow[];
```

Keep the SQL columns, joins, `quantity_milli > 0`, and deterministic ordering unchanged. Make `getOverview()` use it, then add:

```ts
public async getRelationships(
  request: HomeRelationshipsRequest,
): Promise<Result<HomeRelationshipsDto, HomeFailure>>;
```

Wrap the read with `readCatalogOrFailure` and call `aggregateHomeRelationships` for only the requested pair.

- [ ] **Step 6: Register the new handler**

Include `getRelationships` in `HomeModule['queries']` and register exactly one handler:

```ts
handle(homeChannels.getRelationships, (request) => module.queries.getRelationships(request));
```

Update all typed test stubs in `ipc-handlers.test.ts`; do not modify preload implementation because it is generated from `accountingChannels`.

- [ ] **Step 7: Run the focused tests and static checks**

Run: `pnpm test -- tests/unit/view-home.test.ts tests/integration/home-queries.test.ts tests/integration/home-reader-failures.test.ts tests/integration/ipc-handlers.test.ts`

Expected: PASS.

Run: `pnpm typecheck && pnpm lint`

Expected: both PASS.

- [ ] **Step 8: Commit the read path**

```bash
git add src/shared/home/contract.ts src/application/home/ports.ts src/application/home/home-queries.ts src/infrastructure/database/home/sqlite-home-reader.ts src/main/modules/home.ts tests/unit/view-home.test.ts tests/integration/home-queries.test.ts tests/integration/home-reader-failures.test.ts tests/integration/ipc-handlers.test.ts
git commit -m "feat: expose balance relationship queries"
```

### Task 3: Guarantee exact one- and two-dimension inventory drill-downs

**Files:**
- Create: `src/features/home/model/home-inventory-search.ts`
- Modify: `src/features/home/model/distribution-presentation.ts`
- Modify: `src/features/home/ui/DistributionTable/DistributionTable.tsx`
- Modify: `tests/integration/home-inventory-drilldown.test.ts`

**Interfaces:**
- Consumes: `HomeDistributionDimension`, distribution rows, relationship rows, and `InventorySearchRequest`.
- Produces: `HomeDimensionSelection` and `homeInventorySearch(selections)` for both tables in Task 5.

- [ ] **Step 1: Extend the backend drill-down test to every ordered dimension pair**

Update the fixture in `home-inventory-drilldown.test.ts` with source, category, and book values. Keep its positive, zero-balance, zero-price, missing-person, and both-service shares.

After retaining the existing one-dimensional loop, request every ordered pair where `primary !== secondary`. For every parent and child, build the corresponding inventory request in the test and assert:

```ts
expect(page.total, `${primary}/${parent.key}/${secondary}/${child.key}`).toBe(
  child.positionCount,
);
expect(exportedIds.sort()).toEqual(page.items.map(({ id }) => id).sort());
```

Also assert every relationship parent matches the one-dimensional group with the same key for `positionCount` and `valueMinor`.

- [ ] **Step 2: Run the backend drill-down contract test**

Run: `pnpm test -- tests/integration/home-inventory-drilldown.test.ts`

Expected: PASS against Task 2's public `getRelationships` read. If it fails, correct the Task 1/2 aggregation or read path before adding renderer navigation; never weaken the count assertion.

- [ ] **Step 3: Make the backend relationship drill-down assertions pass**

Use `SqliteHomeReader.getRelationships({ primaryDimension, secondaryDimension })` for the 30 ordered pairs. The test-local request mapping must mirror the public filters exactly: nullable `sourceId`/`categoryId`/`bookId`/`personId`, non-null `locationId`, `balanceServiceState` from the service key, plus `query: ''`, `state: 'ALL'`, and `positiveBalanceOnly: true`.

- [ ] **Step 4: Extract the renderer's exhaustive shared search builder**

Create:

```ts
export type HomeDimensionSelection = {
  readonly dimension: HomeDistributionDimension;
  readonly key: string;
  readonly referenceId: string | null;
};

export function homeInventorySearch(
  selections: readonly HomeDimensionSelection[],
): InventorySearchRequest & { readonly page: 1 };
```

Start with `{ query: '', state: 'ALL', positiveBalanceOnly: true, page: 1 }` and apply an exhaustive switch for each selection. Do not inherit unrelated list filters. Replace `distributionInventorySearch` with this function in `DistributionTable`; remove the old function from `distribution-presentation.ts`.

- [ ] **Step 5: Verify drill-downs and renderer typing**

Run: `pnpm test -- tests/integration/home-inventory-drilldown.test.ts`

Expected: PASS for all one-dimensional rows and all 30 ordered relationship pairs.

Run: `pnpm typecheck && pnpm lint`

Expected: both PASS; do not add a renderer test.

- [ ] **Step 6: Commit the drill-down slice**

```bash
git add src/features/home/model/home-inventory-search.ts src/features/home/model/distribution-presentation.ts src/features/home/ui/DistributionTable/DistributionTable.tsx tests/integration/home-inventory-drilldown.test.ts
git commit -m "feat: add exact balance analytics drilldowns"
```

### Task 4: Add independent route state, lazy querying, and relationship presentation

**Files:**
- Modify: `src/features/home/model/home-search-params.ts`
- Create: `src/features/home/model/relationship-presentation.ts`
- Modify: `src/features/home/api/home-api.ts`
- Modify: `src/features/home/model/useHomeDashboard.ts`

**Interfaces:**
- Consumes: `window.accountingApi.home.getRelationships(request)` from Task 2.
- Produces: route-backed relationship selection, `useHomeRelationshipsQuery`, sorted/paginated relationship data, dimension-change/swap handlers, and query state for Task 5.

- [ ] **Step 1: Extend the validated route schema**

Extract the route's current inline six-value enum to a local `homeDimensionSearchSchema`, use it for `dimension` and both relationship fields, then add these exact fields and defaults to `homeSearchParamsSchema`:

```ts
analyticsMode: z.enum(['DISTRIBUTION', 'RELATIONSHIPS']).catch('DISTRIBUTION').default('DISTRIBUTION'),
relationshipPrimary: homeDimensionSearchSchema.catch('LOCATION').default('LOCATION'),
relationshipSecondary: homeDimensionSearchSchema.catch('PERSON').default('PERSON'),
relationshipSort: z.enum(['RELATIONS', 'POSITIONS', 'VALUE']).catch('RELATIONS').default('RELATIONS'),
relationshipPage: z.number().int().positive().catch(1).default(1),
```

Use one final schema transform so equal relationship dimensions normalize together to `LOCATION` and `PERSON`; preserve the existing distribution defaults and `attention` behavior.

- [ ] **Step 2: Add the pair-keyed lazy TanStack query**

In `home-api.ts`, add the key `['home', 'relationships', primaryDimension, secondaryDimension]` and:

```ts
export function useHomeRelationshipsQuery(
  request: HomeRelationshipsRequest,
  enabled: boolean,
);
```

Call `window.accountingApi.home.getRelationships(request)`, use the message `Не вдалося завантажити зв'язки залишків`, set only `enabled`, and do not use `placeholderData`. Keep the key under `homeKeys.all` so the existing `invalidateHome` remains sufficient.

- [ ] **Step 3: Implement deterministic relationship presentation**

Create:

```ts
export type HomeRelationshipSort = HomeSelection['relationshipSort'];

export function getRelationshipPresentation(input: {
  readonly relationships: HomeRelationshipsDto;
  readonly sort: HomeRelationshipSort;
  readonly page: number;
}): {
  readonly sortedGroups: readonly HomeRelationshipGroupDto[];
  readonly page: number;
};
```

Sort parents descending by `relatedCount`, `positionCount`, or `valueMinor` according to the route; break ties by Ukrainian name then key. Always sort children by descending `valueMinor`, then Ukrainian name and key. Clamp the route page to `1..ceil(groups.length / 10)` without mutating the DTO.

- [ ] **Step 4: Integrate the relationship query and normalized page into `useHomeDashboard`**

Call the query with the selected pair and `enabled: selection.analyticsMode === 'RELATIONSHIPS'`. Derive presentation only from data for that exact key. Extend the existing authoritative-route normalization effect to replace an out-of-range `relationshipPage` without resetting scroll.

Add:

```ts
function onRelationshipDimensionChange(
  slot: 'PRIMARY' | 'SECONDARY',
  dimension: HomeDistributionDimension,
): void;

function swapRelationshipDimensions(): void;
```

If the chosen dimension equals the other slot, navigate once with the old pair transposed; otherwise update only that slot. Either dimension change and every relationship sort change resets only `relationshipPage` to `1`. Switching tabs preserves both modes' choices.

Include relationship failure in the live error announcement only while `RELATIONSHIPS` is active.

- [ ] **Step 5: Run static verification**

Run: `pnpm typecheck && pnpm lint`

Expected: both PASS; do not add renderer tests.

- [ ] **Step 6: Manually verify route behavior in the running app**

Run: `pnpm start`

Verify: direct URLs with malformed values use defaults; equal dimensions normalize to `LOCATION → PERSON`; choosing the other field's value swaps immediately; the swap button handler transposes once; relationship sort/dimension changes reset only relationship page; Back/Forward restores both modes; Distribution choices remain untouched. Stop the app after the checks.

- [ ] **Step 7: Commit the renderer model slice**

```bash
git add src/features/home/model/home-search-params.ts src/features/home/model/relationship-presentation.ts src/features/home/api/home-api.ts src/features/home/model/useHomeDashboard.ts
git commit -m "feat: add balance relationship route state"
```

### Task 5: Build the unified Ant Design analytics card

**Files:**
- Create: `src/features/home/ui/BalanceAnalyticsPanel/BalanceAnalyticsPanel.tsx`
- Create: `src/features/home/ui/BalanceAnalyticsPanel/index.ts`
- Create: `src/features/home/ui/RelationshipPanel/RelationshipPanel.tsx`
- Create: `src/features/home/ui/RelationshipPanel/index.ts`
- Create: `src/features/home/ui/RelationshipTable/RelationshipTable.tsx`
- Create: `src/features/home/ui/RelationshipTable/index.ts`
- Modify: `src/features/home/pages/HomePage/HomePage.tsx`
- Modify: `src/features/home/ui/DistributionPanel/DistributionPanel.tsx`
- Delete: `src/features/home/ui/DistributionPanel/DistributionPanel.module.css`
- Modify: `src/features/home/ui/DistributionTable/DistributionTable.tsx`
- Modify: `src/shared/home/contract.ts`

**Interfaces:**
- Consumes: dashboard selection/query/presentation/handlers from Task 4 and `homeInventorySearch` from Task 3.
- Produces: one visible «Аналітика залишків» card with standard Ant Design distribution and relationship modes.

- [ ] **Step 1: Flatten the existing distribution UI completely**

Remove `children` from `HomeDistributionRowDto`. In `DistributionTable`, delete `DistributionTreeRow`, `useState`, `expandedKeys`, `expandable`, person-specific titles, and person-specific link logic. Render flat groups and call `homeInventorySearch([{ dimension, key: row.key, referenceId: row.referenceId }])`.

Delete `DistributionPanel.module.css` and its import/class name. Use `Flex wrap gap="middle"` for the three control groups; keep the existing `Select`, `Segmented`, charts, notices, empty state, and pagination behavior otherwise unchanged.

- [ ] **Step 2: Build `RelationshipTable` with standard Ant Design tree data**

Implement props for groups, both dimensions, overview total, route sort/page, and sort/page callbacks. Map each child to a globally unique UI key such as `JSON.stringify([parent.key, child.key])`, preserving its backend key separately for drill-down.

Use only `Table`, `Link`, `longTableProps`, and existing number formatters. Configure:

- columns: name, `Пов'язаних: <secondary label>`, positions, value, value share;
- `relatedCount` as `—` for child rows;
- `sorter: true` and controlled `sortOrder` only on the active relationship/positions/value column;
- `pagination: { current: page, pageSize: 10, showSizeChanger: false }` on parent rows;
- standard `children` tree expansion and local ephemeral expanded keys;
- parent links with one `HomeDimensionSelection`, child links with both selections;
- child share denominator equal to overview `totalValueMinor`, matching the design spec.

Give the three sortable columns stable `columnKey` values `RELATIONS`, `POSITIONS`, and `VALUE`. In the standard Table `onChange`, route pagination changes to `onPageChange`, route an active sorter column to `onSortChange`, and ignore child expansion because expanded keys remain local.

Do not set custom row styles, expand icons, table `components`, or semantic-DOM styles.

- [ ] **Step 3: Build `RelationshipPanel` states and controls**

Use `Flex`, two labeled `Select` controls, a standard `Button` with `SwapOutlined` and visible text `Поміняти місцями`, `Typography.Text`, `Skeleton`, `Alert`, and `Empty` only.

The secondary select disables the current primary value and vice versa. Render:

- `Empty` with `Майна з позитивним залишком немає` when overview position count is zero;
- `Skeleton` when the active pair has no data yet;
- `Alert` plus `Button` `Повторити` on pair failure;
- `RelationshipTable` with `loading={isFetching}` on same-key refetch;
- no previous pair under newly selected labels.

- [ ] **Step 4: Compose both modes with normal `Tabs`**

Create `BalanceAnalyticsPanel` using normal Ant Design `Tabs` with keys `DISTRIBUTION` and `RELATIONSHIPS`. Render `DistributionPanel` and `RelationshipPanel` as the two functional aspects; do not use `card`, `editable-card`, a custom tab bar, or a second `Segmented`.

- [ ] **Step 5: Replace the home card without duplicating empty actions**

In `HomePage`, rename the card to `Аналітика залишків` and replace direct `DistributionPanel` rendering with `BalanceAnalyticsPanel`. Keep `HomeSectionState` around eager overview loading; relationship failure remains local to its tab. Retain the existing first-property and Excel-import actions exactly once below the panel when no positive balances exist.

- [ ] **Step 6: Run static checks**

Run: `pnpm typecheck && pnpm lint`

Expected: both PASS; no renderer tests or CSS replacements exist.

- [ ] **Step 7: Perform the Ant Design and accessibility manual pass**

Run: `pnpm start`

At 1024 px and a wider window, verify all six dimensions, both directions, more than ten parent groups, long Ukrainian names, expanded children, sorting, pagination, missing values, zero-price rows, loading/refetch/failure/retry, exact parent/child links, keyboard focus/activation, visible Ukrainian labels, and no page-level horizontal scroll. Inspect the DOM/source to confirm all visible controls/states come from Ant Design or Ant Design Icons and no custom CSS/theme override was added. Stop the app after the pass.

- [ ] **Step 8: Commit the unified analytics UI**

```bash
git add src/shared/home/contract.ts src/features/home/pages/HomePage/HomePage.tsx src/features/home/ui/BalanceAnalyticsPanel src/features/home/ui/RelationshipPanel src/features/home/ui/RelationshipTable src/features/home/ui/DistributionPanel src/features/home/ui/DistributionTable
git commit -m "feat: add balance relationship analytics UI"
```

### Task 6: Benchmark, document, and verify the complete feature

**Files:**
- Modify: `docs/spec.md`
- Modify: `docs/architecture.md`
- Modify: `docs/status.md`
- Modify: `src/features/help/model/chapters/daily-work.ts`
- Modify: `src/features/help/screenshots/home.png`
- Temporary only, then delete: `tests/integration/home-relationships.benchmark.test.ts`

**Interfaces:**
- Consumes: the complete backend and renderer feature from Tasks 1–5.
- Produces: measured performance evidence, current product/architecture/help documentation, an updated screenshot, and a fully verified branch.

- [ ] **Step 1: Run the complete automated baseline before documentation**

Run: `pnpm test && pnpm typecheck && pnpm lint`

Expected: every backend test passes and both static checks pass.

- [ ] **Step 2: Measure the lazy relationship read at the agreed scale**

Temporarily create `tests/integration/home-relationships.benchmark.test.ts` with one skipped-by-default benchmark that seeds 10,000 cards and 30,000 positive shares, including 300 people and 50 locations. Warm each pair once, time ten calls each for `SOURCE → PERSON`, `PERSON → SOURCE`, and `LOCATION → PERSON`, and print median milliseconds, pair count, and `JSON.stringify(dto).length`.

Run only the benchmark with its explicit opt-in environment flag:

`RUN_HOME_RELATIONSHIP_BENCHMARK=1 pnpm exec vitest run tests/integration/home-relationships.benchmark.test.ts`

Record the three medians/counts/sizes. Expected: every median is `<= 300 ms`. If any exceeds 300 ms, stop and open a separate design decision; do not add indexes, SQL aggregation, or backend pagination silently.

Delete the temporary benchmark file before staging and verify `git status --short` no longer lists it.

- [ ] **Step 3: Update the normative and architecture documentation**

In `docs/spec.md` §8.1 and §15, replace «Структура залишків» with «Аналітика залишків», describe both modes, current-positive-balance semantics, six dimensions, relationship counts, tree drill-down, and acceptance behavior. Add the next sequential decision recording one card with two modes; do not reuse historical decision 74.

In `docs/architecture.md`, document the lazy one-pair home channel, shared positive-balance row read, exact allocation, `isMissing`, route-backed state, query-key isolation, and removal of `peopleByLocation`.

In `docs/status.md`, record implementation state, the three benchmark results, automated verification output, and whether every manual check passed.

- [ ] **Step 4: Update in-app help and the home screenshot**

Change the home topic in `daily-work.ts` to explain `Розподіл`, `Зв'язки`, dimension swapping, expansion, and links to the exact inventory selection. Capture the implemented home page showing the relationships tab and replace `src/features/help/screenshots/home.png`; use a stable representative dataset and verify the image is readable at the help panel's rendered size.

- [ ] **Step 5: Run the final manual acceptance pass**

Run: `pnpm start`

Verify every manual item from the design spec: mode state retention, default `LOCATION → PERSON`, collision swap, transpose, missing-value counts, exact link totals, the `LOCATION → PERSON` scenario, Back/Forward sorting and pages, keyboard operation, 1024 px layout, empty/zero/long-name/error states, and unchanged distribution bars/donut/table/pagination. Confirm the updated help topic and screenshot render correctly. Stop the app after the pass.

- [ ] **Step 6: Run final automated verification and inspect the diff**

Run: `pnpm test && pnpm typecheck && pnpm lint && git diff --check`

Expected: all commands PASS with no whitespace errors.

Run: `git status --short`

Expected: only the four documentation/help files and `home.png` remain for this task; no benchmark file or unrelated changes.

- [ ] **Step 7: Commit documentation and evidence**

```bash
git add docs/spec.md docs/architecture.md docs/status.md src/features/help/model/chapters/daily-work.ts src/features/help/screenshots/home.png
git commit -m "docs: describe balance relationship analytics"
```

- [ ] **Step 8: Record final repository state**

Run: `git status --short && git log -7 --oneline`

Expected: clean working tree and the plan commit plus six implementation commits in the seven-entry log.
