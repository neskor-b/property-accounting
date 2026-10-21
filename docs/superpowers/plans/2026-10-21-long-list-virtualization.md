# Віртуалізація довгих списків — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lists and tables that grow with the accounting data render only their visible rows once they exceed 100 rows; shorter lists stay exactly as they are.

**Architecture:** One leaf module `src/renderer/lib/long-list/` owns the threshold, the long-list body height, the `<Table>` props for a long table, and a `LongList` component over `@tanstack/react-virtual` for lists that are not `<Table>`. Ant Design tables switch on their built-in `virtual`; the operation form lines and the data-quality lists use `LongList`. The operation form reveals the first line with a validation error when the row is off screen.

**Tech Stack:** React 19, Ant Design 6 (`Table virtual`), `@tanstack/react-virtual` v3, React Hook Form, TypeScript.

**Spec:** `docs/superpowers/specs/2026-10-21-long-list-virtualization-design.md`

## Global Constraints

- Threshold: **100 rows**. `rowCount <= 100` → no virtualization, markup and behaviour unchanged.
- Long-list body height: **420 px**, one value in the module. A screen keeps its own height only where it already has one (`InventoryAllocationTable` — 560 px).
- Existing "scroll inside the table after 12 rows" behaviour is preserved where it exists.
- New dependency: `@tanstack/react-virtual` (MIT) and its `@tanstack/virtual-core` (MIT) only. Nothing else is added.
- No renderer tests (`docs/rules/renderer.md` §9). Every task: `pnpm typecheck && pnpm lint && pnpm test` clean, then the manual checks it lists.
- No `memo` / `useMemo` / `useCallback` without a recorded profile (`docs/rules/renderer.md` §7).
- No selector on `.ant-*`; styles in colocated CSS Modules; colours from tokens.
- English interface comment on every new exported module; Ukrainian for every user-facing string.
- Commits authored by the user only; no `Co-Authored-By`, no mention of an AI agent.
- Correction to the design: the generation form's list cells carry no user-facing validation (`cellSchema` is `value: z.string()`), so «прокрутка до помилки» applies to the operation form only. Task 1 updates the design doc accordingly.

## Review Focus

1. **101 ↔ 100 rows in the operation form** (add one line / delete one line): values, errors and the line numbering survive the switch; only focus may be lost. → Task 4, manual step.
2. **Error in an off-screen line while a header field is also invalid:** the header field gets focus (RHF default), the list does not jump. → Task 4, `firstLineErrorTarget` returns `null` when any key other than `lines` has an error.
3. **Typing in a quantity of a virtualized row after scrolling it out and back:** the value is still there. → Task 4, manual step.
4. **Expandable rows inside a virtual table** (document → operations → lines; inventory documents): expanding a row above the threshold still shows the nested table and scrolls. → Task 2, manual step.
5. **«Додати все майно…» pressed twice on 1000 cards:** second press adds nothing, no duplicates, list stays virtualized. → Task 4, manual step.

---

### Task 0: Test data and baseline measurement

**Files:** none in the repository. The generator lives in a scratch directory outside the repo.

- [ ] **Step 1:** Make a copy of the database to work on (Дані й резервні копії → backup, restore into a test profile), never the working one.
- [ ] **Step 2:** Generate an `.xlsx` of 1000 cards for one place and one person in the format the Excel import accepts (read `src/features/excel-import` and spec §8.8 for the columns). Any tool outside the repo, e.g. Python `openpyxl` in a scratch folder.
- [ ] **Step 3:** Import it through «Імпорт з Excel» into the test copy. Also post one transfer of all 1000 cards (to have a 1000-line operation), create a document with that operation as basis, and leave ~1000 cards without a category (for «Перевірка даних»).
- [ ] **Step 4:** Baseline, Electron DevTools → Performance, record the time of each: «Додати все майно джерела» on 1000 cards; scroll the lines; type a quantity; delete a line; change a line's item; open the 1000-line operation card; open document generation from that operation; open «Перевірка даних». Keep the numbers for Task 6.

### Task 1: Dependency, `long-list` module, documentation

**Files:**

- Modify: `package.json`, `pnpm-lock.yaml` (`pnpm add @tanstack/react-virtual`)
- Create: `src/renderer/lib/long-list/long-list-policy.ts`, `src/renderer/lib/long-list/LongList.tsx`, `src/renderer/lib/long-list/LongList.module.css`, `src/renderer/lib/long-list/index.ts`
- Modify: `docs/spec.md` §12 (new row **71**), `docs/architecture.md` (new `###` section at the end), `docs/rules/renderer.md` §7, `CLAUDE.md` (stack table + «Do not add» line), `docs/superpowers/specs/2026-10-21-long-list-virtualization-design.md` (correction above)

**Interfaces — Produces** (exported from `src/renderer/lib/long-list/index.ts`):

```ts
export const LONG_LIST_THRESHOLD = 100;
export const LONG_LIST_HEIGHT = 420;
export function isLongList(rowCount: number): boolean; // rowCount > LONG_LIST_THRESHOLD

/** `virtual` and `scroll` for an Ant Design Table whose rows grow with the data. */
export function longTableProps(table: {
  readonly rowCount: number;
  readonly scrollX?: number; // passed through as scroll.x
  readonly scrollFromRowCount?: number; // default LONG_LIST_THRESHOLD; 12 where a table scrolls today
  readonly bodyHeight?: number; // default LONG_LIST_HEIGHT
}): { virtual: boolean; scroll: { x?: number; y?: number } };
// y = rowCount > scrollFromRowCount ? bodyHeight : undefined; virtual = isLongList(rowCount)

export type LongListHandle = {
  /** Scrolls row `index` into view and focuses the element with `focusElementId` once it is rendered. */
  revealRow(index: number, focusElementId: string): void;
};

export function LongList(props: {
  readonly count: number;
  readonly getRowKey: (index: number) => string;
  readonly estimateRowHeight: number;
  readonly renderRow: (index: number) => ReactNode;
  readonly ref?: Ref<LongListHandle>;
}): ReactNode;
```

- [ ] **Step 1:** `pnpm add @tanstack/react-virtual`. Check its license and `@tanstack/virtual-core`'s in `node_modules/*/package.json`: both MIT; peer `react` accepts 19. Record the installed version for the spec row.
- [ ] **Step 2:** Implement `long-list-policy.ts` (constants, `isLongList`, `longTableProps`) as specified above.
- [ ] **Step 3:** Implement `LongList.tsx`. Not long: render `renderRow(i)` for every index in a plain `div`, nothing else. Long: a scroll container of height `LONG_LIST_HEIGHT`, `useVirtualizer({ count, getScrollElement, estimateSize: () => estimateRowHeight, getItemKey: getRowKey, overscan: 8, enabled: isLongList(count) })` called unconditionally, rows absolutely positioned and measured (`ref={virtualizer.measureElement}`, `data-index`). `revealRow`: via `useImperativeHandle`; long → `scrollToIndex(index, { align: 'center' })` then focus `document.getElementById(focusElementId)` after the row mounts (two `requestAnimationFrame`s); not long → `scrollIntoView({ block: 'center' })` and focus. Layout in `LongList.module.css`.
- [ ] **Step 4:** Docs. `spec.md` §12 row 71 «Віртуалізація довгих списків»: `@tanstack/react-virtual` — MIT, `@tanstack/virtual-core` — MIT; поріг 100 рядків; таблиці Ant Design — вбудований `virtual`; обґрунтування — форма операції не є таблицею, виняток із заборони «table primitives» лише для списків понад поріг. `architecture.md`: why virtualization, why two mechanisms, why the threshold, why the reveal. `renderer.md` §7: a list that grows with the data and has no pagination uses `long-list`; no per-screen thresholds or heights. `CLAUDE.md`: stack row «Long lists | `@tanstack/react-virtual`, Ant Design `Table virtual` | Only above the `long-list` threshold»; in «Do not add» append «(the long-list virtualizer is the one approved exception, spec decision 71)». Fix the design doc as noted in Global Constraints.
- [ ] **Step 5:** `pnpm typecheck && pnpm lint && pnpm test` — clean.
- [ ] **Step 6:** Commit `feat(renderer): add long-list virtualization module`.

### Task 2: Read-only Ant Design tables

**Files (modify, each replaces its own `scroll`/`virtual` with `longTableProps`):**

- `src/features/operations/ui/OperationMovementTable/OperationMovementTable.tsx` — drop `SCROLLING_FROM_LINE_COUNT`, `SCROLLING_BODY_HEIGHT`; `scrollFromRowCount: 12`
- `src/features/documents/ui/DocumentCardTabs/DocumentOperationsTab/DocumentOperationsTab.tsx` — outer table (drop its two constants; `scrollFromRowCount: 12`) and the nested lines table
- `src/features/inventory/ui/InventoryCardTabs/InventoryAllocationTable.tsx` — replace `virtual={visibleCount > 100}` and the inline scroll: `{ rowCount: visibleCount, scrollX: 1000, scrollFromRowCount: 12, bodyHeight: 560 }`
- `src/features/inventory/ui/InventoryCardTabs/InventoryServiceDrawer.tsx` (`scrollX: 380`), `InventoryDocumentsTab.tsx` (each group table and its nested table), `src/features/documents/ui/DocumentCardTabs/DocumentLinksTab/DocumentLinksTab.tsx` (`scrollX: 900`)
- `src/features/home/ui/DistributionTable/DistributionTable.tsx`, `src/features/references/ui/ReferenceSection/ReferenceSection.tsx`, `src/features/responsible-people/ui/ResponsiblePeopleSection/ResponsiblePeopleSection.tsx`, `src/features/responsible-people/ui/LocationAssignedPeople/LocationAssignedPeople.tsx`

**Interfaces — Consumes:** `longTableProps` from Task 1.

- [ ] **Step 1:** Apply `longTableProps` to every table above. Where a column has no `width`, give it one if the virtual table needs it (rc-table warns: `scroll.x in virtual table must be number`).
- [ ] **Step 2:** `pnpm typecheck && pnpm lint && pnpm test` — clean.
- [ ] **Step 3:** Manual, short data (working DB): each screen looks and scrolls exactly as before.
- [ ] **Step 4:** Manual, Task 0 data: 1000-line operation card scrolls smoothly; document → operations → expand the 1000-line operation → nested table works; distribution on the home screen keeps the merged place cells (`rowSpan`). If a table breaks under `virtual` (merged cells, expandable), leave that table unvirtualized and record the reason, scope and revisit condition in `docs/architecture.md`.
- [ ] **Step 5:** Commit `feat(renderer): virtualize long read-only tables`.

### Task 3: Generation list table

**Files:** Modify `src/features/document-templates/ui/GenerationForm/GenerationListTable.tsx`

- [ ] **Step 1:** `{...longTableProps({ rowCount: rows.length, scrollX: <the existing column-width sum> })}` in place of the current `scroll`.
- [ ] **Step 2:** `pnpm typecheck && pnpm lint && pnpm test` — clean.
- [ ] **Step 3:** Manual, Task 0 data: fill a template list from the 1000-line operation; scroll; edit a cell in row 900, scroll away and back — value kept; move a row up/down and delete a row near the end; generate the document — all 1000 rows in the output.
- [ ] **Step 4:** Commit `feat(document-templates): virtualize long generation lists`.

### Task 4: Operation form lines

**Files:**

- Create: `src/features/operations/model/line-error-target.ts`
- Modify: `src/features/operations/ui/OperationLinesFields/OperationLinesFields.tsx`, `src/features/operations/ui/OperationForm/OperationForm.tsx`

**Interfaces — Produces:**

```ts
// line-error-target.ts
/** DOM id of a line control; the one source of the `operation-line-…` ids. */
export function operationLineElementId(index: number, part: 'inventory' | 'quantity'): string;
/** First line to reveal after a rejected submit; null when there is none or another field also failed. */
export function firstLineErrorTarget(
  errors: FieldErrors<OperationFormInput>,
): { readonly index: number; readonly elementId: string } | null;
// lowest index with an error; 'inventory' when inventoryItemId or servedSince failed, else 'quantity';
// null if Object.keys(errors) contains anything other than 'lines', or errors.lines has no indexed entry

// OperationLinesFields
export type OperationLinesHandle = {
  revealFirstError(errors: FieldErrors<OperationFormInput>): void;
};
export function OperationLinesFields(props: {
  readonly primitive: MovementPrimitive | null;
  readonly ref?: Ref<OperationLinesHandle>;
}): ReactNode;
```

**Consumes:** `LongList`, `LongListHandle` from Task 1.

- [ ] **Step 1:** Implement `line-error-target.ts`; replace the inline `operation-line-${index}-inventory|quantity` ids in `OperationLinesFields.tsx` with `operationLineElementId`.
- [ ] **Step 2:** Move `useBalancePreview(primitive)` from `OperationLinesCard` (`OperationForm.tsx`) into `OperationLinesFields`, drop its `preview` prop and the `OperationLinesCard` component; `OperationForm` renders the `Card` directly around `<OperationLinesFields primitive ref />`. Keep the comment's intent: the preview subscription stays below the form's own render.
- [ ] **Step 3:** In `OperationLinesFields`, render the rows through `LongList` (`count: fields.length`, `getRowKey: i => fields[i].id`, `estimateRowHeight: 74`). The header row and the footer buttons stay outside `LongList`. Expose `revealFirstError` through `useImperativeHandle`: `firstLineErrorTarget(errors)` → `longListRef.current?.revealRow(target.index, target.elementId)`.
- [ ] **Step 4:** In `OperationForm`, both buttons become `handleSubmit(onValid, (errors) => linesRef.current?.revealFirstError(errors))`.
- [ ] **Step 5:** `pnpm typecheck && pnpm lint && pnpm test` — clean.
- [ ] **Step 6:** Manual, short data: a 5-line operation looks and behaves as before; an empty quantity still focuses that field.
- [ ] **Step 7:** Manual, Task 0 data, Review Focus 1, 2, 3, 5: «Додати все майно джерела» (1000) → virtualized, «Додано позицій: 1000»; press again → «Усе таке майно вже є в операції»; clear the quantity of line 780, scroll to the top, «Провести» → list jumps to line 780 and its quantity is focused; same plus an empty date → the date is focused, the list does not jump; type in line 900, scroll away and back → value kept; delete lines down to 100 and add back to 101 → values intact; the «було → стане» cells and «Недостатньо доступного майна» still show per line.
- [ ] **Step 8:** Commit `feat(operations): virtualize long operation lines and reveal line errors`.

### Task 5: Data quality lists

**Files:** Modify `src/features/data-quality/ui/DataQualityGroups/DataQualityGroups.tsx` (and its CSS module)

**Consumes:** `LongList` from Task 1.

- [ ] **Step 1:** `group.items` → `LongList` (`count: items.length`, key — the current `JSON.stringify(target)`, `estimateRowHeight: 28`). `SIMILAR_CARD_NAMES` → `LongList` over clusters (`key: cluster[0].inventoryItemId`, `estimateRowHeight: 80`), each row the current `<section>`. Keep list semantics: the rows sit in an element with `role="list"`, each row `role="listitem"`.
- [ ] **Step 2:** `pnpm typecheck && pnpm lint && pnpm test` — clean.
- [ ] **Step 3:** Manual: short report unchanged; 1000 cards without category → the panel scrolls inside, every link opens its card.
- [ ] **Step 4:** Commit `feat(data-quality): virtualize long report groups`.

### Task 6: Measurement and status

**Files:** Modify `docs/status.md`; delete this plan.

- [ ] **Step 1:** Repeat the Task 0 measurements; report before/after per interaction to the user.
- [ ] **Step 2:** If a measured interaction is still slow, report it with the profile; do not add `memo` in this plan.
- [ ] **Step 3:** Update `docs/status.md`; delete `docs/superpowers/plans/2026-10-21-long-list-virtualization.md`.
- [ ] **Step 4:** `pnpm typecheck && pnpm lint && pnpm test` — clean. Run the 16-point review from `CLAUDE.md`.
- [ ] **Step 5:** Commit `docs: record long-list virtualization status`.
