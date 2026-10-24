# Help Onboarding Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the existing Ukrainian help section into an accurate, screenshot-led self-onboarding guide for the current application, with numbered callouts tied to instruction steps and reproducible demonstration data.

**Architecture:** Keep help as static, feature-owned renderer content: chapter data describes tasks, links, screenshots, and percentage-positioned callouts; one `AnnotatedHelpScreenshot` component owns responsive rendering and enlarged viewing. Extend the existing developer seed through real use cases, launch Electron against isolated temporary profiles, and replace screenshots chapter-by-chapter while auditing every instruction against the current UI and specification.

**Tech Stack:** TypeScript 5.9, React 19, Ant Design 6.6.7, TanStack Router, Electron 43, SQLite through existing application use cases, Vitest 5, PNG assets.

**Spec:** `docs/superpowers/specs/2026-10-24-help-onboarding-refresh-design.md`

## Global Constraints

- All user-facing copy is Ukrainian and names controls exactly as the current interface does.
- Help remains read-only static content: it does not query SQLite, call IPC, or mutate accounting state.
- Screenshots contain only invented demonstration data and are captured from isolated `--user-data-dir` profiles, never the user's working profile.
- Callout positions are normalized percentages; their displayed number comes only from the referenced one-based instruction step.
- Use Ant Design theme tokens and local CSS Modules; add no dependency, CSS preprocessor, CSS-in-JS runtime, `.ant-*` selector, hard-coded theme color, or global feature style.
- Do not change accounting behavior or another feature's UI to make a screenshot easier to explain.
- Do not add renderer, DOM, snapshot, or E2E tests. Renderer verification is TypeScript, ESLint, accessibility review, and manual Electron inspection.
- Capture the normal desktop state at 1280×800 unless a long form needs a taller frame; verify the finished help at the application's 1024 px minimum width.
- A system dialog, Word, Excel, printer, or phone interaction is described honestly in text; it is never replaced by a mock screenshot.
- Do not execute a destructive data action merely to capture it. Show the last safe in-application state and the real confirmation UI.

## Review Focus

- A callout with a missing step, duplicate screenshot id, or coordinate outside 0–100 must fail the help registry validation in Task 1 rather than silently render misleading guidance.
- Inline and enlarged screenshots at 1024 px must keep every marker aligned with its control and every step readable; Task 1 and the final Task 7 include this manual test.
- Seeded analytics and filter facets must show several real values, missing values, storage/service states, a draft, and document attention without breaking balance consistency; Task 2 pins this with an integration test.
- Captures must come from the isolated demo or empty profile and contain no user path, cursor, terminal, or production data; each capture task records and manually checks its active profile before committing.
- Every direct «Відкрити…» link and every quoted button/field name must match the current route and screen; Tasks 3–6 check their own chapters and Task 7 repeats the complete link/copy audit.

---

### Task 1: Add the typed annotated-screenshot renderer

**Files:**
- Modify: `src/features/help/model/help-topic.ts`
- Modify: `src/features/help/model/help-chapters.ts`
- Modify: `src/features/help/model/chapters/accounting-setup.ts`
- Modify: `src/features/help/model/chapters/daily-work.ts`
- Modify: `src/features/help/model/chapters/data-and-backups.ts`
- Modify: `src/features/help/model/chapters/getting-started.ts`
- Create: `src/features/help/ui/AnnotatedHelpScreenshot/AnnotatedHelpScreenshot.tsx`
- Create: `src/features/help/ui/AnnotatedHelpScreenshot/AnnotatedHelpScreenshot.module.css`
- Create: `src/features/help/ui/AnnotatedHelpScreenshot/index.ts`
- Modify: `src/features/help/ui/HelpTopicView/HelpTopicView.tsx`
- Modify: `src/features/help/ui/HelpTopicView/HelpTopicView.module.css`

**Owner and responsibility:** `features/help/model` owns authored help content and its local structural validation. `features/help/ui/AnnotatedHelpScreenshot` owns one responsive screenshot, its visual callouts, and ephemeral enlarged-view state. It imports React and Ant Design only; its minimal public API is its props type and component, re-exported only from its local `index.ts`.

**Interfaces:**
- Produces in `help-topic.ts`:

```ts
export type HelpScreenshotCallout = {
  readonly step: number;
  readonly x: number;
  readonly y: number;
};

export type HelpScreenshot = {
  readonly id: string;
  readonly src: string;
  readonly alt: string;
  readonly callouts?: readonly HelpScreenshotCallout[];
};

export function validateHelpChapters(
  chapters: readonly HelpChapter[],
): readonly HelpChapter[];
```

- `validateHelpChapters` rejects duplicate screenshot ids within one topic, non-integer or out-of-range step numbers, and non-finite or out-of-range `x`/`y`; it otherwise returns the original readonly array.
- Produces in `AnnotatedHelpScreenshot.tsx`:

```ts
type AnnotatedHelpScreenshotProps = {
  readonly screenshot: HelpScreenshot;
};

export function AnnotatedHelpScreenshot(
  props: AnnotatedHelpScreenshotProps,
): React.JSX.Element;
```

- `HelpTopicView` consumes `HelpScreenshot`; later tasks only author data and replace PNG imports.
- Add English interface comments to the new exported validator and screenshot component when declaring them; document meaning, failures, and the modal side effect rather than narrating implementation.

- [ ] **Step 1: Make stable screenshot ids required and verify the existing registry fails type checking**

Add `id` and `HelpScreenshotCallout` to the model but do not update chapter data yet.

Run: `pnpm typecheck`

Expected: FAIL at every existing screenshot literal because property `id` is missing.

- [ ] **Step 2: Add ids to every existing screenshot literal and add registry validation**

Use screen-state ids such as `inventory-list`, not topic ids. Wrap the chapter array once:

```ts
export const helpChapters = validateHelpChapters([
  gettingStartedChapter,
  dailyWorkChapter,
  accountingSetupChapter,
  dataChapter,
  templatesChapter,
  excelChapter,
  toolsChapter,
]);
```

Validation errors name the chapter, topic, screenshot id, and invalid field so an author can fix the registry without debugging the renderer.

- [ ] **Step 3: Implement `AnnotatedHelpScreenshot` with one internal annotated-image surface**

Render a semantic `<figure>` containing the PNG and absolutely positioned, `aria-hidden` numbered markers. The inline image is a keyboard-operable control named `Збільшити: ${screenshot.alt}` that opens an Ant Design `Modal`; the modal renders the same internal annotated-image surface at a larger width, so markers do not disappear or detach. The modal has no business state and closes through its standard close control or Escape.

Use percentage `left`/`top` only for unavoidable geometry. Marker color, border, radius, text color, and shadow come from Ant Design CSS variables. The caption contains `screenshot.alt` and, when callouts exist, `Цифри на зображенні відповідають номерам кроків.`

- [ ] **Step 4: Replace the raw Ant Design `Image` block in `HelpTopicView`**

Map `topic.screenshots` to `<AnnotatedHelpScreenshot key={screenshot.id} screenshot={screenshot} />`. Keep steps, result, and pitfalls unchanged. Remove figure/caption rules that moved into the new component and keep only topic-layout styles in `HelpTopicView.module.css`.

- [ ] **Step 5: Add one temporary real callout set and run static verification**

On the existing `getting-started` `app-layout` topic, point markers at the sidebar and history arrows using the current `inventory-list.png`; use the actual one-based step numbers from that topic.

Run: `pnpm typecheck && pnpm lint`

Expected: both PASS.

- [ ] **Step 6: Manually verify the renderer contract before replacing assets**

Run: `pnpm start`

Open `/help?topic=app-layout` and verify with mouse and keyboard:

- the image opens and closes in an enlarged modal;
- markers appear in both sizes and stay aligned after resizing to 1024 px;
- the trigger and close control have Ukrainian accessible names;
- decorative markers do not add repeated spoken content;
- invalid registry data would name its chapter/topic/screenshot in the thrown error (inspect the validator code path; do not commit invalid data).

- [ ] **Step 7: Commit the reusable help renderer**

```bash
git add src/features/help/model src/features/help/ui
git commit -m "feat(help): add annotated screenshots"
```

---

### Task 2: Make the demonstration database representative and reproducible

**Files:**
- Modify: `tests/support/seed-demo-database.ts`
- Modify: `tests/integration/seed-demo-database.test.ts`

**Interfaces:**
- Keeps the existing public function unchanged:

```ts
export async function seedDemoDatabase(input: {
  databasePath: string;
  today: string;
}): Promise<void>;
```

- Consumes only existing commands and SQLite adapters. Every seeded record is created through the same application use case that production invokes; SQL is used only by the integration test to inspect the result.
- Produces a valid SQLite database plus `.pabak` container suitable for the isolated profile in Tasks 3–6.

- [ ] **Step 1: Extend the seed integration test with the screenshot dataset contract**

In `builds a consistent database with shares in storage and in service`, add exact assertions for:

- six inventory cards;
- at least two locations and two responsible people;
- two accounting books, three inventory categories, and two inventory sources;
- three document statuses, two document types with non-empty status routes, and one document register;
- two documents: one unsigned/non-final and one signed/final;
- at least one stored draft operation and at least five posted operations;
- positive balances spanning both storage/service states and both responsible people;
- a successful `checkFixtureBalances` result.

Prefer named SQL counts and selected names/states over snapshotting whole tables.

- [ ] **Step 2: Run the focused test and confirm it fails on the sparse seed**

Run: `pnpm test -- tests/integration/seed-demo-database.test.ts`

Expected: FAIL on the new exact counts and missing document/configuration rows.

- [ ] **Step 3: Seed complete configuration through existing commands**

In `fill`, create invented, legible Ukrainian records:

- locations `Основний склад`, `Медичний пункт`, `Навчальний клас`;
- people `Олена Коваль`, `Андрій Бондар` with assignments;
- books `Книга №1`, `Книга №2`;
- categories `Засоби захисту`, `Медицина`, `Обладнання`;
- sources `Закупівля`, `Благодійна допомога`;
- statuses `Оформлено`, `Підписано`, `Закрито`;
- register `Журнал актів`;
- movement document type `Акт приймання-передачі` and non-movement type `Наказ`, both with valid status routes; mark `Закрито` final.

Use `ReferenceCommands`, `DocumentTypeCommands.replaceStatusRoute`, and `setStatusFinality`. Keep every id from the returned DTO; do not query by an assumed generated id.

- [ ] **Step 4: Seed cards, documents, and journal states that exercise the UI**

Create six cards with varied prices, books, categories, sources, and one intentionally missing optional category/source. Spread posted balances across all locations, both people, unassigned storage, and at least two service dates. Add one draft transfer with no balance effect.

Wire `DocumentCommands` exactly as `createDocumentsModule` does and create:

- unsigned `Наказ №7` in non-final `Оформлено` for the unsigned and unfinished attention groups;
- signed `Акт №12` of the movement-causing type in final `Закрито`, without a posted operation, for the signed-without-posting attention group.

Keep the seed deterministic in names and calendar dates but continue using generated ids. Do not insert directly into business tables.

- [ ] **Step 5: Run the focused seed verification**

Run: `pnpm test -- tests/integration/seed-demo-database.test.ts`

Expected: both seed tests PASS, including backup restore and balance consistency.

Run: `pnpm typecheck && pnpm lint`

Expected: both PASS.

- [ ] **Step 6: Create disposable profiles and smoke-test startup**

Create two directories with `mktemp -d`: one demo profile and one empty profile. Seed the exact database path `<demo-profile>/property-accounting.sqlite` with:

```bash
SEED_DATABASE_PATH=<absolute-demo-profile>/property-accounting.sqlite pnpm seed
```

Launch each profile separately with:

```bash
pnpm start -- --user-data-dir=<absolute-profile>
```

Expected: the demo profile opens a populated home with no setup checklist; the empty profile opens the four-step setup checklist. Record the two absolute profile paths for Tasks 3–6, then stop Electron. Never point `--user-data-dir` at the normal application profile.

- [ ] **Step 7: Commit the reproducible demonstration data**

```bash
git add tests/support/seed-demo-database.ts tests/integration/seed-demo-database.test.ts
git commit -m "test: enrich the demo accounting database"
```

---

### Task 3: Refresh first-run, shell, home, and filtering guidance

**Files:**
- Modify: `src/features/help/model/chapters/getting-started.ts`
- Modify: `src/features/help/model/chapters/daily-work.ts`
- Add/replace: `src/features/help/screenshots/app-shell.png`
- Add/replace: `src/features/help/screenshots/home-setup.png`
- Add/replace: `src/features/help/screenshots/home-dashboard.png`
- Add/replace: `src/features/help/screenshots/home-distribution.png`
- Add/replace: `src/features/help/screenshots/home-relationships.png`
- Add/replace: `src/features/help/screenshots/inventory-list.png`
- Add/replace: `src/features/help/screenshots/inventory-filters.png`
- Add/replace: `src/features/help/screenshots/inventory-filter-chips.png`
- Remove when no longer imported: `src/features/help/screenshots/home.png`

**Interfaces:**
- Consumes `HelpScreenshot` and `AnnotatedHelpScreenshot` from Task 1 and the two isolated profiles from Task 2.
- Produces accurate screenshots/callouts for `app-layout`, `first-setup`, `search-and-filters`, `home`, and `find-inventory`; later tasks do not reinterpret these topics.

- [ ] **Step 1: Audit the five topics against current routes and screen code**

Read the relevant route, page, and UI/model files for `ApplicationShell`, `WindowChrome`, `HomePage`, `BalanceAnalyticsPanel`, `RelationshipTable`, `InventoryPage`, `InventoryFilterDrawer`, and `InventoryFilterChips`. Rewrite only claims that no longer match exact visible labels or behavior. Explicitly cover:

- sidebar collapse and history arrows;
- empty-database checklist order;
- home `Зведення`, `Потребує завершення`, `Аналітика залишків`, and `Останні внесені операції`;
- independent `Розподіл` and `Зв’язки` modes, expanded relationship rows, and one-/two-filter drill-downs;
- search debounce, draft filters, `Застосувати`, visible facet counts, `Немає в поточній вибірці`, applied chips, and `Скинути все`.

- [ ] **Step 2: Capture the empty-profile onboarding states**

Launch only the empty profile from Task 2. With screen-view permission active, capture at 1280×800:

- `app-shell.png` on a route that shows both sidebar groups, history arrows, and position label;
- `home-setup.png` with all four setup steps incomplete.

Before saving, verify the visible database has no demo cards and the window contains no user filesystem path or cursor.

- [ ] **Step 3: Capture the populated home states**

Launch only the demo profile. Capture:

- `home-dashboard.png` with KPI, attention, and recent operations visible;
- `home-distribution.png` with a meaningful non-default dimension and exact table visible;
- `home-relationships.png` with two different dimensions and one parent expanded.

Use the route-backed controls exactly as a user would; do not alter DOM or data solely for the frame.

- [ ] **Step 4: Capture the current inventory list and filter lifecycle**

Capture:

- `inventory-list.png` with search, column picker, filters button, several rows, footer, and page-size control;
- `inventory-filters.png` with the drawer open, representative count-bearing options, and the `Немає в поточній вибірці` group visible;
- `inventory-filter-chips.png` after applying at least two filters, with chips and the narrowed total visible.

- [ ] **Step 5: Author callouts tied to real step numbers**

For each topic, add only the markers needed to locate the controls its steps name. Reusing a PNG in another topic creates a separate `HelpScreenshot` literal with that topic's own callout-step mapping. Keep callouts off explanatory/result-only steps.

- [ ] **Step 6: Verify this onboarding slice in the help screen**

Run: `pnpm typecheck && pnpm lint`

Expected: both PASS.

In Electron, open the five topics, follow every `Відкрити…` link, compare quoted copy to the destination, enlarge each screenshot, and resize the help screen to 1024 px. Expected: no clipped article/menu, marker drift, stale label, or wrong route.

- [ ] **Step 7: Commit the shell/home/filter slice**

```bash
git add src/features/help/model/chapters/getting-started.ts src/features/help/model/chapters/daily-work.ts src/features/help/screenshots
git commit -m "docs(help): refresh onboarding and dashboard guidance"
```

---

### Task 4: Refresh daily inventory, operation, and document workflows

**Files:**
- Modify: `src/features/help/model/chapters/daily-work.ts`
- Add/replace: `src/features/help/screenshots/inventory-new.png`
- Add/replace: `src/features/help/screenshots/inventory-card.png`
- Add/replace: `src/features/help/screenshots/inventory-edit.png`
- Add/replace: `src/features/help/screenshots/operations-list.png`
- Add/replace: `src/features/help/screenshots/operations-filters.png`
- Add/replace: `src/features/help/screenshots/operation-new.png`
- Add/replace: `src/features/help/screenshots/operation-share-select.png`
- Add/replace: `src/features/help/screenshots/operation-draft.png`
- Add/replace: `src/features/help/screenshots/operation-card.png`
- Add/replace: `src/features/help/screenshots/documents-list.png`
- Add/replace: `src/features/help/screenshots/documents-filters.png`
- Add/replace: `src/features/help/screenshots/documents-new.png`
- Add/replace: `src/features/help/screenshots/document-card.png`

**Interfaces:**
- Consumes the annotated screenshot model and demo profile.
- Produces the complete, audited `daily-work` chapter; no topic in this chapter is left for later tasks.

- [ ] **Step 1: Audit every remaining `daily-work` topic against its owner files**

Read the current inventory forms/card/actions, operation list/filter/form/share selection/bulk actions/draft and posted cards, document list/filter/create/card/status/link/attach components. For all remaining topic ids, verify exact labels, prerequisites, route links, draft-versus-posted effects, service-share behavior, and irreversible-action warnings.

- [ ] **Step 2: Capture inventory creation and card states**

From the demo profile, capture the current create form, a populated card with distribution/history/documents, and edit mode. Use a taller frame where the one-card long form is materially easier to understand; preserve native section layout and the single action bar.

- [ ] **Step 3: Capture operation list, filter, create, share, draft, and posted states**

Use the seeded draft and posted operations. For `operation-share-select.png`, open a choice that shows more than one share/date. For the bulk topic, capture the form after `Додати все майно джерела` but do not post the temporary operation; close without saving after capture.

- [ ] **Step 4: Capture document list, filter, create, and card states**

Use the two seeded documents so list states, completion/signature differences, status route, links, and attached/generated file sections are real. Do not fabricate a completed external file if one has not been generated through the application.

- [ ] **Step 5: Add markers and verify each scenario end-to-end**

Bind markers only to visible controls named by each topic. Follow the topic using the app rather than reading code alone; if the visible behavior differs from the normative spec, stop and resolve the conflict instead of documenting whichever happens to be on screen.

Run: `pnpm typecheck && pnpm lint`

Expected: both PASS.

- [ ] **Step 6: Manually review daily work at 1024 px**

Open all 16 `daily-work` topics, every screenshot modal, and every internal link. Verify keyboard activation for screenshot enlargement and links, no duplicate explanation between steps and captions, and no screenshot that depends on an unsaved state not named in its caption.

- [ ] **Step 7: Commit the daily-work slice**

```bash
git add src/features/help/model/chapters/daily-work.ts src/features/help/screenshots
git commit -m "docs(help): refresh daily accounting workflows"
```

---

### Task 5: Refresh accounting settings and data-safety guidance

**Files:**
- Modify: `src/features/help/model/chapters/accounting-setup.ts`
- Modify: `src/features/help/model/chapters/data-and-backups.ts`
- Add/replace: `src/features/help/screenshots/settings-operation-types.png`
- Add/replace: `src/features/help/screenshots/settings-document-types.png`
- Add/replace: `src/features/help/screenshots/document-type-card.png`
- Add/replace: `src/features/help/screenshots/settings-locations.png`
- Add/replace: `src/features/help/screenshots/responsible-person.png`
- Add/replace: `src/features/help/screenshots/settings-catalogs.png`
- Add/replace: `src/features/help/screenshots/data.png`
- Add/replace: `src/features/help/screenshots/data-integrity.png`
- Add/replace: `src/features/help/screenshots/data-restore-confirmation.png`
- Add/replace: `src/features/help/screenshots/data-new-database.png`

**Interfaces:**
- Consumes the demo profile for populated settings/data and the empty profile for first-run cross-checks.
- Produces fully audited `accounting-setup` and `data-and-backups` chapters.

- [ ] **Step 1: Audit settings copy and capture every distinct configuration surface**

Verify the eight current settings tabs, local route-backed search, type create/edit/deactivate behavior, allowed basis documents, document-type route/finality, location/person details, catalog create/rename/deactivate, and the absence of reactivation. Capture representative screens listed above; use search only where it clarifies the current behavior.

- [ ] **Step 2: Rewrite settings topics around prerequisites and consequences**

Keep each topic task-oriented. Explicitly state the dependency order statuses → document types → operation types → locations, the immutability of a used operation mechanism, final status meaning, assignment of people to locations, and irreversible deactivation where relevant. Link to the exact `tab` search parameter already owned by the settings route.

- [ ] **Step 3: Audit and capture the data screen without changing the working profile**

Capture the populated `data.png`, a successful integrity report, the real restore confirmation, and the real new-database choice modal. Cancel each destructive flow before file replacement or relaunch. Do not capture native paths; if a path is unavoidably visible, use only the isolated `/tmp` profile and ensure the caption explains it is an example.

- [ ] **Step 4: Rewrite data topics with explicit safety boundaries**

State which action opens a native file dialog, when an emergency copy is mandatory or optional, what happens after replacement, why relaunch is required, and which changes would be lost. Do not promise recovery when the user explicitly chooses no copy.

- [ ] **Step 5: Add callouts and run verification**

Run: `pnpm typecheck && pnpm lint`

Expected: both PASS.

Manually open every settings/data topic and link; confirm that no capture required executing restore, replacing the database, or revealing a real user path.

- [ ] **Step 6: Commit settings and data guidance**

```bash
git add src/features/help/model/chapters/accounting-setup.ts src/features/help/model/chapters/data-and-backups.ts src/features/help/screenshots
git commit -m "docs(help): refresh settings and data safety guidance"
```

---

### Task 6: Refresh templates, Excel, and tools guidance

**Files:**
- Modify: `src/features/help/model/chapters/templates.ts`
- Modify: `src/features/help/model/chapters/excel.ts`
- Modify: `src/features/help/model/chapters/tools.ts`
- Add/replace: `src/features/help/screenshots/tools.png`
- Add/replace: `src/features/help/screenshots/tools-templates.png`
- Add/replace: `src/features/help/screenshots/template-markup.png`
- Add/replace: `src/features/help/screenshots/template-setup.png`
- Add/replace: `src/features/help/screenshots/template-generate.png`
- Add/replace: `src/features/help/screenshots/generated-documents.png`
- Add/replace: `src/features/help/screenshots/excel-source.png`
- Add/replace: `src/features/help/screenshots/excel-reconcile.png`
- Add/replace: `src/features/help/screenshots/excel-settings.png`
- Add/replace: `src/features/help/screenshots/excel-problems.png`
- Add/replace: `src/features/help/screenshots/excel-result.png`
- Add/replace: `src/features/help/screenshots/inventory-as-of.png`
- Add/replace: `src/features/help/screenshots/turnover.png`
- Add/replace: `src/features/help/screenshots/data-quality.png`
- Add/replace: `src/features/help/screenshots/labels.png`
- Add/replace: `src/features/help/screenshots/labels-picker.png`

**Interfaces:**
- Consumes the demo profile and temporary, invented DOCX/XLSX inputs. These external files stay outside the repository; only screenshots created from the real application flow are committed.
- Produces fully audited `templates`, `excel`, and `tools` chapters.

- [ ] **Step 1: Prepare safe temporary source files for real UI flows**

Create a minimal DOCX using the existing test-support DOCX builder and a small XLSX using `write-excel-file`, following `tests/integration/xlsx-workbook-reader.test.ts`. Store both under a temporary directory and use only invented values matching the demo seed. Do not add the source files to Git.

- [ ] **Step 2: Audit and capture document-template workflows**

Follow the real import → markup → setup → generate → generated-files flow. Capture a template with actual labels, field kinds, operation autofill state, and a generated file row. When a step continues in Word, capture the last application state and explain the Word action in text rather than simulating Word.

- [ ] **Step 3: Audit and capture Excel source, reconciliation, settings, problems, and result**

Use the temporary workbook. Ensure at least one exact match, one quantity difference, one unknown reference, and one row requiring a decision, so screenshots explain the genuine grouped problem UI. Commit only after confirming preview totals and the result described in help match the app. Use an expendable copy of the demo profile for the final import so Tasks 3–5 screenshots stay reproducible.

- [ ] **Step 4: Audit and capture the four reporting/maintenance tools**

Capture the tools catalog plus `Залишки на дату`, `Оборотна відомість`, `Перевірка даних`, `Етикетки`, and the card picker. Pick dates that produce non-empty, understandable results from the demo journal. Generating an expendable PDF is allowed; printing and scanning remain textual instructions.

- [ ] **Step 5: Rewrite all 16 topics and add callouts**

Preserve the distinction between tutorial steps, how-to outcomes, and reference explanations. Verify every limit and count against `docs/spec.md` and current code: workbook size/rows, import transaction behavior, label layouts/count limits, QR byte limit, as-of inclusivity, turnover interpretation, and current-price caveats.

- [ ] **Step 6: Run static and manual verification**

Run: `pnpm typecheck && pnpm lint`

Expected: both PASS.

Open each topic, each screenshot modal, and each internal link. Confirm external-system steps are clearly named, no temporary path is visible, and the imported expendable profile can be discarded without touching the canonical demo seed.

- [ ] **Step 7: Commit templates, Excel, and tools guidance**

```bash
git add src/features/help/model/chapters/templates.ts src/features/help/model/chapters/excel.ts src/features/help/model/chapters/tools.ts src/features/help/screenshots
git commit -m "docs(help): refresh templates imports and tools guidance"
```

---

### Task 7: Reconcile documentation and verify the complete self-onboarding journey

**Files:**
- Modify: `docs/spec.md`
- Modify: `docs/architecture.md`
- Modify: `docs/status.md`
- Modify as corrections require: `src/features/help/model/chapters/*.ts`
- Modify as corrections require: `src/features/help/screenshots/*.png`
- Remove: every unreferenced obsolete PNG under `src/features/help/screenshots/`

**Interfaces:**
- Consumes all help content, annotated renderer behavior, and screenshot assets from Tasks 1–6.
- Produces the final source-of-truth description and verified repository state.

- [ ] **Step 1: Run a mechanical content and asset audit**

Use `rg` to list all topic ids, screenshot imports, screenshot ids, and `src/features/help/screenshots/*.png`. Verify:

- 45 existing topic ids remain reachable unless an explicitly documented merge improved task clarity;
- every imported PNG exists;
- every PNG is imported by at least one chapter;
- every screenshot literal has a unique id within its topic;
- every callout step is present in that topic;
- no old `home.png` or superseded screenshot survives unreferenced.

Remove obsolete files with `git rm` only after resolving their exact imports.

- [ ] **Step 2: Update the normative help specification**

In `docs/spec.md` §8.9, update the chapter list to the seven implemented chapters, state that one screen state may serve several task topics, and specify that numbered callouts correspond to instruction steps and remain visible in enlarged view. Keep the invariant that help reads no database and that changed screens update their screenshots.

- [ ] **Step 3: Record the architecture decision and implementation status**

In `docs/architecture.md`, add the narrow rationale: clean PNGs remain truthful captures, callouts are typed help data tied to step numbers, and the help feature renders them without coupling screenshots to another feature. In `docs/status.md`, replace the old «ручний прохід ще потрібний» note with the exact audited scope and completed manual checks; do not claim any external Word/print/phone action that was not performed.

- [ ] **Step 4: Walk the novice journey from a clean database**

Using the empty profile, follow help without outside knowledge:

1. identify shell/history navigation;
2. complete or inspect the four configuration steps in order;
3. open the create-card guidance;
4. understand search, filters, and chips;
5. understand draft versus posted operation and how to verify the result;
6. find backup guidance before a risky bulk action.

Log every stale label, missing prerequisite, dead-end link, or screenshot marker mismatch and correct it before continuing.

- [ ] **Step 5: Complete accessibility and layout review**

At 1024 px and 1280×800, use keyboard only to select help topics, activate `Відкрити…`, enlarge/close screenshots, and return through history. Inspect long Ukrainian labels, all marker positions, focus visibility, alt text, caption clarity, sidebar scrolling, and modal focus trapping. Expected: no horizontal page scroll, clipped control, inaccessible image trigger, or callout covering the control it identifies.

- [ ] **Step 6: Run the full automated gate**

Run:

```bash
pnpm typecheck && pnpm lint && pnpm test
```

Expected: all commands PASS.

Run: `git diff --check`

Expected: no output.

- [ ] **Step 7: Perform the mandatory architectural self-review**

Check all 16 `CLAUDE.md` questions for the changed help and test-support area. In particular verify no IPC/database access entered the renderer, no cross-feature deep import was added, no hard-coded color or `.ant-*` selector exists, no unrelated product behavior changed, no dead asset remains, and every new exported module has its English interface comment.

- [ ] **Step 8: Commit final documentation and corrections**

```bash
git add docs/spec.md docs/architecture.md docs/status.md src/features/help tests
git diff --cached --check
git commit -m "docs(help): complete self-guided onboarding"
```

- [ ] **Step 9: Record final evidence**

Run:

```bash
git status --short
git log -1 --oneline
```

Expected: clean worktree and a final help-onboarding commit. Report the number of audited topics and committed screenshots, the full automated gate result, both viewport checks, and any external action intentionally left for the user.
