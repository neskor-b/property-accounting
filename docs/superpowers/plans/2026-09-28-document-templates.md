# Інструменти: документи з шаблонів (зріз 1) — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Сторінка «Інструменти» з першим інструментом: розмітка реального `.docx` як шаблону прямо в застосунку, генерація нових `.docx` за формою, збереження сформованих файлів у базі, відкриття їх у програмі ОС і прив'язка до картки документа.

**Architecture:** Чистий домен (`domain/document-templates`) тримає формат розмітки й усі правила; `application` — три use cases з власною транзакцією через `TransactionRunner` і порт `DocxTemplateEngine`; `infrastructure/docx` — перенесений зі спайку алгоритм над OOXML (`pizzip` + `@xmldom/xmldom`) і `docxtemplater`. Renderer бачить лише подання для розмітки й DTO; байти файлів не перетинають межу preload.

**Tech Stack:** Electron, TypeScript, better-sqlite3, Zod, React 19, Ant Design 6, TanStack Router/Query, React Hook Form; нові — `docxtemplater`, `pizzip`, `@xmldom/xmldom`.

**Spec:** `docs/superpowers/specs/2026-09-28-document-templates-design.md` (далі «дизайн»). Читати разом із цим планом; розділи дизайну позначено `Д§N`.

## Global Constraints

- Перед кодом у зоні — прочитати `docs/rules/backend.md` (домен, application, infrastructure, main, preload) або `docs/rules/renderer.md` / скіл `renderer-ui` (features, renderer).
- Гейт після кожної задачі: `pnpm typecheck && pnpm lint && pnpm test`. Тести лише бекенду, у `tests/unit` і `tests/integration` (так налаштовано `pnpm test`).
- Рівень строгості — **2** (документи й конфігурація): use case + репозиторій, власна транзакція, типізований `Result`, тести на правила.
- Кожен канал IPC: власна `z.strictObject`-схема в `src/shared/schemas.ts`, перевірка відправника через наявний `register(...)`, контракт у `src/shared/contracts.ts`, метод у `src/preload/accounting-api.ts`. Префікс каналів — `accounting:` (як у всіх наявних; у дизайні скорочено до `tools:` — правильне ім'я — `accounting:document-templates:*` і `accounting:generated-documents:*`).
- `application` ніколи не імпортує `shared`; DTO дублюються навмисно (рішення 78).
- Renderer не отримує байтів файлів і шляхів на диску; відкриття/збереження — за ідентифікатором.
- Тексти для користувача — українською, поруч із фічею.
- Реальні документи користувача (з прізвищами) **не** комітяться; тестові `.docx` будуються програмно (задача 4).
- Максимальний розмір вихідного файла шаблону — **10 МБ** (`10 * 1024 * 1024` байтів).
- Дата у згенерованому документі — `дд.мм.рррр`; автонумерація — `1.`, `2.`, …
- `SCHEMA_STAMP` не піднімається; нові таблиці — у сумісних доповненнях (`CREATE TABLE IF NOT EXISTS`), як `recordTagTables`.
- Виконуваний план після завершення видаляється окремим комітом.

## Review Focus

1. **Абзац, розбитий Word на шматки з різним форматуванням, і виділення, що починається посеред шматка** — поле має стати на місце без втрати сусіднього тексту, з форматуванням першого символу. Тест — задача 5 (`compiles a field spanning three runs…`).
2. **Той самий шаблон, у якому список виводиться і в таблиці, і в абзацах** (акт) — обидва місця беруть ті самі рядки. Тест — задача 6 (`renders one list into a table row and a paragraph repeat`).
3. **Значення з символами `{`, `}`, `<`, `&` і переносами рядків** у полях — у документі мають з'явитися буквально, не зламавши XML і не ставши мітками. Тест — задача 6 (`renders braces and xml specials literally`).
4. **Розмітка, збережена раніше, коли формат `layout` пошкоджено або невідома версія** — шаблон відкривається з типізованою помилкою, а не білим екраном. Тест — задача 2 (`parseLayout rejects unknown formatVersion`) і задача 8 (`get returns TEMPLATE_LAYOUT_INVALID for corrupt json`).
5. **Скасування діалогів** (імпорт, «Зберегти як…») — успіх зі `status: 'CANCELLED'`, нічого не записано. Тести — задача 9.

---

## Частина A — бекенд

### Task 1: Залежності й зміни специфікації

**Files:**
- Modify: `package.json`, `pnpm-lock.yaml`
- Modify: `docs/spec.md` (§1.2, §6.1, новий §8.8, §12, §14)

- [ ] **Step 1:** `pnpm add docxtemplater pizzip @xmldom/xmldom`. Перевірити ліцензії: `docxtemplater` MIT, `@xmldom/xmldom` MIT, `pizzip` «MIT OR GPL-3.0», `pako` «MIT AND Zlib».
- [ ] **Step 2:** Внести в `docs/spec.md` правки з Д§4 дослівно; §8.8 — зміст Д§5, Д§7, Д§8 у теперішньому часі (без історії й дат). У §12 — рішення Р1–Р10 з дизайну під наступними вільними номерами таблиці; окремим рядком — погодження ліцензій `pizzip` (за MIT) і `pako` (Zlib).
- [ ] **Step 3:** `pnpm typecheck && pnpm lint && pnpm test` — зелено (коду ще немає).
- [ ] **Step 4:** Коміт `docs(spec): document templates tool (§8.8), narrow §1.2/§6.1, approve licences`.

### Task 2: Домен — формат розмітки й `validateLayout`

**Files:**
- Create: `src/domain/document-templates/layout.ts` (типи, `parseLayout`, `emptyLayout`)
- Create: `src/domain/document-templates/validate-layout.ts`
- Create: `src/domain/document-templates/index.ts`
- Test: `tests/unit/document-template-layout.test.ts`

**Interfaces — Produces:**
- Типи рівно як у Д§6.2: `TemplateLayout`, `TemplateField`, `TemplateList`, `ListColumn`, `ValueKind`, `ValueSource`, `TextAddress`, `FieldMark`, `Repeat`.
- `type DocumentStructure = { paragraphs: readonly { textLength: number; location: ParagraphLocation }[]; tables: readonly { rows: readonly { cells: readonly { paragraphs: readonly number[] }[] }[] }[] }`, де `type ParagraphLocation = { kind: 'BODY' } | { kind: 'TABLE_CELL'; table: number; row: number; cell: number } | { kind: 'TEXT_BOX' }`.
- `emptyLayout(): TemplateLayout` → `{ formatVersion: 1, fields: [], lists: [], marks: [], repeats: [] }`.
- `parseLayout(json: string): Result<TemplateLayout, LayoutFormatError>`; `type LayoutFormatError = { code: 'TEMPLATE_LAYOUT_INVALID'; message: string; violations: readonly LayoutViolation[] }`.
- `validateLayout(layout: TemplateLayout, structure: DocumentStructure): Result<TemplateLayout, LayoutFormatError>`.
- `type LayoutViolation = { rule: LayoutRule; field?: string; list?: string; paragraph?: number }`, `type LayoutRule = 'RANGE_OUTSIDE_PARAGRAPH' | 'EMPTY_RANGE' | 'MARKS_OVERLAP' | 'DUPLICATE_KEY' | 'EMPTY_LABEL' | 'UNKNOWN_TARGET' | 'COLUMN_OUTSIDE_ITS_REPEAT' | 'FIELD_INSIDE_REPEAT' | 'REPEATS_OVERLAP' | 'REPEAT_OUT_OF_RANGE' | 'EXAMPLE_ROW_REMOVED' | 'REMOVED_ROW_FROM_OTHER_TABLE' | 'MULTIPLE_AUTO_NUMBER_COLUMNS' | 'LIST_WITHOUT_REPEAT' | 'AUTO_NUMBER_COLUMN_MARKED_NOWHERE'`.

«Всередині повтору»: для `TABLE_ROW` — абзаци клітинок рядка `row` таблиці `table`; для `PARAGRAPHS` — `firstParagraph..lastParagraph` включно. `LIST_WITHOUT_REPEAT` — список, на який не посилається жоден `Repeat`. `AUTO_NUMBER_COLUMN_MARKED_NOWHERE` не є порушенням, якщо колонку поставлено хоча б одним `FieldMark` — інакше автонумерація нікуди не виводиться.

- [ ] **Step 1: Write the failing tests** — по одному `it` на кожне значення `LayoutRule` (назва тесту = `rejects <RULE>`), плюс:
  - `accepts the act layout` — структура: 3 абзаци тіла + таблиця з 3 рядками по 3 клітинки; список `l1` з колонками `c1`(autoNumber) `c2` `c3`; `TABLE_ROW` на рядку 2 з `removeRows: []`; `PARAGRAPHS` 0..0 того ж `l1`; поле `f1` у абзаці 1 → `ok`.
  - `parseLayout rejects unknown formatVersion` — `'{"formatVersion":2,…}'` → `TEMPLATE_LAYOUT_INVALID`.
  - `parseLayout rejects malformed json` — `'{'` → `TEMPLATE_LAYOUT_INVALID`.
  - `validateLayout reports every violation, not the first` — дві різні порушені правила → `violations.length === 2`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/document-template-layout.test.ts` → FAIL (модуля немає).
- [ ] **Step 3:** Реалізувати. `parseLayout` — Zod-схема всередині домену заборонена? — **ні**, домен не імпортує Zod (перевірити наявні `domain/*`; якщо Zod там не вживається — ручна перевірка структури). Порушення збираються всі, не до першого.
- [ ] **Step 4:** Тест → PASS.
- [ ] **Step 5:** Коміт `feat(domain): document template layout format and validation`.

### Task 3: Домен — значення форми й дані для рендеру

**Files:**
- Create: `src/domain/document-templates/generation-values.ts`
- Modify: `src/domain/document-templates/index.ts`
- Test: `tests/unit/document-template-values.test.ts`

**Interfaces — Produces:**
- `type GenerationValues = { fields: Readonly<Record<string, string>>; lists: Readonly<Record<string, readonly Readonly<Record<string, string>>[]>> }` — усі значення рядками; дата — ISO `YYYY-MM-DD`.
- `validateGenerationValues(layout, values): Result<GenerationValues, { code: 'GENERATION_VALUES_INVALID'; message: string; keys: readonly string[] }>` — відкидає невідомі ключі полів/списків/колонок, значення автонумерованої колонки, дату не у форматі ISO календарної дати, число не за `/^-?\d+([.,]\d+)?$/`. Порожній рядок допустимий для будь-якого типу.
- `buildRenderData(layout, values): Record<string, unknown>` — кожне поле → рядок (дата → `дд.мм.рррр`, порожнє → `''`); кожен список → масив об'єктів з усіма колонками (відсутні → `''`, автонумерована → `` `${index + 1}.` ``).
- `discardUnknownValues(layout, values): { values: GenerationValues; discardedLabels: readonly string[] }` — для «Сформувати ще раз» (Д§8).

- [ ] **Step 1: Failing tests:** `formats dates as dd.mm.yyyy` (`'2026-10-10'` → `'10.10.2026'`); `numbers list rows from 1 with a dot`; `fills missing columns with empty strings`; `rejects an unknown field key`; `rejects a value for an auto-numbered column`; `rejects 2026-02-30`; `accepts empty strings for every kind`; `discardUnknownValues keeps known values and names the dropped ones`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Реалізувати.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Коміт `feat(domain): generation values and render data`.

### Task 4: Інфраструктура — фікстури `.docx` і подання для розмітки

**Files:**
- Create: `tests/support/docx-fixture.ts`
- Create: `src/infrastructure/docx/ooxml-document.ts` (завантаження zip+XML, нумерація абзаців, спільна для задач 4–5)
- Create: `src/infrastructure/docx/ooxml-marking-view.ts`
- Test: `tests/integration/docx-marking-view.test.ts`

**Interfaces — Produces:**
- `buildDocx(bodyXml: string): Buffer` (фікстура): мінімальний пакет — `[Content_Types].xml`, `_rels/.rels`, `word/document.xml` з простором імен `w`, `mc`, `wps`, `v`; `bodyXml` вставляється в `w:body`. Плюс готові фрагменти: `splitRunsParagraph` (текст «Прошу передати від Москаленка Євгенія Васильовича» у трьох `w:r`, другий — жирний, межі посеред слова), `textBoxParagraph` (напис з однаковим абзацом у `mc:Choice` і `mc:Fallback`), `twoRowHeaderTable` (2 заголовкові рядки + 3 рядки даних по 3 клітинки; у першій клітинці другого рядка даних — 2 абзаци), `emptyNumberedParagraph` (`w:numPr` + `w:pPr/w:rPr` з `w:rFonts w:ascii="Times New Roman"`, без `w:r`).
- `type MarkingViewDto = { blocks: readonly MarkingBlock[]; notices: readonly string[] }`; `type MarkingBlock = { kind: 'PARAGRAPH'; paragraph: number; align: 'left' | 'center' | 'right' | 'justify'; numbered: boolean; segments: readonly { offset: number; text: string; bold: boolean; italic: boolean; underline: boolean }[]; textBoxes: readonly (readonly MarkingBlock[])[] } | { kind: 'TABLE'; table: number; rows: readonly { cells: readonly { blocks: readonly MarkingBlock[] }[] }[] }`.
- `readMarkingView(bytes: Uint8Array): Result<{ view: MarkingViewDto; structure: DocumentStructure }, { code: 'TEMPLATE_SOURCE_UNREADABLE'; message: string }>`.
- `ooxml-document.ts`: `loadDocument(bytes)`, `listParagraphs(doc)` — усі `w:p` у порядку документа **без** тих, що мають предка `mc:Fallback`; `ownTexts(p)` — `w:t`, найближчий предок-`w:p` яких — саме `p`; `paragraphText(p)`.

- [ ] **Step 1: Failing tests:**
  - `addresses split runs so offsets rebuild the paragraph text` — конкатенація `segments[].text` === `structure`-довжина і `segments[1].bold === true`, `segments[1].offset` = довжина першого шматка.
  - `shows a text box once and numbers its paragraph` — абзац напису є рівно один раз у `textBoxes`, Fallback-копія не має номера.
  - `maps table cells to paragraph numbers` — `structure.tables[0].rows[3].cells[0].paragraphs.length === 2`.
  - `marks a numbered empty paragraph` — `numbered: true`, `segments: []`.
  - `reports headers and footers as a notice` — пакет із `word/header1.xml` → `notices` містить «Колонтитули й зноски не розмічаються».
  - `rejects bytes that are not a zip` і `rejects a zip without word/document.xml` → `TEMPLATE_SOURCE_UNREADABLE`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Реалізувати (`pizzip` + `DOMParser` з `@xmldom/xmldom`).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Коміт `feat(docx): marking view with source addresses`.

### Task 5: Інфраструктура — компіляція шаблону

**Files:**
- Create: `src/infrastructure/docx/ooxml-template-compiler.ts`
- Test: `tests/integration/docx-template-compiler.test.ts`

**Interfaces:**
- Consumes: `ooxml-document.ts` (задача 4), `TemplateLayout` (задача 2).
- Produces: `compileTemplate(bytes: Uint8Array, layout: TemplateLayout): Result<Uint8Array, { code: 'TEMPLATE_COMPILE_FAILED'; message: string }>`. Мітка поля — `{f1}`; колонки — `{c1}` усередині циклу; список — `{#l1}` / `{/l1}`.

Алгоритм (перевірено спайком, Д§3):
1. Усі адреси рахуються по **оригіналу**. Спершу поставити всі `FieldMark` (у кожному абзаці — від кінця до початку, щоб зсуви не пливли), потім повтори, потім видалення рядків/абзаців.
2. Поле `[start, end)`: пройти `ownTexts(p)` з лічильником позиції; перший `w:t`, що перетинає діапазон, отримує `ліва частина + {ключ} + права частина`; у наступних перетнутих `w:t` вирізати перетнуті символи; кожен змінений `w:t` — `xml:space="preserve"`.
3. Порожній абзац (немає `w:t`): додати `w:r` з копією `w:pPr/w:rPr` (якщо є) і `w:t` з міткою.
4. `TABLE_ROW`: кожна клітинка з `FieldMark` колонки цілком замінюється міткою в першому абзаці (зайві абзаци клітинки видаляються — позначка колонки в клітинці має діапазон на весь текст першого абзацу; решту абзаців клітинки прибирає компілятор); `{#l}` — на початок першого `w:t` першого абзацу першої клітинки, `{/l}` — у кінець останнього `w:t` останнього абзацу останньої клітинки; `removeRows` — видалити `w:tr`.
5. `PARAGRAPHS`: новий `w:p` перед першим і після останнього абзацу — копія `w:pPr` без `w:numPr`, один `w:r`/`w:t` з `{#l}` / `{/l}`; `removeParagraphs` — видалити.
6. Кожен змінений абзац усередині `mc:Choice` — після всіх змін замінити відповідний `w:txbxContent` у `mc:Fallback` того ж `mc:AlternateContent` глибокою копією з `Choice`.
7. Будь-який виняток XML/zip → `TEMPLATE_COMPILE_FAILED` (дефект).

- [ ] **Step 1: Failing tests** (перевіряють текст `word/document.xml` результату через `paragraphText`):
  - `compiles a field spanning three runs and keeps the first run's formatting` — поле на «Москаленка Євгенія Васильовича» → текст абзацу `Прошу передати від {f1}`, `w:r` з міткою має той самий `w:rPr`, що перший шматок діапазону.
  - `compiles two fields in one paragraph regardless of order in layout`.
  - `compiles a row repeat and removes example rows` — у таблиці лишаються 2 заголовкові + 1 рядок, перша клітинка починається з `{#l1}`, остання закінчується `{/l1}`, клітинка з двома абзацами тепер має один.
  - `wraps a paragraph repeat in marker paragraphs without numbering` — до й після абзацу з'явились абзаци з рівно `{#l1}` / `{/l1}`, у них немає `w:numPr`.
  - `gives a filled empty paragraph its paragraph-mark font` — новий `w:r` містить `w:rFonts w:ascii="Times New Roman"`.
  - `mirrors a text box edit into mc:Fallback`.
  - `leaves the source bytes untouched` — вхідний `Uint8Array` байт-у-байт той самий після виклику.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Реалізувати.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Коміт `feat(docx): compile marked source into a docxtemplater template`.

### Task 6: Інфраструктура — рендер і рушій

**Files:**
- Create: `src/application/ports/docx-template-engine.ts`
- Create: `src/infrastructure/docx/docxtemplater-renderer.ts`
- Create: `src/infrastructure/docx/ooxml-docx-template-engine.ts`
- Test: `tests/integration/docx-template-engine.test.ts`

**Interfaces — Produces:**
```ts
export interface DocxTemplateEngine {
  readMarkingView(bytes: Uint8Array): Result<{ view: MarkingViewDto; structure: DocumentStructure }, TemplateSourceError>;
  compile(bytes: Uint8Array, layout: TemplateLayout): Result<Uint8Array, TemplateCompileError>;
  inspect(templateBytes: Uint8Array): Result<void, TemplateCompileError>;
  render(templateBytes: Uint8Array, data: Record<string, unknown>): Result<Uint8Array, TemplateCompileError>;
}
```
`MarkingViewDto` для порту визначається в `application/ports/docx-template-engine.ts` (задача 4 імпортує тип звідти — перенести визначення сюди й підключити в задачі 6). `TemplateSourceError` = `{ code: 'TEMPLATE_SOURCE_UNREADABLE'; message }`; `TemplateCompileError` = `{ code: 'TEMPLATE_COMPILE_FAILED'; message }`.
- `OoxmlDocxTemplateEngine implements DocxTemplateEngine`. `render`: `new Docxtemplater(new PizZip(bytes), { paragraphLoop: true, linebreaks: true, nullGetter: () => '' })`, `render(data)`, `generate({ type: 'uint8array', compression: 'DEFLATE' })`. `inspect` — `InspectModule`, успіх, якщо конструктор не кинув.

- [ ] **Step 1: Failing tests** (повний ланцюг «view → layout → compile → render»):
  - `renders one list into a table row and a paragraph repeat` — 3 рядки даних у таблиці й 3 окремі абзаци «пункт …».
  - `renders a numbered paragraph repeat as separate paragraphs` — 3 абзаци, кожен із `w:numPr`.
  - `renders braces and xml specials literally` — значення `'{x} <a> & "b"'` з'являється в тексті буквально, `document.xml` парситься.
  - `renders multiline text with line breaks` — `'a\nb'` → `w:br` між `a` і `b`.
  - `renders empty values as nothing`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Реалізувати. **Step 4:** PASS.
- [ ] **Step 5:** Коміт `feat(docx): docxtemplater renderer behind DocxTemplateEngine`.

### Task 7: Схема й репозиторії

**Files:**
- Modify: `src/infrastructure/database/create-schema.ts` — `documentTemplateTables` (SQL з Д§6.1) у гілці «штамп збігається» поруч із `recordTagTables` і в `baseline`.
- Create: `src/application/ports/document-template-repository.ts`
- Create: `src/infrastructure/database/sqlite-document-template-repository.ts`
- Create: `src/infrastructure/database/sqlite-generated-document-repository.ts`
- Test: `tests/integration/document-template-repositories.test.ts`; доповнити `tests/integration/database-schema.test.ts`.

**Interfaces — Produces** (усі записувальні методи беруть `transaction`, як `RecordTagRepository`; читальні — теж, щоб жити в тій самій транзакції use case):
```ts
export type StoredTemplate = { id: string; name: string; sourceFileName: string; sourceBytes: Uint8Array; sourceSha256: string; layoutJson: string; createdAt: string; updatedAt: string };
export type TemplateSummary = Omit<StoredTemplate, 'sourceBytes' | 'layoutJson'> & { fieldCount: number; listCount: number; generatedCount: number };
export interface DocumentTemplateRepository<T> {
  insert(input: { transaction: T; template: Omit<StoredTemplate, 'createdAt' | 'updatedAt'> }): StoredTemplate;
  find(input: { transaction: T; id: string }): StoredTemplate | null;
  list(input: { transaction: T }): readonly TemplateSummary[];
  saveLayout(input: { transaction: T; id: string; layoutJson: string; fieldCount: number; listCount: number }): void;
  rename(input: { transaction: T; id: string; name: string }): void;
  delete(input: { transaction: T; id: string }): void;
}
export type StoredGeneratedDocument = { id: string; templateId: string | null; templateName: string; documentId: string | null; title: string; fileName: string; fileBytes: Uint8Array; inputValuesJson: string; createdAt: string; updatedAt: string };
export type GeneratedDocumentSummary = Omit<StoredGeneratedDocument, 'fileBytes' | 'inputValuesJson'> & { documentLabel: string | null };
export type GeneratedDocumentSearch = { query: string; templateId?: string; documentId?: string; limit: number; offset: number };
export interface GeneratedDocumentRepository<T> {
  insert(...): StoredGeneratedDocument; find(...): StoredGeneratedDocument | null;
  list(input: { transaction: T; search: GeneratedDocumentSearch }): { items: readonly GeneratedDocumentSummary[]; total: number };
  rename(...): void; setDocument(input: { transaction: T; id: string; documentId: string | null }): void; delete(...): void;
  documentExists(input: { transaction: T; documentId: string }): boolean;
}
```
`fieldCount`/`listCount` — окремі стовпці не потрібні: рахувати в `list` з `json_array_length(layout, '$.fields')`. (Тоді `saveLayout` бере лише `layoutJson`; прибрати два параметри.) `documentLabel` — `тип + номер` документа через `LEFT JOIN`, як у списках документів. Ідентифікатори — `randomUUID`, час — ISO, через інжектований `system` як у `SqliteDocumentRepository`.

- [ ] **Step 1: Failing tests:** `stores source bytes unchanged`; `lists templates with field, list and generated counts`; `deleting a template keeps generated documents with a null template`; `deleting a document unlinks generated documents` (видалити документ прямим `DELETE` після задачі видалення документів); `searches generated documents by title and filters by template and document`; `schema adds the tables to an existing stamped database` (відкрити базу, створену до змін, — таблиці з'явились, штамп той самий).
- [ ] **Step 2–4:** FAIL → реалізація → PASS.
- [ ] **Step 5:** Коміт `feat(db): document template and generated document storage`.

### Task 8: Use cases

**Files:**
- Create: `src/application/use-cases/document-templates/manage-document-templates.ts`
- Create: `src/application/use-cases/document-templates/generate-document.ts`
- Create: `src/application/use-cases/document-templates/manage-generated-documents.ts`
- Modify: `docs/rules/backend.md` §2 — додати `application/use-cases/document-templates/*` до рядка рівня 2.
- Test: `tests/unit/document-templates.test.ts` (фейковий рушій і in-memory репозиторії), `tests/integration/document-templates-flow.test.ts` (справжні SQLite + рушій).

**Interfaces — Produces:**
- `ManageDocumentTemplates`:
  - `import(input: { fileName: string; bytes: Uint8Array }): Promise<Result<{ id: string }, TemplateFailure>>` — `.docx` за розширенням (регістронезалежно), інакше `TEMPLATE_SOURCE_NOT_DOCX` з повідомленням «Підтримуються лише файли .docx. Збережіть документ у Word як .docx»; > 10 МБ → `TEMPLATE_SOURCE_TOO_LARGE`; `readMarkingView` має пройти; назва — ім'я файла без розширення; `layout = emptyLayout()`.
  - `get(id): Promise<Result<{ template: TemplateSummary; layout: TemplateLayout; view: MarkingViewDto }, TemplateFailure>>`.
  - `saveLayout(input: { id: string; layout: TemplateLayout }): Promise<Result<void, TemplateFailure>>` — `readMarkingView` → `validateLayout` → `compile` → `inspect` → запис.
  - `rename({ id, name })` — назва після `trim()` непорожня, ≤ 200 символів; `delete(id)`; `readOriginal(id): Promise<Result<{ fileName: string; bytes: Uint8Array }, TemplateFailure>>`; `list()`.
- `GenerateDocument.generate(input: { templateId: string; values: GenerationValues; title: string; documentId: string | null }): Promise<Result<{ id: string; fileName: string }, TemplateFailure>>` — одна транзакція: знайти шаблон → `parseLayout` → `validateGenerationValues` → `buildRenderData` → `compile` → `render` → `documentExists` (якщо `documentId`) → `insert`. `fileName` = назва з заміною `/\\:*?"<>|` на `_` + `.docx`.
- `ManageGeneratedDocuments`: `list(search)`, `rename({ id, title })`, `link({ id, documentId })`, `unlink(id)`, `delete(id)`, `readFile(id): Promise<Result<{ fileName; bytes }, …>>`, `getValues(id): Promise<Result<{ templateId: string | null; values: GenerationValues; discardedLabels: readonly string[] }, …>>` (для «Сформувати ще раз»; `discardUnknownValues` проти поточного layout шаблону).
- `type TemplateFailure` — union кодів із Д§10 + `STORAGE_FAILURE`.

- [ ] **Step 1: Failing tests (unit, фейки):** `import rejects .doc with the save-as hint`; `import rejects files over 10 MB`; `saveLayout does not store a layout the engine cannot inspect`; `saveLayout returns violations with addresses`; `generate stores the rendered bytes with a template name snapshot`; `generate rejects a missing document id`; `generate does not store anything when rendering fails`; `get returns TEMPLATE_LAYOUT_INVALID for corrupt json`; `getValues drops values of removed fields and names them`.
- [ ] **Step 2: Failing test (integration):** `imports, marks, generates and reads back a docx` — фікстура з задачі 4 → `import` → `saveLayout` з полем і повтором → `generate` → `readFile` → текст містить введене значення.
- [ ] **Step 3–4:** реалізація → PASS.
- [ ] **Step 5:** Коміт `feat(app): document template use cases`.

### Task 9: `main`, IPC, preload

**Files:**
- Create: `src/main/read-only-copies.ts` — відкриття копії «лише для читання».
- Create: `src/main/register-document-template-ipc.ts` — 15 каналів окремим модулем (`register-ipc.ts` уже 450+ рядків); експортувати з `register-ipc.ts` потрібні `register` і `command`-фабрику або передати їх параметром.
- Modify: `src/main/register-ipc.ts` (`IpcServices` + виклик реєстрації), `src/main/composition-root.ts` (сервіси, можливості, прибирання теки на старті), `src/shared/ipc/channels.ts`, `src/shared/schemas.ts`, `src/shared/contracts.ts`, `src/preload/accounting-api.ts`.
- Test: `tests/unit/read-only-copies.test.ts`, `tests/integration/ipc-handlers.test.ts`.

**Interfaces — Produces:**
- `createReadOnlyCopies(access: { root: string; writeFile(path: string, bytes: Uint8Array): void; makeReadOnly(path: string): void; removeDirectory(path: string): void; openFile(path: string): Promise<string>; revealFile(path: string): void; createId(): string }): { open(input: { fileName: string; bytes: Uint8Array }): Promise<{ status: 'OPENED' | 'REVEALED' }>; clear(): void }` — шлях `join(root, createId(), fileName)`, права `0o444`; `openFile` повертає порожній рядок при успіху (контракт `shell.openPath`), інакше `revealFile`. `root = join(app.getPath('userData'), 'opened')`; `clear()` — на старті.
- Можливості в `RegisterIpcHandlersInput`: `chooseTemplateSource(): Promise<{ fileName: string; bytes: Uint8Array } | null>` (`dialog.showOpenDialog`, фільтр `{ name: 'Документ Word', extensions: ['docx', 'doc'] }` — `.doc` видно, щоб use case пояснив, що робити), `chooseGeneratedDestination(suggestedFileName: string): Promise<string | null>`, `writeFile(path, bytes)`, `openReadOnlyCopy`.
- Канали (`ipcChannels`): `documentTemplateList`, `documentTemplateGet`, `documentTemplateImport`, `documentTemplateSaveLayout`, `documentTemplateRename`, `documentTemplateDelete`, `documentTemplateOpenOriginal`, `generatedDocumentGenerate`, `generatedDocumentList`, `generatedDocumentGetValues`, `generatedDocumentRename`, `generatedDocumentLink`, `generatedDocumentUnlink`, `generatedDocumentDelete`, `generatedDocumentOpen`, `generatedDocumentSaveAs` → рядки `accounting:document-templates:<дія>` / `accounting:generated-documents:<дія>`.
- Імпорт і «Зберегти як…» повертають `{ status: 'CREATED', id } | { status: 'SAVED', filePath } | { status: 'CANCELLED' }`.
- Контракт `AccountingApi['documentTemplates']` і `AccountingApi['generatedDocuments']` — методи 1:1 з каналами; DTO дзеркалять типи задач 2, 4, 7, 8 без `Uint8Array`. `saveLayout` — Zod-схема `templateLayoutSchema` у `shared/schemas.ts` за Д§6.2 (`strictObject` на кожному рівні, `formatVersion: z.literal(1)`, `source: z.strictObject({ kind: z.literal('MANUAL') })`).
- `PublicErrorCode` — нові коди з Д§10; `TEMPLATE_LAYOUT_INVALID` передає `violations` так само, як `DOCUMENT_HAS_OPERATIONS` передає `operationCount` у `publicResult`.

- [ ] **Step 1: Failing tests:** `read-only copy is written under a fresh directory and made read-only`; `falls back to reveal when the OS cannot open`; в `ipc-handlers.test.ts` — для кожного нового каналу рядок у наявній таблиці перевірок (виклик сервісу, `strictObject` відкидає зайве поле, чужий відправник); `import returns CANCELLED when the dialog is dismissed and stores nothing`; `save-as returns CANCELLED and writes nothing`; `layout violations reach the renderer with their addresses`.
- [ ] **Step 2–4:** FAIL → реалізація → PASS. Повний гейт.
- [ ] **Step 5:** Коміт `feat(ipc): document template and generated document channels`.

---

## Частина B — екран розмітки

### Task 10: Каталог інструментів і список шаблонів

**Files:**
- Modify: `src/renderer/lib/navigation-item.ts` (`'tools'` у `NavigationSectionKey`), `src/renderer/app/navigation-items.ts` (у `utilityNavigationItems` після `dataNavigationItem`), `src/renderer/app/router.tsx`.
- Create: `src/features/tools/{index.ts,routes.tsx,pages/ToolsPage/*}` — каталог: картки з назвою, описом, `Link`. Перелік карток — константа фічі `tools` з одним записом «Документи з шаблонів» → `/tools/document-templates`, опис «Розмітьте свій документ один раз — і формуйте нові, заповнюючи форму».
- Create: `src/features/document-templates/{index.ts,routes.tsx}`, `model/document-templates-search.ts` (Zod: `tab: 'templates' | 'generated'` за замовчуванням `templates`, `query`, `templateId`, `page`), `api/document-template-api.ts` (query/mutation-хуки; ключі приватні; експорт `invalidateGeneratedDocuments`), `pages/DocumentTemplatesPage/*`, `ui/TemplateTable/*`.

- [ ] **Step 1:** Маршрути `/tools`, `/tools/document-templates`, `/tools/document-templates/$templateId`, `/tools/document-templates/$templateId/generate` (дві останні — заглушки-сторінки з `Page`, наповнюються в задачах 11–14); `staticData: { sectionKey: 'tools', screenLabel }` — «Документи з шаблонів», «Розмітка шаблону», «Формування документа».
- [ ] **Step 2:** Вкладка «Шаблони»: таблиця (назва, полів/списків, змінено), дії з Д§8 (крім «Сформувати» — посилання на маршрут), «Новий шаблон» у `Page.actions` → `import` → при `CREATED` перехід на `/tools/document-templates/$templateId`; при помилці — `failureNotification`. Порожній стан за Д§8. Видалення — `Popconfirm` з кількістю сформованих.
- [ ] **Step 3:** `pnpm typecheck && pnpm lint`; ручна перевірка: пункт меню підсвічується на всіх чотирьох маршрутах; імпорт `.doc` показує підказку; імпорт `.docx` відкриває порожній екран розмітки; перейменування й видалення працюють.
- [ ] **Step 4:** Коміт `feat(tools): tools catalog and template list`.

### Task 11: Аркуш і поля

**Files:**
- Create: `src/features/document-templates/model/layout-draft.ts` — чистий редьюсер чернетки розмітки: `type LayoutDraftAction = { type: 'ADD_FIELD'; label; kind; marks: TextAddress[] } | { type: 'ADD_MARKS'; target; marks } | { type: 'REMOVE_MARK'; at } | { type: 'UPDATE_FIELD'; key; label; kind } | { type: 'REMOVE_FIELD'; key } | { type: 'REORDER'; section: 'fields' | 'lists'; from; to } | …` (повтори — задача 12); генерує ключі `f<n>`, `l<n>`, `c<n>` — наступний вільний номер.
- Create: `src/features/document-templates/model/selection-address.ts` — `selectionToAddress(selection: Selection): { ok: true; at: TextAddress } | { ok: false; reason: 'MULTIPLE_PARAGRAPHS' | 'OVERLAPS_MARK' | 'EMPTY' }` за `data-paragraph` / `data-offset` (адреса = `data-offset` сегмента + зсув у текстовому вузлі); `findSameText(view, text, excluding): TextAddress[]`.
- Create: `ui/MarkingSheet/*` (рендер `MarkingBlock` у «аркуш»: сегменти як `span[data-paragraph][data-offset]`, розмічені діапазони — підсвітка з підписом поля, клік → меню «Змінити поле» / «Зняти розмітку»), `ui/SelectionToolbar/*`, `ui/FieldDialog/*` (підпис, тип, «Позначити всі такі самі фрагменти (ще N)»), `ui/LayoutPanel/*` (поля й списки, перетягування, кількість місць).
- Create: `pages/TemplateMarkingPage/*` — `useQuery(get)`, стан чернетки (`useReducer`), шапка: назва (редагована → `rename`), «Зберегти».

- [ ] **Step 1:** Реалізувати; стилі — CSS Module поруч, кольори з токенів теми.
- [ ] **Step 2:** `pnpm typecheck && pnpm lint`.
- [ ] **Step 3:** Ручна перевірка на заявці користувача: 8 полів із таблиці спайку (Д§3), зокрема «Роман ЛАТЮК» у написі й «Роману ЛАТЮКУ» через два шматки; «Позначити всі такі самі» знаходить повтори; виділення через два абзаци дає пояснення в плашці; перетин із розміченим — теж.
- [ ] **Step 4:** Коміт `feat(document-templates): marking sheet and fields`.

### Task 12: Повтори, збереження, незбережені зміни

**Files:**
- Modify: `model/layout-draft.ts` — дії `ADD_ROW_REPEAT { table; row; list: { key } | { label }; columns: { cell: number; label: string; autoNumber: boolean }[]; removeRows }`, `ADD_PARAGRAPH_REPEAT { firstParagraph; lastParagraph; list; removeParagraphs }`, `REMOVE_REPEAT`; колонка клітинки — `FieldMark` на весь текст першого абзацу клітинки.
- Create: `ui/RepeatRowDialog/*`, `ui/RepeatParagraphsDialog/*`; у `MarkingSheet` — кнопка «⟳ Повторювати рядок» при наведенні, закреслення прибраних рядків/абзаців, смужка списку.
- Modify: `ui/FieldDialog` — якщо виділення всередині повтору, вікно пропонує колонки списку замість полів.
- Modify: `pages/TemplateMarkingPage` — `saveLayout`; `TEMPLATE_LAYOUT_INVALID` → підсвітка порушень у панелі й на аркуші за `violations`; блокування виходу з незбереженими змінами (`useBlocker` TanStack Router + `Modal.confirm`).

Типові значення вікна рядка (Д§7): підпис колонки — текст клітинки того ж індексу в найближчому рядку вище, що має непорожній текст у цій клітинці; `removeRows` — сусідні рядки нижче й вище зразка з тією ж кількістю клітинок, до першого рядка з іншою кількістю; колонка з текстом, що збігається з `/^\d+\.?$/`, — `autoNumber: true`.

- [ ] **Step 1:** Реалізувати.
- [ ] **Step 2:** `pnpm typecheck && pnpm lint`.
- [ ] **Step 3:** Ручна перевірка на акті користувача: рядок таблиці → список «Позиції майна» з 11 колонками, підписи з заголовка, «№ з/п» з автонумерацією, 7 рядків-прикладів позначені; абзаци «пункт 2…8» → той самий список, поля в абзаці «пункт 2» беруть наявні колонки; збереження проходить; перезавантаження екрана показує ту саму розмітку; вихід без збереження питає.
- [ ] **Step 4:** Коміт `feat(document-templates): row and paragraph repeats, save`.

---

## Частина C — генерація і сформовані документи

### Task 13: Форма генерації

**Files:**
- Create: `model/generation-form-schema.ts` — Zod-схема з опису шаблону (`buildGenerationSchema(layout)`), значення форми → `GenerationValuesDto`.
- Create: `ui/GenerationForm/*` — поля за Д§8, список — редагована таблиця (додати/видалити/вгору/вниз; автонумерація лише показується), «Назва документа», попередження «Не заповнено: …», «Сформувати». Приймає `onGenerated(result)`; маршруту не читає (його використовує і сторінка, і вікно на картці документа).
- Create: `pages/GenerateDocumentPage/*` — `from` у search-параметрах → `getValues` → початкові значення + попередження про відкинуті; після успіху — сповіщення «Документ сформовано» з «Відкрити» / «Зберегти як…» і перехід на `?tab=generated`.

- [ ] **Step 1:** Реалізувати.
- [ ] **Step 2:** `pnpm typecheck && pnpm lint`.
- [ ] **Step 3:** Ручна перевірка: заявка з 3 позиціями й акт з 3 позиціями формуються; «Відкрити» відкриває у Word копію лише для читання (спроба «Зберегти» у Word пропонує «Зберегти як»); результат збігається з тим, що дав спайк (Д§3).
- [ ] **Step 4:** Коміт `feat(document-templates): generation form`.

### Task 14: Вкладка «Сформовані документи» і прив'язка

**Files:**
- Create: `ui/GeneratedDocumentTable/*`, `ui/LinkDocumentDialog/*` (поле вибору документа — `BasisDocumentSelect` з `features/documents/index.ts`, якщо його API дозволяє вибір будь-якого документа; інакше — `SearchSelect` з `useDocumentOptionSource`, експортованим тим самим `index.ts` з коментарем-обґрунтуванням, як у наявних експортах).
- Modify: `pages/DocumentTemplatesPage` — вкладка `generated`: пошук, фільтр шаблону (search-параметри), таблиця з колонками й діями Д§8.

- [ ] **Step 1:** Реалізувати; «Перейменувати» — `Modal` з однією формою; «Видалити» — `Popconfirm`.
- [ ] **Step 2:** `pnpm typecheck && pnpm lint`.
- [ ] **Step 3:** Ручна перевірка: пошук і фільтр переживають перехід на картку документа й назад (стрілки історії); прив'язка показує документ у колонці; видалений шаблон — «(шаблон видалено)»; «Сформувати ще раз» з видаленим полем показує попередження.
- [ ] **Step 4:** Коміт `feat(document-templates): generated documents tab and linking`.

### Task 15: Секція на картці документа

**Files:**
- Create: `ui/DocumentGeneratedFilesSection/*` — проп лише `documentId`; список (`generatedDocumentList({ documentId })`), дії «Відкрити», «Зберегти як…», «Відв'язати»; кнопка «Сформувати з шаблону» → вибір шаблону (`Select` зі списку шаблонів) → `Modal` з `GenerationForm` і `documentId`; після успіху — інвалідація списку секції.
- Modify: `src/features/document-templates/index.ts` — експорт `DocumentGeneratedFilesSection` з коментарем, чому (як `BasisDocumentSelect`).
- Modify: `src/features/documents/ui/DocumentCardTabs/*` або `pages/DocumentCardPage` — секція після вкладок, перед небезпечною зоною видалення.
- Modify: `docs/status.md` — рядки бекенду (нові use cases, кількість каналів +16), рендерера (екран «Інструменти», секція на картці), дата звірки, рахунок тестів.

- [ ] **Step 1:** Реалізувати.
- [ ] **Step 2:** Повний гейт `pnpm typecheck && pnpm lint && pnpm test`.
- [ ] **Step 3:** Ручна перевірка: з картки документа «Акт приймання» сформувати акт → файл у секції; видалити документ без операцій (фіча видалення документа) → файл лишився у «Сформованих» без прив'язки. Чек-лист «Before marking a step complete» з `CLAUDE.md`, особливо пункти 2, 3, 12, 13.
- [ ] **Step 4:** Коміт `feat(documents): generated files section on the document card`; окремим комітом — видалити цей план.
