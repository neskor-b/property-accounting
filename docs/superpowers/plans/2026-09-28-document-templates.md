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

- [ ] **Step 1: Тести.** Unit: `hasTemplateField` для форми `{ fields: ['ПІБ'], lists: [{ name: 'Позиції', columns: ['Назва'] }] }` → `true` для `{list:null,name:'ПІБ'}` і `{list:'Позиції',name:'Назва'}`; `false` для `{list:null,name:'Назва'}`, `{list:'Позиції',name:'ПІБ'}`, `{list:'Інше',name:'Назва'}`. Integration (репозиторій): `keeps a field and a column with the same name apart` — `DATE` для `{null,'Назва'}` і `INVENTORY_NAME` для `{'Позиції','Назва'}` читаються обидва; `saving TEXT removes the setting`; `stores kinds for literal mark names` — `__proto__`, `ПІБ командира`; `deleting a template deletes its field kinds` (рядків у таблиці 0). Схема: додати `document_template_field_kinds` у перелік таблиць (за алфавітом) і в тест `adds document template tables to an existing stamped database` (дропнути й переконатися, що таблиця повертається, штамп той самий); `INSERT` з `kind = 'TEXT'` або `'FOO'` падає на `CHECK`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/document-template-form.test.ts tests/integration/document-template-repositories.test.ts tests/integration/database-schema.test.ts` — FAIL.
- [ ] **Step 3: Реалізація.** Таблиця:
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
- [ ] **Step 4:** Ті самі тести — PASS; `pnpm typecheck`.
- [ ] **Step 5:** Коміт `feat(document-templates): store field kinds per template`.

### Task 19: Use case, канал, preload

**Files:**
- Modify: `src/application/use-cases/document-templates/manage-document-templates.ts`
- Modify: `src/shared/schemas.ts`, `src/shared/contracts.ts`, `src/shared/ipc/channels.ts`, `src/main/register-document-template-ipc.ts`, `src/preload/accounting-api.ts`
- Test: `tests/integration/document-templates-flow.test.ts`, `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: Task 18.
- Produces (use case): `setFieldKind(input: { templateId: string; list: string | null; name: string; kind: TemplateFieldKind }): Promise<Result<void, TemplateFailure>>`; `get(id)` повертає `{ template, form, fieldKinds: readonly TemplateFieldKindSetting[] }`. Нова помилка в `TemplateFailure`: `{ code: 'TEMPLATE_FIELD_NOT_FOUND'; message: 'Такого поля немає в шаблоні' }`.
- Produces (shared): `templateFieldKindSchema = z.enum([...10 типів])`, `type TemplateFieldKind = z.infer<…>`; `documentTemplateSetFieldKindRequestSchema = z.strictObject({ id: identifierSchema, list: z.string().min(1).nullable(), name: z.string().min(1), kind: templateFieldKindSchema })`; `TemplateFieldKindDto = { readonly list: string | null; readonly name: string; readonly kind: Exclude<TemplateFieldKind, 'TEXT'> }`; `DocumentTemplateDetailsDto` отримує `readonly fieldKinds: readonly TemplateFieldKindDto[]`; `AccountingApi['documentTemplates'].setFieldKind(request: { readonly id: string; readonly list: string | null; readonly name: string; readonly kind: TemplateFieldKind }): Promise<Result<void>>`; канал `documentTemplateSetFieldKind: 'accounting:document-templates:set-field-kind'`.

- [ ] **Step 1: Тести.** Flow: `sets, reads and resets a field kind` — після імпорту `{ПІБ}` + `{#Рядки}{Назва}{/Рядки}`: `setFieldKind` `RESPONSIBLE_PERSON` для `ПІБ` і `INVENTORY_NAME` для `Рядки/Назва` → `get` повертає обидва; `TEXT` для `ПІБ` → лишається тільки другий; `updatedAt` шаблону не змінився. `rejects a kind for a missing template or mark` — неіснуючий шаблон → `TEMPLATE_NOT_FOUND`; `{list:null,name:'Назва'}` → `TEMPLATE_FIELD_NOT_FOUND`; рядків у таблиці 0. IPC: рядок у таблиці маршрутизації (`{ id:'t1', list:null, name:'ПІБ', kind:'DATE' }` → `setFieldKind` з `{ templateId:'t1', list:null, name:'ПІБ', kind:'DATE' }`); відмова на `kind:'FOO'`, `name:''`, `list:''` і зайвому полі; рядок у тесті preload (рядок ~798).
- [ ] **Step 2:** `pnpm vitest run tests/integration/document-templates-flow.test.ts tests/integration/ipc-handlers.test.ts` — FAIL.
- [ ] **Step 3: Реалізація.** `setFieldKind` в одній транзакції: `find` → `readForm(sourceBytes)` → `hasTemplateField` → `saveFieldKind`. Хендлер мапить `id` → `templateId`. Тип `TemplateFieldKind` з `shared` має бути присвоюваним доменному — перевіряє TypeScript у хендлері, окремого маппера не писати.
- [ ] **Step 4:** Тести — PASS; повний гейт `pnpm typecheck && pnpm lint && pnpm test`.
- [ ] **Step 5:** Коміт `feat(document-templates): set-field-kind channel`.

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

- [ ] **Step 1:** Реалізувати.
- [ ] **Step 2:** Перевірити відсутність циклу: `grep -rn "document-templates" src/features/references src/features/inventory` — порожньо.
- [ ] **Step 3:** `pnpm typecheck && pnpm lint`.
- [ ] **Step 4:** Ручна перевірка: ввести кілька значень → змінити тип іншого поля → введене лишилось; «Відповідальна особа» пропонує активних осіб і приймає довільний текст; «Дата» вставляє `01.10.2026`, текст правиться; перезапуск застосунку — типи збережені; та сама форма з картки документа (модалка) показує ті самі типи.
- [ ] **Step 5:** Коміт `feat(document-templates): field kind button, date and reference inputs`.

### Task 21: Рендерер — «Вибрати майно»

**Files:**
- Modify: `model/template-field-kinds.ts` — `inventoryValue(item: InventorySummaryDto, kind: InventoryFieldKind): string` (`name`, `inventoryNumber`, `unit`, `formatPrintPrice(unitPriceMinor)`); `formatPrintPrice(minorUnits: number): string` — цілочисельне розбиття як у `renderer/lib/utils/format-hryvnia.ts`, без валюти.
- Create: `ui/GenerationForm/InventoryPickButton.tsx` — props `{ label: string; onPick: (item: InventorySummaryDto) => void }`; `Button` з `DatabaseOutlined` і `aria-label={label}` (у секції полів — ще й текст «Вибрати майно»); `Modal title="Вибрати майно"` з `InventoryItemSelect` (стан `inventoryItemId` у `useState`, `selectedItem` з `useInventorySummariesQuery([id])` — обидва з `features/inventory`), «Вставити» неактивна, поки зведення не завантажене.
- Modify: `GenerationForm.tsx` — `fillFieldsFromInventory(item)` і `fillRowFromInventory(listIndex, rowIndex, item)` через `setValue(…, { shouldDirty: true })` для кожної позиції з `isInventoryKind`; решта позицій не змінюється.
- Modify: `GenerationFieldsCard.tsx` — `InventoryPickButton` у `extra` картки, лише якщо є поле з типом майна; `GenerationListTable.tsx` — у колонці дій рядка, лише якщо є колонка з типом майна (`label={`Вибрати майно для рядка ${rowIndex + 1}`}`); ширину колонки дій збільшити під четверту кнопку.

- [ ] **Step 1:** Реалізувати.
- [ ] **Step 2:** `pnpm typecheck && pnpm lint`.
- [ ] **Step 3:** Ручна перевірка: список із колонками «Назва», «Інв. №», «Од.», «Ціна», «Кількість» — після «Вибрати майно» заповнені перші чотири, «Кількість» не зачеплена; ціна `1 234,56`; повторний вибір перезаписує колонки майна.
- [ ] **Step 4:** Ручна перевірка Review Focus 5: деактивувати особу — її немає в підказках, введений текст лишився; змінити назву картки майна — раніше сформований файл відкривається зі старою назвою.
- [ ] **Step 5:** Коміт `feat(document-templates): fill inventory columns from an inventory card`.

### Task 22: Документація й приймання

**Files:**
- Modify: `docs/status.md` — рядок §8.8 (типи полів, новий канал — 16 каналів), дата звірки, рахунок тестів після повного гейту.
- Modify: `src/features/document-templates/ui/MarkupHelp/MarkupHelp.tsx` — одне речення: «Тип поля (дата, довідник, майно) задається кнопкою біля поля на формі формування, не у Word.»

- [ ] **Step 1:** Оновити документи.
- [ ] **Step 2:** Повний гейт `pnpm typecheck && pnpm lint && pnpm test`.
- [ ] **Step 3:** Чек-лист «Before marking a step complete» з `CLAUDE.md` (пункти 1–3, 7, 9, 10, 13, 14).
- [ ] **Step 4:** Коміт `docs: field kinds status`.
- [ ] **Step 5:** Після ручного приймання Частин B′–D окремим комітом видалити цей план (замінює крок 4b Task 17).
