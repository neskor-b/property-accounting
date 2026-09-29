# Інструменти: документи з шаблонів (зріз 1) — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Сторінка «Інструменти» з першим інструментом: імпорт `.docx`, розміченого мітками docxtemplater у Word, форма з цих міток, генерація нових `.docx`, збереження сформованих файлів у базі, відкриття в програмі ОС і прив'язка до картки документа.

**Architecture:** Рушій (`infrastructure/docx`) читає мітки файла через `InspectModule` docxtemplater і рендерить; чистий домен будує з дерева міток форму й перевіряє значення; три use cases з власною транзакцією. Опис форми не зберігається — він похідний від міток файла.

**Tech Stack:** Electron, TypeScript, better-sqlite3, Zod, React 19, Ant Design 6, TanStack Router/Query, React Hook Form, `docxtemplater`, `pizzip`.

**Spec:** `docs/superpowers/specs/2026-09-28-document-templates-design.md` (перегляд 29.09.2026; далі «Д§N»).

## Global Constraints

- Робота в гілці `feat/document-templates` (worktree `.worktrees/document-templates`).
- Перед кодом у зоні — `docs/rules/backend.md` або `docs/rules/renderer.md` / скіл `renderer-ui`.
- Гейт після кожної задачі: `pnpm typecheck && pnpm lint && pnpm test`.
- Рівень строгості 2; кожен канал — `z.strictObject`, перевірка відправника, контракт, preload; префікс `accounting:`.
- Мітки — стандартний синтаксис docxtemplater, роздільники `{ }`, типовий парсер, `paragraphLoop: true`, `linebreaks: true`, `nullGetter: () => ''`.
- Максимальний розмір файла шаблону — 10 МБ.
- Жодного мертвого коду: те, що стосувалось розмітки в застосунку, прибирається повністю (Задача 11), а не лишається «на потім».
- Реальні документи користувача не комітяться; фікстури будуються програмно (`tests/support/docx-fixture.ts`).

## Review Focus

1. **Мітка, яку Word розрізав на кілька шматків** (`{П` + `ІБ}` з різним форматуванням) — розпізнається як `ПІБ` і рендериться. Тест — Задача 12.
2. **Той самий список у таблиці й в абзацах** — одна таблиця у формі з об'єднаними колонками, обидва місця отримують ті самі рядки. Тести — Задачі 12 і 13.
3. **Значення з `{`, `}`, `<`, `&` і переносами рядків** — у документі буквально. Тест уже є (задача 6, `renders braces and xml specials literally`); перевірити, що він пережив Задачу 12.
4. **Назва мітки з пробілами й українськими літерами** (`{ПІБ командира}`) — працює як поле. Тест — Задача 12.
5. **Звичайний текст із фігурними дужками** (наприклад, `{див. додаток}` чи одиночна `}` в оригіналі) — docxtemplater сприйме це як мітку або помилку. Очікувано: імпорт або показує це як поле, яке видно в переліку, або відмовляє з поясненням, де саме зайва дужка; ніколи — тихо зламаний документ. Тест — Задача 12 (`reports a stray closing brace in ordinary text`).

---

## Виконано (задачі 1–10, гілка `feat/document-templates`)

Задачі 1–10 першої версії плану виконано (коміти `c4f209d`…`4725d9e`): специфікація й ліцензії, домен значень, рушій із поданням і компілятором, сховище, use cases, канали, каталог «Інструменти» й список шаблонів. Задача 11 (аркуш і поля) виконана (`e88363f`, `c7b0831`), але **скасована переглядом 29.09** — її код прибирає Задача 11 нижче. Задачі 12–15 першої версії замінено задачами 11–17 цієї версії.

---

## Частина B′ — перехід на розмітку у Word

Код завдань 11–17 реалізовано й перевірено повним гейтом; ручні перевірки Word/UI в завданнях 14–17 залишаються відкритими. Активний план видаляється лише після цього приймання.

### Task 11: Архівувати й прибрати розмітку в застосунку

**Files:**
- Delete (через `git rm`): `src/domain/document-templates/layout.ts`, `src/domain/document-templates/validate-layout.ts`, `src/infrastructure/docx/ooxml-marking-view.ts`, `src/infrastructure/docx/ooxml-template-compiler.ts`, `src/infrastructure/docx/ooxml-document.ts` (якщо після видалення не має споживачів), `src/features/document-templates/pages/TemplateMarkingPage/`, `src/features/document-templates/ui/{FieldDialog,LayoutPanel,MarkingSheet,RepeatParagraphsDialog,RepeatRowDialog,SelectionToolbar}/`, `src/features/document-templates/model/{layout-draft,repeat-options,selection-address}.ts`, відповідні тести в `tests/unit` і `tests/integration` (подання, компілятор, `validateLayout`, `parseLayout`).
- Modify: `src/features/document-templates/routes.tsx` — прибрати маршрут `/tools/document-templates/$templateId` (лишається `/$templateId/generate`).

- [x] **Step 1:** Із worktree: `git tag archive/in-app-marking feat/document-templates` — тег на поточну голову гілки (там є працююча розмітка в застосунку). Перевірка: `git tag --list 'archive/*'` показує тег.
- [x] **Step 2:** Видалити файли зі списку. Поки не виконано Задачі 12–13, `pnpm typecheck` падатиме в споживачах — це очікувано; **не комітити окремо**, Задачі 11–13 ідуть одним комітом (крок 5 Задачі 13).

### Task 12: Домен і рушій — форма з міток

**Files:**
- Create: `src/domain/document-templates/template-form.ts`
- Modify: `src/domain/document-templates/generation-values.ts`, `src/domain/document-templates/index.ts`
- Modify: `src/application/ports/docx-template-engine.ts`
- Create: `src/infrastructure/docx/docxtemplater-tags.ts`
- Rename/Modify: `src/infrastructure/docx/ooxml-docx-template-engine.ts` → `docxtemplater-template-engine.ts` (клас `DocxtemplaterTemplateEngine`); `docxtemplater-renderer.ts` без змін
- Modify: `package.json` — прибрати пряму залежність `@xmldom/xmldom`, якщо після видалень її ніхто не імпортує (`grep -r "@xmldom" src`)
- Test: `tests/unit/document-template-form.test.ts`, `tests/unit/document-template-values.test.ts` (оновити), `tests/integration/docx-template-engine.test.ts` (оновити), `tests/support/docx-fixture.ts` (оновити)

**Interfaces — Produces:**
```ts
// domain
export type TemplateTag = { kind: 'FIELD' | 'LIST' | 'UNSUPPORTED'; name: string; raw: string; children: readonly TemplateTag[] };
export type TemplateForm = { fields: readonly string[]; lists: readonly { name: string; columns: readonly string[] }[] };
export type MarkupProblem = 'SYNTAX' | 'UNSUPPORTED_TAG' | 'NESTED_LIST' | 'NAME_USED_AS_FIELD_AND_LIST' | 'NO_TAGS';
export type TemplateMarkupError = { code: 'TEMPLATE_MARKUP_INVALID'; message: string; issues: readonly { tag: string; problem: MarkupProblem; explanation: string }[] };
export function buildTemplateForm(tags: readonly TemplateTag[]): Result<TemplateForm, TemplateMarkupError>;
export function validateGenerationValues(form: TemplateForm, values: GenerationValues): Result<GenerationValues, GenerationValuesError>;
export function buildRenderData(form: TemplateForm, values: GenerationValues): Record<string, unknown>;
export function discardUnknownValues(form: TemplateForm, values: GenerationValues): { values: GenerationValues; discardedLabels: readonly string[] };

// port
export interface DocxTemplateEngine {
  readTags(bytes: Uint8Array): Result<readonly TemplateTag[], TemplateSourceError | TemplateMarkupError>;
  render(templateBytes: Uint8Array, data: Record<string, unknown>): Result<Uint8Array, TemplateRenderError>;
}
export type TemplateRenderError = { code: 'TEMPLATE_RENDER_FAILED'; message: string };
```

Правила `buildTemplateForm` (Д§3): верхній `FIELD` → поле; верхній `LIST` → список, його `FIELD`-діти → колонки; повторна поява поля чи колонки не дублює; той самий список у кількох місцях — одна позиція в `lists` (на місці першої появи), колонки — об'єднання в порядку першої появи; `LIST` усередині `LIST` → `NESTED_LIST`; `UNSUPPORTED` → `UNSUPPORTED_TAG`; одна назва і як поле, і як список → `NAME_USED_AS_FIELD_AND_LIST`; порожній результат → `NO_TAGS`. Усі проблеми збираються, не до першої.

`GenerationValues` лишається `{ fields: Record<string, string>; lists: Record<string, Record<string, string>[]> }`; ключі — назви міток. `validateGenerationValues` відкидає невідомі поля/списки/колонки й не-рядки; порожні рядки допустимі. `buildRenderData`: поле → рядок або `''`; список → масив об'єктів з усіма колонками (відсутні → `''`). Дата/число/автонумерація в домені більше не існують.

`docxtemplater-tags.ts`: `readTemplateTags(bytes)` — `new Docxtemplater(new PizZip(bytes), { paragraphLoop: true, linebreaks: true, modules: [inspect] })`, потім `inspect.getStructuredTags()` → `TemplateTag`: `type === 'placeholder'` без `module` → `FIELD`; `module === 'loop'` без `inverted` → `LIST`; решта (`inverted`, `rawxml`, інші модулі) → `UNSUPPORTED` з `raw` = сирий текст мітки. Виняток конструктора з `properties.errors` → `TEMPLATE_MARKUP_INVALID` / `SYNTAX`, по одному `issue` на помилку; `explanation` — за `properties.id`:

| `properties.id` | `explanation` |
|---|---|
| `unclosed_tag` | «Мітку не закрито: бракує `}`» |
| `unopened_tag` | «Зайва `}` без відкривальної `{`» |
| `unclosed_loop` | «Список відкрито, але не закрито: бракує `{/назва}`» |
| `unopened_loop` | «Список закрито, але не відкрито: бракує `{#назва}`» |
| `closing_tag_does_not_match_opening_tag` | «Назва в `{/…}` не збігається з `{#…}`» |
| `loop_position_invalid` | «Мітки початку й кінця списку розташовано в несумісних частинах документа або таблиці» |
| `unbalanced_loop_tags` | «Мітки початку й кінця списку не збалансовано» |
| `duplicate_open_tag` / `duplicate_close_tag` | «Подвоєна дужка `{{` або `}}`» |
| інше | Безпечне українське пояснення «Помилка розмітки: перевірте парні мітки та їхнє розташування в документі» |

`tag` — `properties.xtag` або порожній рядок; ідентифікатори та необроблені пояснення бібліотеки не показуються користувачеві. Не-zip / немає `word/document.xml` → `TEMPLATE_SOURCE_UNREADABLE` (як було).

- [x] **Step 1: Failing tests (домен):** `buildTemplateForm` — `builds a field`, `builds a list with columns in first-appearance order`, `merges a list used in a table and in paragraphs`, `keeps field order by first appearance`, `rejects a nested list`, `rejects inverted and raw tags`, `rejects a name used as field and list`, `rejects a document without tags`, `reports every problem`. `generation-values` — `rejects an unknown field`, `rejects an unknown column`, `accepts empty strings`, `fills missing columns with empty strings`, `discards values of removed tags and names them`.
- [x] **Step 2: Failing tests (рушій)**, фікстури у `docx-fixture.ts` з мітками прямо в XML: `reads a tag split across three runs as one field` (`{П`, `ІБ ко`, `мандира}` у трьох `w:r` з різним `w:rPr` → поле `ПІБ командира`); `reads a table row list`; `reads a paragraph list around a numbered paragraph`; `renders one list into a table row and a paragraph repeat` (3 рядки таблиці + 3 абзаци); `renders a numbered paragraph list as separate numbered paragraphs`; `reports an unclosed tag in Ukrainian` (`{ПІБ` → `issues[0].explanation` починається з «Мітку не закрито»); `reports an inverted section as unsupported` (`{^x}{/x}`); `reports a stray closing brace in ordinary text` (текст `див. 5}` → `SYNTAX`, `unopened_tag`); `renders braces and xml specials literally` (перенести наявний).
- [x] **Step 3:** Run `pnpm vitest run tests/unit/document-template-form.test.ts tests/unit/document-template-values.test.ts tests/integration/docx-template-engine.test.ts` → FAIL.
- [x] **Step 4:** Реалізувати.
- [x] **Step 5:** Ті самі тести → PASS.

### Task 13: Сховище, use cases, канали — без розмітки

**Files:**
- Modify: `src/infrastructure/database/create-schema.ts` — прибрати `layout TEXT NOT NULL` з `document_templates`.
- Modify: `src/application/ports/document-template-repository.ts`, `src/infrastructure/database/sqlite-document-template-repository.ts` — прибрати `layoutJson`, `saveLayout`, `fieldCount`/`listCount` з `TemplateSummary`.
- Modify: `src/application/use-cases/document-templates/{manage-document-templates,generate-document,manage-generated-documents}.ts`
- Modify: `src/shared/ipc/channels.ts` (прибрати `documentTemplateSaveLayout`), `src/shared/schemas.ts` (прибрати `templateLayoutSchema` і схему `save-layout`), `src/shared/contracts.ts` (прибрати `saveLayout`, `MarkingViewDto`/`MarkingBlock`, коди `TEMPLATE_LAYOUT_INVALID` і `TEMPLATE_COMPILE_FAILED`; додати `TEMPLATE_MARKUP_INVALID` з `issues`, `TEMPLATE_RENDER_FAILED`; `DocumentTemplateDetailsDto = { template: TemplateSummaryDto; form: TemplateFormDto }`), `src/preload/accounting-api.ts`, `src/main/register-document-template-ipc.ts` (прибрати `save-layout`; `publicResult` передає `issues` для `TEMPLATE_MARKUP_INVALID` так само, як раніше `violations`), `src/main/composition-root.ts` (`DocxtemplaterTemplateEngine`).
- Test: оновити `tests/unit/document-templates.test.ts`, `tests/integration/document-templates-flow.test.ts`, `tests/integration/document-template-repositories.test.ts`, `tests/integration/ipc-handlers.test.ts`, `tests/integration/database-schema.test.ts`.

**Interfaces — Produces:**
- `ManageDocumentTemplates.import({ fileName, bytes })` — розширення → розмір → `readTags` → `buildTemplateForm` → запис; усі відмови до запису.
- `ManageDocumentTemplates.get(id): Result<{ template: TemplateSummary; form: TemplateForm }, TemplateFailure>` — форма з `readTags(sourceBytes)` + `buildTemplateForm`.
- `ManageDocumentTemplates.list()` — `TemplateSummary` + `fieldNames: readonly string[]` (для колонки «Поля»: `form.fields` і назви списків, порахувати в use case для кожного шаблону).
- `GenerateDocument.generate(...)` — `readTags` → `buildTemplateForm` → `validateGenerationValues` → `buildRenderData` → `render` → `insert`.
- `ManageGeneratedDocuments.getValues(id)` — `discardUnknownValues` проти форми поточного файла шаблону; якщо шаблон видалено — `TEMPLATE_NOT_FOUND`.
- `TemplateFailure` — коди Д§10.

- [x] **Step 1: Failing tests:** `import rejects a document with invalid markup and stores nothing` (issues доходять до IPC-результату); `import rejects a document without tags`; `get returns the form built from the stored file`; `generate renders values into the stored template`; `generate rejects values for tags the template does not have`; `getValues fails with TEMPLATE_NOT_FOUND after the template is deleted`; `schema has no layout column`; у `ipc-handlers.test.ts` — каналу `save-layout` більше немає, `import` передає `issues`.
- [x] **Step 2:** Run → FAIL. **Step 3:** Реалізувати. **Step 4:** Повний гейт `pnpm typecheck && pnpm lint && pnpm test` → зелено (renderer ще може посилатись на прибране — виправити імпорти до мінімуму, екрани переробляє Задача 14).
- [x] **Step 5:** Коміт Задач 11–13 одним: `refactor(document-templates): read docxtemplater tags authored in Word instead of in-app marking`. Нотатка для користувача в описі коміту: база, створена на цій гілці до коміту, має таблицю зі стовпцем `layout NOT NULL` — перед запуском створити нову базу через «Дані й резервні копії» або видалити таблицю `document_templates`.

### Task 14: Список шаблонів, імпорт і підказка

**Files:**
- Modify: `src/features/document-templates/ui/TemplateTable/*` — колонки: назва, поля (назви через кому, до 60 символів з «…»), змінено; дії: «Сформувати» (посилання на `/$templateId/generate`), «Відкрити в Word», «Перейменувати», «Видалити».
- Create: `src/features/document-templates/ui/MarkupHelp/*` — згорнутий блок «Як розмітити документ у Word» з трьома прикладами Д§3 (поле; рядок таблиці; список абзаців із приміткою «`{#…}` і `{/…}` — окремими абзацами») і рядком про непідтримувані мітки.
- Create: `src/features/document-templates/ui/MarkupErrorsModal/*` — «Документ не вдалося імпортувати», список `issues` («мітка — пояснення»), під ним `MarkupHelp`.
- Modify: `src/features/document-templates/pages/DocumentTemplatesPage/*` — «Новий шаблон»: при `CREATED` — перехід на `/tools/document-templates/$templateId/generate`; при `TEMPLATE_MARKUP_INVALID` — `MarkupErrorsModal`; інші відмови — `failureNotification`. Порожній стан: опис + `MarkupHelp` + «Новий шаблон».
- Modify: `src/features/document-templates/api/document-template-api.ts` — прибрати `saveLayout`.

- [x] **Step 1:** Реалізувати.
- [x] **Step 2:** `pnpm typecheck && pnpm lint`.
- [ ] **Step 3:** Ручна перевірка: розмітити у Word заявку (`{ПІБ командира}`, `{Звання}`, нумерований список позицій `{#Позиції}` / `{Найменування} – {Кількість}` / `{/Позиції}`) і акт (рядок таблиці + абзаци «пункт …» з тим самим `{#Позиції}`); обидва імпортуються; документ із `{ПІБ` показує вікно помилок; `.doc` — підказку.
- [x] **Step 4:** Коміт `feat(document-templates): import Word-marked templates with markup help`.

---

## Частина C — генерація і сформовані документи

### Task 15: Форма генерації

**Files:**
- Create: `src/features/document-templates/model/generation-form-schema.ts` — `buildGenerationSchema(form: TemplateFormDto)` (Zod: кожне поле `z.string()`, кожен список — масив об'єктів колонок-рядків, `title` — `trim` 1–200 символів) і `toGenerationValues(formValues)`.
- Create: `src/features/document-templates/ui/GenerationForm/*` — поля `Input.TextArea autoSize={{ minRows: 1 }}` з підписом = назва мітки; список — таблиця з колонками-`Input`, «Додати рядок», прибрати, вгору/вниз; «Назва документа» (за замовчуванням `${name} — ${dd.mm.yyyy}`); попередження «Не заповнено: …» (поля й порожні таблиці); «Сформувати». Пропси: `form`, `initialValues?`, `documentId: string | null`, `onGenerated(result)`. Маршруту не читає.
- Modify: `src/features/document-templates/pages/TemplateGeneratePage/*` — `get` → `GenerationForm`; `from` у search → `getValues` → початкові значення + `Alert` про відкинуті; після успіху — сповіщення «Документ сформовано» з «Відкрити» / «Зберегти як…» і перехід на `?tab=generated`.

- [x] **Step 1:** Реалізувати.
- [x] **Step 2:** `pnpm typecheck && pnpm lint`.
- [ ] **Step 3:** Ручна перевірка: заявка з 3 позиціями й акт з 3 позиціями формуються; «Відкрити» — Word із копією лише для читання; переноси рядків у полі стають розривами; порожнє поле — попередження, документ формується.
- [x] **Step 4:** Коміт `feat(document-templates): generation form`.

### Task 16: Вкладка «Сформовані документи» і прив'язка

**Files:**
- Create: `ui/GeneratedDocumentTable/*`, `ui/LinkDocumentDialog/*` (вибір документа — `BasisDocumentSelect` з `features/documents/index.ts`, якщо дозволяє будь-який документ; інакше `SearchSelect` з `useDocumentOptionSource`, експортованим тим самим `index.ts` з коментарем-обґрунтуванням).
- Modify: `pages/DocumentTemplatesPage` — вкладка `generated`: пошук, фільтр шаблону (search-параметри), колонки й дії Д§8; «Сформувати ще раз» неактивна, якщо шаблон видалено.

- [x] **Step 1:** Реалізувати. **Step 2:** `pnpm typecheck && pnpm lint`.
- [ ] **Step 3:** Ручна перевірка: пошук/фільтр переживають перехід на картку документа й назад; прив'язка показує документ у колонці; видалений шаблон — «(шаблон видалено)», «Сформувати ще раз» неактивна; мітку прибрано з файла (новий шаблон) — попередження про відкинуті значення.
- [x] **Step 4:** Коміт `feat(document-templates): generated documents tab and linking`.

### Task 17: Секція на картці документа, документація

**Files:**
- Create: `ui/DocumentGeneratedFilesSection/*` — проп `documentId`; список (`generatedDocumentList({ documentId })`), «Відкрити», «Зберегти як…», «Відв'язати»; «Сформувати з шаблону» → `Select` шаблону → `Modal` з `GenerationForm` і `documentId`.
- Modify: `src/features/document-templates/index.ts` (експорт секції з коментарем, чому), `src/features/documents/pages/DocumentCardPage/*` (секція після вкладок, перед зоною видалення).
- Modify: `docs/spec.md` §8.8 — переписати абзаци «Шаблони» й «Розмітка» за Д§3 і Д§7 (мітки у Word, форма похідна, типів полів немає); §14 — рядок про розмітку в застосунку (Д§4); §12 — рішення за переглядом.
- Modify: `docs/status.md` — бекенд (нові use cases, канали, `-1` `save-layout`), рендерер (екран «Інструменти», секція на картці), дата звірки, рахунок тестів.

- [x] **Step 1:** Реалізувати.
- [x] **Step 2:** Повний гейт.
- [ ] **Step 3:** Ручна перевірка: з картки «Акт приймання» сформувати акт → файл у секції; видалити документ без операцій → файл лишився у «Сформованих» без прив'язки. Чек-лист «Before marking a step complete» з `CLAUDE.md` (пункти 2, 3, 12, 13, 14).
- [x] **Step 4a:** Коміт `feat(documents): generated files section on the document card`.
- [ ] **Step 4b:** Після ручного приймання окремим комітом видалити цей план.
