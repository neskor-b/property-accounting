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

---

## Частина D — типи полів шаблону

> Додано 01.10.2026 до цього ж плану, бо активний план має бути один. Виконується після ручного приймання Частин B′–C або паралельно з ним; крок 4b Task 17 (видалення плану) переноситься в кінець Task 22.

**Goal:** Будь-яке поле або колонку списку шаблону можна перемкнути з тексту на помічника заповнення (дата, довідник, атрибут майна); вибір зберігається для шаблону й діє в кожному наступному формуванні.

**Architecture:** Нова таблиця `document_template_field_kinds` (шаблон + адреса мітки → тип) у тому самому репозиторії шаблонів; use case `setFieldKind` перевіряє, що адреса існує у формі з міток; `get` повертає типи разом із формою. Рендерер обирає інпут за типом, але значення завжди лишається текстом — генерація, сховище сформованих файлів і `GenerationValuesRequest` не змінюються.

**Spec:** `docs/spec.md` §8.8 абзац «Типи полів», рішення 37 і 46, §14.

### Global Constraints (Частина D)

- Типи — фіксований перелік у коді, рівно 10, у цьому порядку: `TEXT`, `DATE`, `RESPONSIBLE_PERSON`, `LOCATION`, `ACCOUNTING_BOOK`, `DOCUMENT_REGISTER`, `INVENTORY_NAME`, `INVENTORY_NUMBER`, `INVENTORY_UNIT`, `INVENTORY_PRICE`. `TEXT` у базі не зберігається — це відсутність рядка.
- Адреса поля: `{ list: string | null; name: string }`; `list === null` — поле поза списком. У базі `null` ↔ `''` перетворює лише репозиторій (назва списку з міток не буває порожньою).
- Підписи в UI: «Текст», «Дата», «Відповідальна особа», «Місце зберігання», «Книга обліку», «Журнал реєстрації», «Майно: назва», «Майно: інвентарний номер», «Майно: одиниця виміру», «Майно: ціна».
- Дата друкується як `дд.мм.рррр` через `Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric' })`; ціна — з копійок цілочисельно, без знака валюти, два знаки після коми, групування `uk-UA` (`123456` → `1 234,56`). Жодного float.
- Зміна типу не змінює `updated_at` шаблону і не торкається сформованих документів.
- Новий канал: `accounting:document-templates:set-field-kind`, `z.strictObject`, перевірка відправника через наявний `register`.

### Review Focus (Частина D)

1. **Та сама назва в полі й у колонці** (`{Назва}` поза списком і `{Назва}` у `{#Позиції}`) — два незалежні типи. Тест — Task 18 (`keeps a field and a column with the same name apart`).
2. **Зміна типу під час заповнення** — уже введені значення форми не скидаються після перезапиту шаблону. Код — Task 20 Step 1 (`defaultValues`), ручна перевірка — Task 20 Step 4.
3. **Мітка `__proto__` або з пробілами/українськими літерами** зберігає тип буквально. Тест — Task 18 (`stores kinds for literal mark names`).
4. **Шаблон видалено, поки відкрита форма**, і тип змінюють — `TEMPLATE_NOT_FOUND`, без часткового запису. Тест — Task 19 (`rejects a kind for a missing template or mark`).
5. **Деактивований запис довідника** не пропонується, але вже введений текст із ним лишається; картка майна, змінена після формування, не змінює сформований файл. Ручна перевірка — Task 21 Step 4.

### Task 18: Домен і сховище типів полів

**Files:**
- Create: `src/domain/document-templates/field-kind.ts`; Modify: `src/domain/document-templates/index.ts`
- Modify: `src/infrastructure/database/create-schema.ts` (таблиця в `documentTemplateTables`)
- Modify: `src/application/ports/document-template-repository.ts`, `src/infrastructure/database/sqlite-document-template-repository.ts`
- Test: `tests/unit/document-template-form.test.ts`, `tests/integration/document-template-repositories.test.ts`, `tests/integration/database-schema.test.ts`

**Interfaces:**
- Produces (domain): `templateFieldKinds` (readonly tuple з Global Constraints), `type TemplateFieldKind`, `type TemplateFieldAddress = { list: string | null; name: string }`, `type TemplateFieldKindSetting = TemplateFieldAddress & { kind: Exclude<TemplateFieldKind, 'TEXT'> }`, `hasTemplateField(form: TemplateForm, address: TemplateFieldAddress): boolean`.
- Produces (port): `listFieldKinds(input: { transaction; templateId: string }): readonly TemplateFieldKindSetting[]` (порядок — `list_name, field_name`); `saveFieldKind(input: { transaction; templateId: string; address: TemplateFieldAddress; kind: TemplateFieldKind }): void` — `TEXT` видаляє рядок, інше — upsert.

- [x] **Step 1: Тести.** Unit: `hasTemplateField` для форми `{ fields: ['ПІБ'], lists: [{ name: 'Позиції', columns: ['Назва'] }] }` → `true` для `{list:null,name:'ПІБ'}` і `{list:'Позиції',name:'Назва'}`; `false` для `{list:null,name:'Назва'}`, `{list:'Позиції',name:'ПІБ'}`, `{list:'Інше',name:'Назва'}`. Integration (репозиторій): `keeps a field and a column with the same name apart` — `DATE` для `{null,'Назва'}` і `INVENTORY_NAME` для `{'Позиції','Назва'}` читаються обидва; `saving TEXT removes the setting`; `stores kinds for literal mark names` — `__proto__`, `ПІБ командира`; `deleting a template deletes its field kinds` (рядків у таблиці 0). Схема: додати `document_template_field_kinds` у перелік таблиць (за алфавітом) і в тест `adds document template tables to an existing stamped database` (дропнути й переконатися, що таблиця повертається, штамп той самий); `INSERT` з `kind = 'TEXT'` або `'FOO'` падає на `CHECK`.
- [x] **Step 2:** `pnpm vitest run tests/unit/document-template-form.test.ts tests/integration/document-template-repositories.test.ts tests/integration/database-schema.test.ts` — FAIL.
- [x] **Step 3: Реалізація.** Таблиця:
  ```sql
  CREATE TABLE IF NOT EXISTS document_template_field_kinds (
    template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
    list_name TEXT NOT NULL,
    field_name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('DATE','RESPONSIBLE_PERSON','LOCATION','ACCOUNTING_BOOK','DOCUMENT_REGISTER','INVENTORY_NAME','INVENTORY_NUMBER','INVENTORY_UNIT','INVENTORY_PRICE')),
    PRIMARY KEY (template_id, list_name, field_name)
  );
  ```
  Upsert — `INSERT … ON CONFLICT(template_id, list_name, field_name) DO UPDATE SET kind = excluded.kind`. Коментар біля `list_name`: `''` — поле поза списком.
- [x] **Step 4:** Ті самі тести — PASS; `pnpm typecheck`.
- [x] **Step 5:** Коміт `feat(document-templates): store field kinds per template`.

### Task 19: Use case, канал, preload

**Files:**
- Modify: `src/application/use-cases/document-templates/manage-document-templates.ts`
- Modify: `src/shared/schemas.ts`, `src/shared/contracts.ts`, `src/shared/ipc/channels.ts`, `src/main/register-document-template-ipc.ts`, `src/preload/accounting-api.ts`
- Test: `tests/integration/document-templates-flow.test.ts`, `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: Task 18.
- Produces (use case): `setFieldKind(input: { templateId: string; list: string | null; name: string; kind: TemplateFieldKind }): Promise<Result<void, TemplateFailure>>`; `get(id)` повертає `{ template, form, fieldKinds: readonly TemplateFieldKindSetting[] }`. Нова помилка в `TemplateFailure`: `{ code: 'TEMPLATE_FIELD_NOT_FOUND'; message: 'Такого поля немає в шаблоні' }`.
- Produces (shared): `templateFieldKindSchema = z.enum([...10 типів])`, `type TemplateFieldKind = z.infer<…>`; `documentTemplateSetFieldKindRequestSchema = z.strictObject({ id: identifierSchema, list: z.string().min(1).nullable(), name: z.string().min(1), kind: templateFieldKindSchema })`; `TemplateFieldKindDto = { readonly list: string | null; readonly name: string; readonly kind: Exclude<TemplateFieldKind, 'TEXT'> }`; `DocumentTemplateDetailsDto` отримує `readonly fieldKinds: readonly TemplateFieldKindDto[]`; `AccountingApi['documentTemplates'].setFieldKind(request: { readonly id: string; readonly list: string | null; readonly name: string; readonly kind: TemplateFieldKind }): Promise<Result<void>>`; канал `documentTemplateSetFieldKind: 'accounting:document-templates:set-field-kind'`.

- [x] **Step 1: Тести.** Flow: `sets, reads and resets a field kind` — після імпорту `{ПІБ}` + `{#Рядки}{Назва}{/Рядки}`: `setFieldKind` `RESPONSIBLE_PERSON` для `ПІБ` і `INVENTORY_NAME` для `Рядки/Назва` → `get` повертає обидва; `TEXT` для `ПІБ` → лишається тільки другий; `updatedAt` шаблону не змінився. `rejects a kind for a missing template or mark` — неіснуючий шаблон → `TEMPLATE_NOT_FOUND`; `{list:null,name:'Назва'}` → `TEMPLATE_FIELD_NOT_FOUND`; рядків у таблиці 0. IPC: рядок у таблиці маршрутизації (`{ id:'t1', list:null, name:'ПІБ', kind:'DATE' }` → `setFieldKind` з `{ templateId:'t1', list:null, name:'ПІБ', kind:'DATE' }`); відмова на `kind:'FOO'`, `name:''`, `list:''` і зайвому полі; рядок у тесті preload (рядок ~798).
- [x] **Step 2:** `pnpm vitest run tests/integration/document-templates-flow.test.ts tests/integration/ipc-handlers.test.ts` — FAIL.
- [x] **Step 3: Реалізація.** `setFieldKind` в одній транзакції: `find` → `readForm(sourceBytes)` → `hasTemplateField` → `saveFieldKind`. Хендлер мапить `id` → `templateId`. Тип `TemplateFieldKind` з `shared` має бути присвоюваним доменному — перевіряє TypeScript у хендлері, окремого маппера не писати.
- [x] **Step 4:** Тести — PASS; повний гейт `pnpm typecheck && pnpm lint && pnpm test`.
- [x] **Step 5:** Коміт `feat(document-templates): set-field-kind channel`.

### Task 20: Рендерер — кнопка «Тип поля», дата й довідники

**Files:**
- Modify: `src/features/document-templates/api/document-template-api.ts` — `useTemplateFieldKindMutation(templateId: string)`; `onSuccess` інвалідує лише `templateKeys.detail(templateId)`.
- Create: `src/features/document-templates/model/template-field-kinds.ts` — `fieldKindLabels: Record<TemplateFieldKind, string>`; `fieldKindGroups: readonly (readonly TemplateFieldKind[])[]` (`[TEXT, DATE]`, чотири довідники, чотири майна — розділювачі меню); `fieldKindAt(kinds: readonly TemplateFieldKindDto[], address: TemplateFieldAddressDto): TemplateFieldKind` (типово `TEXT`); `referenceKindOf(kind): ReferenceKind | null`; `isInventoryKind(kind): boolean`; `formatPrintDate(date: Date): string`.
- Create: `ui/GenerationForm/FieldKindButton.tsx` — props `{ templateId; address; kind }`; іконка `SettingOutlined`, `type="text" size="small"`, `aria-label={`Тип поля «${address.name}»`}`, `Dropdown` з `selectable`, `selectedKeys=[kind]`, групи через `type: 'divider'`; сам викликає мутацію, помилка → `notification.error(failureNotification(…, 'Не вдалося змінити тип поля'))`.
- Create: `ui/GenerationForm/TemplateValueInput.tsx` — props `{ id?; ariaLabel?; kind; variant?: 'outlined' | 'filled'; field: ControllerRenderProps }`. `TEXT` і `INVENTORY_*` → `Input.TextArea autoSize={{ minRows: 1, maxRows: 6 }}`. Довідник → `AutoComplete` з дочірнім `Input.TextArea` тих самих розмірів; опції — `useReferenceOptions(referenceKindOf(kind))` з `features/references`, лише `isActive`, `value: name`; `filterOption` — регістронезалежне входження. `DATE` → `Flex` з `TextArea` і кнопкою `CalendarOutlined` (`aria-label="Вибрати дату"`), що відкриває `Popover` з `Calendar fullscreen={false}`; `onSelect(date, { source })` лише при `source === 'date'` пише `formatPrintDate(date.toDate())` і закриває поповер.
- Modify: `GenerationFieldsCard.tsx`, `GenerationListTable.tsx` — підпис поля / заголовок колонки = назва + `FieldKindButton`; інпут = `TemplateValueInput`.
- Modify: `GenerationForm.tsx` — новий проп `fieldKinds: readonly TemplateFieldKindDto[]`; `values:` → `defaultValues:` (форма вже монтується з `key` за шаблоном і `from`; без цього перезапит шаблону після зміни типу міг би скинути введене).
- Modify: `pages/TemplateGeneratePage`, `ui/DocumentGeneratedFilesSection/GenerateFromTemplateModal.tsx` — передати `template.data.fieldKinds`.

`TemplateFieldAddressDto` — `Pick<TemplateFieldKindDto, 'list' | 'name'>`, оголосити в `model/template-field-kinds.ts`, а не в `shared`.

- [x] **Step 1:** Реалізувати.
- [x] **Step 2:** Перевірити відсутність циклу: `grep -rn "document-templates" src/features/references src/features/inventory` — порожньо.
- [x] **Step 3:** `pnpm typecheck && pnpm lint`.
- [ ] **Step 4:** Ручна перевірка: ввести кілька значень → змінити тип іншого поля → введене лишилось; «Відповідальна особа» пропонує активних осіб і приймає довільний текст; «Дата» вставляє `01.10.2026`, текст правиться; перезапуск застосунку — типи збережені; та сама форма з картки документа (модалка) показує ті самі типи.
- [x] **Step 5:** Коміт `feat(document-templates): field kind button, date and reference inputs`.

### Task 21: Рендерер — «Вибрати майно»

**Files:**
- Modify: `model/template-field-kinds.ts` — `inventoryValue(item: InventorySummaryDto, kind: InventoryFieldKind): string` (`name`, `inventoryNumber`, `unit`, `formatPrintPrice(unitPriceMinor)`); `formatPrintPrice(minorUnits: number): string` — цілочисельне розбиття як у `renderer/lib/utils/format-hryvnia.ts`, без валюти.
- Create: `ui/GenerationForm/InventoryPickButton.tsx` — props `{ label: string; onPick: (item: InventorySummaryDto) => void }`; `Button` з `DatabaseOutlined` і `aria-label={label}` (у секції полів — ще й текст «Вибрати майно»); `Modal title="Вибрати майно"` з `InventoryItemSelect` (стан `inventoryItemId` у `useState`, `selectedItem` з `useInventorySummariesQuery([id])` — обидва з `features/inventory`), «Вставити» неактивна, поки зведення не завантажене.
- Modify: `GenerationForm.tsx` — `fillFieldsFromInventory(item)` і `fillRowFromInventory(listIndex, rowIndex, item)` через `setValue(…, { shouldDirty: true })` для кожної позиції з `isInventoryKind`; решта позицій не змінюється.
- Modify: `GenerationFieldsCard.tsx` — `InventoryPickButton` у `extra` картки, лише якщо є поле з типом майна; `GenerationListTable.tsx` — у колонці дій рядка, лише якщо є колонка з типом майна (`label={`Вибрати майно для рядка ${rowIndex + 1}`}`); ширину колонки дій збільшити під четверту кнопку.

- [x] **Step 1:** Реалізувати.
- [x] **Step 2:** `pnpm typecheck && pnpm lint`.
- [ ] **Step 3:** Ручна перевірка: список із колонками «Назва», «Інв. №», «Од.», «Ціна», «Кількість» — після «Вибрати майно» заповнені перші чотири, «Кількість» не зачеплена; ціна `1 234,56`; повторний вибір перезаписує колонки майна.
- [ ] **Step 4:** Ручна перевірка Review Focus 5: деактивувати особу — її немає в підказках, введений текст лишився; змінити назву картки майна — раніше сформований файл відкривається зі старою назвою.
- [x] **Step 5:** Коміт `feat(document-templates): fill inventory columns from an inventory card`.

### Task 22: Документація й приймання

**Files:**
- Modify: `docs/status.md` — рядок §8.8 (типи полів, новий канал — 16 каналів), дата звірки, рахунок тестів після повного гейту.
- Modify: `src/features/document-templates/ui/MarkupHelp/MarkupHelp.tsx` — одне речення: «Тип поля (дата, довідник, майно) задається кнопкою біля поля на формі формування, не у Word.»

- [x] **Step 1:** Оновити документи.
- [x] **Step 2:** Повний гейт `pnpm typecheck && pnpm lint && pnpm test`.
- [x] **Step 3:** Чек-лист «Before marking a step complete» з `CLAUDE.md` (пункти 1–3, 7, 9, 10, 13, 14).
- [x] **Step 4:** Коміт `docs: field kinds status`.
- [ ] **Step 5:** ~~Видалити план~~ — перенесено в Task 34 Step 5 (Частини E–F додано 02.10.2026).

---

## Частина E — відмінювання в шаблонах (зріз 1)

> Додано 02.10.2026 до цього ж плану, бо активний план має бути один (прецедент — Частина D). Виконується після ручного приймання Частин B′–D або паралельно з ним. Видалення плану — Task 34 Step 5.

**Goal:** ПІБ у полі «Відповідальна особа» вставляється у відмінку поля, а будь-який текст можна поставити у відмінок одним вибором; відмінок поля зберігається для шаблону.

**Architecture:** Чисті правила розбору й регістру в `domain/inflection`; порт `Inflector` з єдиним адаптером над `shevchenko` в `infrastructure/inflection`; use case `InflectTemplateValues` без транзакції й пакетний канал `inflect`. Відмінок поля — таблиця `document_template_field_cases` поруч із типами полів, канал `set-field-case`. Значення завжди лишається текстом; генерація й сформовані файли не змінюються.

**Tech Stack:** як вище + `shevchenko`.

**Spec:** `docs/superpowers/specs/2026-10-02-person-attributes-and-inflection-design.md` (далі «І§N»), `docs/spec.md` §8.8 «Типи полів», рішення 47–52.

### Global Constraints (Частини E–F)

- Відмінки — фіксований перелік, рівно 7, у цьому порядку: `NOMINATIVE`, `GENITIVE`, `DATIVE`, `ACCUSATIVE`, `ABLATIVE`, `LOCATIVE`, `VOCATIVE`. `NOMINATIVE` у базі не зберігається — це відсутність рядка.
- Підписи: «Називний (хто? що?)», «Родовий (кого? чого?)», «Давальний (кому? чому?)», «Знахідний (кого? що?)», «Орудний (ким? чим?)», «Місцевий (на кому? на чому?)», «Кличний».
- Відмінок мають лише типи `RESPONSIBLE_PERSON` і (Частина F) `PERSON_ATTRIBUTE`.
- `shevchenko` імпортує лише `src/infrastructure/inflection/shevchenko-inflector.ts`. Дозволені ліцензії — MIT і Unlicense; інша — стоп і питання користувачу.
- ПІБ — передана стать (з картки особи), інакше рід від бібліотеки, інакше `MASCULINE` + `GENDER_UNKNOWN`; фраза — завжди `MASCULINE`, кожне слово як прізвище (І§3.2).
- Стать особи: `'MASCULINE' | 'FEMININE' | null`; `null` — «Визначати автоматично», у базі — відсутність рядка. Підписи: «Стать (для відмінювання)», «Визначати автоматично», «Чоловіча», «Жіноча».
- `inflect`: 1–200 елементів, текст до 500 символів; `as` ∈ `PERSON_NAME | PHRASE`.
- Нові канали — `z.strictObject`, перевірка відправника через наявний `register`, префікс `accounting:`.
- Таблиці — сумісні доважки (`CREATE TABLE IF NOT EXISTS`) і в `baseline`, і в гілці `stamp === SCHEMA_STAMP`; `SCHEMA_STAMP` лишається `2`.

### Review Focus (Частини E–F)

1. **«Нескорожений Б.С.»** — найчастіший військовий формат: прізвище відмінюється за чоловічими правилами, ініціали незмінні, попередження `GENDER_UNKNOWN` видно. Тест — Task 24 (`inflects family name with initials as masculine and warns`).
2. **«Богдан НЕСКОРОЖЕНИЙ»** (ім'я перед прізвищем) — розбір вважатиме «Богдан» прізвищем; очікувано: без винятку, з попередженням, значення можна виправити. Тест — Task 24 (`name in given-family order does not throw`), ручна перевірка — Task 27 Step 4.
3. **Повторне «Поставити у відмінок»** на вже відмінюваному тексті псує слова; захисту немає, діловод бачить результат до генерації. Ручна перевірка — Task 27 Step 4.
4. **Реквізит деактивовано, поки відкрита форма особи** — збереження відхиляється цілком (`PERSON_ATTRIBUTE_INACTIVE`), ПІБ теж не змінено. Тест — Task 30 (`rejects the whole save when an attribute became inactive`).
5. **Два поля особи в одному рядку з різними відмінками** (`{ПІБ_кому}`, `{ПІБ_ким}`) — кожне отримує свій відмінок з одного вибору особи. Ручна перевірка — Task 33 Step 3.

### Task 23: Специфікація, ліцензія й залежність

**Files:**
- Modify: `docs/spec.md` — пункти І§5 (§3, §4.4, §5.6, §8.5, §8.8, §12 рішення 47–52, §14).
- Modify: `package.json`, `pnpm-lock.yaml`.

- [ ] **Step 1:** Внести зміни І§5 у `docs/spec.md` у теперішньому часі; таблиця рішень — рядки 47–52 дослівно з І§5.
- [ ] **Step 2:** `pnpm add shevchenko`; перевірити `node_modules/shevchenko/package.json` → `license` і ліцензії його прямих залежностей (`pnpm licenses list --prod`). Не MIT/Unlicense → зупинитись і спитати користувача. Ліцензію вписати в рішення 50.
- [ ] **Step 3:** Перевірити, що пакет збирається в main-бандл Electron Forge/Vite (ESM): тимчасовий виклик у `main` → `pnpm start` → без помилки імпорту; тимчасовий код прибрати.
- [ ] **Step 4:** Коміт `docs: person attributes and inflection spec; add shevchenko`.

### Task 24: Домен відмінювання, порт і адаптер

**Files:**
- Create: `src/domain/inflection/grammatical-case.ts`, `src/domain/inflection/text-tokens.ts`, `src/domain/inflection/index.ts`
- Create: `src/application/ports/inflector.ts`
- Create: `src/infrastructure/inflection/shevchenko-inflector.ts`
- Test: `tests/unit/inflection.test.ts`, `tests/integration/shevchenko-inflector.test.ts`

**Interfaces:**
- Produces (domain): `grammaticalCases` (tuple з Global Constraints), `type GrammaticalCase`, `type IndirectCase = Exclude<GrammaticalCase, 'NOMINATIVE'>`, `type GrammaticalGender = 'MASCULINE' | 'FEMININE'`; `type TextToken = { kind: 'SPACE' | 'WORD' | 'FIXED'; text: string }`; `splitWords(text: string): readonly TextToken[]` (`WORD` — лише літери, `'`, `ʼ`, `’`, `-`; інакше `FIXED`); `recognizePersonName(tokens: readonly TextToken[]): { familyName: string; givenName: string | null; patronymicName: string | null } | null` (`null` при 0 або понад 3 `WORD`); `applyLetterCase(input: { pattern: string; word: string }): string`; `joinTokens(tokens: readonly TextToken[]): string`.
- Produces (port): `interface Inflector { detectGender(input: { givenName: string | null; patronymicName: string | null }): Promise<GrammaticalGender | null>; inflectName(input: { gender: GrammaticalGender; grammaticalCase: IndirectCase; familyName: string; givenName: string | null; patronymicName: string | null }): Promise<{ familyName: string; givenName: string | null; patronymicName: string | null }> }`.
- Produces (infra): `class ShevchenkoInflector implements Inflector`.

- [ ] **Step 1: Unit-тести.** `splitWords('Нескорожений  Б.С.')` → `WORD`, `SPACE('  ')`, `FIXED('Б.С.')`; `Нечуй-Левицький` і `Мар'яна`, `Марʼяна` — одне `WORD`; `ст.`, `№7`, `3070` — `FIXED`; `joinTokens(splitWords(x)) === x` для рядків з подвійними пробілами й табуляцією. `recognizePersonName`: 1/2/3 слова → частини по порядку, ініціали ігноруються; 4 слова → `null`; лише ініціали → `null`. `applyLetterCase`: `{pattern:'НЕСКОРОЖЕНИЙ', word:'нескороженому'}` → `НЕСКОРОЖЕНОМУ`; `Старший`→`Старшому`; `солдат`→`солдату`.
- [ ] **Step 2: Інтеграційні тести адаптера.** «Нескорожений Богдан Святославович» (`detectGender` → `MASCULINE`) у шести непрямих відмінках — очікувані форми записати з фактичного виводу бібліотеки після ручної звірки з граматикою (зафіксувати в тесті); жіноче «Іваненко Олена Петрівна» у давальному → «Іваненко Олені Петрівні»; `detectGender({ givenName: null, patronymicName: null })` → `null`; фраза «старший» + «солдат» як прізвища `MASCULINE` у давальному → `старшому`, `солдату`.
- [ ] **Step 3:** `pnpm vitest run tests/unit/inflection.test.ts tests/integration/shevchenko-inflector.test.ts` — FAIL.
- [ ] **Step 4:** Реалізувати. Адаптер мапить `MASCULINE`/`FEMININE` і відмінки на API `shevchenko`; порожні частини (`null`) не передає. Регістр адаптер не нормалізує — це робить use case через `applyLetterCase`.
- [ ] **Step 5:** Тести — PASS; `pnpm typecheck`.
- [ ] **Step 6:** Коміт `feat(inflection): domain tokens and shevchenko adapter`.

### Task 25: Use case `InflectTemplateValues` і канал `inflect`

**Files:**
- Create: `src/application/use-cases/document-templates/inflect-template-values.ts`
- Modify: `src/main/composition-root.ts`, `src/main/register-ipc.ts`, `src/main/register-document-template-ipc.ts`, `src/shared/schemas.ts`, `src/shared/contracts.ts`, `src/shared/ipc/channels.ts`, `src/preload/accounting-api.ts`
- Test: `tests/unit/inflect-template-values.test.ts`, `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: Task 24.
- Produces (use case): `type InflectionTarget = 'PERSON_NAME' | 'PHRASE'`; `type InflectionWarning = 'GENDER_UNKNOWN' | 'NAME_NOT_RECOGNIZED'`; `class InflectTemplateValues { constructor(inflector: Inflector); inflect(items: readonly { text: string; grammaticalCase: GrammaticalCase; as: InflectionTarget; gender: GrammaticalGender | null }[]): Promise<Result<readonly { text: string; warning: InflectionWarning | null }[], { code: 'INFLECTION_FAILED'; message: 'Не вдалося відмінити значення' }>> }`.
- Produces (shared): `grammaticalCaseSchema = z.enum([...7])`, `type GrammaticalCase`; `documentTemplateInflectRequestSchema = z.strictObject({ items: z.array(z.strictObject({ text: z.string().max(500), grammaticalCase: grammaticalCaseSchema, as: z.enum(['PERSON_NAME', 'PHRASE']), gender: z.enum(['MASCULINE', 'FEMININE']).nullable() })).min(1).max(200) })`; `InflectedValueDto = { readonly text: string; readonly warning: 'GENDER_UNKNOWN' | 'NAME_NOT_RECOGNIZED' | null }`; канал `documentTemplateInflect: 'accounting:document-templates:inflect'`; `AccountingApi['documentTemplates'].inflect(items: readonly { readonly text: string; readonly grammaticalCase: GrammaticalCase; readonly as: 'PERSON_NAME' | 'PHRASE'; readonly gender: 'MASCULINE' | 'FEMININE' | null }[]): Promise<Result<readonly InflectedValueDto[]>>`.

- [ ] **Step 1: Тести (фейковий `Inflector`).** `returns nominative unchanged without calling the inflector`; `empty text stays empty without warning`; `inflects family name with initials as masculine and warns` — «Нескорожений Б.С.» → фейк отримав `MASCULINE`, ініціали на місці, `GENDER_UNKNOWN`; `four words are not recognized` → текст без змін, `NAME_NOT_RECOGNIZED`; `name in given-family order does not throw` — «Богдан НЕСКОРОЖЕНИЙ»; `explicit gender wins over detection` — «Іваненко О.П.» з `FEMININE` → фейк отримав `FEMININE`, попередження немає; `gender is ignored for a phrase` (завжди `MASCULINE`); `phrase inflects each word as masculine family name and keeps fixed tokens` — «ст. старший солдат 3070»; `keeps letter case and spacing`; `keeps item order`; `inflector exception → INFLECTION_FAILED` (виняток логується так само, як `TEMPLATE_RENDER_FAILED`). IPC: маршрутизація; відмова на `items: []`, 201 елементі, тексті 501 символ, `as: 'X'`, `gender: 'OTHER'`, відсутньому `gender`, зайвому полі; рядок у тесті preload.
- [ ] **Step 2:** Тести — FAIL.
- [ ] **Step 3:** Реалізувати; для фрази кожне `WORD` — окремий `inflectName({ gender: 'MASCULINE', familyName: word, givenName: null, patronymicName: null })`, далі `applyLetterCase`. Композиція: `new InflectTemplateValues(new ShevchenkoInflector())`.
- [ ] **Step 4:** Тести — PASS; повний гейт.
- [ ] **Step 5:** Коміт `feat(document-templates): inflect channel`.

### Task 26: Відмінок поля шаблону

**Files:**
- Modify: `src/domain/document-templates/field-kind.ts`, `src/infrastructure/database/create-schema.ts`, `src/application/ports/document-template-repository.ts`, `src/infrastructure/database/sqlite-document-template-repository.ts`, `src/application/use-cases/document-templates/manage-document-templates.ts`, `src/shared/*`, `src/main/register-document-template-ipc.ts`, `src/main/register-ipc.ts`, `src/preload/accounting-api.ts`
- Test: `tests/integration/document-template-repositories.test.ts`, `tests/integration/database-schema.test.ts`, `tests/integration/document-templates-flow.test.ts`, `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Produces (domain): `type TemplateFieldCaseSetting = TemplateFieldAddress & { grammaticalCase: IndirectCase }`; `fieldKindHasCase(kind: TemplateFieldKind): boolean` (`RESPONSIBLE_PERSON`).
- Produces (port): `listFieldCases(input: { transaction; templateId: string }): readonly TemplateFieldCaseSetting[]`; `saveFieldCase(input: { transaction; templateId: string; address: TemplateFieldAddress; grammaticalCase: GrammaticalCase }): void` — `NOMINATIVE` видаляє рядок.
- Produces (use case): `setFieldCase(input: { templateId: string; list: string | null; name: string; grammaticalCase: GrammaticalCase }): Promise<Result<void, TemplateFailure>>`; нова гілка `TemplateFailure`: `{ code: 'TEMPLATE_FIELD_CASE_NOT_APPLICABLE'; message: 'Для цього типу поля відмінок не задається' }`; `get` повертає ще `fieldCases: readonly TemplateFieldCaseSetting[]`; `setFieldKind` на тип без відмінка скидає відмінок у тій самій транзакції.
- Produces (shared): `documentTemplateSetFieldCaseRequestSchema = z.strictObject({ id: identifierSchema, list: z.string().min(1).nullable(), name: z.string().min(1), grammaticalCase: grammaticalCaseSchema })`; `TemplateFieldCaseDto = { readonly list: string | null; readonly name: string; readonly grammaticalCase: Exclude<GrammaticalCase, 'NOMINATIVE'> }`; `DocumentTemplateDetailsDto.fieldCases`; канал `documentTemplateSetFieldCase: 'accounting:document-templates:set-field-case'`; `setFieldCase(request: { readonly id: string; readonly list: string | null; readonly name: string; readonly grammaticalCase: GrammaticalCase }): Promise<Result<void>>`.

- [ ] **Step 1: Тести.** Репозиторій: `saving NOMINATIVE removes the case`; `keeps a field and a column with the same name apart` (відмінки); `deleting a template deletes its field cases`. Схема: таблиця `document_template_field_cases` у переліку; повертається на базі зі штампом 2; `CHECK` відхиляє `'NOMINATIVE'` і `'FOO'`. Flow: `sets and reads a field case` (`ПІБ` з типом `RESPONSIBLE_PERSON` → `DATIVE` → `get`); `rejects a case for a text field` → `TEMPLATE_FIELD_CASE_NOT_APPLICABLE`, рядків 0; `changing the kind to DATE resets the case`; `TEMPLATE_NOT_FOUND` / `TEMPLATE_FIELD_NOT_FOUND`. IPC: маршрутизація (`id` → `templateId`), відмова на `grammaticalCase: 'FOO'`, `list: ''`, зайвому полі; рядок у тесті preload.
- [ ] **Step 2:** Тести — FAIL.
- [ ] **Step 3:** Реалізувати (SQL — І§3.5; upsert як у типів полів).
- [ ] **Step 4:** Тести — PASS; повний гейт.
- [ ] **Step 5:** Коміт `feat(document-templates): grammatical case per field`.

### Task 27: Рендерер — відмінок у меню типу, вставка особи, «Поставити у відмінок»

**Files:**
- Modify: `src/features/document-templates/model/template-field-kinds.ts` — `grammaticalCaseLabels: Record<GrammaticalCase, string>`, `fieldCaseAt(cases: readonly TemplateFieldCaseDto[], address: TemplateFieldAddressDto): GrammaticalCase` (типово `NOMINATIVE`), `fieldKindHasCase(kind)`.
- Modify: `src/features/document-templates/api/document-template-api.ts` — `useTemplateFieldCaseMutation(templateId)` (інвалідує `templateKeys.detail`), `useInflectMutation()` (без кешу).
- Modify: `ui/GenerationForm/FieldKindButton.tsx` — проп `grammaticalCase`; якщо `fieldKindHasCase(kind)`, після груп типів — роздільник, заголовок групи «Відмінок» і сім пунктів (`selectedKeys` містить і тип, і відмінок; ключі відмінків з префіксом `case:`).
- Modify: `ui/GenerationForm/TemplateValueInput.tsx` — проп `grammaticalCase`; для `RESPONSIBLE_PERSON` `onSelect` підказки → `inflect([{ text, grammaticalCase, as: 'PERSON_NAME', gender: null }])` → `field.onChange(result)`; `GENDER_UNKNOWN` → `message.warning(`Не вдалося визначити рід для «${text}» — перевірте відмінок або вкажіть стать у картці особи`)`; `NAME_NOT_RECOGNIZED` → `message.warning(`Не вдалося розпізнати ПІБ «${text}» — вставлено без змін`)`; помилка → значення без змін, `message.error('Не вдалося відмінити значення')`.
- Create: `ui/GenerationForm/InflectTextButton.tsx` — props `{ value: string; onInflected: (text: string) => void }`; `Dropdown` з шести непрямих відмінків, кнопка `aria-label="Поставити у відмінок"`, неактивна при `value.trim() === ''`; `as: 'PHRASE'`, `gender: null`.
- Modify: `GenerationFieldsCard.tsx`, `GenerationListTable.tsx`, `GenerationForm.tsx`, `pages/TemplateGeneratePage`, `GenerateFromTemplateModal.tsx` — прокинути `fieldCases` і показати `InflectTextButton` біля полів типу `TEXT`.

- [ ] **Step 1:** Реалізувати.
- [ ] **Step 2:** `pnpm typecheck && pnpm lint`.
- [ ] **Step 3:** `MarkupHelp.tsx`: доповнити речення про тип поля — «…і відмінок для полів особи».
- [ ] **Step 4:** Ручна перевірка: `{ПІБ_кому}` тип «Відповідальна особа» + «Давальний» → вибір особи вставляє «Нескороженому Богдану Святославовичу»; «Нескорожений Б.С.» — попередження й «Нескороженому Б.С.»; «Богдан НЕСКОРОЖЕНИЙ» — без збою, з попередженням; набраний руками текст не змінюється; «Поставити у відмінок» → «Орудний» на «старший солдат» → «старшим солдатом», повторне застосування видно й виправляється руками; зміна типу на «Дата» прибирає групу «Відмінок»; перезапуск — відмінок збережений.
- [ ] **Step 5:** `docs/status.md` — рядок §8.8 (2 нові канали, відмінки), повний гейт, чек-лист `CLAUDE.md` (1–3, 7, 9, 10, 13, 14). Коміт `feat(document-templates): grammatical case in generation form`.

---

## Частина F — реквізити відповідальних осіб (зріз 2)

**Goal:** Користувач заводить довільні реквізити осіб, заповнює їх у формі особи, а «Вибрати особу» на формі генерації заповнює ПІБ і реквізити у відмінках полів.

**Architecture:** Реквізити й значення — модуль рівня 2 (`application/use-cases/responsible-people`) з доменною перевіркою, репозиторієм і окремим читанням. Поле шаблону, прив'язане до реквізиту, — окрема таблиця й доменний тип `PERSON_ATTRIBUTE`. Renderer — нова фіча `features/responsible-people` замість загальної секції довідника для осіб.

**Spec:** І§4, `docs/spec.md` §4.4, §5.6, §8.5, §8.8.

### Task 28: Підвищення рівня й назва довідникового запису в домені

**Files:**
- Modify: `docs/rules/backend.md` §2 — у рядок рівня 2 додати `application/use-cases/responsible-people/*`; одне речення: «Значення реквізитів осіб мають правила понад назву (рішення 47), тому модуль на рівні 2.»
- Create: `src/domain/reference-name.ts` — `type ReferenceNameFailure = { code: 'REFERENCE_NAME_REQUIRED'; message: 'Назва довідникового запису є обов’язковою' }`, `normalizeReferenceName(name: string): Result<string, ReferenceNameFailure>`; Modify: `manage-references.ts` — використати його замість локального `validateName` (видалити).
- Test: наявні `tests/integration/catalog-services.test.ts` мають лишитися зеленими.

- [ ] **Step 1:** Перенести, гейт зелений.
- [ ] **Step 2:** Коміт `refactor(references): name rule in domain`.

### Task 29: Домен, схема й репозиторій реквізитів

**Files:**
- Create: `src/domain/responsible-people.ts`; `src/application/ports/responsible-person-repository.ts`; `src/infrastructure/database/sqlite-responsible-person-repository.ts`
- Modify: `src/infrastructure/database/create-schema.ts` — `const responsiblePersonAttributeTables` (три таблиці І§4.3: реквізити, стать, значення) перед `documentTemplateTables` і в `baseline`, і в гілці штампа.
- Test: `tests/unit/responsible-people.test.ts`, `tests/integration/responsible-person-repository.test.ts`, `tests/integration/database-schema.test.ts`

**Interfaces:**
- Produces (domain): `type PersonAttributeFailure = { code: 'PERSON_ATTRIBUTE_NAME_REQUIRED'; message: 'Назва реквізиту має містити від 1 до 200 символів' } | { code: 'PERSON_ATTRIBUTE_NAME_TAKEN'; message: 'Реквізит з такою назвою вже є' } | { code: 'PERSON_ATTRIBUTE_NOT_FOUND'; message: 'Реквізит не знайдено' } | { code: 'PERSON_ATTRIBUTE_INACTIVE'; message: 'Реквізит деактивовано' } | { code: 'PERSON_ATTRIBUTE_VALUE_TOO_LONG'; message: 'Значення реквізиту має містити не більше 500 символів' }`; `normalizeAttributeName(name: string): Result<{ name: string; folded: string }, PersonAttributeFailure>` (`folded = name.toLocaleLowerCase('uk-UA')`); `planAttributeValues(input: { requested: readonly { attributeId: string; value: string }[]; attributes: readonly { id: string; isActive: boolean }[] }): Result<{ upserts: readonly { attributeId: string; value: string }[]; removals: readonly string[] }, PersonAttributeFailure>` — значення trim; порожнє → `removals`; активний реквізит, відсутній у запиті → `removals`; неактивні не з'являються ні там, ні там.
- Produces (port): `type StoredPersonAttribute = { id: string; name: string; sortOrder: number; isActive: boolean }`; `interface ResponsiblePersonRepository<Transaction> { listAttributes({ transaction }): readonly StoredPersonAttribute[] /* за sort_order */; attributeNameTaken({ transaction; folded: string; exceptId: string | null }): boolean; insertAttribute({ transaction; attribute: { id: string; name: string; folded: string } }): StoredPersonAttribute /* sort_order = max + 1 */; renameAttribute({ transaction; id; name; folded }): void; swapAttributeOrder({ transaction; firstId: string; secondId: string }): void; deactivateAttribute({ transaction; id: string }): void; insertPerson({ transaction; person: { id: string; name: string } }): void; renamePerson({ transaction; id: string; name: string }): boolean; savePersonGender({ transaction; personId: string; gender: 'MASCULINE' | 'FEMININE' | null }): void /* null видаляє рядок */; saveAttributeValues({ transaction; personId: string; upserts; removals }): void }`.

- [ ] **Step 1: Unit-тести.** Назва: `'  '` і 201 символ → `NAME_REQUIRED`; `' Звання '` → `{ name: 'Звання', folded: 'звання' }`. `planAttributeValues`: порожнє й пробіли → removal; активний відсутній → removal; невідомий id → `NOT_FOUND`; неактивний у запиті → `INACTIVE`; 501 символ → `VALUE_TOO_LONG`; неактивні не в результаті.
- [ ] **Step 2: Інтеграційні тести.** `attributeNameTaken` без урахування регістру, з `exceptId`; `insertAttribute` дає наростаючий `sortOrder`; `swapAttributeOrder`; `deactivating keeps values`; `saving a null gender removes it`; `CHECK` відхиляє порожнє значення й стать `'OTHER'`; схема — три таблиці в переліку, повертаються на базі зі штампом 2.
- [ ] **Step 3:** Тести — FAIL. **Step 4:** Реалізувати. **Step 5:** Тести — PASS; `pnpm typecheck`.
- [ ] **Step 6:** Коміт `feat(responsible-people): attribute domain and storage`.

### Task 30: Use cases, читання, канали

**Files:**
- Create: `src/application/use-cases/responsible-people/manage-responsible-person-attributes.ts`, `manage-responsible-people.ts`; `src/infrastructure/database/sqlite-responsible-people-queries.ts`; `src/main/register-responsible-people-ipc.ts`
- Modify: `src/main/composition-root.ts`, `src/main/register-ipc.ts`, `src/shared/schemas.ts`, `src/shared/contracts.ts`, `src/shared/ipc/channels.ts`, `src/preload/accounting-api.ts`
- Test: `tests/integration/responsible-people-flow.test.ts`, `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: Task 28–29.
- Produces (shared DTO): `PersonAttributeDto = { readonly id: string; readonly name: string; readonly sortOrder: number; readonly isActive: boolean }`; `ResponsiblePersonDto = { readonly id: string; readonly name: string; readonly isActive: boolean; readonly updatedAt: string; readonly gender: 'MASCULINE' | 'FEMININE' | null; readonly attributeValues: readonly { readonly attributeId: string; readonly value: string }[] }`.
- Produces (use cases): `ManageResponsiblePersonAttributes { list(): Promise<Result<readonly PersonAttributeDto[]>>; create(name: string): Promise<Result<PersonAttributeDto, PersonAttributeFailure>>; rename(input: { id: string; name: string }); move(input: { id: string; direction: 'UP' | 'DOWN' }) /* на краю — без змін, ok */; deactivate(id: string) }`; `ManageResponsiblePeople { list(input: { includeInactive: boolean }): Promise<Result<readonly ResponsiblePersonDto[]>>; create(input: { name: string; gender: GrammaticalGender | null; attributeValues: readonly { attributeId: string; value: string }[] }): Promise<Result<{ id: string }, PersonAttributeFailure | ReferenceNameFailure>>; update(input: { id: string; name: string; gender: GrammaticalGender | null; attributeValues: … }): Promise<Result<void, PersonAttributeFailure | ReferenceNameFailure | { code: 'REFERENCE_NOT_FOUND'; … }>> }` — одна транзакція на виклик.
- Produces (channels): `accounting:responsible-person-attributes:{list,create,rename,move,deactivate}`, `accounting:responsible-people:{list,create,update}`. Запити: `{}`, `{ name: z.string() }`, `{ id, name }`, `{ id, direction: z.enum(['UP','DOWN']) }`, `{ id }`, `{ includeInactive: z.boolean().optional() }`, `{ name: z.string(), gender: z.enum(['MASCULINE','FEMININE']).nullable(), attributeValues: z.record(identifierSchema, z.string()) }`, `{ id, name, gender, attributeValues }` — усі `z.strictObject`; хендлер перетворює запис на масив.
- Produces (preload): `AccountingApi.responsiblePeople: { listAttributes; createAttribute; renameAttribute; moveAttribute; deactivateAttribute; list; create; update }` з типами вище.

- [ ] **Step 1: Тести.** `creates a person with gender and attribute values in one transaction`; `update sets and clears gender`; `rejects the whole save when an attribute became inactive` (ПІБ не змінено, значення ті самі); `update keeps values of inactive attributes`; `removes a value when it is blank`; `rename to a taken name → NAME_TAKEN`; `move at the edge keeps order`; `list returns attribute values with one query` (читання з бази, без N+1 — перевірити кількість запитів не треба, достатньо одного SQL у модулі); IPC — маршрутизація 8 каналів, відмова на зайвих полях, `direction: 'LEFT'`, неідентифікаторі ключа в `attributeValues`; рядки в тесті preload.
- [ ] **Step 2:** FAIL. **Step 3:** Реалізувати. **Step 4:** PASS; повний гейт.
- [ ] **Step 5:** Коміт `feat(responsible-people): use cases and channels`.

### Task 31: Рендерер — фіча `responsible-people`

**Files:**
- Create: `src/features/responsible-people/{index.ts, api/responsible-people-api.ts, ui/ResponsiblePeopleSection/, ui/PersonAttributesModal/, ui/ResponsiblePersonModal/}`
- Modify: `src/features/settings/model/settings-sections.ts` (прибрати `persons`), `src/features/settings/pages/SettingsPage/SettingsPage.tsx` (вкладка `persons` з `ResponsiblePeopleSection`, ярлик `referenceCopy.RESPONSIBLE_PERSON.tabLabel`), `src/features/references/index.ts` (експорт `useDeactivateReference` — споживач `responsible-people`)

**Interfaces:**
- Produces (public API): `ResponsiblePeopleSection`, `useResponsiblePeopleQuery(input: { includeInactive: boolean })`, `usePersonAttributesQuery()`.
- Мутації особи інвалідують і власні ключі, і ключі `useReferenceOptions('RESPONSIBLE_PERSON')`, щоб `ReferenceSelect` бачив нові імена.

- [ ] **Step 1:** Реалізувати за І§4.1: таблиця (ПІБ, колонки активних реквізитів за `sortOrder`, «Стан», «Оновлено», «Дії» — «Редагувати», «Деактивувати»); кнопки «Реквізити» й «Додати особу»; `PersonAttributesModal` — перелік усіх реквізитів з тегом «Неактивний», створення полем унизу, «Перейменувати» через `ReferenceNameModal`, вгору/вниз, «Деактивувати» з `Popconfirm` «Значення в осіб збережуться»; `ResponsiblePersonModal` — React Hook Form + Zod, «ПІБ» обов'язкове, «Стать (для відмінювання)» — `Select` з трьома пунктами (типово «Визначати автоматично»), по полю на активний реквізит; помилки з бекенду — у сповіщенні, після `PERSON_ATTRIBUTE_INACTIVE` — перезапит реквізитів.
- [ ] **Step 2:** `grep -rn "features/document-templates" src/features/responsible-people` — порожньо; `pnpm typecheck && pnpm lint`.
- [ ] **Step 3:** Ручна перевірка: порожній стан без реквізитів; «Звання» → колонка й поле; порядок змінюється; деактивація прибирає колонку, повторне створення «звання» → «вже є»; особа, створена з форми операції, з'являється в таблиці; деактивація особи.
- [ ] **Step 4:** Коміт `feat(responsible-people): settings section with attributes`.

### Task 32: Тип поля `PERSON_ATTRIBUTE` (бекенд)

**Files:**
- Modify: `src/domain/document-templates/field-kind.ts`, `create-schema.ts` (`document_template_person_attribute_fields` у `documentTemplateTables`, після таблиць реквізитів), порт і `sqlite-document-template-repository.ts`, `manage-document-templates.ts`, `src/shared/*`, `register-document-template-ipc.ts`
- Test: `document-template-repositories.test.ts`, `document-templates-flow.test.ts`, `database-schema.test.ts`, `ipc-handlers.test.ts`

**Interfaces:**
- Produces (domain): `templateFieldKinds` — додати `'PERSON_ATTRIBUTE'` у кінець (11 типів); `TemplateFieldKindSetting = TemplateFieldAddress & ({ kind: Exclude<TemplateFieldKind, 'TEXT' | 'PERSON_ATTRIBUTE'> } | { kind: 'PERSON_ATTRIBUTE'; attributeId: string })`; `fieldKindHasCase` → також `PERSON_ATTRIBUTE`.
- Produces (port): `saveFieldKind` отримує `attributeId: string | null` і пише в одну з двох таблиць, видаляючи рядок з іншої; `listFieldKinds` об'єднує обидві; `personAttributeExists({ transaction; attributeId }): boolean`.
- Produces (use case): `setFieldKind(input: { …; kind; attributeId: string | null })`; `PERSON_ATTRIBUTE` з неіснуючим реквізитом → `{ code: 'PERSON_ATTRIBUTE_NOT_FOUND'; message: 'Реквізит не знайдено' }` у `TemplateFailure`.
- Produces (shared): `templateFieldKindSchema` + `'PERSON_ATTRIBUTE'`; `documentTemplateSetFieldKindRequestSchema` + `attributeId: identifierSchema.nullable()` із `superRefine`: не `null` тоді й лише тоді, коли `kind === 'PERSON_ATTRIBUTE'`; `TemplateFieldKindDto` — той самий union; `setFieldKind` у preload отримує `attributeId`.

- [ ] **Step 1: Тести.** `attribute field and regular kind are mutually exclusive` (DATE → PERSON_ATTRIBUTE → у `document_template_field_kinds` 0 рядків, і навпаки); `PERSON_ATTRIBUTE keeps its case`; `unknown attribute → PERSON_ATTRIBUTE_NOT_FOUND, nothing written`; `deactivated attribute stays bound`; IPC: `PERSON_ATTRIBUTE` без `attributeId` і `DATE` з `attributeId` — відмова; наявні виклики з `attributeId: null` працюють.
- [ ] **Step 2:** FAIL. **Step 3:** Реалізувати; оновити наявні виклики `setFieldKind` (`attributeId: null`). **Step 4:** PASS; повний гейт.
- [ ] **Step 5:** Коміт `feat(document-templates): fields bound to person attributes`.

### Task 33: Рендерер — група «Особа» і «Вибрати особу»

**Files:**
- Modify: `model/template-field-kinds.ts` — `fieldKindGroups` залишається для статичних груп, група «Особа» будується з `usePersonAttributesQuery()`: `RESPONSIBLE_PERSON` + `PERSON_ATTRIBUTE` на кожен активний реквізит (ключ `attribute:<id>`, підпис «Особа: <назва>»); підпис поточного типу для неактивного — «Особа: <назва> (неактивний)»; `isPersonKind(kind)`; `personFieldValue(person: ResponsiblePersonDto, setting): { text: string; as: 'PERSON_NAME' | 'PHRASE' }` (відсутній реквізит → `''`).
- Create: `ui/GenerationForm/PersonPickButton.tsx` — за зразком `InventoryPickButton`: `Modal title="Вибрати особу"`, `Select` активних осіб з `useResponsiblePeopleQuery({ includeInactive: false })`, «Вставити» → один `inflect` на всі поля особи секції/рядка (ПІБ з `gender` особи, реквізити з `gender: null`; порожні значення не надсилаються) → `setValue(…, { shouldDirty: true })`; попередження — як у Task 27.
- Modify: `TemplateValueInput.tsx` — підказки поля `RESPONSIBLE_PERSON` беруться з `useResponsiblePeopleQuery({ includeInactive: false })` (замість `useReferenceOptions`), вибір передає `gender` особи в `inflect`.
- Modify: `FieldKindButton.tsx`, `GenerationForm.tsx`, `GenerationFieldsCard.tsx`, `GenerationListTable.tsx` (кнопка в рядку, `aria-label={`Вибрати особу для рядка ${rowIndex + 1}`}`; ширина колонки дій — під п'яту кнопку).

- [ ] **Step 1:** Реалізувати. **Step 2:** `pnpm typecheck && pnpm lint`.
- [ ] **Step 3:** Ручна перевірка: `{Звання_кому} {ПІБ_кому}` → «старшому солдату Нескороженому Богдану Святославовичу»; особа «Іваненко О.П.» зі статтю «Жіноча» → «Іваненко О.П.» без попередження, з «Визначати автоматично» → попередження; `{ПІБ_кому}` і `{ПІБ_ким}` в одному рядку — кожне у своєму відмінку; особа без звання → поле порожнє; інші поля не зачеплені; перейменування реквізиту видно в меню; деактивований реквізит — «(неактивний)», поле заповнюється.
- [ ] **Step 4:** Коміт `feat(document-templates): pick a person into person fields`.

### Task 34: Документація й приймання

**Files:**
- Modify: `docs/status.md` — рядки §4.4/§8.5 (реквізити) і §8.8 (тип «Особа: …», 8 + 2 нові канали), дата звірки, рахунок тестів.
- Modify: `docs/architecture.md` — абзац про `features/responsible-people` і порт `Inflector` (чому `main`, рішення 51).
- Modify: `MarkupHelp.tsx` — «…типи полів особи й реквізитів».

- [ ] **Step 1:** Оновити документи. **Step 2:** Повний гейт. **Step 3:** Чек-лист `CLAUDE.md` 1–14.
- [ ] **Step 4:** Коміт `docs: person attributes and inflection status`.
- [ ] **Step 5:** Після ручного приймання Частин B′–F окремим комітом видалити цей план.
