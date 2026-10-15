# Звірка з відомістю та імпорт з Excel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Два інструменти в `/tools`: «Звірка з відомістю» (`/tools/excel-reconcile`, лише читання) і «Імпорт з Excel» (`/tools/excel-import`, створює картки й проведені надходження зі звіркою як кроком), для таблиць `.xlsx` довільної форми зі співставленням колонок в інтерфейсі.

**Architecture:** Новий бекенд-модуль `excel-import` у стандартному шляху (`shared/excel-import` → `domain/excel-import` → `application/excel-import` → `infrastructure/excel-import` і `infrastructure/database/excel-import` → `main/modules/excel-import.ts`). Уся логіка рішень — чисті функції домену: розбір чисел, збіг рядка файла з карткою (одна функція для обох інструментів), `reconcileStatement`, `resolveImport`. Чотири канали IPC: `inspect`, `reconcile`, `preview`, `commit`; файл перечитує main, рядки таблиці через renderer не ходять. `commit` — один use case в одній транзакції; для цього створення картки й проведення операції виносяться у функції, що працюють у переданій транзакції. Renderer — фіча `excel-import` з двома сторінками, що ділять частини `ui`.

**Tech Stack:** TypeScript, Zod 4, Vitest, `read-excel-file` 9.3.12 (MIT, лише `infrastructure`), better-sqlite3, React 19, Ant Design 6, React Hook Form, TanStack Router/Query.

**Spec:** `docs/superpowers/specs/2026-10-15-excel-import-design.md` (з правками Task 1 у `docs/spec.md`), `docs/architecture.md` рішення 66.

## Global Constraints

- Цілі числа: ціна — копійки, кількість ×1000; жодної float-арифметики в `domain`, `application`, `infrastructure`. Текст клітинки розбирається цілими кроками, не `parseFloat`.
- Файл `.xlsx` до 10 МБ (`maxImportFileBytes = 10 * 1024 * 1024`), до 5000 рядків даних (`maxImportRows`), заголовки в перших 15 рядках (`maxHeaderRow`), у відповіді `inspect` п'ять рядків прикладу (`sampleRowCount`).
- Комміт-повідомлення закінчуються рядком `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Ліцензії залежностей: лише MIT і Unlicense. `read-excel-file` 9.3.12 — MIT; нових залежностей, крім неї, немає.
- Кожен канал IPC: власний контракт, `z.strictObject`, перевірка відправника (дає `handle`). Шлях файла приймається лише той, який видав сам main у цьому сеансі.
- Очікувані відмови — типізований `Result` зі стабільним кодом; `null` не сигналізує помилку. Повернений `Result` помилки транзакцію **не відкочує**: після першого запису будь-яка відмова в `commit` кидає `ImportRollback`, який use case перетворює на `Result`.
- Рядки інтерфейсу українською, коментарі англійською (цитати в «…», тест `comment-language` це перевіряє). Кожен новий експортований модуль має англомовний interface comment, написаний до тіла.
- Модульного змінного стану немає; перелік обраних файлів сеансу живе в замиканні `createExcelImportModule`.
- Тести бекенду лежать у `tests/unit` і `tests/integration` (саме їх запускає `pnpm test`), імпорти з `../../src/...`. Renderer автотестів не має.
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test`.
- Перед кодом у `src/features/**` і `src/renderer/**` прочитати `docs/rules/renderer.md`; перед кодом в інших зонах — `docs/rules/backend.md`.
- Робота йде на гілці `feat/excel-import`.

## Review Focus

- Число з дробом, що не вкладається в копійки чи тисячні (`12,345` у ціні, `0,0001` у кількості, `1e+21`): помилка рядка з показом тексту, а не мовчазне округлення (Task 2).
- Той самий номер у файлі двічі з різною ціною: проблема «суперечить попередньому рядку», а не мовчазне злиття чи перезапис (Task 6).
- Файл каже 20, облік 10: «привести до файла» дає різницю 10, а не 20 і не 30 (Task 6); повторний імпорт того самого файла з політикою за замовчуванням не пише нічого (Task 10).
- «Привести до файла» там, де тримач має частки в експлуатації: списання не лізе в частки з датою введення, а рядок лишається з поясненням (Tasks 6, 10).
- Відмова посеред запису (проведення операції відхилено після створення карток і довідкових записів): у базі не лишається ні карток, ні довідкових записів, ні операцій (Task 10).
- Рядок коротший за співставлену колонку, порожні рядки в хвості й порожні заголовки: клітинка читається як порожня, порожні рядки ігноруються, заголовки отримують назву «Колонка N» (Tasks 3, 8).
- Рішення, що стало неможливим після зміни бази (картку архівували, обране місце видалили): `commit` відмовляє `IMPORT_DECISION_STALE`, нічого не записуючи (Task 10).
- Списання потрібне, а тип операції списання не обрано чи він не «Списання»: `commit` відмовляє до будь-якого запису (Task 10).

---

## File Structure

| Файл | Відповідальність |
| --- | --- |
| `src/domain/excel-import/import-cell.ts` | `ImportCell`, `cellText`, `foldName` |
| `src/domain/excel-import/decimal-text.ts` | `parsePriceText`, `parseQuantityText` цілими кроками |
| `src/domain/excel-import/import-fields.ts` | Поля, `FieldSource`, `ColumnMapping`, `missingMappings`, `suggestMapping`, `CatalogReference` |
| `src/domain/excel-import/statement-rows.ts` | `SourceRow`, `StatementRow`, `readStatementRows` (значення з таблиці за співставленням і перевизначеннями) |
| `src/domain/excel-import/statement-matching.ts` | `CardIndex`, `matchCard` — єдина функція збігу рядка з карткою; `StatementCatalog` |
| `src/domain/excel-import/reconcile-statement.ts` | `reconcileStatement` |
| `src/domain/excel-import/import-problems.ts` | Типи проблем, рішень, плану; `rowProblemActions` — одна вичерпна `Record` |
| `src/domain/excel-import/import-references.ts` | `ReferenceResolver` — місця, особи, книги, категорії |
| `src/domain/excel-import/resolve-import.ts` | `resolveImport` |
| `src/shared/excel-import/contract.ts` | Чотири канали, схеми запитів, DTO, ліміти |
| `src/application/excel-import/ports.ts`, `failures.ts` | Порти й `ExcelImportFailure` |
| `src/application/excel-import/excel-import-inspection.ts` | `inspect` |
| `src/application/excel-import/excel-reconcile.ts` | `reconcile` |
| `src/application/excel-import/excel-import-preview.ts` | `preview` |
| `src/application/excel-import/excel-import-commands.ts` | `commit` |
| `src/application/excel-import/load-statement.ts` | Спільне читання таблиці файла з лімітами |
| `src/infrastructure/excel-import/xlsx-workbook-reader.ts` | Читач `.xlsx` |
| `src/infrastructure/database/excel-import/sqlite-excel-import.ts` | `readImportCatalog` (картки, довідники, баланси тримачів із часткою на зберіганні), `SqliteExcelImportReader`, `SqliteExcelImportWriter` (читання каталогу й запис довідникового запису в транзакції) |
| `src/infrastructure/excel-import/generated-inventory-number.ts` | Автономер `GEN-INV-XXXX-XXXX-XXXX` |
| `src/main/modules/excel-import.ts` | Модуль, канали, перелік обраних файлів |
| `src/features/excel-import/**` | Фіча renderer: `api`, `model`, `pages`, `ui`, `routes.tsx`, `index.ts` |

---

### Task 1: Документи, залежність і прибирання виконаного плану

**Files:**
- Modify: `docs/spec.md` (§1.2, §8.8, §11, §12)
- Modify: `docs/architecture.md` (новий підрозділ після «Етикетки», рішення 66)
- Modify: `docs/rules/backend.md` (таблиця просторів імен)
- Modify: `package.json`, `pnpm-lock.yaml`
- Delete: `docs/superpowers/plans/2026-10-15-labels.md` (виконаний: `docs/status.md` позначає інструмент «Етикетки» реалізованим, а `CLAUDE.md` вимагає видаляти виконаний план)

**Interfaces:**
- Produces: у `docs/spec.md` §8.8 підрозділи «Звірка з відомістю» й «Імпорт з Excel»; рішення 66 і 67 у §12.

- [ ] **Step 1: Перевірити, що план «Етикетки» виконаний**

Run: `grep -c "Етикетки" docs/status.md && git log --oneline --all -- src/features/labels | head -3`
Expected: `docs/status.md` згадує інструмент «Етикетки» як реалізований, у git є коміти фічі `labels`. Якщо ні — не видаляти план, а зупинитися й спитати користувача.

- [ ] **Step 2: Видалити виконаний план**

Run: `git rm docs/superpowers/plans/2026-10-15-labels.md`

- [ ] **Step 3: Виправити §1.2 і §11 у `docs/spec.md`**

У §1.2 видалити рядок `- вбудований імпорт Excel у застосунку;`.

У §11 замінити перше речення «Міграційних скриптів та Excel-імпорту немає.» на «Міграційних скриптів немає; наповнити облік з таблиці можна інструментом «Імпорт з Excel» (§8.8).» Решту абзацу лишити без змін.

- [ ] **Step 4: Додати підрозділи до §8.8 у `docs/spec.md`**

Наприкінці §8.8, після підрозділу «Етикетки», додати (текст береться зі схваленого дизайну, скорочено до вимог):

```markdown
**Звірка з відомістю.** Адреса `/tools/excel-reconcile`; кнопка «Назад» веде до каталогу. Інструмент лише читає: порівнює зовнішню відомість `.xlsx` з обліком і нічого не записує. Файл (до 10 МБ, до 5000 рядків даних) обирається нативним діалогом; після вибору користувач задає аркуш, рядок заголовків (серед перших 15) і співставляє колонки з полями: кількість і найменування або інвентарний номер обов'язкові, одиниця, ціна, місце й особа — за потреби. Застосунок пропонує співставлення за назвами заголовків. Якщо в обліку немає жодної картки (архівні рахуються), замість вибору файла показується порожній стан із переходом до імпорту.

Рядок файла упізнається за інвентарним номером; якщо номера немає — за нормалізованим найменуванням (обрізання, стискання пробілів, без урахування регістру) разом з одиницею й ціною, коли ці колонки співставлено. Рядки з однаковою карткою й тримачем зливаються з сумою кількостей. Різні номери з однаковою назвою й ціною не зливаються. Без колонок місця й особи порівнюється кількість по картці, з ними — по тримачу «картка + місце + особа», і тримач картки, якого немає у файлі, потрапляє в результат із нулем у файлі.

Результат: підсумок «у файлі / в обліку / різниця» по кожній одиниці виміру; лічильники номерів лише у файлі, повторів у файлі (з номерами рядків), збігів і неоднозначних; таблиця зі статусами «збігається», «у файлі більше», «в обліку більше», «лише у файлі», «неоднозначно»; згорнутий список карток, що є в обліку з додатним залишком, але не знайшлися у файлі (файл може бути неповною відомістю, тому це не помилка); рядки файла, які неможливо прочитати (немає кількості, кількість не число, немає ні номера, ні найменування).

**Імпорт з Excel.** Адреса `/tools/excel-import`; кнопка «Назад» веде до каталогу. Кроки: файл і колонки; звірка (той самий результат і компонент, що в окремому інструменті; пропускається, коли облік порожній); налаштування й узгодження; результат. Для імпорту обов'язкові найменування, одиниця, ціна, кількість і місце (колонкою або одним значенням на весь файл); інвентарний номер, особа, книга, аркуш і категорія необов'язкові. Параметри для всього файла: тип операції надходження (активні типи з механізмом «Надходження»), дата операції (за замовчуванням сьогодні), документ-підстава, якщо тип її вимагає, і політика для карток, що вже є в обліку. Файл і облік — дві версії одного факту, тому їхні кількості ніколи не додаються: «Залишити як в обліку» (за замовчуванням) або «Привести до файла» (коли у файлі більше, оприбутковується різниця; коли менше, технічно списується різниця зі зберігання; коли однаково, нічого не відбувається; різниця більша за кількість на зберіганні тримача не застосовується, частки в експлуатації списують вручну). Якщо перегляд планує списання, потрібні ще тип операції списання (активні типи з механізмом «Списання») і його документ-підстава, якщо тип її вимагає. Політику можна змінити для окремого рядка. Реквізити наявної картки імпорт не змінює. Додаються лише рядки одного файла з однаковою карткою й тримачем. Рядок без номера, що не знайшов збігу, дає картку з номером `GEN-INV…`. Для кожної пари «місце + особа» створюється одна проведена операція надходження.

Перегляд проблем показує лише проблемні рядки, згруповані за типом; допустимі дії задає одна таблиця «тип проблеми → дії»: порожнє поле або число, що не розібралось (пропустити чи виправити значення), картка вже є в обліку (політика), суперечність із попереднім рядком файла (пропустити чи взяти реквізити першого рядка), різні номери з однаковою назвою й ціною (лишити окремими чи об'єднати), кілька підходящих карток (пропустити, обрати, створити нову), збіг з архівною карткою (пропустити), невідоме місце, особа, категорія чи книга (створити, вказати наявну, пропустити рядки). Неузгоджена помилка не блокує імпорт: рядок пропускається. Весь запис іде однією транзакцією; рішення, що стало неможливим після зміни бази чи файла, зупиняє імпорт повідомленням без жодного запису. «Перечитати файл» зберігає рішення, прив'язані до рядків, що лишились.
```

- [ ] **Step 5: Додати рішення 66 і 67 до таблиці §12 у `docs/spec.md`**

Після рядка 65 додати два рядки в тому самому форматі таблиці:

```markdown
| 66  | Звірка й імпорт з Excel                            | Два інструменти над однією таблицею довільної форми: звірка лише читає, імпорт містить звірку кроком; колонки співставляються в інтерфейсі, а рядок упізнається за номером чи нормалізованим найменуванням | Таблиці різні, тож фіксований шаблон змусив би переробляти чужі файли; один механізм збігу гарантує, що імпорт робить те, що показала звірка |
| 67  | Картка з файла вже є в обліку                      | Кількості файла й обліку ніколи не додаються; політика «залишити як в обліку» (за замовчуванням) або «привести до файла» різницею надходження чи технічного списання зі зберігання; картка не змінюється | Файл і облік — дві версії одного факту; додавання подвоїло б залишок, а повторний імпорт того самого файла не має нічого змінювати. Частки в експлуатації автоматично не списуються |
```

- [ ] **Step 6: Додати підрозділ до `docs/architecture.md`**

Після підрозділу «Етикетки — PDF збирає Chromium…» (рішення 65) додати:

```markdown
### Звірка й імпорт з Excel — один збіг, один розв'язувач, одна транзакція (рішення 66)

Збіг рядка файла з карткою живе в одній доменній функції (`CardIndex.match`); `reconcileStatement` і `resolveImport` викликають її й не мають власних копій правил. Усе, що користувач вирішив на екрані, є даними запиту (рішення за номером рядка Excel або назвою довідкового запису, перевизначення клітинок), а `preview` і `commit` викликають той самий чистий `resolveImport`, тож підсумок на екрані збігається із записаним. Рядки таблиці не ходять через renderer: канали отримують шлях, який видав сам main, і main перечитує файл; `commit` перевіряє все заново й відмовляє `IMPORT_DECISION_STALE`, якщо рішення стало неможливим.

`commit` відкриває одну транзакцію на весь файл. Повернений `Result` помилки транзакцію не відкочує (рішення про межі `TransactionRunner`), тому після першого запису будь-яка відмова кидає `ImportRollback`, який use case перетворює на `Result`. Створення картки й проведення операції для цього виносяться у `InventoryCommands.createInTransaction` і `OperationCommands.postWithin` без зміни поведінки наявних команд.

`read-excel-file` повертається в проєкт свідомо: попередній читач Excel був видалений разом із міграційним скриптом, а цей інструмент потребує читання як постійної можливості. Бібліотека використовується лише в `infrastructure/excel-import`.
```

- [ ] **Step 7: Оновити таблицю просторів імен у `docs/rules/backend.md`**

Додати рядок після `labels`:

```markdown
| `excel-import`                                                                             | `excelImport`                                                                             |
```

- [ ] **Step 8: Додати залежність**

Run: `pnpm add read-excel-file@9.3.12 --save-exact`
Expected: у `package.json` `"read-excel-file": "9.3.12"` у `dependencies`, оновлено `pnpm-lock.yaml`.

- [ ] **Step 9: Перевірити ліцензії**

Run: `pnpm licenses list --prod 2>/dev/null | grep -i -B1 -A2 "read-excel-file\|saxen\|unzipper-esm\|worker-f\|fflate" | head -40`
Expected: усі названі пакети мають MIT (або Unlicense). Якщо будь-який інший — зупинитися й спитати користувача: за `CLAUDE.md` інша ліцензія потребує письмового схвалення в спеці чи плані.

- [ ] **Step 10: Перевірити, що пакет збирається main-процесом**

Run: `node -e "import('read-excel-file/node').then((m) => console.log(typeof m.default))"`
Expected: `function`.

Run: `pnpm typecheck`
Expected: PASS (типи пакета резолвляться через `exports`).

- [ ] **Step 11: Commit**

```bash
git add docs package.json pnpm-lock.yaml
git commit -m "docs(excel-import): record reconciliation and import in the spec; add read-excel-file

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Клітинки й числа без float

**Files:**
- Create: `src/domain/excel-import/import-cell.ts`
- Create: `src/domain/excel-import/decimal-text.ts`
- Test: `tests/unit/excel-import-numbers.test.ts`

**Interfaces:**
- Produces (`import-cell.ts`):
  - `type ImportCell = string | number | boolean | Date | null`
  - `cellText(cell: ImportCell | undefined): string` — обрізаний текст з одиночними пробілами; порожня, булева й відсутня клітинка — `''`; дата — `YYYY-MM-DD`
  - `foldName(text: string): string` — обрізання, стискання пробілів, нижній регістр (`'uk'`)
- Produces (`decimal-text.ts`):
  - `type NumberFailure = 'EMPTY' | 'FORMAT' | 'DECIMALS' | 'NOT_POSITIVE'`
  - `parsePriceText(text: string): Result<number, 'EMPTY' | 'FORMAT' | 'DECIMALS'>` — копійки (2 знаки)
  - `parseQuantityText(text: string): Result<number, 'EMPTY' | 'FORMAT' | 'DECIMALS'>` — тисячні (3 знаки)
  - Нуль повертається як `0`; відмову «не додатне» додає споживач (`NOT_POSITIVE`).

- [ ] **Step 1: Write the failing test**

`tests/unit/excel-import-numbers.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { parsePriceText, parseQuantityText } from '../../src/domain/excel-import/decimal-text';
import { cellText, foldName } from '../../src/domain/excel-import/import-cell';

describe('cellText', () => {
  it('reads strings, numbers and dates as trimmed single-spaced text', () => {
    expect(cellText('  Шолом   бойовий ')).toBe('Шолом бойовий');
    expect(cellText(12345)).toBe('12345');
    expect(cellText(new Date('2026-03-05T00:00:00Z'))).toBe('2026-03-05');
  });

  it('reads empty, missing and boolean cells as empty text', () => {
    expect(cellText(null)).toBe('');
    expect(cellText(undefined)).toBe('');
    expect(cellText(true)).toBe('');
  });
});

describe('foldName', () => {
  it('ignores case and repeated spaces', () => {
    expect(foldName('  Шолом   БОЙОВИЙ ')).toBe('шолом бойовий');
  });
});

describe('parsePriceText', () => {
  it.each([
    ['1234,50', 123450],
    ['1 234,50', 123450],
    ['1 234.5', 123450],
    ['100', 10000],
    ['0', 0],
    ['12,500', 1250],
    ['0,05', 5],
  ])('reads %s as %i kopiykas', (text, minor) => {
    expect(parsePriceText(text)).toEqual({ ok: true, value: minor });
  });

  it('rejects more than two decimals instead of rounding', () => {
    expect(parsePriceText('12,345')).toEqual({ ok: false, error: 'DECIMALS' });
  });

  it.each(['abc', '-5', '1e+21', '1.234,50', '12,3,4'])('rejects %s as malformed', (text) => {
    expect(parsePriceText(text)).toEqual({ ok: false, error: 'FORMAT' });
  });

  it('reports an empty cell', () => {
    expect(parsePriceText('')).toEqual({ ok: false, error: 'EMPTY' });
    expect(parsePriceText('   ')).toEqual({ ok: false, error: 'EMPTY' });
  });
});

describe('parseQuantityText', () => {
  it('reads thousandths', () => {
    expect(parseQuantityText('2,5')).toEqual({ ok: true, value: 2500 });
    expect(parseQuantityText('1 000')).toEqual({ ok: true, value: 1_000_000 });
  });

  it('rejects a fourth decimal', () => {
    expect(parseQuantityText('0,0001')).toEqual({ ok: false, error: 'DECIMALS' });
  });

  it('rejects a value beyond the safe integer range', () => {
    expect(parseQuantityText('99999999999999999999')).toEqual({ ok: false, error: 'FORMAT' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/excel-import-numbers.test.ts`
Expected: FAIL — модулі `import-cell` і `decimal-text` не знайдено.

- [ ] **Step 3: Write the implementation**

`src/domain/excel-import/import-cell.ts`:

```ts
/**
 * One spreadsheet cell as the file reader hands it over, and the two ways the import reads it as
 * text. `null` is an empty cell; a missing cell (a row shorter than the mapped column) is
 * `undefined`. Neither is an error: both read as empty text.
 */
export type ImportCell = string | number | boolean | Date | null;

/**
 * The cell's text with surrounding space trimmed and inner runs of space collapsed. Empty,
 * missing and boolean cells give `''`; a date gives `YYYY-MM-DD`.
 */
export function cellText(cell: ImportCell | undefined): string {
  if (cell === null || cell === undefined || typeof cell === 'boolean') return '';
  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime()) ? '' : cell.toISOString().slice(0, 10);
  }
  return String(cell).replace(/\s+/gu, ' ').trim();
}

/** The form a name is compared in: trimmed, single-spaced, lower case. Never shown to the user. */
export function foldName(text: string): string {
  return text.replace(/\s+/gu, ' ').trim().toLocaleLowerCase('uk');
}
```

`src/domain/excel-import/decimal-text.ts`:

```ts
import { err, ok, type Result } from '../result';

/** Why a number cell could not be used; `NOT_POSITIVE` is added by callers that need more than zero. */
export type NumberFailure = 'EMPTY' | 'FORMAT' | 'DECIMALS' | 'NOT_POSITIVE';

const DECIMAL_TEXT = /^(\d+)(?:\.(\d+))?$/u;
const priceDecimals = 2;
const quantityDecimals = 3;

/**
 * Reads decimal text as an integer of `10^-decimals` units using integer steps only: the whole
 * and fractional digits are parsed apart, so no float is ever involved. A decimal comma or point
 * and space separators of thousands are accepted; a sign, an exponent or more fractional digits
 * than `decimals` (trailing zeros aside) are refused, never rounded.
 */
function parseScaledDecimal(
  text: string,
  decimals: number,
): Result<number, 'EMPTY' | 'FORMAT' | 'DECIMALS'> {
  const compact = text.replace(/[\s  ]/gu, '').replace(',', '.');
  if (compact === '') return err('EMPTY');
  const matched = DECIMAL_TEXT.exec(compact);
  if (matched === null) return err('FORMAT');
  const whole = matched[1] ?? '';
  const fraction = (matched[2] ?? '').replace(/0+$/u, '');
  if (fraction.length > decimals) return err('DECIMALS');
  const scaled = Number(whole) * 10 ** decimals + Number(fraction.padEnd(decimals, '0'));
  return Number.isSafeInteger(scaled) ? ok(scaled) : err('FORMAT');
}

/** A price as kopiykas. Zero is a valid price; the caller decides whether a missing one is. */
export function parsePriceText(text: string): Result<number, 'EMPTY' | 'FORMAT' | 'DECIMALS'> {
  return parseScaledDecimal(text, priceDecimals);
}

/** A quantity as thousandths. Zero is returned as `0`; the caller decides whether it is allowed. */
export function parseQuantityText(text: string): Result<number, 'EMPTY' | 'FORMAT' | 'DECIMALS'> {
  return parseScaledDecimal(text, quantityDecimals);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/excel-import-numbers.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/domain/excel-import tests/unit/excel-import-numbers.test.ts
git commit -m "feat(excel-import): read cells and decimal text with integer arithmetic

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Поля, співставлення колонок і рядки відомості

**Files:**
- Create: `src/domain/excel-import/import-fields.ts`
- Create: `src/domain/excel-import/statement-rows.ts`
- Test: `tests/unit/excel-import-mapping.test.ts`

**Interfaces:**
- Consumes: `cellText`, `foldName`, `ImportCell` (Task 2); `parsePriceText`, `parseQuantityText`.
- Produces (`import-fields.ts`):
  - `importFields` (кортеж із 10 полів: `'INVENTORY_NUMBER' | 'NAME' | 'UNIT' | 'PRICE' | 'QUANTITY' | 'LOCATION' | 'PERSON' | 'BOOK' | 'SHEET' | 'CATEGORY'`), `type ImportField`
  - `referenceFields` (`['LOCATION','PERSON','BOOK','CATEGORY']`), `type ReferenceField`, `type CatalogReference = { id: string; name: string; isActive: boolean }`
  - `type FieldSource = { kind: 'NONE' } | { kind: 'COLUMN'; column: number } | { kind: 'FIXED'; value: string }`
  - `type ColumnMapping = Readonly<Record<ImportField, FieldSource>>`, `emptyMapping: ColumnMapping`
  - `fixedValueFields: readonly ImportField[]` (`LOCATION`, `PERSON`)
  - `type ImportMode = 'RECONCILE' | 'IMPORT'`, `type MappingGap = ImportField | 'IDENTITY'`
  - `missingMappings(mapping: ColumnMapping, mode: ImportMode): readonly MappingGap[]`
  - `isHolderLevel(mapping: ColumnMapping): boolean` — істина, коли місце чи особа задані колонкою
  - `suggestMapping(headers: readonly string[]): ColumnMapping`
- Produces (`statement-rows.ts`):
  - `type SourceRow = { row: number; cells: readonly ImportCell[] }` (`row` — номер рядка Excel з 1)
  - `type ValueOverride = { row: number; field: ImportField; value: string }`
  - `type NumberIssue = { field: 'PRICE' | 'QUANTITY'; text: string; reason: 'FORMAT' | 'DECIMALS' }`
  - `type StatementRow = { row: number; values: Readonly<Record<ImportField, string>>; priceMinor: number | null; quantityMilli: number | null; issues: readonly NumberIssue[] }`
  - `readStatementRows(input: { rows: readonly SourceRow[]; mapping: ColumnMapping; overrides: readonly ValueOverride[] }): readonly StatementRow[]` — порожні рядки відкидаються
  - `identityOf(row: StatementRow): StatementIdentity` (тип з Task 4, імпортується як `import type`)

- [ ] **Step 1: Write the failing test**

`tests/unit/excel-import-mapping.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  emptyMapping,
  isHolderLevel,
  missingMappings,
  suggestMapping,
  type FieldSource,
} from '../../src/domain/excel-import/import-fields';
import { readStatementRows } from '../../src/domain/excel-import/statement-rows';

const column = (index: number): FieldSource => ({ kind: 'COLUMN', column: index });

describe('missingMappings', () => {
  it('asks a reconciliation for a quantity and an identity', () => {
    expect(missingMappings(emptyMapping, 'RECONCILE')).toEqual(['QUANTITY', 'IDENTITY']);
  });

  it('accepts a name instead of an inventory number', () => {
    const mapping = { ...emptyMapping, QUANTITY: column(2), NAME: column(1) };
    expect(missingMappings(mapping, 'RECONCILE')).toEqual([]);
  });

  it('asks an import for name, unit, price, quantity and a location', () => {
    expect(missingMappings(emptyMapping, 'IMPORT')).toEqual([
      'QUANTITY',
      'NAME',
      'UNIT',
      'PRICE',
      'LOCATION',
    ]);
  });

  it('accepts one location for the whole file', () => {
    const mapping = {
      ...emptyMapping,
      NAME: column(0),
      UNIT: column(1),
      PRICE: column(2),
      QUANTITY: column(3),
      LOCATION: { kind: 'FIXED', value: 'Склад' } as const,
    };
    expect(missingMappings(mapping, 'IMPORT')).toEqual([]);
  });
});

describe('isHolderLevel', () => {
  it('is true only when place or person comes from a column', () => {
    expect(isHolderLevel(emptyMapping)).toBe(false);
    expect(isHolderLevel({ ...emptyMapping, LOCATION: { kind: 'FIXED', value: 'Склад' } })).toBe(
      false,
    );
    expect(isHolderLevel({ ...emptyMapping, PERSON: column(4) })).toBe(true);
  });
});

describe('suggestMapping', () => {
  it('maps columns by their headings, ignoring case and punctuation', () => {
    const mapping = suggestMapping([
      '№ п/п',
      'Інв. №',
      'Найменування майна',
      'Од. виміру',
      'Ціна, грн',
      'Кількість',
      'МВО',
    ]);
    expect(mapping).toMatchObject({
      INVENTORY_NUMBER: { kind: 'COLUMN', column: 1 },
      NAME: { kind: 'COLUMN', column: 2 },
      UNIT: { kind: 'COLUMN', column: 3 },
      PRICE: { kind: 'COLUMN', column: 4 },
      QUANTITY: { kind: 'COLUMN', column: 5 },
      PERSON: { kind: 'COLUMN', column: 6 },
      LOCATION: { kind: 'NONE' },
    });
  });

  it('gives a repeated heading to one field only', () => {
    const mapping = suggestMapping(['Ціна', 'Ціна']);
    expect(mapping.PRICE).toEqual({ kind: 'COLUMN', column: 0 });
  });
});

describe('readStatementRows', () => {
  const mapping = {
    ...emptyMapping,
    NAME: column(0),
    PRICE: column(1),
    QUANTITY: column(2),
    LOCATION: { kind: 'FIXED', value: 'Склад' } as const,
  };

  it('reads mapped, fixed and missing cells and drops blank rows', () => {
    const rows = readStatementRows({
      rows: [
        { row: 2, cells: ['Шолом', '1 234,50', 3] },
        { row: 3, cells: ['', null, null] },
        { row: 4, cells: ['Шолом'] },
      ],
      mapping,
      overrides: [],
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      row: 2,
      priceMinor: 123450,
      quantityMilli: 3000,
      values: { NAME: 'Шолом', LOCATION: 'Склад' },
      issues: [],
    });
    expect(rows[1]).toMatchObject({ row: 4, priceMinor: null, quantityMilli: null, issues: [] });
  });

  it('lets an override replace a cell', () => {
    const rows = readStatementRows({
      rows: [{ row: 4, cells: ['Шолом'] }],
      mapping,
      overrides: [{ row: 4, field: 'QUANTITY', value: '7' }],
    });
    expect(rows[0]).toMatchObject({ quantityMilli: 7000 });
  });

  it('records numbers that do not fit instead of rounding them', () => {
    const rows = readStatementRows({
      rows: [{ row: 2, cells: ['X', '12,345', '1e3'] }],
      mapping,
      overrides: [],
    });
    expect(rows[0]?.issues).toEqual([
      { field: 'PRICE', text: '12,345', reason: 'DECIMALS' },
      { field: 'QUANTITY', text: '1e3', reason: 'FORMAT' },
    ]);
    expect(rows[0]).toMatchObject({ priceMinor: null, quantityMilli: null });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/excel-import-mapping.test.ts`
Expected: FAIL — модулі не знайдено.

- [ ] **Step 3: Write `import-fields.ts`**

```ts
/**
 * The fields a spreadsheet column can feed, how columns are bound to them (`ColumnMapping`), what
 * each tool still needs from a mapping, and the guess of a mapping from the file's headings.
 * Reconciliation and import share all of it, so a file is mapped the same way for both.
 */
import { foldName } from './import-cell';

export const importFields = [
  'INVENTORY_NUMBER',
  'NAME',
  'UNIT',
  'PRICE',
  'QUANTITY',
  'LOCATION',
  'PERSON',
  'BOOK',
  'SHEET',
  'CATEGORY',
] as const;
export type ImportField = (typeof importFields)[number];

/** The reference books a name in a file may point to. */
export const referenceFields = ['LOCATION', 'PERSON', 'BOOK', 'CATEGORY'] as const;
export type ReferenceField = (typeof referenceFields)[number];

export type CatalogReference = {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
};

/** Where a field's value comes from: nowhere, a column (0-based), or one value for the whole file. */
export type FieldSource =
  | { readonly kind: 'NONE' }
  | { readonly kind: 'COLUMN'; readonly column: number }
  | { readonly kind: 'FIXED'; readonly value: string };

export type ColumnMapping = Readonly<Record<ImportField, FieldSource>>;

const none: FieldSource = { kind: 'NONE' };

export const emptyMapping: ColumnMapping = {
  INVENTORY_NUMBER: none,
  NAME: none,
  UNIT: none,
  PRICE: none,
  QUANTITY: none,
  LOCATION: none,
  PERSON: none,
  BOOK: none,
  SHEET: none,
  CATEGORY: none,
};

/** The only fields that may carry one fixed value for the whole file. */
export const fixedValueFields: readonly ImportField[] = ['LOCATION', 'PERSON'];

export type ImportMode = 'RECONCILE' | 'IMPORT';

/** A field still unmapped, or `IDENTITY` — neither an inventory number nor a name is mapped. */
export type MappingGap = ImportField | 'IDENTITY';

/**
 * What a mode still needs: reconciliation needs a quantity and an inventory number or a name;
 * import needs name, unit, price, quantity and a location (a column or one fixed value).
 */
export function missingMappings(mapping: ColumnMapping, mode: ImportMode): readonly MappingGap[] {
  const gaps: MappingGap[] = [];
  if (mapping.QUANTITY.kind !== 'COLUMN') gaps.push('QUANTITY');
  if (mode === 'RECONCILE') {
    if (mapping.INVENTORY_NUMBER.kind !== 'COLUMN' && mapping.NAME.kind !== 'COLUMN') {
      gaps.push('IDENTITY');
    }
    return gaps;
  }
  for (const field of ['NAME', 'UNIT', 'PRICE'] as const) {
    if (mapping[field].kind !== 'COLUMN') gaps.push(field);
  }
  if (mapping.LOCATION.kind === 'NONE') gaps.push('LOCATION');
  return gaps;
}

/**
 * Whether quantities are compared per holder (card + place + person) rather than per card: true
 * when the place or the person comes from a column. A fixed value alone does not narrow the
 * comparison.
 */
export function isHolderLevel(mapping: ColumnMapping): boolean {
  return mapping.LOCATION.kind === 'COLUMN' || mapping.PERSON.kind === 'COLUMN';
}

const headingSynonyms: Readonly<Record<ImportField, readonly string[]>> = {
  INVENTORY_NUMBER: [
    'інвентарний номер',
    'інв. номер',
    'інв. №',
    'інв №',
    'інв.номер',
    'інвентарний №',
    'інвентарний',
    'інв',
    'номер',
    'inventory number',
  ],
  NAME: ['найменування', 'найменування майна', 'назва', 'назва майна', 'майно', 'name'],
  UNIT: ['одиниця виміру', 'од. виміру', 'од.виміру', 'од. вим.', 'одиниця', 'од.', 'unit'],
  PRICE: ['ціна', 'ціна за одиницю', 'ціна, грн', 'вартість одиниці', 'price'],
  QUANTITY: ['кількість', 'к-сть', 'кільк.', 'кількість, шт', 'quantity', 'qty'],
  LOCATION: ['місце зберігання', 'місце', 'склад', 'підрозділ', 'location'],
  PERSON: [
    'відповідальна особа',
    'матеріально відповідальна особа',
    'мво',
    'особа',
    'піб',
    'піп',
    'відповідальний',
    'person',
  ],
  BOOK: ['книга обліку', 'книга', 'книга №', '№ книги', 'book'],
  SHEET: ['аркуш', 'аркуш книги', 'лист', 'sheet'],
  CATEGORY: ['категорія', 'кат.', 'category'],
};

function headingKey(text: string): string {
  return foldName(text)
    .replace(/[.,:;№#()/\\_-]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * Guesses the mapping from the heading row: each field takes the first column whose heading
 * equals one of its synonyms, ignoring case, spaces and punctuation; a column feeds one field.
 */
export function suggestMapping(headers: readonly string[]): ColumnMapping {
  const keys = headers.map(headingKey);
  const taken = new Set<number>();
  const pick = (field: ImportField): FieldSource => {
    const wanted = headingSynonyms[field].map(headingKey);
    const column = keys.findIndex(
      (key, position) => key !== '' && !taken.has(position) && wanted.includes(key),
    );
    if (column < 0) return none;
    taken.add(column);
    return { kind: 'COLUMN', column };
  };
  return {
    INVENTORY_NUMBER: pick('INVENTORY_NUMBER'),
    NAME: pick('NAME'),
    UNIT: pick('UNIT'),
    PRICE: pick('PRICE'),
    QUANTITY: pick('QUANTITY'),
    LOCATION: pick('LOCATION'),
    PERSON: pick('PERSON'),
    BOOK: pick('BOOK'),
    SHEET: pick('SHEET'),
    CATEGORY: pick('CATEGORY'),
  };
}
```

- [ ] **Step 4: Write `statement-rows.ts`**

```ts
/**
 * Turns the raw rows of a sheet into statement rows: the text of every mapped field (a column, a
 * fixed value, or an override the user typed), with the price and quantity parsed. Blank rows are
 * dropped here, so no later step ever sees them. A number that cannot be read is recorded as an
 * issue and leaves the parsed value `null`; deciding what that means is the caller's business.
 */
import { cellText, type ImportCell } from './import-cell';
import { parsePriceText, parseQuantityText } from './decimal-text';
import { importFields, type ColumnMapping, type ImportField } from './import-fields';
import type { StatementIdentity } from './statement-matching';

/** One data row of the sheet; `row` is its 1-based number in Excel. */
export type SourceRow = { readonly row: number; readonly cells: readonly ImportCell[] };

/** A cell value the user typed in place of the file's, for one import only. */
export type ValueOverride = {
  readonly row: number;
  readonly field: ImportField;
  readonly value: string;
};

export type NumberIssue = {
  readonly field: 'PRICE' | 'QUANTITY';
  readonly text: string;
  readonly reason: 'FORMAT' | 'DECIMALS';
};

export type StatementRow = {
  readonly row: number;
  readonly values: Readonly<Record<ImportField, string>>;
  readonly priceMinor: number | null;
  readonly quantityMilli: number | null;
  readonly issues: readonly NumberIssue[];
};

function valueOf(
  source: SourceRow,
  field: ImportField,
  mapping: ColumnMapping,
  overrides: ReadonlyMap<string, string>,
): string {
  const override = overrides.get(`${source.row}:${field}`);
  if (override !== undefined) return override.trim();
  const origin = mapping[field];
  switch (origin.kind) {
    case 'NONE':
      return '';
    case 'FIXED':
      return origin.value.trim();
    case 'COLUMN':
      return cellText(source.cells[origin.column]);
  }
}

export function readStatementRows(input: {
  readonly rows: readonly SourceRow[];
  readonly mapping: ColumnMapping;
  readonly overrides: readonly ValueOverride[];
}): readonly StatementRow[] {
  const overrides = new Map(
    input.overrides.map((override) => [`${override.row}:${override.field}`, override.value]),
  );
  const result: StatementRow[] = [];
  for (const source of input.rows) {
    const values = Object.fromEntries(
      importFields.map((field) => [field, valueOf(source, field, input.mapping, overrides)]),
    ) as Record<ImportField, string>;
    const isBlank = importFields.every(
      (field) => input.mapping[field].kind !== 'COLUMN' || values[field] === '',
    );
    if (isBlank) continue;
    const issues: NumberIssue[] = [];
    const price = parsePriceText(values.PRICE);
    if (!price.ok && price.error !== 'EMPTY') {
      issues.push({ field: 'PRICE', text: values.PRICE, reason: price.error });
    }
    const quantity = parseQuantityText(values.QUANTITY);
    if (!quantity.ok && quantity.error !== 'EMPTY') {
      issues.push({ field: 'QUANTITY', text: values.QUANTITY, reason: quantity.error });
    }
    result.push({
      row: source.row,
      values,
      priceMinor: price.ok ? price.value : null,
      quantityMilli: quantity.ok ? quantity.value : null,
      issues,
    });
  }
  return result;
}

/** What a row says about which card it is: number, name and, when mapped, unit and price. */
export function identityOf(row: StatementRow): StatementIdentity {
  return {
    inventoryNumber: row.values.INVENTORY_NUMBER,
    name: row.values.NAME,
    unit: row.values.UNIT,
    priceMinor: row.priceMinor,
  };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/excel-import-mapping.test.ts`
Expected: PASS. (`statement-matching` ще не існує: `import type` стирається, тест проходить; повний `pnpm typecheck` пройде після Task 4 — не запускати його до того.)

- [ ] **Step 6: Commit**

```bash
git add src/domain/excel-import tests/unit/excel-import-mapping.test.ts
git commit -m "feat(excel-import): map spreadsheet columns to fields and read statement rows

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Збіг рядка з карткою і звірка

**Files:**
- Create: `src/domain/excel-import/statement-matching.ts`
- Create: `src/domain/excel-import/reconcile-statement.ts`
- Test: `tests/unit/excel-import-reconcile.test.ts`

**Interfaces:**
- Consumes: `foldName`; `ColumnMapping`, `isHolderLevel`, `CatalogReference`, `ReferenceField`; `StatementRow`, `identityOf`.
- Produces (`statement-matching.ts`):
  - `type MatchableCard = { id: string; inventoryNumber: string; name: string; unit: string; unitPriceMinor: number; isActive: boolean; origin: 'REGISTRY' | 'FILE'; firstRow: number | null }`
  - `type HolderBalance = { cardId: string; locationId: string; personId: string | null; quantityMilli: number; storageQuantityMilli: number }` (`quantityMilli` — усі частки тримача, `storageQuantityMilli` — частка на зберіганні)
  - `type StatementCatalog = { cards: readonly MatchableCard[]; holders: readonly HolderBalance[]; references: Readonly<Record<ReferenceField, readonly CatalogReference[]>> }`
  - `type StatementIdentity = { inventoryNumber: string; name: string; unit: string; priceMinor: number | null }` (порожній рядок — «немає»)
  - `type CardMatch = { kind: 'FOUND'; card } | { kind: 'ARCHIVED'; card } | { kind: 'NOT_FOUND'; similar: readonly MatchableCard[] } | { kind: 'AMBIGUOUS'; candidates: readonly MatchableCard[] }`
  - `class CardIndex` — `constructor(cards)`, `add(card)`, `match(identity): CardMatch`, `sameKey(identity: Pick<StatementIdentity,'name'|'unit'|'priceMinor'>): readonly MatchableCard[]`
- Produces (`reconcile-statement.ts`):
  - `type ReconcileStatus = 'MATCH' | 'FILE_MORE' | 'SYSTEM_MORE' | 'ONLY_IN_FILE' | 'AMBIGUOUS' | 'ARCHIVED'`
  - `type ReconcileLine`, `UnreadableRow`, `UnitTotals`, `ReconcileCounts`, `RegistryOnlyCard`, `ReconcileResult` (форми — у коді нижче)
  - `reconcileStatement(input: { rows: readonly StatementRow[]; mapping: ColumnMapping; catalog: StatementCatalog }): ReconcileResult`

- [ ] **Step 1: Write the failing test**

`tests/unit/excel-import-reconcile.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { emptyMapping, type FieldSource } from '../../src/domain/excel-import/import-fields';
import { reconcileStatement } from '../../src/domain/excel-import/reconcile-statement';
import type {
  MatchableCard,
  StatementCatalog,
} from '../../src/domain/excel-import/statement-matching';
import { readStatementRows } from '../../src/domain/excel-import/statement-rows';
import type { ImportCell } from '../../src/domain/excel-import/import-cell';

const column = (index: number): FieldSource => ({ kind: 'COLUMN', column: index });

function card(
  id: string,
  inventoryNumber: string,
  name: string,
  overrides: Partial<MatchableCard> = {},
): MatchableCard {
  return {
    id,
    inventoryNumber,
    name,
    unit: 'шт.',
    unitPriceMinor: 10000,
    isActive: true,
    origin: 'REGISTRY',
    firstRow: null,
    ...overrides,
  };
}

const catalog: StatementCatalog = {
  cards: [
    card('c1', 'INV-1', 'Шолом'),
    card('c2', 'INV-2', 'Бронежилет'),
    card('c3', 'INV-3', 'Аптечка'),
    card('c4', 'INV-4', 'Аптечка', { unitPriceMinor: 20000 }),
  ],
  holders: [
    { cardId: 'c1', locationId: 'l1', personId: 'p1', quantityMilli: 120000, storageQuantityMilli: 120000 },
    { cardId: 'c2', locationId: 'l1', personId: null, quantityMilli: 5000, storageQuantityMilli: 5000 },
    { cardId: 'c3', locationId: 'l1', personId: null, quantityMilli: 1000, storageQuantityMilli: 1000 },
  ],
  references: {
    LOCATION: [
      { id: 'l1', name: 'Склад', isActive: true },
      { id: 'l2', name: 'Підрозділ А', isActive: true },
    ],
    PERSON: [{ id: 'p1', name: 'Іваненко', isActive: true }],
    BOOK: [],
    CATEGORY: [],
  },
};

const cardMapping = {
  ...emptyMapping,
  INVENTORY_NUMBER: column(0),
  NAME: column(1),
  QUANTITY: column(2),
};

function run(
  lines: ImportCell[][],
  mapping = cardMapping,
  statementCatalog: StatementCatalog = catalog,
) {
  const rows = readStatementRows({
    rows: lines.map((cells, position) => ({ row: position + 2, cells })),
    mapping,
    overrides: [],
  });
  return reconcileStatement({ rows, mapping, catalog: statementCatalog });
}

describe('reconcileStatement', () => {
  it('reports 125 in the file against 120 in the registry', () => {
    const result = run([['INV-1', 'Шолом', 125]]);
    expect(result.lines[0]).toMatchObject({
      status: 'FILE_MORE',
      inventoryNumber: 'INV-1',
      fileQuantityMilli: 125000,
      systemQuantityMilli: 120000,
      differenceMilli: 5000,
    });
    expect(result.totals).toEqual([
      { unit: 'шт.', fileQuantityMilli: 125000, systemQuantityMilli: 120000, differenceMilli: 5000 },
    ]);
    expect(result.counts.fileMore).toBe(1);
  });

  it('lists registry cards with a positive balance that the file never mentions', () => {
    const result = run([['INV-1', 'Шолом', 125]]);
    expect(result.registryOnly.map((entry) => entry.inventoryNumber)).toEqual(['INV-2', 'INV-3']);
  });

  it('tells a match from a registry surplus', () => {
    const result = run([
      ['INV-1', 'Шолом', 120],
      ['INV-2', 'Бронежилет', 3],
    ]);
    expect(result.lines.map((line) => line.status)).toEqual(['MATCH', 'SYSTEM_MORE']);
    expect(result.lines.map((line) => line.differenceMilli)).toEqual([0, -2000]);
  });

  it('flags a number that exists only in the file and hints a card of the same name', () => {
    const result = run([['INV-9', 'Шолом', 2]]);
    expect(result.lines[0]).toMatchObject({
      status: 'ONLY_IN_FILE',
      systemQuantityMilli: 0,
      similar: ['INV-1'],
    });
    expect(result.counts.onlyInFile).toBe(1);
  });

  it('sums repeated rows of one card and reports the repeat', () => {
    const result = run([
      ['INV-1', 'Шолом', 100],
      ['INV-1', 'Шолом', 25],
    ]);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatchObject({ fileQuantityMilli: 125000, rows: [2, 3] });
    expect(result.duplicates).toEqual([{ label: 'INV-1', rows: [2, 3] }]);
    expect(result.counts.duplicatedInFile).toBe(1);
  });

  it('highlights a name that differs from the card with the same number', () => {
    const result = run([['INV-1', 'Каска', 120]]);
    expect(result.lines[0]).toMatchObject({ status: 'MATCH', nameDiffers: true });
  });

  it('recognises a row without a number by its name and reports ambiguity', () => {
    const mapping = { ...emptyMapping, NAME: column(0), QUANTITY: column(1) };
    const result = run(
      [
        ['шолом', 120],
        ['Аптечка', 1],
      ],
      mapping,
    );
    expect(result.lines[0]).toMatchObject({ status: 'MATCH', inventoryNumber: 'INV-1' });
    expect(result.lines[1]).toMatchObject({
      status: 'AMBIGUOUS',
      candidates: ['INV-3', 'INV-4'],
    });
    expect(result.registryOnly.map((entry) => entry.inventoryNumber)).toEqual(['INV-2']);
  });

  it('names rows it cannot read', () => {
    const result = run([
      ['INV-1', 'Шолом', null],
      ['INV-1', 'Шолом', 'abc'],
      ['', '', 5],
    ]);
    expect(result.unreadable.map((entry) => entry.reason)).toEqual([
      'MISSING_QUANTITY',
      'INVALID_QUANTITY',
      'MISSING_IDENTITY',
    ]);
    expect(result.lines).toEqual([]);
  });

  it('refuses to count an archived card', () => {
    const archived = {
      ...catalog,
      cards: [...catalog.cards, card('c5', 'INV-5', 'Старе', { isActive: false })],
    };
    const result = run([['INV-5', 'Старе', 1]], cardMapping, archived);
    expect(result.lines[0]).toMatchObject({ status: 'ARCHIVED', inventoryNumber: 'INV-5' });
    expect(result.counts.archived).toBe(1);
  });

  describe('per holder', () => {
    const holderMapping = {
      ...cardMapping,
      LOCATION: column(3),
      PERSON: column(4),
    };

    it('compares the quantity of the named holder', () => {
      const result = run([['INV-1', 'Шолом', 100, 'Склад', 'Іваненко']], holderMapping);
      expect(result.lines).toHaveLength(1);
      expect(result.lines[0]).toMatchObject({
        status: 'SYSTEM_MORE',
        holder: { location: 'Склад', person: 'Іваненко' },
        systemQuantityMilli: 120000,
        differenceMilli: -20000,
      });
    });

    it('adds a registry holder the file does not list as a surplus line', () => {
      const result = run([['INV-1', 'Шолом', 5, 'Підрозділ А', '']], holderMapping);
      expect(result.lines.map((line) => line.status)).toEqual(['FILE_MORE', 'SYSTEM_MORE']);
      expect(result.lines[1]).toMatchObject({
        holder: { location: 'Склад', person: 'Іваненко' },
        fileQuantityMilli: 0,
        systemQuantityMilli: 120000,
      });
    });

    it('treats a place the registry does not know as only in the file', () => {
      const result = run([['INV-1', 'Шолом', 1, 'Невідомий', '']], holderMapping);
      expect(result.lines.map((line) => line.status)).toEqual(['ONLY_IN_FILE', 'SYSTEM_MORE']);
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/excel-import-reconcile.test.ts`
Expected: FAIL — модулі не знайдено.

- [ ] **Step 3: Write `statement-matching.ts`**

```ts
/**
 * The one place that decides which card a statement row means. Reconciliation and import both
 * call `CardIndex.match`, so a file is read the same way by both and the rule is never copied.
 *
 * A row with an inventory number means exactly the card with that number (an archived card is
 * reported, never matched). A row without one means the active cards of the same folded name,
 * narrowed by unit and price when the row has them: none is `NOT_FOUND`, one is `FOUND`, several
 * is `AMBIGUOUS`. Different numbers with the same name and price are never merged here.
 */
import { foldName } from './import-cell';
import type { CatalogReference, ReferenceField } from './import-fields';

/** A card the index can match: one from the registry, or one an import is about to create. */
export type MatchableCard = {
  readonly id: string;
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly isActive: boolean;
  readonly origin: 'REGISTRY' | 'FILE';
  /** The Excel row that introduced a `FILE` card; `null` for registry cards. */
  readonly firstRow: number | null;
};

/**
 * A holder's stock of one card: the total of all its shares, and the part of it in storage (the
 * share without a service date), which is the only part an import may write off.
 */
export type HolderBalance = {
  readonly cardId: string;
  readonly locationId: string;
  readonly personId: string | null;
  readonly quantityMilli: number;
  readonly storageQuantityMilli: number;
};

/** Everything the registry offers a statement to be compared with. */
export type StatementCatalog = {
  readonly cards: readonly MatchableCard[];
  readonly holders: readonly HolderBalance[];
  readonly references: Readonly<Record<ReferenceField, readonly CatalogReference[]>>;
};

/** What a row says about its card; `''` means the file does not say. */
export type StatementIdentity = {
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly priceMinor: number | null;
};

export type CardMatch =
  | { readonly kind: 'FOUND'; readonly card: MatchableCard }
  | { readonly kind: 'ARCHIVED'; readonly card: MatchableCard }
  | { readonly kind: 'NOT_FOUND'; readonly similar: readonly MatchableCard[] }
  | { readonly kind: 'AMBIGUOUS'; readonly candidates: readonly MatchableCard[] };

export class CardIndex {
  private readonly byNumber = new Map<string, MatchableCard>();
  private readonly activeByName = new Map<string, MatchableCard[]>();

  public constructor(cards: readonly MatchableCard[]) {
    for (const card of cards) this.add(card);
  }

  /** Registers a card; the index is how a file's own earlier rows become matchable. */
  public add(card: MatchableCard): void {
    this.byNumber.set(card.inventoryNumber, card);
    if (!card.isActive) return;
    const key = foldName(card.name);
    const sameName = this.activeByName.get(key) ?? [];
    sameName.push(card);
    this.activeByName.set(key, sameName);
  }

  /** `NOT_FOUND.similar` names active cards of the same name when the number is unknown. */
  public match(identity: StatementIdentity): CardMatch {
    if (identity.inventoryNumber !== '') {
      const card = this.byNumber.get(identity.inventoryNumber);
      if (card === undefined) {
        const similar = this.sameKey({ name: identity.name, unit: '', priceMinor: null });
        return { kind: 'NOT_FOUND', similar };
      }
      return card.isActive ? { kind: 'FOUND', card } : { kind: 'ARCHIVED', card };
    }
    const candidates = this.sameKey(identity);
    const [only] = candidates;
    if (only === undefined) return { kind: 'NOT_FOUND', similar: [] };
    return candidates.length === 1
      ? { kind: 'FOUND', card: only }
      : { kind: 'AMBIGUOUS', candidates };
  }

  /** Active cards of the same folded name, narrowed by unit and price when they are given. */
  public sameKey(
    identity: Pick<StatementIdentity, 'name' | 'unit' | 'priceMinor'>,
  ): readonly MatchableCard[] {
    const sameName = this.activeByName.get(foldName(identity.name)) ?? [];
    return sameName.filter(
      (card) =>
        (identity.unit === '' || foldName(card.unit) === foldName(identity.unit)) &&
        (identity.priceMinor === null || card.unitPriceMinor === identity.priceMinor),
    );
  }
}
```

- [ ] **Step 4: Write `reconcile-statement.ts`**

```ts
/**
 * Compares a statement with the registry without writing anything. Rows are matched to cards by
 * `CardIndex` and grouped by card (and by holder, when the place or person comes from a column);
 * each group's file quantity is set against the registry's. A card the file never mentions is
 * reported separately and is not an error: the file may be a partial statement.
 */
import { foldName } from './import-cell';
import { isHolderLevel, type ColumnMapping } from './import-fields';
import {
  CardIndex,
  type CardMatch,
  type HolderBalance,
  type MatchableCard,
  type StatementCatalog,
  type StatementIdentity,
} from './statement-matching';
import { identityOf, type StatementRow } from './statement-rows';

export type ReconcileStatus =
  | 'MATCH'
  | 'FILE_MORE'
  | 'SYSTEM_MORE'
  | 'ONLY_IN_FILE'
  | 'AMBIGUOUS'
  | 'ARCHIVED';

export type ReconcileLine = {
  readonly status: ReconcileStatus;
  /** The card's number, or the file's when the card is unknown; `''` when neither has one. */
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly holder: { readonly location: string; readonly person: string } | null;
  readonly fileQuantityMilli: number;
  readonly systemQuantityMilli: number;
  /** File minus registry. */
  readonly differenceMilli: number;
  readonly rows: readonly number[];
  readonly nameDiffers: boolean;
  /** Numbers of active cards with the same name when the file's number is unknown. */
  readonly similar: readonly string[];
  /** Numbers of the cards a row without a number could mean. */
  readonly candidates: readonly string[];
};

export type UnreadableRow = {
  readonly row: number;
  readonly label: string;
  readonly reason: 'MISSING_IDENTITY' | 'MISSING_QUANTITY' | 'INVALID_QUANTITY';
};

/** Quantities are never added across units, so totals are kept per unit. */
export type UnitTotals = {
  readonly unit: string;
  readonly fileQuantityMilli: number;
  readonly systemQuantityMilli: number;
  readonly differenceMilli: number;
};

export type ReconcileCounts = {
  readonly matched: number;
  readonly fileMore: number;
  readonly systemMore: number;
  readonly onlyInFile: number;
  readonly ambiguous: number;
  readonly archived: number;
  readonly duplicatedInFile: number;
};

export type RegistryOnlyCard = {
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly quantityMilli: number;
};

export type ReconcileResult = {
  readonly lines: readonly ReconcileLine[];
  readonly totals: readonly UnitTotals[];
  readonly counts: ReconcileCounts;
  readonly duplicates: readonly { readonly label: string; readonly rows: readonly number[] }[];
  readonly registryOnly: readonly RegistryOnlyCard[];
  readonly unreadable: readonly UnreadableRow[];
};

type Holder = {
  readonly key: string;
  readonly location: string;
  readonly person: string;
  readonly locationId: string | null;
  readonly personId: string | null;
  /** The file does not say the place / the person, so any holder fits. */
  readonly locationAny: boolean;
  readonly personAny: boolean;
  /** Every place and person the row names exists in the registry. */
  readonly known: boolean;
};

type Group = {
  readonly match: CardMatch;
  readonly identity: StatementIdentity;
  readonly holder: Holder | null;
  readonly rows: number[];
  fileQuantityMilli: number;
};

function findReference(
  list: readonly { readonly id: string; readonly name: string }[],
  text: string,
): { readonly id: string } | undefined {
  const folded = foldName(text);
  return list.find((reference) => foldName(reference.name) === folded);
}

function holderOf(row: StatementRow, mapping: ColumnMapping, catalog: StatementCatalog): Holder {
  const locationText = row.values.LOCATION;
  const personText = row.values.PERSON;
  const location =
    locationText === '' ? undefined : findReference(catalog.references.LOCATION, locationText);
  const person =
    personText === '' ? undefined : findReference(catalog.references.PERSON, personText);
  return {
    key: `${foldName(locationText)}|${foldName(personText)}`,
    location: locationText,
    person: personText,
    locationId: location?.id ?? null,
    personId: person?.id ?? null,
    locationAny: mapping.LOCATION.kind === 'NONE' || locationText === '',
    personAny: mapping.PERSON.kind === 'NONE',
    known: (locationText === '' || location !== undefined) && (personText === '' || person !== undefined),
  };
}

function holderMatches(balance: HolderBalance, holder: Holder): boolean {
  return (
    (holder.locationAny || balance.locationId === holder.locationId) &&
    (holder.personAny || balance.personId === holder.personId)
  );
}

function sum(balances: readonly HolderBalance[]): number {
  return balances.reduce((total, balance) => total + balance.quantityMilli, 0);
}

function identityKey(identity: StatementIdentity): string {
  return [
    identity.inventoryNumber,
    foldName(identity.name),
    foldName(identity.unit),
    identity.priceMinor ?? '',
  ].join('|');
}

function groupTarget(match: CardMatch, identity: StatementIdentity): string {
  if (match.kind === 'FOUND' || match.kind === 'ARCHIVED') return `card:${match.card.id}`;
  return `${match.kind}:${identityKey(identity)}`;
}

export function reconcileStatement(input: {
  readonly rows: readonly StatementRow[];
  readonly mapping: ColumnMapping;
  readonly catalog: StatementCatalog;
}): ReconcileResult {
  const { catalog, mapping } = input;
  const index = new CardIndex(catalog.cards);
  const holderLevel = isHolderLevel(mapping);
  const balancesOf = new Map<string, HolderBalance[]>();
  for (const balance of catalog.holders) {
    const list = balancesOf.get(balance.cardId) ?? [];
    list.push(balance);
    balancesOf.set(balance.cardId, list);
  }
  const unreadable: UnreadableRow[] = [];
  const groups = new Map<string, Group>();

  for (const row of input.rows) {
    const identity = identityOf(row);
    const label = identity.inventoryNumber || identity.name;
    if (label === '') {
      unreadable.push({ row: row.row, label: `Рядок ${row.row}`, reason: 'MISSING_IDENTITY' });
      continue;
    }
    if (row.issues.some((issue) => issue.field === 'QUANTITY')) {
      unreadable.push({ row: row.row, label, reason: 'INVALID_QUANTITY' });
      continue;
    }
    if (row.quantityMilli === null) {
      unreadable.push({ row: row.row, label, reason: 'MISSING_QUANTITY' });
      continue;
    }
    const match = index.match(identity);
    const holder = holderLevel ? holderOf(row, mapping, catalog) : null;
    const key = `${groupTarget(match, identity)}|${holder === null ? '' : holder.key}`;
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, {
        match,
        identity,
        holder,
        rows: [row.row],
        fileQuantityMilli: row.quantityMilli,
      });
    } else {
      group.rows.push(row.row);
      group.fileQuantityMilli += row.quantityMilli;
    }
  }

  const lines: ReconcileLine[] = [];
  const touchedCards = new Map<string, { card: MatchableCard; holders: Holder[] }>();
  const touch = (card: MatchableCard, holder: Holder | null): void => {
    const entry = touchedCards.get(card.id) ?? { card, holders: [] };
    if (holder !== null) entry.holders.push(holder);
    touchedCards.set(card.id, entry);
  };

  for (const group of groups.values()) {
    const { match, identity, holder } = group;
    const holderName = holder === null ? null : { location: holder.location, person: holder.person };
    const base = {
      holder: holderName,
      fileQuantityMilli: group.fileQuantityMilli,
      rows: group.rows,
      similar: [] as readonly string[],
      candidates: [] as readonly string[],
      nameDiffers: false,
    };
    if (match.kind === 'NOT_FOUND') {
      lines.push({
        ...base,
        status: 'ONLY_IN_FILE',
        inventoryNumber: identity.inventoryNumber,
        name: identity.name,
        unit: identity.unit,
        systemQuantityMilli: 0,
        differenceMilli: group.fileQuantityMilli,
        similar: match.similar.map((similar) => similar.inventoryNumber),
      });
      continue;
    }
    if (match.kind === 'AMBIGUOUS') {
      for (const candidate of match.candidates) touch(candidate, null);
      lines.push({
        ...base,
        status: 'AMBIGUOUS',
        inventoryNumber: '',
        name: identity.name,
        unit: identity.unit,
        systemQuantityMilli: 0,
        differenceMilli: group.fileQuantityMilli,
        candidates: match.candidates.map((candidate) => candidate.inventoryNumber),
      });
      continue;
    }
    const { card } = match;
    touch(card, holder);
    const balances = balancesOf.get(card.id) ?? [];
    const common = {
      ...base,
      inventoryNumber: card.inventoryNumber,
      name: card.name,
      unit: card.unit,
      nameDiffers:
        identity.inventoryNumber !== '' &&
        identity.name !== '' &&
        foldName(identity.name) !== foldName(card.name),
    };
    if (match.kind === 'ARCHIVED') {
      lines.push({
        ...common,
        status: 'ARCHIVED',
        systemQuantityMilli: 0,
        differenceMilli: group.fileQuantityMilli,
      });
      continue;
    }
    const systemQuantityMilli =
      holder === null
        ? sum(balances)
        : holder.known
          ? sum(balances.filter((balance) => holderMatches(balance, holder)))
          : 0;
    const differenceMilli = group.fileQuantityMilli - systemQuantityMilli;
    const status: ReconcileStatus =
      holder !== null && !holder.known
        ? 'ONLY_IN_FILE'
        : differenceMilli === 0
          ? 'MATCH'
          : differenceMilli > 0
            ? 'FILE_MORE'
            : 'SYSTEM_MORE';
    lines.push({ ...common, status, systemQuantityMilli, differenceMilli });
  }

  if (holderLevel) {
    const nameOf = (list: readonly { id: string; name: string }[], id: string | null): string =>
      list.find((reference) => reference.id === id)?.name ?? '';
    for (const { card, holders } of touchedCards.values()) {
      if (holders.length === 0) continue;
      for (const balance of balancesOf.get(card.id) ?? []) {
        if (balance.quantityMilli === 0) continue;
        if (holders.some((holder) => holder.known && holderMatches(balance, holder))) continue;
        lines.push({
          status: 'SYSTEM_MORE',
          inventoryNumber: card.inventoryNumber,
          name: card.name,
          unit: card.unit,
          holder: {
            location: nameOf(catalog.references.LOCATION, balance.locationId),
            person: nameOf(catalog.references.PERSON, balance.personId),
          },
          fileQuantityMilli: 0,
          systemQuantityMilli: balance.quantityMilli,
          differenceMilli: -balance.quantityMilli,
          rows: [],
          nameDiffers: false,
          similar: [],
          candidates: [],
        });
      }
    }
  }

  const totals = new Map<string, { file: number; system: number }>();
  for (const line of lines) {
    if (line.status === 'AMBIGUOUS' || line.status === 'ARCHIVED') continue;
    const unitTotals = totals.get(line.unit) ?? { file: 0, system: 0 };
    unitTotals.file += line.fileQuantityMilli;
    unitTotals.system += line.systemQuantityMilli;
    totals.set(line.unit, unitTotals);
  }

  const count = (status: ReconcileStatus): number =>
    lines.filter((line) => line.status === status).length;
  const duplicates = [...groups.values()]
    .filter((group) => group.rows.length > 1)
    .map((group) => ({
      label: group.identity.inventoryNumber || group.identity.name,
      rows: group.rows,
    }));
  const registryOnly: RegistryOnlyCard[] = catalog.cards
    .filter((card) => card.isActive && !touchedCards.has(card.id))
    .map((card) => ({
      inventoryNumber: card.inventoryNumber,
      name: card.name,
      unit: card.unit,
      quantityMilli: sum(balancesOf.get(card.id) ?? []),
    }))
    .filter((entry) => entry.quantityMilli > 0);

  return {
    lines,
    totals: [...totals].map(([unit, value]) => ({
      unit,
      fileQuantityMilli: value.file,
      systemQuantityMilli: value.system,
      differenceMilli: value.file - value.system,
    })),
    counts: {
      matched: count('MATCH'),
      fileMore: count('FILE_MORE'),
      systemMore: count('SYSTEM_MORE'),
      onlyInFile: count('ONLY_IN_FILE'),
      ambiguous: count('AMBIGUOUS'),
      archived: count('ARCHIVED'),
      duplicatedInFile: duplicates.length,
    },
    duplicates,
    registryOnly,
    unreadable,
  };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/excel-import-reconcile.test.ts tests/unit/excel-import-mapping.test.ts`
Expected: PASS. Якщо тест «adds a registry holder…» чи «unknown place» розходиться з очікуваним, перевірити `holderMatches`: у режимі колонок `personAny` лише коли особу не співставлено, а порожній текст особи означає «без особи» (точний `null`).

Run: `pnpm typecheck`
Expected: PASS (тепер `statement-matching` існує).

- [ ] **Step 6: Commit**

```bash
git add src/domain/excel-import tests/unit/excel-import-reconcile.test.ts
git commit -m "feat(excel-import): match statement rows to cards and reconcile them with the registry

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Типи проблем, рішень, плану й довідкові посилання

**Files:**
- Create: `src/domain/excel-import/import-problems.ts`
- Create: `src/domain/excel-import/import-references.ts`
- Test: `tests/unit/excel-import-references.test.ts`

**Interfaces:**
- Consumes: `ImportField`, `ReferenceField`, `CatalogReference` (Task 3); `foldName`.
- Produces (`import-problems.ts`) — усі типи нижче, у точних формах коду; `rowProblemActions`.
- Produces (`import-references.ts`):
  - `type ResolvedReference = { kind: 'EXISTING'; id: string } | { kind: 'PENDING'; key: string }`
  - `type ReferenceOutcome = { kind: 'EMPTY' } | { kind: 'TARGET'; target: ResolvedReference } | { kind: 'SKIP' } | { kind: 'INACTIVE'; name: string }`
  - `class ReferenceResolver` — `constructor(lists, decisions: readonly ReferenceDecision[])`, `resolve(input: { field: ReferenceField; text: string; row: number }): ReferenceOutcome`, `problems(): readonly ReferenceProblem[]`, `rejected(): readonly { field: ReferenceField; name: string }[]`, `describe(key: string): NewReference`

- [ ] **Step 1: Write the failing test**

`tests/unit/excel-import-references.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { ReferenceResolver } from '../../src/domain/excel-import/import-references';
import type { CatalogReference } from '../../src/domain/excel-import/import-fields';

const lists = {
  LOCATION: [
    { id: 'l1', name: 'Склад', isActive: true },
    { id: 'l2', name: 'Старий склад', isActive: false },
  ] satisfies CatalogReference[],
  PERSON: [] satisfies CatalogReference[],
  BOOK: [] satisfies CatalogReference[],
  CATEGORY: [] satisfies CatalogReference[],
};

describe('ReferenceResolver', () => {
  it('finds an active record by folded name', () => {
    const resolver = new ReferenceResolver(lists, []);
    expect(resolver.resolve({ field: 'LOCATION', text: '  склад ', row: 2 })).toEqual({
      kind: 'TARGET',
      target: { kind: 'EXISTING', id: 'l1' },
    });
    expect(resolver.problems()).toEqual([]);
  });

  it('reads an empty text as no value', () => {
    expect(new ReferenceResolver(lists, []).resolve({ field: 'PERSON', text: '', row: 2 })).toEqual(
      { kind: 'EMPTY' },
    );
  });

  it('refuses a deactivated record', () => {
    const outcome = new ReferenceResolver(lists, []).resolve({
      field: 'LOCATION',
      text: 'Старий склад',
      row: 2,
    });
    expect(outcome).toEqual({ kind: 'INACTIVE', name: 'Старий склад' });
  });

  it('plans to create an unknown record by default and reports it once for all rows', () => {
    const resolver = new ReferenceResolver(lists, []);
    resolver.resolve({ field: 'LOCATION', text: 'Новий склад', row: 2 });
    const outcome = resolver.resolve({ field: 'LOCATION', text: 'новий  склад', row: 5 });
    expect(outcome.kind).toBe('TARGET');
    expect(resolver.problems()).toEqual([
      {
        field: 'LOCATION',
        name: 'Новий склад',
        foldedName: 'новий склад',
        rowCount: 2,
        effective: { kind: 'CREATE' },
      },
    ]);
    expect(resolver.rejected()).toEqual([]);
  });

  it('skips the rows of a name the user chose to skip', () => {
    const resolver = new ReferenceResolver(lists, [
      { field: 'LOCATION', name: 'новий склад', action: { kind: 'SKIP_ROWS' } },
    ]);
    expect(resolver.resolve({ field: 'LOCATION', text: 'Новий склад', row: 2 })).toEqual({
      kind: 'SKIP',
    });
  });

  it('maps an unknown name to an existing active record the user picked', () => {
    const resolver = new ReferenceResolver(lists, [
      { field: 'LOCATION', name: 'новий склад', action: { kind: 'USE_EXISTING', id: 'l1' } },
    ]);
    expect(resolver.resolve({ field: 'LOCATION', text: 'Новий склад', row: 2 })).toEqual({
      kind: 'TARGET',
      target: { kind: 'EXISTING', id: 'l1' },
    });
    expect(resolver.problems()[0]?.effective).toEqual({ kind: 'USE_EXISTING', id: 'l1' });
  });

  it('rejects a decision that points to a missing or deactivated record', () => {
    const resolver = new ReferenceResolver(lists, [
      { field: 'LOCATION', name: 'новий склад', action: { kind: 'USE_EXISTING', id: 'l2' } },
      { field: 'PERSON', name: 'ніхто', action: { kind: 'CREATE' } },
    ]);
    resolver.resolve({ field: 'LOCATION', text: 'Новий склад', row: 2 });
    expect(resolver.rejected()).toEqual([
      { field: 'LOCATION', name: 'новий склад' },
      { field: 'PERSON', name: 'ніхто' },
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/excel-import-references.test.ts`
Expected: FAIL — модулі не знайдено.

- [ ] **Step 3: Write `import-problems.ts`**

```ts
/**
 * The closed sets of an import's review screen: what can be wrong with a row, what the user may
 * decide about it, and the plan the decisions lead to. `rowProblemActions` is the single table
 * that says which actions each problem offers and which one applies when the user said nothing;
 * main validates decisions against it and the renderer draws its buttons from it.
 */
import type { ImportField, ReferenceField } from './import-fields';

export const rowProblemKinds = [
  'MISSING_VALUE',
  'INVALID_NUMBER',
  'EXISTING_CARD',
  'CONFLICTS_WITH_EARLIER_ROW',
  'POSSIBLE_DUPLICATE',
  'AMBIGUOUS_CARD',
  'ARCHIVED_CARD',
  'INACTIVE_REFERENCE',
] as const;
export type RowProblemKind = (typeof rowProblemKinds)[number];

export const rowActionKinds = [
  'SKIP',
  'SET_TO_FILE',
  'USE_FIRST_ROW',
  'CREATE_NEW_CARD',
  'USE_CARD',
] as const;
export type RowActionKind = (typeof rowActionKinds)[number];

/** `USE_CARD` names the card by its inventory number, one of the problem's candidates. */
export type RowAction =
  | { readonly kind: Exclude<RowActionKind, 'USE_CARD'> }
  | { readonly kind: 'USE_CARD'; readonly inventoryNumber: string };

/**
 * What an import does with a card already in the registry, unless told otherwise per row. The
 * file and the registry are two versions of one fact, so their quantities are never added:
 * `SKIP` keeps the registry's, `SET_TO_FILE` makes the registry equal to the file.
 */
export type ExistingCardPolicy = 'SKIP' | 'SET_TO_FILE';

/**
 * `fallback` is the action when no valid decision exists; `POLICY` means the import's
 * `ExistingCardPolicy`. A problem offering only `SKIP` is an error the user can only fix by
 * correcting the value or leaving the row out.
 */
export const rowProblemActions: Readonly<
  Record<
    RowProblemKind,
    {
      readonly allowed: readonly RowActionKind[];
      readonly fallback: 'SKIP' | 'CREATE_NEW_CARD' | 'POLICY';
    }
  >
> = {
  MISSING_VALUE: { allowed: ['SKIP'], fallback: 'SKIP' },
  INVALID_NUMBER: { allowed: ['SKIP'], fallback: 'SKIP' },
  EXISTING_CARD: { allowed: ['SKIP', 'SET_TO_FILE'], fallback: 'POLICY' },
  CONFLICTS_WITH_EARLIER_ROW: { allowed: ['SKIP', 'USE_FIRST_ROW'], fallback: 'SKIP' },
  POSSIBLE_DUPLICATE: { allowed: ['CREATE_NEW_CARD', 'USE_CARD'], fallback: 'CREATE_NEW_CARD' },
  AMBIGUOUS_CARD: { allowed: ['SKIP', 'USE_CARD', 'CREATE_NEW_CARD'], fallback: 'SKIP' },
  ARCHIVED_CARD: { allowed: ['SKIP'], fallback: 'SKIP' },
  INACTIVE_REFERENCE: { allowed: ['SKIP'], fallback: 'SKIP' },
};

/** A decision about one problem of one row (`row` is the Excel row; groups use their first row). */
export type RowDecision = {
  readonly row: number;
  readonly problem: RowProblemKind;
  readonly action: RowAction;
};

export type ReferenceAction =
  | { readonly kind: 'CREATE' }
  | { readonly kind: 'USE_EXISTING'; readonly id: string }
  | { readonly kind: 'SKIP_ROWS' };

/** `name` is the folded name, as `ReferenceProblem.foldedName` reports it. */
export type ReferenceDecision = {
  readonly field: ReferenceField;
  readonly name: string;
  readonly action: ReferenceAction;
};

export type ImportDecisions = {
  readonly rows: readonly RowDecision[];
  readonly references: readonly ReferenceDecision[];
};

export type CardDetails = {
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
};

export type NumberFailureDetail = {
  readonly field: 'PRICE' | 'QUANTITY';
  readonly text: string;
  readonly reason: 'FORMAT' | 'DECIMALS' | 'NOT_POSITIVE';
};

export type RowProblemDetail =
  | { readonly kind: 'MISSING_VALUE'; readonly fields: readonly ImportField[] }
  | { readonly kind: 'INVALID_NUMBER'; readonly failures: readonly NumberFailureDetail[] }
  | {
      readonly kind: 'EXISTING_CARD';
      readonly inventoryNumber: string;
      readonly rows: readonly number[];
      readonly fileQuantityMilli: number;
      /** The holder's total (or the card's, when quantities are compared per card). */
      readonly registryQuantityMilli: number;
      /** The part of the placement holder's stock in storage, the only part that can be written off. */
      readonly storageQuantityMilli: number;
      /** File minus registry: positive is received, negative is written off, zero changes nothing. */
      readonly setToFileDeltaMilli: number;
      /** A decrease larger than the quantity in storage: `SET_TO_FILE` cannot apply it. */
      readonly setToFileBlocked: boolean;
      readonly detailsDiffer: {
        readonly file: CardDetails;
        readonly registry: CardDetails;
      } | null;
    }
  | {
      readonly kind: 'CONFLICTS_WITH_EARLIER_ROW';
      readonly inventoryNumber: string;
      readonly earlierRow: number;
      readonly file: CardDetails;
      readonly earlier: CardDetails;
    }
  | { readonly kind: 'POSSIBLE_DUPLICATE'; readonly candidates: readonly string[] }
  | { readonly kind: 'AMBIGUOUS_CARD'; readonly candidates: readonly string[] }
  | { readonly kind: 'ARCHIVED_CARD'; readonly inventoryNumber: string }
  | {
      readonly kind: 'INACTIVE_REFERENCE';
      readonly field: ReferenceField;
      readonly name: string;
    };

export type RowProblem = {
  readonly row: number;
  /** The row's inventory number or name, for the screen. */
  readonly label: string;
  readonly actions: readonly RowActionKind[];
  readonly effective: RowAction;
} & RowProblemDetail;

/** An unknown name in a reference column, shared by every row that uses it. */
export type ReferenceProblem = {
  readonly field: ReferenceField;
  readonly name: string;
  readonly foldedName: string;
  readonly rowCount: number;
  readonly effective: ReferenceAction;
};

/** A decision that no longer applies; `commit` refuses to run while any exists. */
export type RejectedDecisions = {
  readonly rows: readonly number[];
  readonly references: readonly { readonly field: ReferenceField; readonly name: string }[];
};

/** A record the plan points to: one that exists, or the `index`-th the import will create. */
export type PlannedRef =
  | { readonly kind: 'EXISTING'; readonly id: string }
  | { readonly kind: 'NEW'; readonly index: number };

export type NewReference = { readonly field: ReferenceField; readonly name: string };

/** A card to create; a `null` number means the use case generates one. */
export type NewCard = {
  readonly inventoryNumber: string | null;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly sheet: string | null;
  readonly book: PlannedRef | null;
  readonly category: PlannedRef | null;
};

export type ReceiptLine = { readonly card: PlannedRef; readonly quantityMilli: number };

/** One posted receipt: everything arriving at one place and person. */
export type Receipt = {
  readonly location: PlannedRef;
  readonly person: PlannedRef | null;
  readonly lines: readonly ReceiptLine[];
};

/**
 * `receipts` post new stock at a holder; `writeOffs` take stock out of a holder's storage share
 * (the `Receipt` shape, with the holder as the source) and only ever name cards and holders that
 * already exist.
 */
export type ImportPlan = {
  readonly newReferences: readonly NewReference[];
  readonly newCards: readonly NewCard[];
  readonly receipts: readonly Receipt[];
  readonly writeOffs: readonly Receipt[];
};

export type ImportTotals = {
  readonly rowsRead: number;
  readonly rowsImported: number;
  readonly rowsSkipped: number;
  /** Rows folded into another line of the same card and holder. */
  readonly rowsMerged: number;
  readonly newCards: number;
  readonly generatedNumbers: number;
  /** Cards of the registry that `SET_TO_FILE` raises, and ones it lowers. */
  readonly existingCardsIncreased: number;
  readonly existingCardsDecreased: number;
  readonly writeOffs: number;
  readonly receipts: number;
  readonly newReferences: number;
  readonly possibleDuplicates: number;
};

export type ResolvedImport = {
  readonly problems: readonly RowProblem[];
  readonly referenceProblems: readonly ReferenceProblem[];
  readonly rejectedDecisions: RejectedDecisions;
  readonly plan: ImportPlan;
  readonly totals: ImportTotals;
};
```

- [ ] **Step 4: Write `import-references.ts`**

```ts
/**
 * Resolves the names a file puts in its place, person, book and category columns. A name finds
 * the active record of the same folded name; an unknown one is planned for creation unless the
 * user decided otherwise. Creation is only planned here (`PENDING`): whether a name is really
 * created depends on which rows finally import, which `resolveImport` settles.
 */
import { foldName } from './import-cell';
import type { CatalogReference, ReferenceField } from './import-fields';
import type {
  NewReference,
  ReferenceAction,
  ReferenceDecision,
  ReferenceProblem,
} from './import-problems';

export type ResolvedReference =
  | { readonly kind: 'EXISTING'; readonly id: string }
  | { readonly kind: 'PENDING'; readonly key: string };

export type ReferenceOutcome =
  | { readonly kind: 'EMPTY' }
  | { readonly kind: 'TARGET'; readonly target: ResolvedReference }
  | { readonly kind: 'SKIP' }
  | { readonly kind: 'INACTIVE'; readonly name: string };

type Usage = {
  readonly field: ReferenceField;
  readonly name: string;
  readonly folded: string;
  readonly rows: Set<number>;
  effective: ReferenceAction;
};

function keyOf(field: ReferenceField, foldedName: string): string {
  return `${field}:${foldedName}`;
}

export class ReferenceResolver {
  private readonly decisions: ReadonlyMap<string, ReferenceDecision>;
  private readonly usages = new Map<string, Usage>();
  private readonly applied = new Set<string>();

  public constructor(
    private readonly lists: Readonly<Record<ReferenceField, readonly CatalogReference[]>>,
    decisions: readonly ReferenceDecision[],
  ) {
    this.decisions = new Map(
      decisions.map((decision) => [keyOf(decision.field, foldName(decision.name)), decision]),
    );
  }

  public resolve(input: {
    readonly field: ReferenceField;
    readonly text: string;
    readonly row: number;
  }): ReferenceOutcome {
    const { field, text, row } = input;
    if (text === '') return { kind: 'EMPTY' };
    const folded = foldName(text);
    const list = this.lists[field];
    const sameName = list.filter((reference) => foldName(reference.name) === folded);
    const active = sameName.find((reference) => reference.isActive);
    if (active !== undefined) {
      return { kind: 'TARGET', target: { kind: 'EXISTING', id: active.id } };
    }
    if (sameName.length > 0) return { kind: 'INACTIVE', name: text };

    const key = keyOf(field, folded);
    const usage = this.usages.get(key) ?? {
      field,
      name: text,
      folded,
      rows: new Set<number>(),
      effective: { kind: 'CREATE' } as ReferenceAction,
    };
    usage.rows.add(row);
    this.usages.set(key, usage);

    const decision = this.decisions.get(key);
    const action = decision?.action;
    if (action?.kind === 'SKIP_ROWS') {
      this.applied.add(key);
      usage.effective = action;
      return { kind: 'SKIP' };
    }
    if (action?.kind === 'USE_EXISTING') {
      const chosen = list.find((reference) => reference.id === action.id && reference.isActive);
      if (chosen !== undefined) {
        this.applied.add(key);
        usage.effective = action;
        return { kind: 'TARGET', target: { kind: 'EXISTING', id: chosen.id } };
      }
    }
    if (action?.kind === 'CREATE') this.applied.add(key);
    usage.effective = { kind: 'CREATE' };
    return { kind: 'TARGET', target: { kind: 'PENDING', key } };
  }

  /** Every unknown name some row reached, whatever happened to that row afterwards. */
  public problems(): readonly ReferenceProblem[] {
    return [...this.usages.values()].map((usage) => ({
      field: usage.field,
      name: usage.name,
      foldedName: usage.folded,
      rowCount: usage.rows.size,
      effective: usage.effective,
    }));
  }

  /** Decisions about names that no row reached, or that point to a record that cannot be used. */
  public rejected(): readonly { readonly field: ReferenceField; readonly name: string }[] {
    return [...this.decisions.entries()]
      .filter(([key]) => !this.applied.has(key))
      .map(([, decision]) => ({ field: decision.field, name: decision.name }));
  }

  /** The record a pending key stands for, as the plan lists it. */
  public describe(key: string): NewReference {
    const usage = this.usages.get(key);
    if (usage === undefined) throw new Error(`Unknown pending reference ${key}`);
    return { field: usage.field, name: usage.name };
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/excel-import-references.test.ts && pnpm typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/domain/excel-import tests/unit/excel-import-references.test.ts
git commit -m "feat(excel-import): define review problems, decisions, plan and reference resolution

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---
### Task 6: Розв'язувач імпорту

**Files:**
- Create: `src/domain/excel-import/resolve-import.ts`
- Test: `tests/unit/excel-import-resolve.test.ts`

**Interfaces:**
- Consumes: усе з Tasks 2–5.
- Produces:
  - `type ResolveInput = { rows: readonly SourceRow[]; mapping: ColumnMapping; catalog: StatementCatalog; decisions: ImportDecisions; overrides: readonly ValueOverride[]; existingCardPolicy: ExistingCardPolicy }`
  - `resolveImport(input: ResolveInput): ResolvedImport` — чиста; одна й та сама функція для `preview` і `commit`.

Правила, які реалізує функція (кожне має тест нижче):

1. Рядок без обов'язкового поля — `MISSING_VALUE`; ціна чи кількість, що не розібралась або дорівнює нулю, — `INVALID_NUMBER`. Обидва лишаються пропущеними, доки користувач не виправить значення (`overrides`).
2. Спершу обробляються рядки з номером, потім без. Номер збігається з карткою обліку — рядок іде в групу «картка + тримач» (`EXISTING_CARD`); збігається з карткою, створеною раніше рядком файла, — додається до неї, якщо реквізити однакові, інакше `CONFLICTS_WITH_EARLIER_ROW`; архівна — `ARCHIVED_CARD`. Невідомий номер з іншою карткою тієї ж назви, одиниці й ціни — попередження `POSSIBLE_DUPLICATE` (за замовчуванням створюється окрема картка).
3. Рядок без номера: нуль збігів — картка з автономером (одна на ключ), один — збіг, кілька — `AMBIGUOUS_CARD`.
4. Група «картка + тримач» (тримач враховується лише на рівні тримача, див. `isHolderLevel`) отримує одну проблему `EXISTING_CARD` на першому рядку; дія береться з рішення, інакше з політики файла. Кількість файла й обліку **ніколи не додаються**: `SET_TO_FILE` порівнює їх (у тримача, якщо рівень тримача, інакше по картці) і оприбутковує додатну різницю, списує зі зберігання від'ємну (не більшу за кількість на зберіганні тримача, інакше `setToFileBlocked`) або нічого не робить при рівності. Додаються лише рядки одного файла для тієї самої картки й тримача.
5. Невідомі місце, особа, книга, категорія створюються лише якщо рядок, що їх використовує, дійсно імпортується.

- [ ] **Step 1: Write the failing test**

`tests/unit/excel-import-resolve.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { ImportCell } from '../../src/domain/excel-import/import-cell';
import {
  emptyMapping,
  type ColumnMapping,
  type FieldSource,
} from '../../src/domain/excel-import/import-fields';
import type {
  ExistingCardPolicy,
  ImportDecisions,
} from '../../src/domain/excel-import/import-problems';
import { resolveImport } from '../../src/domain/excel-import/resolve-import';
import type {
  MatchableCard,
  StatementCatalog,
} from '../../src/domain/excel-import/statement-matching';
import type { ValueOverride } from '../../src/domain/excel-import/statement-rows';

const column = (index: number): FieldSource => ({ kind: 'COLUMN', column: index });

const mapping: ColumnMapping = {
  ...emptyMapping,
  INVENTORY_NUMBER: column(0),
  NAME: column(1),
  UNIT: column(2),
  PRICE: column(3),
  QUANTITY: column(4),
  LOCATION: column(5),
  PERSON: column(6),
};

function registryCard(
  id: string,
  inventoryNumber: string,
  name: string,
  overrides: Partial<MatchableCard> = {},
): MatchableCard {
  return {
    id,
    inventoryNumber,
    name,
    unit: 'шт.',
    unitPriceMinor: 10000,
    isActive: true,
    origin: 'REGISTRY',
    firstRow: null,
    ...overrides,
  };
}

const baseCatalog: StatementCatalog = {
  cards: [],
  holders: [],
  references: {
    LOCATION: [{ id: 'loc-1', name: 'Склад', isActive: true }],
    PERSON: [{ id: 'p-1', name: 'Іваненко', isActive: true }],
    BOOK: [],
    CATEGORY: [],
  },
};

const noDecisions: ImportDecisions = { rows: [], references: [] };

type Options = {
  catalog?: StatementCatalog;
  decisions?: ImportDecisions;
  overrides?: ValueOverride[];
  policy?: ExistingCardPolicy;
};

function resolve(lines: ImportCell[][], options: Options = {}) {
  return resolveImport({
    rows: lines.map((cells, position) => ({ row: position + 2, cells })),
    mapping,
    catalog: options.catalog ?? baseCatalog,
    decisions: options.decisions ?? noDecisions,
    overrides: options.overrides ?? [],
    existingCardPolicy: options.policy ?? 'SKIP',
  });
}

/** A valid row: number, name «Шолом», unit, price 100,00, quantity, place «Склад», no person. */
const row = (number: string, quantity: ImportCell = 1, price: ImportCell = 100): ImportCell[] => [
  number,
  'Шолом',
  'шт.',
  price,
  quantity,
  'Склад',
  '',
];

const catalogWith = (cards: MatchableCard[], holders: StatementCatalog['holders'] = []) => ({
  ...baseCatalog,
  cards,
  holders,
});

describe('resolveImport — new cards', () => {
  it('plans one card and one receipt for a clean row', () => {
    const result = resolve([['INV-1', 'Шолом', 'шт.', '1 234,50', 3, 'Склад', 'Іваненко']]);
    expect(result.plan.newCards).toEqual([
      {
        inventoryNumber: 'INV-1',
        name: 'Шолом',
        unit: 'шт.',
        unitPriceMinor: 123450,
        sheet: null,
        book: null,
        category: null,
      },
    ]);
    expect(result.plan.receipts).toEqual([
      {
        location: { kind: 'EXISTING', id: 'loc-1' },
        person: { kind: 'EXISTING', id: 'p-1' },
        lines: [{ card: { kind: 'NEW', index: 0 }, quantityMilli: 3000 }],
      },
    ]);
    expect(result.totals).toMatchObject({
      rowsRead: 1,
      rowsImported: 1,
      rowsSkipped: 0,
      newCards: 1,
      receipts: 1,
    });
    expect(result.problems).toEqual([]);
  });

  it('sums repeated rows of the same card and holder', () => {
    const result = resolve([row('INV-1', 2), row('INV-1', 3)]);
    expect(result.plan.newCards).toHaveLength(1);
    expect(result.plan.receipts[0]?.lines).toEqual([
      { card: { kind: 'NEW', index: 0 }, quantityMilli: 5000 },
    ]);
    expect(result.totals.rowsMerged).toBe(1);
  });

  it('gathers cards of one place and person into one receipt', () => {
    const result = resolve([row('INV-1'), row('INV-2')]);
    expect(result.plan.receipts).toHaveLength(1);
    expect(result.plan.receipts[0]?.lines).toHaveLength(2);
  });

  it('creates one generated-number card for rows without a number that share a key', () => {
    const result = resolve([
      ['', 'Аптечка', 'шт.', 50, 1, 'Склад', ''],
      ['', 'аптечка', 'шт.', 50, 2, 'Склад', ''],
    ]);
    expect(result.plan.newCards).toHaveLength(1);
    expect(result.plan.newCards[0]?.inventoryNumber).toBeNull();
    expect(result.plan.receipts[0]?.lines[0]?.quantityMilli).toBe(3000);
    expect(result.totals.generatedNumbers).toBe(1);
  });
});

describe('resolveImport — conflicts inside the file', () => {
  it('reports the same number with another price and skips the row by default', () => {
    const result = resolve([row('INV-1', 1, 100), row('INV-1', 1, 200)]);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toMatchObject({
      kind: 'CONFLICTS_WITH_EARLIER_ROW',
      row: 3,
      earlierRow: 2,
      effective: { kind: 'SKIP' },
    });
    expect(result.plan.newCards).toHaveLength(1);
    expect(result.totals.rowsSkipped).toBe(1);
  });

  it('takes the first row’s details when the user says so', () => {
    const result = resolve([row('INV-1', 1, 100), row('INV-1', 4, 200)], {
      decisions: {
        rows: [{ row: 3, problem: 'CONFLICTS_WITH_EARLIER_ROW', action: { kind: 'USE_FIRST_ROW' } }],
        references: [],
      },
    });
    expect(result.plan.receipts[0]?.lines[0]?.quantityMilli).toBe(5000);
    expect(result.totals.rowsSkipped).toBe(0);
    expect(result.rejectedDecisions.rows).toEqual([]);
  });

  it('warns about different numbers with the same name, unit and price and keeps both', () => {
    const result = resolve([row('INV-1', 2), row('INV-2', 3)]);
    expect(result.problems[0]).toMatchObject({
      kind: 'POSSIBLE_DUPLICATE',
      row: 3,
      candidates: ['INV-1'],
      effective: { kind: 'CREATE_NEW_CARD' },
    });
    expect(result.plan.newCards).toHaveLength(2);
    expect(result.totals.possibleDuplicates).toBe(1);
  });

  it('merges a possible duplicate when the user picks the other card', () => {
    const result = resolve([row('INV-1', 2), row('INV-2', 3)], {
      decisions: {
        rows: [
          {
            row: 3,
            problem: 'POSSIBLE_DUPLICATE',
            action: { kind: 'USE_CARD', inventoryNumber: 'INV-1' },
          },
        ],
        references: [],
      },
    });
    expect(result.plan.newCards).toHaveLength(1);
    expect(result.plan.receipts[0]?.lines[0]?.quantityMilli).toBe(5000);
  });
});

describe('resolveImport — cards already in the registry', () => {
  const existing = registryCard('c1', 'INV-1', 'Шолом');

  it('skips them by default so a repeated import changes nothing', () => {
    const result = resolve([row('INV-1', 5)], { catalog: catalogWith([existing]) });
    expect(result.problems[0]).toMatchObject({
      kind: 'EXISTING_CARD',
      inventoryNumber: 'INV-1',
      fileQuantityMilli: 5000,
      registryQuantityMilli: 0,
      storageQuantityMilli: 0,
      setToFileDeltaMilli: 5000,
      setToFileBlocked: false,
      detailsDiffer: null,
      effective: { kind: 'SKIP' },
    });
    expect(result.plan.receipts).toEqual([]);
    expect(result.plan.writeOffs).toEqual([]);
    expect(result.plan.newCards).toEqual([]);
    expect(result.totals).toMatchObject({ rowsImported: 0, rowsSkipped: 1 });
  });

  const holder = (quantityMilli: number, storageQuantityMilli = quantityMilli) => ({
    cardId: 'c1',
    locationId: 'loc-1',
    personId: null,
    quantityMilli,
    storageQuantityMilli,
  });

  it('receives only the difference when the file has more, never the whole file quantity', () => {
    const result = resolve([row('INV-1', 20)], {
      catalog: catalogWith([existing], [holder(10000)]),
      policy: 'SET_TO_FILE',
    });
    expect(result.problems[0]).toMatchObject({
      fileQuantityMilli: 20000,
      registryQuantityMilli: 10000,
      setToFileDeltaMilli: 10000,
    });
    expect(result.plan.receipts[0]?.lines).toEqual([
      { card: { kind: 'EXISTING', id: 'c1' }, quantityMilli: 10000 },
    ]);
    expect(result.plan.writeOffs).toEqual([]);
    expect(result.totals.existingCardsIncreased).toBe(1);
  });

  it('writes the difference off storage when the file has less', () => {
    const result = resolve([row('INV-1', 3)], {
      catalog: catalogWith([existing], [holder(4000)]),
      policy: 'SET_TO_FILE',
    });
    expect(result.plan.receipts).toEqual([]);
    expect(result.plan.writeOffs).toEqual([
      {
        location: { kind: 'EXISTING', id: 'loc-1' },
        person: null,
        lines: [{ card: { kind: 'EXISTING', id: 'c1' }, quantityMilli: 1000 }],
      },
    ]);
    expect(result.totals).toMatchObject({ existingCardsDecreased: 1, writeOffs: 1 });
  });

  it('refuses a decrease that would reach into shares in service', () => {
    const result = resolve([row('INV-1', 1)], {
      catalog: catalogWith([existing], [holder(4000, 1000)]),
      policy: 'SET_TO_FILE',
    });
    expect(result.problems[0]).toMatchObject({
      setToFileDeltaMilli: -3000,
      storageQuantityMilli: 1000,
      setToFileBlocked: true,
    });
    expect(result.plan.writeOffs).toEqual([]);
    expect(result.totals.rowsSkipped).toBe(1);
  });

  it('changes nothing when the file and the registry agree', () => {
    const result = resolve([row('INV-1', 4)], {
      catalog: catalogWith([existing], [holder(4000)]),
      policy: 'SET_TO_FILE',
    });
    expect(result.problems[0]).toMatchObject({ setToFileDeltaMilli: 0 });
    expect(result.plan.receipts).toEqual([]);
    expect(result.plan.writeOffs).toEqual([]);
  });

  it('follows a per-row decision over the file policy', () => {
    const decisions: ImportDecisions = {
      rows: [{ row: 2, problem: 'EXISTING_CARD', action: { kind: 'SET_TO_FILE' } }],
      references: [],
    };
    const result = resolve([row('INV-1', 10)], {
      catalog: catalogWith([existing], [holder(4000)]),
      decisions,
    });
    expect(result.plan.receipts[0]?.lines[0]?.quantityMilli).toBe(6000);
    expect(result.rejectedDecisions.rows).toEqual([]);
  });

  it('shows the details that differ from the card and never changes the card', () => {
    const result = resolve([row('INV-1', 1, 200)], {
      catalog: catalogWith([existing]),
      policy: 'SET_TO_FILE',
    });
    expect(result.problems[0]).toMatchObject({
      kind: 'EXISTING_CARD',
      detailsDiffer: {
        file: { name: 'Шолом', unit: 'шт.', unitPriceMinor: 20000 },
        registry: { name: 'Шолом', unit: 'шт.', unitPriceMinor: 10000 },
      },
    });
    expect(result.plan.newCards).toEqual([]);
  });

  it('sums repeated rows of one registry card and holder before comparing with the registry', () => {
    const result = resolve([row('INV-1', 2), row('INV-1', 3)], {
      catalog: catalogWith([existing]),
      policy: 'SET_TO_FILE',
    });
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toMatchObject({ rows: [2, 3], fileQuantityMilli: 5000 });
    expect(result.plan.receipts[0]?.lines[0]?.quantityMilli).toBe(5000);
  });

  it('refuses an archived card', () => {
    const archived = registryCard('c1', 'INV-1', 'Шолом', { isActive: false });
    const result = resolve([row('INV-1')], { catalog: catalogWith([archived]) });
    expect(result.problems[0]).toMatchObject({ kind: 'ARCHIVED_CARD', effective: { kind: 'SKIP' } });
    expect(result.plan.receipts).toEqual([]);
  });

  it('reports a row without a number that fits several cards, then follows the user’s choice', () => {
    const cards = [
      registryCard('c1', 'INV-1', 'Аптечка', { unitPriceMinor: 5000 }),
      registryCard('c2', 'INV-2', 'Аптечка', { unitPriceMinor: 5000 }),
    ];
    const line: ImportCell[] = ['', 'Аптечка', 'шт.', 50, 1, 'Склад', ''];
    const skipped = resolve([line], { catalog: catalogWith(cards) });
    expect(skipped.problems[0]).toMatchObject({
      kind: 'AMBIGUOUS_CARD',
      candidates: ['INV-1', 'INV-2'],
      effective: { kind: 'SKIP' },
    });

    const chosen = resolve([line], {
      catalog: catalogWith(cards),
      decisions: {
        rows: [
          {
            row: 2,
            problem: 'AMBIGUOUS_CARD',
            action: { kind: 'USE_CARD', inventoryNumber: 'INV-2' },
          },
          { row: 2, problem: 'EXISTING_CARD', action: { kind: 'SET_TO_FILE' } },
        ],
        references: [],
      },
    });
    expect(chosen.plan.receipts[0]?.lines).toEqual([
      { card: { kind: 'EXISTING', id: 'c2' }, quantityMilli: 1000 },
    ]);
  });
});

describe('resolveImport — values', () => {
  it('names the fields a row lacks and lets an override fill them', () => {
    const lines = [['INV-1', 'Шолом', 'шт.', 100, '', 'Склад', '']];
    const missing = resolve(lines);
    expect(missing.problems[0]).toMatchObject({
      kind: 'MISSING_VALUE',
      fields: ['QUANTITY'],
      effective: { kind: 'SKIP' },
    });
    const fixed = resolve(lines, { overrides: [{ row: 2, field: 'QUANTITY', value: '4' }] });
    expect(fixed.problems).toEqual([]);
    expect(fixed.plan.receipts[0]?.lines[0]?.quantityMilli).toBe(4000);
  });

  it('refuses a price that does not fit kopiykas and a quantity of zero', () => {
    const result = resolve([row('INV-1', 1, '12,345'), row('INV-2', 0)]);
    expect(result.problems[0]).toMatchObject({
      kind: 'INVALID_NUMBER',
      failures: [{ field: 'PRICE', text: '12,345', reason: 'DECIMALS' }],
    });
    expect(result.problems[1]).toMatchObject({
      kind: 'INVALID_NUMBER',
      failures: [{ field: 'QUANTITY', text: '0', reason: 'NOT_POSITIVE' }],
    });
    expect(result.totals.rowsSkipped).toBe(2);
  });

  it('ignores blank rows', () => {
    const result = resolve([row('INV-1'), ['', '', '', '', '', '', '']]);
    expect(result.totals.rowsRead).toBe(1);
  });
});

describe('resolveImport — places and people', () => {
  const unknownPlace: ImportCell[] = ['INV-1', 'Шолом', 'шт.', 100, 1, 'Новий склад', ''];

  it('plans to create an unknown place and reports it', () => {
    const result = resolve([unknownPlace]);
    expect(result.referenceProblems).toEqual([
      {
        field: 'LOCATION',
        name: 'Новий склад',
        foldedName: 'новий склад',
        rowCount: 1,
        effective: { kind: 'CREATE' },
      },
    ]);
    expect(result.plan.newReferences).toEqual([{ field: 'LOCATION', name: 'Новий склад' }]);
    expect(result.plan.receipts[0]?.location).toEqual({ kind: 'NEW', index: 0 });
  });

  it('skips the rows of a place the user chose to skip, creating nothing', () => {
    const result = resolve([unknownPlace], {
      decisions: {
        rows: [],
        references: [{ field: 'LOCATION', name: 'новий склад', action: { kind: 'SKIP_ROWS' } }],
      },
    });
    expect(result.totals.rowsSkipped).toBe(1);
    expect(result.plan.newReferences).toEqual([]);
    expect(result.plan.receipts).toEqual([]);
  });

  it('uses the existing place the user names instead of creating one', () => {
    const result = resolve([unknownPlace], {
      decisions: {
        rows: [],
        references: [
          { field: 'LOCATION', name: 'новий склад', action: { kind: 'USE_EXISTING', id: 'loc-1' } },
        ],
      },
    });
    expect(result.plan.newReferences).toEqual([]);
    expect(result.plan.receipts[0]?.location).toEqual({ kind: 'EXISTING', id: 'loc-1' });
  });

  it('creates nothing for a place only a skipped row used', () => {
    const result = resolve([
      ['INV-1', 'Шолом', 'шт.', 100, '', 'Новий склад', ''],
    ]);
    expect(result.problems[0]?.kind).toBe('MISSING_VALUE');
    expect(result.plan.newReferences).toEqual([]);
  });
});

describe('resolveImport — decisions that no longer apply', () => {
  it('rejects a decision for a row or problem that does not exist', () => {
    const result = resolve([row('INV-1')], {
      decisions: {
        rows: [
          { row: 99, problem: 'MISSING_VALUE', action: { kind: 'SKIP' } },
          { row: 2, problem: 'EXISTING_CARD', action: { kind: 'SET_TO_FILE' } },
        ],
        references: [{ field: 'PERSON', name: 'ніхто', action: { kind: 'CREATE' } }],
      },
    });
    expect(result.rejectedDecisions).toEqual({
      rows: [99, 2],
      references: [{ field: 'PERSON', name: 'ніхто' }],
    });
  });

  it('rejects an action the problem does not offer', () => {
    const result = resolve([row('INV-1', 1, 100), row('INV-1', 1, 200)], {
      decisions: {
        rows: [{ row: 3, problem: 'CONFLICTS_WITH_EARLIER_ROW', action: { kind: 'SET_TO_FILE' } }],
        references: [],
      },
    });
    expect(result.rejectedDecisions.rows).toEqual([3]);
    expect(result.problems[0]).toMatchObject({ effective: { kind: 'SKIP' } });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/excel-import-resolve.test.ts`
Expected: FAIL — `resolve-import` не знайдено.

- [ ] **Step 3: Write the implementation**

`src/domain/excel-import/resolve-import.ts`:

```ts
/**
 * Decides what an import would do with every row of a file, from the file, the registry and the
 * user's decisions alone. Pure: the preview on the screen and the commit that writes both call
 * this function with the same input, so what the user approved is what is written.
 *
 * Rows are matched to cards by `CardIndex` (the same rule reconciliation uses). Rows that reach a
 * card of the registry are grouped per card and holder and decided together; every other row
 * either creates a card or joins one the file created earlier. A row that cannot import is
 * skipped and reported; nothing it touched (cards, new places or people) is created.
 */
import { foldName } from './import-cell';
import { isHolderLevel, type ColumnMapping, type ReferenceField } from './import-fields';
import {
  rowProblemActions,
  type CardDetails,
  type ExistingCardPolicy,
  type ImportDecisions,
  type NewCard,
  type NewReference,
  type NumberFailureDetail,
  type PlannedRef,
  type Receipt,
  type ReceiptLine,
  type ResolvedImport,
  type RowAction,
  type RowProblem,
  type RowProblemDetail,
  type RowProblemKind,
} from './import-problems';
import { ReferenceResolver, type ResolvedReference } from './import-references';
import {
  CardIndex,
  type HolderBalance,
  type MatchableCard,
  type StatementCatalog,
} from './statement-matching';
import {
  identityOf,
  readStatementRows,
  type SourceRow,
  type StatementRow,
  type ValueOverride,
} from './statement-rows';

export type ResolveInput = {
  readonly rows: readonly SourceRow[];
  readonly mapping: ColumnMapping;
  readonly catalog: StatementCatalog;
  readonly decisions: ImportDecisions;
  readonly overrides: readonly ValueOverride[];
  /** What an import does with a card already in the registry when the user said nothing. */
  readonly existingCardPolicy: ExistingCardPolicy;
};

type Placement = {
  readonly location: ResolvedReference;
  readonly person: ResolvedReference | null;
};

/** `RECEIPT` posts stock at the holder; `WRITE_OFF` takes it out of the holder's storage share. */
type Success = {
  readonly kind: 'RECEIPT' | 'WRITE_OFF';
  readonly rows: readonly number[];
  readonly card: PlannedRef;
  readonly placement: Placement;
  readonly quantityMilli: number;
};

type NewCardDraft = {
  readonly inventoryNumber: string | null;
  readonly details: CardDetails;
  readonly sheet: string | null;
  readonly book: ResolvedReference | null;
  readonly category: ResolvedReference | null;
};

type ExistingGroup = {
  readonly card: MatchableCard;
  readonly placement: Placement;
  readonly rows: number[];
  readonly label: string;
  readonly firstDetails: CardDetails;
  quantityMilli: number;
};

const requiredFields = ['NAME', 'UNIT', 'PRICE', 'QUANTITY', 'LOCATION'] as const;

function referenceKey(reference: ResolvedReference): string {
  return reference.kind === 'EXISTING' ? `E:${reference.id}` : `P:${reference.key}`;
}

function plannedKey(reference: PlannedRef): string {
  return reference.kind === 'EXISTING' ? `E:${reference.id}` : `N:${reference.index}`;
}

function sameDetails(left: CardDetails, right: CardDetails): boolean {
  return (
    foldName(left.name) === foldName(right.name) &&
    foldName(left.unit) === foldName(right.unit) &&
    left.unitPriceMinor === right.unitPriceMinor
  );
}

function sum(balances: readonly HolderBalance[]): number {
  return balances.reduce((total, balance) => total + balance.quantityMilli, 0);
}

export function resolveImport(input: ResolveInput): ResolvedImport {
  const statementRows = readStatementRows(input);
  const refs = new ReferenceResolver(input.catalog.references, input.decisions.references);
  const index = new CardIndex(input.catalog.cards);
  const holderLevel = isHolderLevel(input.mapping);
  const decisionOf = new Map(
    input.decisions.rows.map((decision) => [`${decision.row}:${decision.problem}`, decision.action] as const),
  );
  const appliedDecisions = new Set<string>();
  const balancesOf = new Map<string, HolderBalance[]>();
  for (const balance of input.catalog.holders) {
    const list = balancesOf.get(balance.cardId) ?? [];
    list.push(balance);
    balancesOf.set(balance.cardId, list);
  }

  const problems: RowProblem[] = [];
  const skipped = new Set<number>();
  const successes: Success[] = [];
  const newCards: NewCardDraft[] = [];
  const fileCardPosition = new Map<string, number>();
  const generatedByKey = new Map<string, number>();
  const existingGroups = new Map<string, ExistingGroup>();

  const labelOf = (row: StatementRow): string =>
    row.values.INVENTORY_NUMBER || row.values.NAME || `Рядок ${row.row}`;
  const detailsOf = (row: StatementRow): CardDetails => ({
    name: row.values.NAME,
    unit: row.values.UNIT,
    unitPriceMinor: row.priceMinor ?? 0,
  });
  const quantityOf = (row: StatementRow): number => row.quantityMilli ?? 0;

  function pick(row: number, kind: RowProblemKind, candidates: readonly string[]): RowAction {
    const rule = rowProblemActions[kind];
    const key = `${row}:${kind}`;
    const decision = decisionOf.get(key);
    if (
      decision !== undefined &&
      rule.allowed.includes(decision.kind) &&
      (decision.kind !== 'USE_CARD' || candidates.includes(decision.inventoryNumber))
    ) {
      appliedDecisions.add(key);
      return decision;
    }
    return rule.fallback === 'POLICY'
      ? { kind: input.existingCardPolicy }
      : { kind: rule.fallback };
  }

  function report(
    at: { readonly row: number; readonly label: string },
    detail: RowProblemDetail,
    candidates: readonly string[] = [],
  ): RowAction {
    const effective = pick(at.row, detail.kind, candidates);
    problems.push({
      ...detail,
      row: at.row,
      label: at.label,
      actions: rowProblemActions[detail.kind].allowed,
      effective,
    });
    return effective;
  }

  /** A reference column's value; `failed` rows are already reported or skipped. */
  function referenceOf(
    row: StatementRow,
    field: ReferenceField,
  ): { readonly failed: true } | { readonly failed: false; readonly target: ResolvedReference | null } {
    const outcome = refs.resolve({ field, text: row.values[field], row: row.row });
    switch (outcome.kind) {
      case 'EMPTY':
        return { failed: false, target: null };
      case 'TARGET':
        return { failed: false, target: outcome.target };
      case 'SKIP':
        skipped.add(row.row);
        return { failed: true };
      case 'INACTIVE':
        report(
          { row: row.row, label: labelOf(row) },
          { kind: 'INACTIVE_REFERENCE', field, name: outcome.name },
        );
        skipped.add(row.row);
        return { failed: true };
    }
  }

  function placementOf(row: StatementRow): Placement | null {
    const location = referenceOf(row, 'LOCATION');
    if (location.failed || location.target === null) return null;
    const person = referenceOf(row, 'PERSON');
    if (person.failed) return null;
    return { location: location.target, person: person.target };
  }

  function createCard(row: StatementRow, number: string): PlannedRef | null {
    const book = referenceOf(row, 'BOOK');
    if (book.failed) return null;
    const category = referenceOf(row, 'CATEGORY');
    if (category.failed) return null;
    const position = newCards.length;
    newCards.push({
      inventoryNumber: number === '' ? null : number,
      details: detailsOf(row),
      sheet: row.values.SHEET === '' ? null : row.values.SHEET,
      book: book.target,
      category: category.target,
    });
    if (number !== '') {
      const id = `file:${position}`;
      fileCardPosition.set(id, position);
      index.add({
        id,
        inventoryNumber: number,
        ...detailsOf(row),
        isActive: true,
        origin: 'FILE',
        firstRow: row.row,
      });
    }
    return { kind: 'NEW', index: position };
  }

  function addNew(row: StatementRow, placement: Placement, card: PlannedRef): void {
    successes.push({
      kind: 'RECEIPT',
      rows: [row.row],
      card,
      placement,
      quantityMilli: quantityOf(row),
    });
  }

  function addToExisting(row: StatementRow, card: MatchableCard, placement: Placement): void {
    const holder = holderLevel
      ? `${referenceKey(placement.location)}|${placement.person === null ? '' : referenceKey(placement.person)}`
      : '';
    const key = `${card.id}|${holder}`;
    const group = existingGroups.get(key);
    if (group === undefined) {
      existingGroups.set(key, {
        card,
        placement,
        rows: [row.row],
        label: labelOf(row),
        firstDetails: detailsOf(row),
        quantityMilli: quantityOf(row),
      });
      return;
    }
    group.rows.push(row.row);
    group.quantityMilli += quantityOf(row);
  }

  /** The row means `card`: a card the file created earlier, or one of the registry. */
  function useCard(row: StatementRow, card: MatchableCard, placement: Placement): void {
    const position = fileCardPosition.get(card.id);
    if (position === undefined) {
      addToExisting(row, card, placement);
      return;
    }
    addNew(row, placement, { kind: 'NEW', index: position });
  }

  function useGeneratedCard(row: StatementRow, placement: Placement): void {
    const key = [foldName(row.values.NAME), foldName(row.values.UNIT), row.priceMinor ?? ''].join('|');
    const known = generatedByKey.get(key);
    if (known !== undefined) {
      addNew(row, placement, { kind: 'NEW', index: known });
      return;
    }
    const created = createCard(row, '');
    if (created === null || created.kind !== 'NEW') return;
    generatedByKey.set(key, created.index);
    addNew(row, placement, created);
  }

  function processNumbered(row: StatementRow, placement: Placement): void {
    const identity = identityOf(row);
    const details = detailsOf(row);
    const at = { row: row.row, label: labelOf(row) };
    const match = index.match(identity);
    if (match.kind === 'ARCHIVED') {
      report(at, { kind: 'ARCHIVED_CARD', inventoryNumber: identity.inventoryNumber });
      skipped.add(row.row);
      return;
    }
    if (match.kind === 'FOUND') {
      const { card } = match;
      if (card.origin === 'REGISTRY' || sameDetails(card, details)) {
        useCard(row, card, placement);
        return;
      }
      const action = report(at, {
        kind: 'CONFLICTS_WITH_EARLIER_ROW',
        inventoryNumber: identity.inventoryNumber,
        earlierRow: card.firstRow ?? row.row,
        file: details,
        earlier: { name: card.name, unit: card.unit, unitPriceMinor: card.unitPriceMinor },
      });
      if (action.kind === 'USE_FIRST_ROW') useCard(row, card, placement);
      else skipped.add(row.row);
      return;
    }
    const similar = index.sameKey({
      name: details.name,
      unit: details.unit,
      priceMinor: details.unitPriceMinor,
    });
    if (similar.length > 0) {
      const numbers = similar.map((card) => card.inventoryNumber);
      const action = report(at, { kind: 'POSSIBLE_DUPLICATE', candidates: numbers }, numbers);
      if (action.kind === 'USE_CARD') {
        const chosen = similar.find((card) => card.inventoryNumber === action.inventoryNumber);
        if (chosen !== undefined) {
          useCard(row, chosen, placement);
          return;
        }
      }
    }
    const created = createCard(row, identity.inventoryNumber);
    if (created === null) return;
    addNew(row, placement, created);
  }

  function processUnnumbered(row: StatementRow, placement: Placement): void {
    const match = index.match(identityOf(row));
    if (match.kind === 'FOUND') {
      useCard(row, match.card, placement);
      return;
    }
    if (match.kind === 'AMBIGUOUS') {
      const numbers = match.candidates.map((card) => card.inventoryNumber);
      const action = report(
        { row: row.row, label: labelOf(row) },
        { kind: 'AMBIGUOUS_CARD', candidates: numbers },
        numbers,
      );
      if (action.kind === 'USE_CARD') {
        const chosen = match.candidates.find((card) => card.inventoryNumber === action.inventoryNumber);
        if (chosen !== undefined) {
          useCard(row, chosen, placement);
          return;
        }
      }
      if (action.kind !== 'CREATE_NEW_CARD') {
        skipped.add(row.row);
        return;
      }
    }
    useGeneratedCard(row, placement);
  }

  const ready: StatementRow[] = [];
  for (const row of statementRows) {
    const at = { row: row.row, label: labelOf(row) };
    const missing = requiredFields.filter((field) => row.values[field] === '');
    if (missing.length > 0) {
      report(at, { kind: 'MISSING_VALUE', fields: missing });
      skipped.add(row.row);
      continue;
    }
    const failures: NumberFailureDetail[] = [...row.issues];
    if (row.quantityMilli === 0) {
      failures.push({ field: 'QUANTITY', text: row.values.QUANTITY, reason: 'NOT_POSITIVE' });
    }
    if (failures.length > 0) {
      report(at, { kind: 'INVALID_NUMBER', failures });
      skipped.add(row.row);
      continue;
    }
    ready.push(row);
  }

  const numbered = ready.filter((row) => row.values.INVENTORY_NUMBER !== '');
  const unnumbered = ready.filter((row) => row.values.INVENTORY_NUMBER === '');
  for (const row of [...numbered, ...unnumbered]) {
    const placement = placementOf(row);
    if (placement === null) continue;
    if (row.values.INVENTORY_NUMBER === '') processUnnumbered(row, placement);
    else processNumbered(row, placement);
  }

  /** The stock of the holder the group lands on, when that holder already exists. */
  const placementBalance = (group: ExistingGroup): HolderBalance | null => {
    const { location, person } = group.placement;
    if (location.kind !== 'EXISTING' || (person !== null && person.kind !== 'EXISTING')) return null;
    const personId = person === null ? null : person.id;
    const balances = balancesOf.get(group.card.id) ?? [];
    return (
      balances.find(
        (balance) => balance.locationId === location.id && balance.personId === personId,
      ) ?? null
    );
  };

  const groups = [...existingGroups.values()].sort(
    (left, right) => (left.rows[0] ?? 0) - (right.rows[0] ?? 0),
  );
  for (const group of groups) {
    const firstRow = group.rows[0] ?? 0;
    const holderBalance = placementBalance(group);
    // The registry's quantity is the version the file is compared with: the holder's when the
    // file names holders, the card's otherwise. Quantities are never added together.
    const registryQuantityMilli = holderLevel
      ? (holderBalance?.quantityMilli ?? 0)
      : sum(balancesOf.get(group.card.id) ?? []);
    const storageQuantityMilli = holderBalance?.storageQuantityMilli ?? 0;
    const setToFileDeltaMilli = group.quantityMilli - registryQuantityMilli;
    const setToFileBlocked =
      setToFileDeltaMilli < 0 && -setToFileDeltaMilli > storageQuantityMilli;
    const registry: CardDetails = {
      name: group.card.name,
      unit: group.card.unit,
      unitPriceMinor: group.card.unitPriceMinor,
    };
    const action = report(
      { row: firstRow, label: group.label },
      {
        kind: 'EXISTING_CARD',
        inventoryNumber: group.card.inventoryNumber,
        rows: group.rows,
        fileQuantityMilli: group.quantityMilli,
        registryQuantityMilli,
        storageQuantityMilli,
        setToFileDeltaMilli,
        setToFileBlocked,
        detailsDiffer: sameDetails(registry, group.firstDetails)
          ? null
          : { file: group.firstDetails, registry },
      },
    );
    if (action.kind === 'SET_TO_FILE' && setToFileDeltaMilli !== 0 && !setToFileBlocked) {
      successes.push({
        kind: setToFileDeltaMilli > 0 ? 'RECEIPT' : 'WRITE_OFF',
        rows: group.rows,
        card: { kind: 'EXISTING', id: group.card.id },
        placement: group.placement,
        quantityMilli: Math.abs(setToFileDeltaMilli),
      });
    } else {
      for (const row of group.rows) skipped.add(row);
    }
  }

  successes.sort((left, right) => (left.rows[0] ?? 0) - (right.rows[0] ?? 0));
  const pendingPosition = new Map<string, number>();
  const newReferences: NewReference[] = [];
  const settle = (reference: ResolvedReference | null): PlannedRef | null => {
    if (reference === null) return null;
    if (reference.kind === 'EXISTING') return reference;
    let position = pendingPosition.get(reference.key);
    if (position === undefined) {
      position = newReferences.length;
      pendingPosition.set(reference.key, position);
      newReferences.push(refs.describe(reference.key));
    }
    return { kind: 'NEW', index: position };
  };

  type Bucket = Map<
    string,
    { location: PlannedRef; person: PlannedRef | null; lines: Map<string, ReceiptLine> }
  >;
  const buckets: Record<Success['kind'], Bucket> = { RECEIPT: new Map(), WRITE_OFF: new Map() };
  for (const success of successes) {
    const location = settle(success.placement.location);
    const person = settle(success.placement.person);
    if (location === null) continue;
    const key = `${plannedKey(location)}|${person === null ? '' : plannedKey(person)}`;
    const bucket = buckets[success.kind];
    const receipt = bucket.get(key) ?? { location, person, lines: new Map<string, ReceiptLine>() };
    const lineKey = plannedKey(success.card);
    const previous = receipt.lines.get(lineKey);
    receipt.lines.set(lineKey, {
      card: success.card,
      quantityMilli: (previous?.quantityMilli ?? 0) + success.quantityMilli,
    });
    bucket.set(key, receipt);
  }
  const planned = (bucket: Bucket): Receipt[] =>
    [...bucket.values()].map((receipt) => ({
      location: receipt.location,
      person: receipt.person,
      lines: [...receipt.lines.values()],
    }));

  const plannedCards: NewCard[] = newCards.map((draft) => ({
    inventoryNumber: draft.inventoryNumber,
    name: draft.details.name,
    unit: draft.details.unit,
    unitPriceMinor: draft.details.unitPriceMinor,
    sheet: draft.sheet,
    book: settle(draft.book),
    category: settle(draft.category),
  }));
  const plannedReceipts = planned(buckets.RECEIPT);
  const plannedWriteOffs = planned(buckets.WRITE_OFF);

  const receiptLines = plannedReceipts.flatMap((receipt) => receipt.lines);
  const writeOffLines = plannedWriteOffs.flatMap((writeOff) => writeOff.lines);
  const existingCardsOf = (lines: readonly ReceiptLine[]): number =>
    new Set(lines.flatMap((line) => (line.card.kind === 'EXISTING' ? [line.card.id] : []))).size;
  const rowsImported = successes.reduce((total, success) => total + success.rows.length, 0);
  const rejectedRows = [
    ...new Set(
      input.decisions.rows
        .filter((decision) => !appliedDecisions.has(`${decision.row}:${decision.problem}`))
        .map((decision) => decision.row),
    ),
  ];

  return {
    problems: problems.sort((left, right) => left.row - right.row),
    referenceProblems: refs.problems(),
    rejectedDecisions: { rows: rejectedRows, references: refs.rejected() },
    plan: {
      newReferences,
      newCards: plannedCards,
      receipts: plannedReceipts,
      writeOffs: plannedWriteOffs,
    },
    totals: {
      rowsRead: rowsImported + skipped.size,
      rowsImported,
      rowsSkipped: skipped.size,
      rowsMerged: Math.max(0, rowsImported - receiptLines.length - writeOffLines.length),
      newCards: plannedCards.length,
      generatedNumbers: plannedCards.filter((card) => card.inventoryNumber === null).length,
      existingCardsIncreased: existingCardsOf(receiptLines),
      existingCardsDecreased: existingCardsOf(writeOffLines),
      writeOffs: plannedWriteOffs.length,
      receipts: plannedReceipts.length,
      newReferences: newReferences.length,
      possibleDuplicates: problems.filter((problem) => problem.kind === 'POSSIBLE_DUPLICATE').length,
    },
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/excel-import-resolve.test.ts`
Expected: PASS. Якщо TypeScript відхиляє spread у `report` (тип об'єднання), побудувати об'єкт проблеми окремо для кожного `detail.kind` через `switch`, не послаблюючи типів.

Run: `pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 5: Run the whole domain suite**

Run: `pnpm vitest run tests/unit/excel-import-numbers.test.ts tests/unit/excel-import-mapping.test.ts tests/unit/excel-import-reconcile.test.ts tests/unit/excel-import-references.test.ts tests/unit/excel-import-resolve.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/domain/excel-import tests/unit/excel-import-resolve.test.ts
git commit -m "feat(excel-import): resolve what an import does with every row

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---
### Task 7: Контракт `excelImport`, реєстр каналів і коди відмов

**Files:**
- Create: `src/shared/excel-import/contract.ts`
- Modify: `src/shared/ipc/registry.ts`
- Modify: `src/shared/ipc/result.ts` (коди відмов)
- Modify: `tests/integration/ipc-handlers.test.ts` (список просторів імен, ключі `api.excelImport`, таблиця викликів)
- Test: `tests/unit/excel-import-contract.test.ts`

**Interfaces:**
- Consumes: типи й `importFields`, `referenceFields`, `fixedValueFields`, `missingMappings` з домену (Tasks 3–6); `isValidCalendarDate`.
- Produces (`contract.ts`):
  - ліміти `maxImportFileBytes`, `maxImportRows`, `maxHeaderRow`, `sampleRowCount`; `importFieldTitles: Readonly<Record<ImportField, string>>`
  - `type ExcelImportRequest` (`source`, `mapping`, `parameters`, `decisions`, `overrides`), `type ExcelReconcileRequest` (`source`, `mapping`), `type ExcelInspectRequest` (`filePath | null`, `sheet | null`, `headerRow | null`)
  - `type ImportOpenedFileDto`, `type ImportInspectOutcomeDto = { status: 'CANCELLED' } | ImportOpenedFileDto`, `type ImportPreviewDto`, `type ImportCommitDto`
  - `excelImportChannels.{inspect, reconcile, preview, commit}` — `accounting:excel-import:*`
  - реекспорт типів і констант домену, потрібних renderer (`importFields`, `referenceFields`, `ColumnMapping`, `FieldSource`, `RowProblem`, `RowAction`, `ReconcileResult` тощо)

- [ ] **Step 1: Write the failing test**

`tests/unit/excel-import-contract.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { excelImportChannels } from '../../src/shared/excel-import/contract';

const column = (index: number) => ({ kind: 'COLUMN' as const, column: index });
const none = { kind: 'NONE' as const };

const mapping = {
  INVENTORY_NUMBER: column(0),
  NAME: column(1),
  UNIT: column(2),
  PRICE: column(3),
  QUANTITY: column(4),
  LOCATION: { kind: 'FIXED' as const, value: 'Склад' },
  PERSON: none,
  BOOK: none,
  SHEET: none,
  CATEGORY: none,
};
const source = { filePath: '/tmp/a.xlsx', sheet: 'Аркуш1', headerRow: 1 };
const parameters = {
  operationTypeId: 'type-1',
  operationDate: '2026-10-15',
  basisDocumentId: null,
  existingCardPolicy: 'SKIP' as const,
  writeOffOperationTypeId: null,
  writeOffBasisDocumentId: null,
};
const importRequest = {
  source,
  mapping,
  parameters,
  decisions: { rows: [], references: [] },
  overrides: [],
};

describe('excelImport channels', () => {
  it('accepts a file dialog request and a re-read request', () => {
    const { request } = excelImportChannels.inspect;
    expect(request.safeParse({ filePath: null, sheet: null, headerRow: null }).success).toBe(true);
    expect(request.safeParse({ filePath: '/a.xlsx', sheet: 'А', headerRow: 3 }).success).toBe(true);
  });

  it('accepts a reconciliation that maps only a quantity and a name', () => {
    const reconcile = {
      source,
      mapping: { ...mapping, INVENTORY_NUMBER: none, UNIT: none, PRICE: none, LOCATION: none },
    };
    expect(excelImportChannels.reconcile.request.safeParse(reconcile).success).toBe(true);
  });

  it('accepts a complete import request on preview and commit', () => {
    expect(excelImportChannels.preview.request.safeParse(importRequest).success).toBe(true);
    expect(excelImportChannels.commit.request.safeParse(importRequest).success).toBe(true);
  });

  it('rejects unknown keys', () => {
    expect(
      excelImportChannels.preview.request.safeParse({ ...importRequest, extra: 1 }).success,
    ).toBe(false);
    expect(
      excelImportChannels.inspect.request.safeParse({
        filePath: null,
        sheet: null,
        headerRow: null,
        extra: 1,
      }).success,
    ).toBe(false);
  });

  it('rejects a mapping that lacks what the tool needs', () => {
    const withoutQuantity = { ...importRequest, mapping: { ...mapping, QUANTITY: none } };
    expect(excelImportChannels.commit.request.safeParse(withoutQuantity).success).toBe(false);
    const noIdentity = {
      source,
      mapping: { ...mapping, INVENTORY_NUMBER: none, NAME: none },
    };
    expect(excelImportChannels.reconcile.request.safeParse(noIdentity).success).toBe(false);
  });

  it('allows one fixed value only for the place and the person', () => {
    const fixedName = {
      ...importRequest,
      mapping: { ...mapping, NAME: { kind: 'FIXED' as const, value: 'X' } },
    };
    expect(excelImportChannels.preview.request.safeParse(fixedName).success).toBe(false);
  });

  it('rejects a heading row beyond the limit, a bad date and an unknown policy', () => {
    const farHeader = { ...importRequest, source: { ...source, headerRow: 16 } };
    const badDate = { ...importRequest, parameters: { ...parameters, operationDate: '2026-02-30' } };
    const badPolicy = {
      ...importRequest,
      parameters: { ...parameters, existingCardPolicy: 'ADD_QUANTITY' },
    };
    for (const request of [farHeader, badDate, badPolicy]) {
      expect(excelImportChannels.preview.request.safeParse(request).success).toBe(false);
    }
  });

  it('rejects a USE_CARD decision without a number', () => {
    const decision = { row: 2, problem: 'AMBIGUOUS_CARD', action: { kind: 'USE_CARD' } };
    const request = { ...importRequest, decisions: { rows: [decision], references: [] } };
    expect(excelImportChannels.preview.request.safeParse(request).success).toBe(false);
  });

  it('names its channels under one prefix', () => {
    expect(Object.values(excelImportChannels).map((channel) => channel.name)).toEqual([
      'accounting:excel-import:inspect',
      'accounting:excel-import:reconcile',
      'accounting:excel-import:preview',
      'accounting:excel-import:commit',
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/excel-import-contract.test.ts`
Expected: FAIL — `contract` не знайдено.

- [ ] **Step 3: Write `src/shared/excel-import/contract.ts`**

```ts
/**
 * The `excelImport` namespace: four channels over one spreadsheet. `inspect` opens (or re-reads)
 * a file and describes it; `reconcile` compares it with the registry; `preview` and `commit` are
 * the import's review and its write and take the same request, so the screen shows what is
 * written. The file is named by the path main itself handed out; rows never cross to the renderer
 * except as the few sample rows `inspect` returns. Limits, field titles and every request shape
 * live here once; main validates them and the renderer reads the same types.
 */
import { z } from 'zod';
import { isValidCalendarDate } from '../../domain/calendar-date';
import {
  fixedValueFields,
  importFields,
  missingMappings,
  referenceFields,
  type ColumnMapping,
  type ImportField,
  type ImportMode,
  type ReferenceField,
} from '../../domain/excel-import/import-fields';
import { rowProblemKinds, type ResolvedImport } from '../../domain/excel-import/import-problems';
import type { ReconcileResult } from '../../domain/excel-import/reconcile-statement';
import { defineChannel } from '../ipc/channel';
import { identifierSchema } from '../ipc/identifier';

export { importFields, missingMappings, referenceFields } from '../../domain/excel-import/import-fields';
export type {
  ColumnMapping,
  FieldSource,
  ImportField,
  ImportMode,
  MappingGap,
  ReferenceField,
} from '../../domain/excel-import/import-fields';
export type {
  ExistingCardPolicy,
  ImportDecisions,
  ImportTotals,
  ReferenceAction,
  ReferenceDecision,
  ReferenceProblem,
  RejectedDecisions,
  RowAction,
  RowActionKind,
  RowDecision,
  RowProblem,
  RowProblemKind,
} from '../../domain/excel-import/import-problems';
export type {
  ReconcileLine,
  ReconcileResult,
  ReconcileStatus,
  UnitTotals,
} from '../../domain/excel-import/reconcile-statement';
export type { ValueOverride } from '../../domain/excel-import/statement-rows';

export const maxImportFileBytes = 10 * 1024 * 1024;
export const maxImportRows = 5000;
export const maxHeaderRow = 15;
export const sampleRowCount = 5;

/** The field names as the mapping screen and the problem list show them. */
export const importFieldTitles: Readonly<Record<ImportField, string>> = {
  INVENTORY_NUMBER: 'Інвентарний номер',
  NAME: 'Найменування',
  UNIT: 'Одиниця виміру',
  PRICE: 'Ціна за одиницю',
  QUANTITY: 'Кількість',
  LOCATION: 'Місце зберігання',
  PERSON: 'Відповідальна особа',
  BOOK: 'Книга обліку',
  SHEET: 'Аркуш',
  CATEGORY: 'Категорія',
};

const filePathSchema = z.string().min(1).max(1024);
const sheetNameSchema = z.string().min(1).max(200);
const headerRowSchema = z.number().int().min(1).max(maxHeaderRow);

const fieldSourceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('NONE') }),
  z.strictObject({ kind: z.literal('COLUMN'), column: z.number().int().min(0).max(1000) }),
  z.strictObject({ kind: z.literal('FIXED'), value: z.string().trim().min(1).max(200) }),
]);

const mappingShape = z.strictObject({
  INVENTORY_NUMBER: fieldSourceSchema,
  NAME: fieldSourceSchema,
  UNIT: fieldSourceSchema,
  PRICE: fieldSourceSchema,
  QUANTITY: fieldSourceSchema,
  LOCATION: fieldSourceSchema,
  PERSON: fieldSourceSchema,
  BOOK: fieldSourceSchema,
  SHEET: fieldSourceSchema,
  CATEGORY: fieldSourceSchema,
});

/** A mapping that gives the tool what it needs and uses one fixed value only where allowed. */
function mappingFor(mode: ImportMode) {
  return mappingShape.superRefine((mapping, context) => {
    for (const field of importFields) {
      if (mapping[field].kind === 'FIXED' && !fixedValueFields.includes(field)) {
        context.addIssue({
          code: 'custom',
          path: [field],
          message: 'Одне значення на весь файл можливе лише для місця й особи',
        });
      }
    }
    if (missingMappings(mapping, mode).length > 0) {
      context.addIssue({ code: 'custom', message: 'Не всі потрібні колонки співставлено' });
    }
  });
}

const sourceSchema = z.strictObject({
  filePath: filePathSchema,
  sheet: sheetNameSchema,
  headerRow: headerRowSchema,
});

const rowActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('SKIP') }),
  z.strictObject({ kind: z.literal('SET_TO_FILE') }),
  z.strictObject({ kind: z.literal('USE_FIRST_ROW') }),
  z.strictObject({ kind: z.literal('CREATE_NEW_CARD') }),
  z.strictObject({ kind: z.literal('USE_CARD'), inventoryNumber: z.string().min(1).max(200) }),
]);

const referenceActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('CREATE') }),
  z.strictObject({ kind: z.literal('USE_EXISTING'), id: identifierSchema }),
  z.strictObject({ kind: z.literal('SKIP_ROWS') }),
]);

const decisionsSchema = z.strictObject({
  rows: z
    .array(
      z.strictObject({
        row: z.number().int().min(1),
        problem: z.enum(rowProblemKinds),
        action: rowActionSchema,
      }),
    )
    .max(maxImportRows * 2),
  references: z
    .array(
      z.strictObject({
        field: z.enum(referenceFields),
        name: z.string().min(1).max(500),
        action: referenceActionSchema,
      }),
    )
    .max(1000),
});

const overridesSchema = z
  .array(
    z.strictObject({
      row: z.number().int().min(1),
      field: z.enum(importFields),
      value: z.string().max(500),
    }),
  )
  .max(maxImportRows * 10);

const parametersSchema = z.strictObject({
  /**
   * `null` until the user picks a type. The review does not read it and must work before the pick;
   * `commit` refuses `null` with a typed failure.
   */
  operationTypeId: identifierSchema.nullable(),
  operationDate: z.string().refine(isValidCalendarDate, 'Дата операції некоректна'),
  basisDocumentId: identifierSchema.nullable(),
  existingCardPolicy: z.enum(['SKIP', 'SET_TO_FILE']),
  /** Needed only when the review plans a technical write-off. */
  writeOffOperationTypeId: identifierSchema.nullable(),
  writeOffBasisDocumentId: identifierSchema.nullable(),
});

const inspectRequestSchema = z.strictObject({
  filePath: filePathSchema.nullable(),
  sheet: sheetNameSchema.nullable(),
  headerRow: headerRowSchema.nullable(),
});

const reconcileRequestSchema = z.strictObject({
  source: sourceSchema,
  mapping: mappingFor('RECONCILE'),
});

const importRequestSchema = z.strictObject({
  source: sourceSchema,
  mapping: mappingFor('IMPORT'),
  parameters: parametersSchema,
  decisions: decisionsSchema,
  overrides: overridesSchema,
});

export type ExcelInspectRequest = z.infer<typeof inspectRequestSchema>;
export type ExcelReconcileRequest = z.infer<typeof reconcileRequestSchema>;
export type ExcelImportRequest = z.infer<typeof importRequestSchema>;

export type ImportSheetDto = { readonly name: string; readonly rowCount: number };

/** The open file as the mapping screen needs it. */
export type ImportOpenedFileDto = {
  readonly status: 'OPENED';
  /** The path main handed out; the renderer sends it back and nothing else names a file. */
  readonly filePath: string;
  readonly fileName: string;
  readonly sheets: readonly ImportSheetDto[];
  readonly sheet: string;
  /** 1-based number of the heading row (a guess unless the request named one). */
  readonly headerRow: number;
  readonly headers: readonly string[];
  readonly sampleRows: readonly (readonly string[])[];
  readonly suggestedMapping: ColumnMapping;
};

export type ImportInspectOutcomeDto = { readonly status: 'CANCELLED' } | ImportOpenedFileDto;

/** Active records the review offers for «це те саме, що …», per reference book. */
export type ImportReferenceChoicesDto = Readonly<
  Record<ReferenceField, readonly { readonly id: string; readonly name: string }[]>
>;

/** The resolved import without its write plan, plus the records the review may point to. */
export type ImportPreviewDto = Omit<ResolvedImport, 'plan'> & {
  readonly references: ImportReferenceChoicesDto;
};

export type ImportCommitDto = {
  readonly newCards: number;
  readonly existingCardsIncreased: number;
  readonly existingCardsDecreased: number;
  readonly receipts: number;
  readonly writeOffs: number;
  readonly newReferences: number;
  readonly rowsImported: number;
  readonly rowsSkipped: number;
};

/** The `excelImport` namespace of `AccountingApi`. */
export const excelImportChannels = {
  inspect: defineChannel<ImportInspectOutcomeDto>()({
    name: 'accounting:excel-import:inspect',
    request: inspectRequestSchema,
  }),
  reconcile: defineChannel<ReconcileResult>()({
    name: 'accounting:excel-import:reconcile',
    request: reconcileRequestSchema,
  }),
  preview: defineChannel<ImportPreviewDto>()({
    name: 'accounting:excel-import:preview',
    request: importRequestSchema,
  }),
  commit: defineChannel<ImportCommitDto>()({
    name: 'accounting:excel-import:commit',
    request: importRequestSchema,
  }),
} as const;
```

- [ ] **Step 4: Register the namespace**

`src/shared/ipc/registry.ts`: додати `import { excelImportChannels } from '../excel-import/contract';` разом з іншими імпортами і `excelImport: excelImportChannels,` після `labels: labelsChannels,`.

- [ ] **Step 5: Add the public error codes**

У `src/shared/ipc/result.ts` до кінця `PublicErrorCode` (після `| 'LABEL_WRITE_FAILURE'`) додати:

```ts
  | 'IMPORT_FILE_NOT_CHOSEN'
  | 'IMPORT_FILE_NOT_XLSX'
  | 'IMPORT_FILE_TOO_LARGE'
  | 'IMPORT_FILE_UNREADABLE'
  | 'IMPORT_SHEET_NOT_FOUND'
  | 'IMPORT_TOO_MANY_ROWS'
  | 'IMPORT_REGISTRY_EMPTY'
  | 'IMPORT_OPERATION_TYPE_INVALID'
  | 'IMPORT_WRITE_OFF_TYPE_REQUIRED'
  | 'IMPORT_DECISION_STALE'
  | 'IMPORT_NOTHING_TO_IMPORT'
```
(крапку з комою після останнього рядка зберегти, як було після `LABEL_WRITE_FAILURE`.)

- [ ] **Step 6: Extend the preload test**

У `tests/integration/ipc-handlers.test.ts`:
1. імпортувати `excelImportChannels` з `../../src/shared/excel-import/contract`;
2. поряд із `labelsRequest` оголосити мінімальний запит:

```ts
const excelImportSource = { filePath: '/tmp/a.xlsx', sheet: 'Аркуш1', headerRow: 1 };
const excelImportMapping = {
  INVENTORY_NUMBER: { kind: 'NONE' as const },
  NAME: { kind: 'COLUMN' as const, column: 0 },
  UNIT: { kind: 'COLUMN' as const, column: 1 },
  PRICE: { kind: 'COLUMN' as const, column: 2 },
  QUANTITY: { kind: 'COLUMN' as const, column: 3 },
  LOCATION: { kind: 'FIXED' as const, value: 'Склад' },
  PERSON: { kind: 'NONE' as const },
  BOOK: { kind: 'NONE' as const },
  SHEET: { kind: 'NONE' as const },
  CATEGORY: { kind: 'NONE' as const },
};
const excelImportRequest = {
  source: excelImportSource,
  mapping: excelImportMapping,
  parameters: {
    operationTypeId: 'type-1',
    operationDate: '2026-10-15',
    basisDocumentId: null,
    existingCardPolicy: 'SKIP' as const,
    writeOffOperationTypeId: null,
    writeOffBasisDocumentId: null,
  },
  decisions: { rows: [], references: [] },
  overrides: [],
};
```
3. у списку `Object.keys(api)` (тест «exposes only frozen AccountingApi capabilities») додати `'excelImport'` після `'labels'`;
4. після `expect(Object.keys(api.labels)).toEqual(['generate']);` додати `expect(Object.keys(api.excelImport)).toEqual(['inspect', 'reconcile', 'preview', 'commit']);`;
5. у таблицю викликів після запису `api.labels.generate(labelsRequest)` додати чотири записи:

```ts
      {
        invoke: () => api.excelImport.inspect({ filePath: null, sheet: null, headerRow: null }),
        channel: excelImportChannels.inspect.name,
        request: { filePath: null, sheet: null, headerRow: null },
      },
      {
        invoke: () =>
          api.excelImport.reconcile({ source: excelImportSource, mapping: excelImportMapping }),
        channel: excelImportChannels.reconcile.name,
        request: { source: excelImportSource, mapping: excelImportMapping },
      },
      {
        invoke: () => api.excelImport.preview(excelImportRequest),
        channel: excelImportChannels.preview.name,
        request: excelImportRequest,
      },
      {
        invoke: () => api.excelImport.commit(excelImportRequest),
        channel: excelImportChannels.commit.name,
        request: excelImportRequest,
      },
```

- [ ] **Step 7: Run tests**

Run: `pnpm vitest run tests/unit/excel-import-contract.test.ts tests/integration/ipc-handlers.test.ts tests/unit/channel-api.test.ts`
Expected: PASS.

Run: `pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/shared tests/unit/excel-import-contract.test.ts tests/integration/ipc-handlers.test.ts
git commit -m "feat(excel-import): add the excelImport IPC contract and error codes

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Читання файла, звірка й перегляд (application)

**Files:**
- Create: `src/application/excel-import/failures.ts`
- Create: `src/application/excel-import/ports.ts`
- Create: `src/application/excel-import/load-statement.ts`
- Create: `src/application/excel-import/excel-import-inspection.ts`
- Create: `src/application/excel-import/excel-reconcile.ts`
- Create: `src/application/excel-import/excel-import-preview.ts`
- Test: `tests/unit/excel-import-application.test.ts`

**Interfaces:**
- Consumes: домен (Tasks 2–6); `ExcelImportRequest`, `ExcelReconcileRequest`, `ImportOpenedFileDto`, `ImportPreviewDto`, ліміти (Task 7); `StorageFailure`.
- Produces (`failures.ts`): `ExcelImportFailure`, `ImportFileFailure`, `importFailures` (готові значення відмов).
- Produces (`ports.ts`):
  - `type WorkbookSheet = { name: string; rows: readonly (readonly ImportCell[])[] }`
  - `interface WorkbookReader { read(filePath: string): Promise<Result<readonly WorkbookSheet[], ImportFileFailure>> }`
  - `interface ExcelImportReader { readCatalog(): Result<StatementCatalog, StorageFailure> }`
  - `interface ImportWriter<Transaction> { readCatalog(transaction: Transaction): StatementCatalog; insertReference(transaction: Transaction, input: { field: ReferenceField; name: string }): string }`
- Produces: `class ExcelImportInspection` (`constructor(reader)`, `inspect({ filePath, sheet, headerRow }): Promise<Result<ImportOpenedFileDto, ExcelImportFailure>>`); `class ExcelReconcile` (`constructor(reader, registry)`, `reconcile(request): Promise<Result<ReconcileResult, ExcelImportFailure>>`); `class ExcelImportPreview` (`constructor(reader, registry)`, `preview(request): Promise<Result<ImportPreviewDto, ExcelImportFailure>>`); `loadStatementRows(reader, source): Promise<Result<readonly SourceRow[], ExcelImportFailure>>`.

- [ ] **Step 1: Write the failing test**

`tests/unit/excel-import-application.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { ExcelImportInspection } from '../../src/application/excel-import/excel-import-inspection';
import { ExcelImportPreview } from '../../src/application/excel-import/excel-import-preview';
import { ExcelReconcile } from '../../src/application/excel-import/excel-reconcile';
import type {
  ExcelImportReader,
  WorkbookReader,
  WorkbookSheet,
} from '../../src/application/excel-import/ports';
import type { ImportCell } from '../../src/domain/excel-import/import-cell';
import type {
  MatchableCard,
  StatementCatalog,
} from '../../src/domain/excel-import/statement-matching';
import { ok } from '../../src/domain/result';
import type { ExcelImportRequest } from '../../src/shared/excel-import/contract';

const sheet = (name: string, rows: ImportCell[][]): WorkbookSheet => ({ name, rows });
const reader = (sheets: WorkbookSheet[]): WorkbookReader => ({ read: async () => ok(sheets) });
const registry = (catalog: StatementCatalog): ExcelImportReader => ({
  readCatalog: () => ok(catalog),
});

const emptyCatalog: StatementCatalog = {
  cards: [],
  holders: [],
  references: {
    LOCATION: [{ id: 'loc-1', name: 'Склад', isActive: true }],
    PERSON: [],
    BOOK: [],
    CATEGORY: [],
  },
};
const existingCard: MatchableCard = {
  id: 'c1',
  inventoryNumber: 'INV-1',
  name: 'Шолом',
  unit: 'шт.',
  unitPriceMinor: 10000,
  isActive: true,
  origin: 'REGISTRY',
  firstRow: null,
};
const filledCatalog: StatementCatalog = {
  ...emptyCatalog,
  cards: [existingCard],
  holders: [
    {
      cardId: 'c1',
      locationId: 'loc-1',
      personId: null,
      quantityMilli: 4000,
      storageQuantityMilli: 4000,
    },
  ],
};

describe('ExcelImportInspection', () => {
  const rows: ImportCell[][] = [
    ['Відомість майна'],
    [],
    ['Інв. №', 'Найменування', '', 'Кількість'],
    ['INV-1', 'Шолом', 'x', 3],
    ['INV-2', 'Каска', null, 2],
  ];

  it('opens the first sheet with rows, guesses the heading row and names blank headings', async () => {
    const inspection = new ExcelImportInspection(
      reader([sheet('Порожній', []), sheet('Відомість', rows)]),
    );
    const result = await inspection.inspect({
      filePath: '/files/a.xlsx',
      sheet: null,
      headerRow: null,
    });
    expect(result).toMatchObject({
      ok: true,
      value: {
        status: 'OPENED',
        filePath: '/files/a.xlsx',
        fileName: 'a.xlsx',
        sheet: 'Відомість',
        headerRow: 3,
        headers: ['Інв. №', 'Найменування', 'Колонка 3', 'Кількість'],
        sampleRows: [
          ['INV-1', 'Шолом', 'x', '3'],
          ['INV-2', 'Каска', '', '2'],
        ],
        sheets: [
          { name: 'Порожній', rowCount: 0 },
          { name: 'Відомість', rowCount: 5 },
        ],
        suggestedMapping: {
          INVENTORY_NUMBER: { kind: 'COLUMN', column: 0 },
          NAME: { kind: 'COLUMN', column: 1 },
          QUANTITY: { kind: 'COLUMN', column: 3 },
        },
      },
    });
  });

  it('honours the sheet and heading row the user named', async () => {
    const inspection = new ExcelImportInspection(reader([sheet('Відомість', rows)]));
    const result = await inspection.inspect({
      filePath: '/a.xlsx',
      sheet: 'Відомість',
      headerRow: 4,
    });
    expect(result).toMatchObject({
      ok: true,
      value: { headerRow: 4, headers: ['INV-1', 'Шолом', 'x', '3'] },
    });
  });

  it('refuses a sheet the file does not have', async () => {
    const inspection = new ExcelImportInspection(reader([sheet('Відомість', rows)]));
    expect(
      await inspection.inspect({ filePath: '/a.xlsx', sheet: 'Інший', headerRow: null }),
    ).toMatchObject({ ok: false, error: { code: 'IMPORT_SHEET_NOT_FOUND' } });
  });

  it('refuses a sheet with more data rows than the limit', async () => {
    const many: ImportCell[][] = Array.from({ length: 5003 }, () => ['a', 'b']);
    const inspection = new ExcelImportInspection(reader([sheet('Багато', many)]));
    expect(
      await inspection.inspect({ filePath: '/a.xlsx', sheet: null, headerRow: null }),
    ).toMatchObject({ ok: false, error: { code: 'IMPORT_TOO_MANY_ROWS' } });
  });
});

const source = { filePath: '/a.xlsx', sheet: 'Аркуш', headerRow: 1 };
const column = (index: number) => ({ kind: 'COLUMN' as const, column: index });
const none = { kind: 'NONE' as const };
const importMapping = {
  INVENTORY_NUMBER: column(0),
  NAME: column(1),
  UNIT: column(2),
  PRICE: column(3),
  QUANTITY: column(4),
  LOCATION: column(5),
  PERSON: none,
  BOOK: none,
  SHEET: none,
  CATEGORY: none,
};
const statement = sheet('Аркуш', [
  ['Інв. №', 'Назва', 'Од.', 'Ціна', 'Кількість', 'Місце'],
  ['INV-1', 'Шолом', 'шт.', 100, 10, 'Склад'],
]);
const request: ExcelImportRequest = {
  source,
  mapping: importMapping,
  parameters: {
    operationTypeId: 'opening',
    operationDate: '2026-10-15',
    basisDocumentId: null,
    existingCardPolicy: 'SKIP',
    writeOffOperationTypeId: null,
    writeOffBasisDocumentId: null,
  },
  decisions: { rows: [], references: [] },
  overrides: [],
};

describe('ExcelReconcile', () => {
  it('refuses to reconcile with an empty registry', async () => {
    const reconcile = new ExcelReconcile(reader([statement]), registry(emptyCatalog));
    expect(await reconcile.reconcile({ source, mapping: importMapping })).toMatchObject({
      ok: false,
      error: { code: 'IMPORT_REGISTRY_EMPTY' },
    });
  });

  it('compares the file with the registry', async () => {
    const reconcile = new ExcelReconcile(reader([statement]), registry(filledCatalog));
    const result = await reconcile.reconcile({ source, mapping: importMapping });
    expect(result).toMatchObject({
      ok: true,
      value: {
        lines: [{ status: 'FILE_MORE', fileQuantityMilli: 10000, systemQuantityMilli: 4000 }],
      },
    });
  });

  it('refuses a sheet that is not in the file', async () => {
    const reconcile = new ExcelReconcile(reader([statement]), registry(filledCatalog));
    const result = await reconcile.reconcile({
      source: { ...source, sheet: 'Інший' },
      mapping: importMapping,
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_SHEET_NOT_FOUND' } });
  });
});

describe('ExcelImportPreview', () => {
  it('returns the review without the write plan and lists the records it may point to', async () => {
    const preview = new ExcelImportPreview(reader([statement]), registry(filledCatalog));
    const result = await preview.preview(request);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).not.toHaveProperty('plan');
    expect(result.value.problems[0]).toMatchObject({
      kind: 'EXISTING_CARD',
      effective: { kind: 'SKIP' },
      setToFileDeltaMilli: 6000,
    });
    expect(result.value.references.LOCATION).toEqual([{ id: 'loc-1', name: 'Склад' }]);
    expect(result.value.totals.rowsSkipped).toBe(1);
  });

  it('numbers rows as Excel does, counting the rows above the heading', async () => {
    const shifted = sheet('Аркуш', [
      ['Відомість'],
      ['Інв. №', 'Назва', 'Од.', 'Ціна', 'Кількість', 'Місце'],
      ['INV-1', 'Шолом', 'шт.', 100, 10, 'Склад'],
    ]);
    const preview = new ExcelImportPreview(reader([shifted]), registry(filledCatalog));
    const result = await preview.preview({ ...request, source: { ...source, headerRow: 2 } });
    expect(result).toMatchObject({ ok: true, value: { problems: [{ row: 3 }] } });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/unit/excel-import-application.test.ts`
Expected: FAIL — модулі `application/excel-import/*` не знайдено.

- [ ] **Step 3: Write `failures.ts`**

```ts
import type { InventoryFailure } from '../inventory/failures';
import type { OperationFailure } from '../operations/failures';
import type { StorageFailure } from '../storage-failure';

export type ImportFileFailure = {
  readonly code: 'IMPORT_FILE_NOT_XLSX' | 'IMPORT_FILE_TOO_LARGE' | 'IMPORT_FILE_UNREADABLE';
  readonly message: string;
};

type ImportRefusal = {
  readonly code:
    | 'IMPORT_SHEET_NOT_FOUND'
    | 'IMPORT_TOO_MANY_ROWS'
    | 'IMPORT_REGISTRY_EMPTY'
    | 'IMPORT_OPERATION_TYPE_INVALID'
    | 'IMPORT_WRITE_OFF_TYPE_REQUIRED'
    | 'IMPORT_DECISION_STALE'
    | 'IMPORT_NOTHING_TO_IMPORT';
  readonly message: string;
};

/** Every typed failure a reconciliation or an import can return. */
export type ExcelImportFailure =
  | StorageFailure
  | InventoryFailure
  | OperationFailure
  | ImportFileFailure
  | ImportRefusal;

/** The refusals the use cases raise themselves, each with its stable code and screen message. */
export const importFailures = {
  fileUnreadable: {
    code: 'IMPORT_FILE_UNREADABLE',
    message: 'Не вдалося прочитати файл: він пошкоджений або не містить аркушів',
  },
  sheetNotFound: {
    code: 'IMPORT_SHEET_NOT_FOUND',
    message: 'Аркуша з такою назвою у файлі немає',
  },
  tooManyRows: {
    code: 'IMPORT_TOO_MANY_ROWS',
    message: 'У файлі забагато рядків: можна опрацювати до 5000 рядків даних',
  },
  registryEmpty: {
    code: 'IMPORT_REGISTRY_EMPTY',
    message: 'В обліку ще немає майна — звіряти нема з чим',
  },
  operationTypeInvalid: {
    code: 'IMPORT_OPERATION_TYPE_INVALID',
    message: 'Тип операції не підходить: потрібен активний тип із відповідним механізмом',
  },
  writeOffTypeRequired: {
    code: 'IMPORT_WRITE_OFF_TYPE_REQUIRED',
    message: 'Для приведення кількості до файла потрібен тип операції списання',
  },
  decisionStale: {
    code: 'IMPORT_DECISION_STALE',
    message: 'Дані змінилися, і частина рішень більше не діє. Перегляньте проблеми ще раз',
  },
  nothingToImport: {
    code: 'IMPORT_NOTHING_TO_IMPORT',
    message: 'Немає чого імпортувати: усі рядки пропущено або не змінюють облік',
  },
} as const satisfies Readonly<Record<string, ExcelImportFailure>>;
```

- [ ] **Step 4: Write `ports.ts`**

```ts
/**
 * What the Excel import needs from outside: the workbook reader, the registry read for screens,
 * and the writer whose calls run inside the transaction of `commit`. None of them decides
 * anything: matching, reconciliation and resolution are domain functions.
 */
import type { ImportCell } from '../../domain/excel-import/import-cell';
import type { ReferenceField } from '../../domain/excel-import/import-fields';
import type { StatementCatalog } from '../../domain/excel-import/statement-matching';
import type { Result } from '../../domain/result';
import type { StorageFailure } from '../storage-failure';
import type { ImportFileFailure } from './failures';

/** One sheet as the reader returns it: row 0 is Excel row 1, empty cells are `null`. */
export type WorkbookSheet = {
  readonly name: string;
  readonly rows: readonly (readonly ImportCell[])[];
};

export interface WorkbookReader {
  read(filePath: string): Promise<Result<readonly WorkbookSheet[], ImportFileFailure>>;
}

/** The registry as a statement is compared with it, for the read-only screens. */
export interface ExcelImportReader {
  readCatalog(): Result<StatementCatalog, StorageFailure>;
}

/**
 * Writes the records an import creates, inside the transaction `commit` opened. It holds no
 * rules and no `catch`. Cards and operations are written through `InventoryCommands` and
 * `OperationCommands`, so their rules apply unchanged.
 */
export interface ImportWriter<Transaction> {
  /** The registry as `commit` re-reads it inside its own transaction. */
  readCatalog(transaction: Transaction): StatementCatalog;
  /** Inserts an active record and returns its id. */
  insertReference(
    transaction: Transaction,
    input: { readonly field: ReferenceField; readonly name: string },
  ): string;
}
```

- [ ] **Step 5: Write `load-statement.ts`**

```ts
import { err, ok, type Result } from '../../domain/result';
import type { SourceRow } from '../../domain/excel-import/statement-rows';
import { maxImportRows } from '../../shared/excel-import/contract';
import { importFailures, type ExcelImportFailure } from './failures';
import type { WorkbookReader } from './ports';

/**
 * The data rows of one sheet, numbered as Excel numbers them: the heading is row `headerRow`, the
 * first data row follows it. Refuses a missing sheet and a sheet beyond the row limit.
 */
export async function loadStatementRows(
  reader: WorkbookReader,
  source: { readonly filePath: string; readonly sheet: string; readonly headerRow: number },
): Promise<Result<readonly SourceRow[], ExcelImportFailure>> {
  const read = await reader.read(source.filePath);
  if (!read.ok) return read;
  const sheet = read.value.find((candidate) => candidate.name === source.sheet);
  if (sheet === undefined) return err(importFailures.sheetNotFound);
  const dataRows = sheet.rows.slice(source.headerRow);
  if (dataRows.length > maxImportRows) return err(importFailures.tooManyRows);
  return ok(dataRows.map((cells, position) => ({ row: source.headerRow + position + 1, cells })));
}
```

- [ ] **Step 6: Write `excel-import-inspection.ts`**

```ts
import { cellText, type ImportCell } from '../../domain/excel-import/import-cell';
import { suggestMapping } from '../../domain/excel-import/import-fields';
import { err, ok, type Result } from '../../domain/result';
import {
  maxHeaderRow,
  maxImportRows,
  sampleRowCount,
  type ImportOpenedFileDto,
} from '../../shared/excel-import/contract';
import { importFailures, type ExcelImportFailure } from './failures';
import type { WorkbookReader } from './ports';

/** The first row, among the first `maxHeaderRow`, with at least two filled cells: a title row has one. */
function guessHeaderRow(rows: readonly (readonly ImportCell[])[]): number {
  const filled = (row: readonly ImportCell[]): number =>
    row.filter((cell) => cellText(cell) !== '').length;
  const candidates = rows.slice(0, maxHeaderRow);
  const likely = candidates.findIndex((row) => filled(row) >= 2);
  if (likely >= 0) return likely + 1;
  const any = candidates.findIndex((row) => filled(row) >= 1);
  return any >= 0 ? any + 1 : 1;
}

function fileNameOf(filePath: string): string {
  return filePath.split(/[\\/]/u).pop() ?? filePath;
}

/**
 * Describes an open file for the mapping screen: its sheets, the heading row (guessed unless the
 * user named one), the headings, a few sample rows as text and the mapping the headings suggest.
 * Reading only; the dialog and the allowlist of chosen files belong to `main`.
 */
export class ExcelImportInspection {
  public constructor(private readonly reader: WorkbookReader) {}

  public async inspect(input: {
    readonly filePath: string;
    readonly sheet: string | null;
    readonly headerRow: number | null;
  }): Promise<Result<ImportOpenedFileDto, ExcelImportFailure>> {
    const read = await this.reader.read(input.filePath);
    if (!read.ok) return read;
    const sheets = read.value;
    const chosen =
      input.sheet === null
        ? (sheets.find((sheet) => sheet.rows.length > 0) ?? sheets[0])
        : sheets.find((sheet) => sheet.name === input.sheet);
    if (chosen === undefined) {
      return err(
        input.sheet === null ? importFailures.fileUnreadable : importFailures.sheetNotFound,
      );
    }
    const headerRow = input.headerRow ?? guessHeaderRow(chosen.rows);
    if (chosen.rows.length - headerRow > maxImportRows) return err(importFailures.tooManyRows);

    const heading = chosen.rows[headerRow - 1] ?? [];
    const samples = chosen.rows.slice(headerRow, headerRow + sampleRowCount);
    const width = Math.max(heading.length, ...samples.map((row) => row.length));
    const columns = Array.from({ length: width }, (_, column) => column);
    const headers = columns.map((column) => cellText(heading[column]) || `Колонка ${column + 1}`);
    return ok({
      status: 'OPENED',
      filePath: input.filePath,
      fileName: fileNameOf(input.filePath),
      sheets: sheets.map((sheet) => ({ name: sheet.name, rowCount: sheet.rows.length })),
      sheet: chosen.name,
      headerRow,
      headers,
      sampleRows: samples.map((row) => columns.map((column) => cellText(row[column]))),
      suggestedMapping: suggestMapping(headers),
    });
  }
}
```

- [ ] **Step 7: Write `excel-reconcile.ts`**

```ts
import {
  reconcileStatement,
  type ReconcileResult,
} from '../../domain/excel-import/reconcile-statement';
import { readStatementRows } from '../../domain/excel-import/statement-rows';
import { err, ok, type Result } from '../../domain/result';
import type { ExcelReconcileRequest } from '../../shared/excel-import/contract';
import { importFailures, type ExcelImportFailure } from './failures';
import { loadStatementRows } from './load-statement';
import type { ExcelImportReader, WorkbookReader } from './ports';

/**
 * Compares a statement with the registry and writes nothing. An empty registry (no card at all,
 * archived ones included) has nothing to compare with and is refused.
 */
export class ExcelReconcile {
  public constructor(
    private readonly reader: WorkbookReader,
    private readonly registry: ExcelImportReader,
  ) {}

  public async reconcile(
    request: ExcelReconcileRequest,
  ): Promise<Result<ReconcileResult, ExcelImportFailure>> {
    const rows = await loadStatementRows(this.reader, request.source);
    if (!rows.ok) return rows;
    const catalog = this.registry.readCatalog();
    if (!catalog.ok) return catalog;
    if (catalog.value.cards.length === 0) return err(importFailures.registryEmpty);
    return ok(
      reconcileStatement({
        rows: readStatementRows({ rows: rows.value, mapping: request.mapping, overrides: [] }),
        mapping: request.mapping,
        catalog: catalog.value,
      }),
    );
  }
}
```

- [ ] **Step 8: Write `excel-import-preview.ts`**

```ts
import type { ReferenceField } from '../../domain/excel-import/import-fields';
import { resolveImport } from '../../domain/excel-import/resolve-import';
import { ok, type Result } from '../../domain/result';
import type { ExcelImportRequest, ImportPreviewDto } from '../../shared/excel-import/contract';
import type { ExcelImportFailure } from './failures';
import { loadStatementRows } from './load-statement';
import type { ExcelImportReader, WorkbookReader } from './ports';

/**
 * The import's review: the same `resolveImport` that `commit` runs, with the write plan left out.
 * Reads the file and the registry afresh on every call; nothing is remembered between calls.
 */
export class ExcelImportPreview {
  public constructor(
    private readonly reader: WorkbookReader,
    private readonly registry: ExcelImportReader,
  ) {}

  public async preview(
    request: ExcelImportRequest,
  ): Promise<Result<ImportPreviewDto, ExcelImportFailure>> {
    const rows = await loadStatementRows(this.reader, request.source);
    if (!rows.ok) return rows;
    const catalog = this.registry.readCatalog();
    if (!catalog.ok) return catalog;
    const resolved = resolveImport({
      rows: rows.value,
      mapping: request.mapping,
      catalog: catalog.value,
      decisions: request.decisions,
      overrides: request.overrides,
      existingCardPolicy: request.parameters.existingCardPolicy,
    });
    const choicesOf = (field: ReferenceField) =>
      catalog.value.references[field]
        .filter((reference) => reference.isActive)
        .map((reference) => ({ id: reference.id, name: reference.name }));
    return ok({
      problems: resolved.problems,
      referenceProblems: resolved.referenceProblems,
      rejectedDecisions: resolved.rejectedDecisions,
      totals: resolved.totals,
      references: {
        LOCATION: choicesOf('LOCATION'),
        PERSON: choicesOf('PERSON'),
        BOOK: choicesOf('BOOK'),
        CATEGORY: choicesOf('CATEGORY'),
      },
    });
  }
}
```

- [ ] **Step 9: Run test to verify it passes**

Run: `pnpm vitest run tests/unit/excel-import-application.test.ts && pnpm typecheck && pnpm lint`
Expected: PASS. Тест «numbers rows as Excel does» фіксує, що перший рядок даних під заголовком у рядку 2 має номер 3.

- [ ] **Step 10: Commit**

```bash
git add src/application/excel-import tests/unit/excel-import-application.test.ts
git commit -m "feat(excel-import): inspect a file, reconcile it and preview an import

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Читач `.xlsx` і SQLite-адаптери

**Files:**
- Create: `src/infrastructure/excel-import/xlsx-workbook-reader.ts`
- Create: `src/infrastructure/excel-import/generated-inventory-number.ts`
- Create: `src/infrastructure/database/excel-import/sqlite-excel-import.ts`
- Test: `tests/integration/xlsx-workbook-reader.test.ts`
- Test: `tests/integration/excel-import-catalog.test.ts`
- Test: `tests/unit/generated-inventory-number.test.ts`

**Interfaces:**
- Consumes: `WorkbookReader`, `ExcelImportReader`, `ImportWriter`, `WorkbookSheet`, `ImportFileFailure` (Task 8); `maxImportFileBytes`; `SqliteReferenceStore`; `readOrStorageFailure`.
- Produces:
  - `class XlsxWorkbookReader implements WorkbookReader`
  - `createGeneratedInventoryNumber(): string` — `GEN-INV-XXXX-XXXX-XXXX` (той самий читабельний алфавіт, що й у `renderer/lib/generate-accounting-number.ts`)
  - `readImportCatalog(database: BetterSqlite3.Database): StatementCatalog`
  - `class SqliteExcelImportReader implements ExcelImportReader` (`constructor(sqlite)`)
  - `class SqliteExcelImportWriter implements ImportWriter<BetterSqlite3.Database>` (`constructor(references: SqliteReferenceStore)`)

- [ ] **Step 1: Write the failing tests**

`tests/integration/xlsx-workbook-reader.test.ts`:

```ts
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import writeXlsxFile from 'write-excel-file/node';
import { afterEach, describe, expect, it } from 'vitest';
import { XlsxWorkbookReader } from '../../src/infrastructure/excel-import/xlsx-workbook-reader';
import { maxImportFileBytes } from '../../src/shared/excel-import/contract';

const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function tempPath(name: string): string {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-import-'));
  directories.push(directory);
  return join(directory, name);
}

const text = (value: string) => ({ value, type: String });
const number = (value: number) => ({ value, type: Number });

describe('XlsxWorkbookReader', () => {
  it('reads sheets with their rows, numbers as numbers and the rows above a heading in place', async () => {
    const path = tempPath('відомість.xlsx');
    await writeXlsxFile(
      [[text('Відомість')], [], [text('Інв. №'), text('Кількість')], [text('INV-1'), number(3)]],
      { sheet: 'Аркуш1' },
    ).toFile(path);

    const result = await new XlsxWorkbookReader().read(path);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((sheet) => sheet.name)).toEqual(['Аркуш1']);
    const rows = result.value[0]?.rows ?? [];
    expect(rows).toHaveLength(4);
    expect(rows[0]?.[0]).toBe('Відомість');
    expect(rows[2]).toEqual(['Інв. №', 'Кількість']);
    expect(rows[3]).toEqual(['INV-1', 3]);
  });

  it('refuses a file that is not .xlsx', async () => {
    expect(await new XlsxWorkbookReader().read('/somewhere/a.csv')).toMatchObject({
      ok: false,
      error: { code: 'IMPORT_FILE_NOT_XLSX' },
    });
  });

  it('refuses a file that is missing or not a workbook', async () => {
    const reader = new XlsxWorkbookReader();
    expect(await reader.read('/nonexistent-directory-property-accounting/a.xlsx')).toMatchObject({
      ok: false,
      error: { code: 'IMPORT_FILE_UNREADABLE' },
    });
    const path = tempPath('зіпсований.xlsx');
    writeFileSync(path, 'це не книга Excel');
    expect(await reader.read(path)).toMatchObject({
      ok: false,
      error: { code: 'IMPORT_FILE_UNREADABLE' },
    });
  });

  it('refuses a file over the size limit before reading it', async () => {
    const path = tempPath('завеликий.xlsx');
    writeFileSync(path, Buffer.alloc(maxImportFileBytes + 1));
    expect(await new XlsxWorkbookReader().read(path)).toMatchObject({
      ok: false,
      error: { code: 'IMPORT_FILE_TOO_LARGE' },
    });
  });
});
```

`tests/unit/generated-inventory-number.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { createGeneratedInventoryNumber } from '../../src/infrastructure/excel-import/generated-inventory-number';

describe('createGeneratedInventoryNumber', () => {
  it('produces a readable GEN-INV number and does not repeat', () => {
    const numbers = Array.from({ length: 50 }, createGeneratedInventoryNumber);
    for (const number of numbers) {
      expect(number).toMatch(/^GEN-INV-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/u);
    }
    expect(new Set(numbers).size).toBe(50);
  });
});
```

`tests/integration/excel-import-catalog.test.ts`:

```ts
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import {
  readImportCatalog,
  SqliteExcelImportReader,
  SqliteExcelImportWriter,
} from '../../src/infrastructure/database/excel-import/sqlite-excel-import';
import { createInventory } from '../support/create-inventory';
import { createReferences } from '../support/create-references';
import { createOperationCommands, createOperationFixture } from '../support/operation-fixture';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

async function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  seedConfiguration(sqlite);
  const references = createReferences(sqlite);
  const created = await references.commands.create({ kind: 'LOCATION', name: 'Склад' });
  if (!created.ok) throw new Error(created.error.code);
  return { sqlite, references, locationId: created.value.id };
}

async function stockCard(
  input: Awaited<ReturnType<typeof fixture>>,
  quantityMilli: number,
): Promise<string> {
  const inventory = createInventory(input.sqlite);
  const card = await inventory.commands.create({
    inventoryNumber: 'INV-1',
    name: 'Шолом',
    unit: 'шт.',
    unitPriceMinor: 10000,
    bookId: null,
    sheet: null,
    categoryId: null,
    attachedDocumentId: null,
  });
  if (!card.ok) throw new Error(card.error.code);
  const operations = createOperationCommands(createOperationFixture(input.sqlite));
  const posted = await operations.post({
    operationTypeId: 'opening',
    state: 'POSTED',
    operationDate: '2026-08-01',
    note: null,
    documentId: null,
    source: null,
    destination: { locationId: input.locationId, personId: null },
    lines: [{ inventoryItemId: card.value.id, quantityMilli, servedSince: null }],
  });
  if (!posted.ok) throw new Error(posted.error.code);
  return card.value.id;
}

describe('readImportCatalog', () => {
  it('reads cards, holders with their storage share and the reference books', async () => {
    const input = await fixture();
    const cardId = await stockCard(input, 4000);

    const catalog = readImportCatalog(input.sqlite);

    expect(catalog.cards).toEqual([
      {
        id: cardId,
        inventoryNumber: 'INV-1',
        name: 'Шолом',
        unit: 'шт.',
        unitPriceMinor: 10000,
        isActive: true,
        origin: 'REGISTRY',
        firstRow: null,
      },
    ]);
    expect(catalog.holders).toEqual([
      {
        cardId,
        locationId: input.locationId,
        personId: null,
        quantityMilli: 4000,
        storageQuantityMilli: 4000,
      },
    ]);
    expect(catalog.references.LOCATION).toEqual([
      { id: input.locationId, name: 'Склад', isActive: true },
    ]);
    expect(catalog.references.PERSON).toEqual([]);
  });

  it('counts only the storage share as writable', async () => {
    const input = await fixture();
    const cardId = await stockCard(input, 4000);
    input.sqlite
      .prepare(
        `INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, served_since, quantity_milli)
         VALUES (?, ?, NULL, '2026-01-01', 3000)`,
      )
      .run(cardId, input.locationId);

    const holder = readImportCatalog(input.sqlite).holders[0];

    expect(holder).toMatchObject({ quantityMilli: 7000, storageQuantityMilli: 4000 });
  });

  it('serves the screens through the reader port', async () => {
    const input = await fixture();
    await stockCard(input, 1000);
    const result = new SqliteExcelImportReader(input.sqlite).readCatalog();
    expect(result.ok).toBe(true);
  });
});

describe('SqliteExcelImportWriter', () => {
  it('inserts an active record of each kind in the caller’s transaction and returns its id', async () => {
    const input = await fixture();
    const writer = new SqliteExcelImportWriter(input.references.store);

    const ids = input.sqlite.transaction(() => ({
      person: writer.insertReference(input.sqlite, { field: 'PERSON', name: 'Іваненко' }),
      category: writer.insertReference(input.sqlite, { field: 'CATEGORY', name: 'II' }),
      book: writer.insertReference(input.sqlite, { field: 'BOOK', name: 'Книга №1' }),
      location: writer.insertReference(input.sqlite, { field: 'LOCATION', name: 'Підрозділ А' }),
    }))();

    const catalog = readImportCatalog(input.sqlite);
    expect(catalog.references.PERSON).toEqual([
      { id: ids.person, name: 'Іваненко', isActive: true },
    ]);
    expect(catalog.references.CATEGORY).toEqual([{ id: ids.category, name: 'II', isActive: true }]);
    expect(catalog.references.BOOK).toEqual([{ id: ids.book, name: 'Книга №1', isActive: true }]);
    expect(catalog.references.LOCATION.map((reference) => reference.name)).toEqual([
      'Підрозділ А',
      'Склад',
    ]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run tests/integration/xlsx-workbook-reader.test.ts tests/unit/generated-inventory-number.test.ts tests/integration/excel-import-catalog.test.ts`
Expected: FAIL — модулі не знайдено.

- [ ] **Step 3: Write `xlsx-workbook-reader.ts`**

```ts
import { readFile, stat } from 'node:fs/promises';
import readExcelFile from 'read-excel-file/node';
import type { ImportFileFailure } from '../../application/excel-import/failures';
import type { WorkbookReader, WorkbookSheet } from '../../application/excel-import/ports';
import type { ImportCell } from '../../domain/excel-import/import-cell';
import { err, ok, type Result } from '../../domain/result';
import { maxImportFileBytes } from '../../shared/excel-import/contract';

const notXlsx: ImportFileFailure = {
  code: 'IMPORT_FILE_NOT_XLSX',
  message: 'Підтримуються лише файли Excel у форматі .xlsx',
};
const tooLarge: ImportFileFailure = {
  code: 'IMPORT_FILE_TOO_LARGE',
  message: 'Файл завеликий: можна відкрити до 10 МБ',
};
const unreadable: ImportFileFailure = {
  code: 'IMPORT_FILE_UNREADABLE',
  message: 'Не вдалося прочитати файл: він пошкоджений, відсутній або недоступний',
};

/**
 * Reads every sheet of an `.xlsx` file with `read-excel-file`. Knows the file format only: it
 * refuses a wrong extension and an oversized file before reading, and any failure of the
 * library is the one `IMPORT_FILE_UNREADABLE`, never its message.
 */
export class XlsxWorkbookReader implements WorkbookReader {
  public async read(
    filePath: string,
  ): Promise<Result<readonly WorkbookSheet[], ImportFileFailure>> {
    if (!/\.xlsx$/iu.test(filePath)) return err(notXlsx);
    try {
      const info = await stat(filePath);
      if (info.size > maxImportFileBytes) return err(tooLarge);
      const sheets = await readExcelFile(await readFile(filePath));
      return ok(
        sheets.map((sheet) => ({
          name: sheet.sheet,
          rows: sheet.data as readonly (readonly ImportCell[])[],
        })),
      );
    } catch {
      return err(unreadable);
    }
  }
}
```
Якщо пакет повертає порожні клітинки як `undefined`, а не `null`, це не ламає код: `cellText` читає обидва як порожні. Якщо тест «rows above a heading» покаже, що читач відкидає порожні рядки зверху й зсуває нумерацію, **зупинитися й повідомити**: нумерація рядків у `loadStatementRows` на цьому тримається.

- [ ] **Step 4: Write `generated-inventory-number.ts`**

```ts
import { randomBytes } from 'node:crypto';

// The same readable alphabet as `renderer/lib/generate-accounting-number.ts`: 0/O and 1/I are
// left out, and thirty-two symbols let each random byte map without modulo bias.
const readableAlphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const groups = 3;
const groupLength = 4;

/** A locally generated inventory number `GEN-INV-XXXX-XXXX-XXXX` for a card the file gave none. */
export function createGeneratedInventoryNumber(): string {
  const bytes = randomBytes(groups * groupLength);
  const symbols = Array.from(bytes, (byte) => readableAlphabet[byte & 31]).join('');
  const parts = Array.from({ length: groups }, (_, group) =>
    symbols.slice(group * groupLength, (group + 1) * groupLength),
  );
  return `GEN-INV-${parts.join('-')}`;
}
```

- [ ] **Step 5: Write `sqlite-excel-import.ts`**

```ts
import type BetterSqlite3 from 'better-sqlite3';
import type { ExcelImportReader, ImportWriter } from '../../../application/excel-import/ports';
import type { StorageFailure } from '../../../application/storage-failure';
import type { ReferenceField } from '../../../domain/excel-import/import-fields';
import type {
  HolderBalance,
  MatchableCard,
  StatementCatalog,
} from '../../../domain/excel-import/statement-matching';
import type { Result } from '../../../domain/result';
import type { ReferenceKind } from '../../../shared/references/contract';
import { readOrStorageFailure } from '../read-or-storage-failure';
import type { SqliteReferenceStore } from '../references/sqlite-reference-store';

const referenceTables: Readonly<Record<ReferenceField, string>> = {
  LOCATION: 'locations',
  PERSON: 'responsible_people',
  BOOK: 'accounting_books',
  CATEGORY: 'inventory_categories',
};

const referenceKinds: Readonly<Record<ReferenceField, ReferenceKind>> = {
  LOCATION: 'LOCATION',
  PERSON: 'RESPONSIBLE_PERSON',
  BOOK: 'ACCOUNTING_BOOK',
  CATEGORY: 'INVENTORY_CATEGORY',
};

type CardRow = Omit<MatchableCard, 'isActive' | 'origin' | 'firstRow'> & { isActive: number };
type ReferenceRow = { id: string; name: string; isActive: number };

function readReferences(database: BetterSqlite3.Database, field: ReferenceField) {
  const rows = database
    .prepare(
      `SELECT id, name, is_active AS isActive FROM ${referenceTables[field]} ORDER BY name, id`,
    )
    .all() as ReferenceRow[];
  return rows.map((row) => ({ id: row.id, name: row.name, isActive: row.isActive === 1 }));
}

/**
 * The registry as a statement is compared with it: every card, each holder's stock with the part
 * in storage (the share without a service date) split out, and the four reference books. Holders
 * whose stock is zero are left out. Reads only, so it serves the screens and the transaction of
 * `commit` alike.
 */
export function readImportCatalog(database: BetterSqlite3.Database): StatementCatalog {
  const cards = (
    database
      .prepare(
        `SELECT id, inventory_number AS inventoryNumber, name, unit,
                unit_price_minor AS unitPriceMinor, is_active AS isActive
         FROM inventory_items ORDER BY inventory_number`,
      )
      .all() as CardRow[]
  ).map(
    (row): MatchableCard => ({
      ...row,
      isActive: row.isActive === 1,
      origin: 'REGISTRY',
      firstRow: null,
    }),
  );
  const holders = database
    .prepare(
      `SELECT inventory_item_id AS cardId, location_id AS locationId,
              responsible_person_id AS personId,
              SUM(quantity_milli) AS quantityMilli,
              SUM(CASE WHEN served_since IS NULL THEN quantity_milli ELSE 0 END) AS storageQuantityMilli
       FROM balances
       GROUP BY inventory_item_id, location_id, responsible_person_id
       HAVING SUM(quantity_milli) > 0`,
    )
    .all() as HolderBalance[];
  return {
    cards,
    holders,
    references: {
      LOCATION: readReferences(database, 'LOCATION'),
      PERSON: readReferences(database, 'PERSON'),
      BOOK: readReferences(database, 'BOOK'),
      CATEGORY: readReferences(database, 'CATEGORY'),
    },
  };
}

/** The catalog read for screens: a SQLite error becomes `StorageFailure`. */
export class SqliteExcelImportReader implements ExcelImportReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public readCatalog(): Result<StatementCatalog, StorageFailure> {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => readImportCatalog(this.sqlite),
    });
  }
}

/** The writes of `commit`, in its transaction; reference rows go through the Tier 3 store. */
export class SqliteExcelImportWriter implements ImportWriter<BetterSqlite3.Database> {
  public constructor(private readonly references: SqliteReferenceStore) {}

  public readCatalog(transaction: BetterSqlite3.Database): StatementCatalog {
    return readImportCatalog(transaction);
  }

  public insertReference(
    transaction: BetterSqlite3.Database,
    input: { readonly field: ReferenceField; readonly name: string },
  ): string {
    return this.references.insert(transaction, {
      kind: referenceKinds[input.field],
      name: input.name,
    }).id;
  }
}
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `pnpm vitest run tests/integration/xlsx-workbook-reader.test.ts tests/unit/generated-inventory-number.test.ts tests/integration/excel-import-catalog.test.ts && pnpm typecheck && pnpm lint`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/infrastructure tests/integration/xlsx-workbook-reader.test.ts tests/integration/excel-import-catalog.test.ts tests/unit/generated-inventory-number.test.ts
git commit -m "feat(excel-import): read .xlsx files and the registry catalog

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Запис імпорту однією транзакцією

**Files:**
- Modify: `src/application/inventory/inventory-commands.ts` (витяг `createInTransaction`)
- Modify: `src/application/operations/operation-commands.ts` (витяг `postWithin`)
- Create: `src/application/excel-import/excel-import-commands.ts`
- Create: `tests/support/create-excel-import.ts`
- Test: `tests/integration/excel-import-commit.test.ts`

**Interfaces:**
- Consumes: `resolveImport`, `ImportPlan` (Tasks 5–6); `WorkbookReader`, `ImportWriter`, `loadStatementRows`, `importFailures` (Task 8); `InventoryCommands`, `OperationCommands`, `OperationTypeQuery`, `TransactionRunner`.
- Produces:
  - `InventoryCommands.createInTransaction(transaction, { id, request }): Result<void, InventoryFailure>`
  - `OperationCommands.postWithin(transaction, draft): Result<OperationRecord, OperationFailure>`
  - `class ExcelImportCommands<Transaction>` — `constructor(dependencies)`, `commit(request: ExcelImportRequest): Promise<Result<ImportCommitDto, ExcelImportFailure>>`

- [ ] **Step 1: Extract `createInTransaction` from `InventoryCommands.create`**

У `src/application/inventory/inventory-commands.ts` замінити тіло `create` так, щоб лишити в ньому лише транзакцію, а перевірки й запис винести в публічний метод. Нова пара методів (тіло `createInTransaction` — дослівно колишнє тіло `work`, з `request` і `id` із параметра):

```ts
  public async create(
    request: InventoryCreateRequest,
  ): Promise<Result<InventorySummaryDto, InventoryFailure>> {
    const id = this.system.createId();
    const written = await this.transactions.run<void, InventoryFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => this.createInTransaction(transaction, { id, request }),
    });
    return written.ok ? this.readSummary(id) : written;
  }

  /**
   * `create` inside a transaction the caller owns, for a business operation that creates several
   * cards at once. Every check runs before the first write; a returned failure does not roll the
   * transaction back, so the caller rolls it back when the operation spans more than this card.
   */
  public createInTransaction(
    transaction: Transaction,
    input: { readonly id: string; readonly request: InventoryCreateRequest },
  ): Result<void, InventoryFailure> {
    const { id, request } = input;
    const validation = validateInventoryDetails(request);
    if (!validation.ok) return validation;
    const card: InventoryCardRecord = { ...validation.value, categoryId: request.categoryId };
    const selectable = this.checkSelectable(transaction, { card, stored: null });
    if (!selectable.ok) return selectable;
    if (
      this.cards.inventoryNumberTaken(transaction, {
        inventoryNumber: card.inventoryNumber,
        exceptId: null,
      })
    ) {
      return err({
        code: 'ACTIVE_INVENTORY_NUMBER_EXISTS',
        message: 'Активна картка з таким інвентарним номером уже існує',
      });
    }
    const documentId = request.attachedDocumentId;
    if (documentId !== null && !this.documents.documentExists(transaction, { id: documentId })) {
      return err({ code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' });
    }
    this.cards.insert(transaction, { id, card, timestamp: this.system.now() });
    if (documentId !== null) {
      this.documents.attach(transaction, { inventoryItemId: id, documentId });
    }
    return ok(undefined);
  }
```

- [ ] **Step 2: Extract `postWithin` from `OperationCommands.post`**

У `src/application/operations/operation-commands.ts` замінити `post`:

```ts
  /** Stores a new draft, or a posted operation together with its balance effect. */
  public post(draft: OperationDraft): Promise<Result<OperationRecord, OperationFailure>> {
    return this.run((transaction) => this.postWithin(transaction, draft));
  }

  /**
   * `post` inside a transaction the caller owns, for a business operation that posts several
   * operations at once. A returned failure does not roll the transaction back; the caller does.
   */
  public postWithin(
    transaction: Transaction,
    draft: OperationDraft,
  ): Result<OperationRecord, OperationFailure> {
    const operationId = this.system.createId();
    const deltas = this.prepare(operationId, draft);
    if (!deltas.ok) return deltas;
    return this.postInTransaction(transaction, { operationId, draft, deltas: deltas.value });
  }
```

- [ ] **Step 3: Run the existing suites to prove the extraction changed nothing**

Run: `pnpm vitest run tests/integration/inventory-create-attached-document.test.ts tests/integration/catalog-services.test.ts tests/integration/operation-commands.test.ts tests/integration/operation-service.test.ts`
Expected: PASS без змін у тестах.

- [ ] **Step 4: Write the test support**

`tests/support/create-excel-import.ts`:

```ts
import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { ExcelImportCommands } from '../../src/application/excel-import/excel-import-commands';
import { ExcelImportPreview } from '../../src/application/excel-import/excel-import-preview';
import type { WorkbookReader, WorkbookSheet } from '../../src/application/excel-import/ports';
import { ok } from '../../src/domain/result';
import {
  SqliteExcelImportReader,
  SqliteExcelImportWriter,
} from '../../src/infrastructure/database/excel-import/sqlite-excel-import';
import { SqliteOperationTypeReader } from '../../src/infrastructure/database/operation-types/sqlite-operation-type-reader';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { createInventory } from './create-inventory';
import { createReferences } from './create-references';
import { createOperationCommands, createOperationFixture } from './operation-fixture';

/** The production wiring of the Excel import over a real database and a fake workbook. */
export function createExcelImport(
  sqlite: BetterSqlite3.Database,
  sheets: readonly WorkbookSheet[],
) {
  const reader: WorkbookReader = { read: async () => ok(sheets) };
  let generated = 0;
  return {
    commands: new ExcelImportCommands({
      reader,
      transactions: new SqliteTransactionRunner(sqlite),
      writer: new SqliteExcelImportWriter(createReferences(sqlite).store),
      cards: createInventory(sqlite).commands,
      operations: createOperationCommands(createOperationFixture(sqlite)),
      operationTypes: new SqliteOperationTypeReader(sqlite),
      system: {
        createId: randomUUID,
        createInventoryNumber: () => `GEN-INV-TEST-${++generated}`,
      },
    }),
    preview: new ExcelImportPreview(reader, new SqliteExcelImportReader(sqlite)),
  };
}
```

- [ ] **Step 5: Write the failing test**

`tests/integration/excel-import-commit.test.ts`:

```ts
import { afterEach, describe, expect, it } from 'vitest';
import type BetterSqlite3 from 'better-sqlite3';
import type { ImportCell } from '../../src/domain/excel-import/import-cell';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import type { ExcelImportRequest } from '../../src/shared/excel-import/contract';
import { createExcelImport } from '../support/create-excel-import';
import { createInventory } from '../support/create-inventory';
import { createReferences } from '../support/create-references';
import {
  checkFixtureBalances,
  createOperationCommands,
  createOperationFixture,
} from '../support/operation-fixture';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

const column = (index: number) => ({ kind: 'COLUMN' as const, column: index });
const none = { kind: 'NONE' as const };
const mapping = {
  INVENTORY_NUMBER: column(0),
  NAME: column(1),
  UNIT: column(2),
  PRICE: column(3),
  QUANTITY: column(4),
  LOCATION: column(5),
  PERSON: column(6),
  BOOK: none,
  SHEET: none,
  CATEGORY: none,
};
const heading: ImportCell[] = ['Інв. №', 'Назва', 'Од.', 'Ціна', 'Кількість', 'Місце', 'Особа'];

function request(
  parameters: Partial<ExcelImportRequest['parameters']> = {},
  extra: Partial<ExcelImportRequest> = {},
): ExcelImportRequest {
  return {
    source: { filePath: '/statement.xlsx', sheet: 'Аркуш', headerRow: 1 },
    mapping,
    parameters: {
      operationTypeId: 'opening',
      operationDate: '2026-08-13',
      basisDocumentId: null,
      existingCardPolicy: 'SKIP',
      writeOffOperationTypeId: null,
      writeOffBasisDocumentId: null,
      ...parameters,
    },
    decisions: { rows: [], references: [] },
    overrides: [],
    ...extra,
  };
}

async function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  seedConfiguration(sqlite);
  sqlite.exec(
    `INSERT INTO operation_types (id, name, primitive, basis_document_required)
     VALUES ('technical-write-off', 'Технічне списання', 'OUTGOING', 0);`,
  );
  const created = await createReferences(sqlite).commands.create({
    kind: 'LOCATION',
    name: 'Склад',
  });
  if (!created.ok) throw new Error(created.error.code);
  const warehouse = created.value.id;
  const inventory = createInventory(sqlite);
  const operations = createOperationCommands(createOperationFixture(sqlite));

  async function seedCard(inventoryNumber: string, name: string, quantityMilli: number) {
    const card = await inventory.commands.create({
      inventoryNumber,
      name,
      unit: 'шт.',
      unitPriceMinor: 10000,
      bookId: null,
      sheet: null,
      categoryId: null,
      attachedDocumentId: null,
    });
    if (!card.ok) throw new Error(card.error.code);
    const posted = await operations.post({
      operationTypeId: 'opening',
      state: 'POSTED',
      operationDate: '2026-08-01',
      note: null,
      documentId: null,
      source: null,
      destination: { locationId: warehouse, personId: null },
      lines: [{ inventoryItemId: card.value.id, quantityMilli, servedSince: null }],
    });
    if (!posted.ok) throw new Error(posted.error.code);
  }

  const importer = (...rows: ImportCell[][]) =>
    createExcelImport(sqlite, [{ name: 'Аркуш', rows: [heading, ...rows] }]);
  return { sqlite, seedCard, importer };
}

const count = (sqlite: BetterSqlite3.Database, table: string): number =>
  (sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;

const quantityOf = (sqlite: BetterSqlite3.Database, inventoryNumber: string): number =>
  (
    sqlite
      .prepare(
        `SELECT COALESCE(SUM(b.quantity_milli), 0) AS q FROM balances b
         JOIN inventory_items i ON i.id = b.inventory_item_id WHERE i.inventory_number = ?`,
      )
      .get(inventoryNumber) as { q: number }
  ).q;

describe('ExcelImportCommands.commit — new cards', () => {
  it('creates the cards, the unknown place and person, and one receipt per holder', async () => {
    const { sqlite, importer } = await fixture();
    const { commands } = importer(
      ['INV-1', 'Шолом', 'шт.', '1 234,50', 3, 'Склад', ''],
      ['INV-2', 'Каска', 'шт.', 100, 2, 'Склад', ''],
      ['INV-3', 'Шолом', 'шт.', 100, 1, 'Підрозділ А', 'Іваненко'],
    );

    const result = await commands.commit(request());

    expect(result).toEqual({
      ok: true,
      value: {
        newCards: 3,
        existingCardsIncreased: 0,
        existingCardsDecreased: 0,
        receipts: 2,
        writeOffs: 0,
        newReferences: 2,
        rowsImported: 3,
        rowsSkipped: 0,
      },
    });
    expect(count(sqlite, 'inventory_items')).toBe(3);
    expect(count(sqlite, 'operations')).toBe(2);
    expect(count(sqlite, 'locations')).toBe(2);
    expect(count(sqlite, 'responsible_people')).toBe(1);
    expect(quantityOf(sqlite, 'INV-1')).toBe(3000);
    const price = sqlite
      .prepare(`SELECT unit_price_minor AS p FROM inventory_items WHERE inventory_number = 'INV-1'`)
      .get() as { p: number };
    expect(price.p).toBe(123450);
  });

  it('generates a number for a card the file gave none and sums its duplicate rows', async () => {
    const { sqlite, importer } = await fixture();
    const { commands } = importer(
      ['', 'Аптечка', 'шт.', 50, 1, 'Склад', ''],
      ['', 'Аптечка', 'шт.', 50, 2, 'Склад', ''],
    );

    await commands.commit(request());

    expect(count(sqlite, 'inventory_items')).toBe(1);
    expect(quantityOf(sqlite, 'GEN-INV-TEST-1')).toBe(3000);
  });

  it('leaves balances equal to a full replay of the journal', async () => {
    const { sqlite, importer } = await fixture();
    await importer(['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', '']).commands.commit(request());
    const check = await checkFixtureBalances(createOperationFixture(sqlite));
    expect(check).toMatchObject({ ok: true, value: { wasConsistent: true } });
  });

  it('writes the same numbers the preview announced', async () => {
    const { importer } = await fixture();
    const session = importer(
      ['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', ''],
      ['INV-2', 'Каска', 'шт.', 100, 2, 'Склад', ''],
    );
    const preview = await session.preview.preview(request());
    const commit = await session.commands.commit(request());
    expect(preview.ok && commit.ok).toBe(true);
    if (!preview.ok || !commit.ok) return;
    expect(commit.value).toMatchObject({
      newCards: preview.value.totals.newCards,
      receipts: preview.value.totals.receipts,
      rowsImported: preview.value.totals.rowsImported,
    });
  });
});

describe('ExcelImportCommands.commit — cards already in the registry', () => {
  it('writes nothing when the same file is imported again with the default policy', async () => {
    const { sqlite, importer } = await fixture();
    const session = importer(['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', '']);
    expect((await session.commands.commit(request())).ok).toBe(true);
    const before = {
      cards: count(sqlite, 'inventory_items'),
      operations: count(sqlite, 'operations'),
    };

    const again = await session.commands.commit(request());

    expect(again).toMatchObject({ ok: false, error: { code: 'IMPORT_NOTHING_TO_IMPORT' } });
    expect({
      cards: count(sqlite, 'inventory_items'),
      operations: count(sqlite, 'operations'),
    }).toEqual(before);
    expect(quantityOf(sqlite, 'INV-1')).toBe(3000);
  });

  it('brings the registry up and down to the file, never adding the two quantities', async () => {
    const { sqlite, seedCard, importer } = await fixture();
    await seedCard('INV-1', 'Шолом', 10000);
    await seedCard('INV-2', 'Каска', 10000);
    const { commands } = importer(
      ['INV-1', 'Шолом', 'шт.', 100, 20, 'Склад', ''],
      ['INV-2', 'Каска', 'шт.', 100, 4, 'Склад', ''],
    );

    const result = await commands.commit(
      request({ existingCardPolicy: 'SET_TO_FILE', writeOffOperationTypeId: 'technical-write-off' }),
    );

    expect(result).toMatchObject({
      ok: true,
      value: { existingCardsIncreased: 1, existingCardsDecreased: 1, receipts: 1, writeOffs: 1 },
    });
    expect(quantityOf(sqlite, 'INV-1')).toBe(20000);
    expect(quantityOf(sqlite, 'INV-2')).toBe(4000);
    expect(count(sqlite, 'inventory_items')).toBe(2);
  });

  it('refuses to start without a write-off type when the plan lowers a card', async () => {
    const { sqlite, seedCard, importer } = await fixture();
    await seedCard('INV-1', 'Шолом', 10000);
    const { commands } = importer(['INV-1', 'Шолом', 'шт.', 100, 4, 'Склад', '']);

    const result = await commands.commit(request({ existingCardPolicy: 'SET_TO_FILE' }));

    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_WRITE_OFF_TYPE_REQUIRED' } });
    expect(quantityOf(sqlite, 'INV-1')).toBe(10000);
  });

  it('refuses a write-off type that is not a write-off mechanism', async () => {
    const { seedCard, importer } = await fixture();
    await seedCard('INV-1', 'Шолом', 10000);
    const { commands } = importer(['INV-1', 'Шолом', 'шт.', 100, 4, 'Склад', '']);

    const result = await commands.commit(
      request({ existingCardPolicy: 'SET_TO_FILE', writeOffOperationTypeId: 'opening' }),
    );

    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_OPERATION_TYPE_INVALID' } });
  });
});

describe('ExcelImportCommands.commit — refusals', () => {
  it('writes nothing when the receipt type is not an incoming mechanism', async () => {
    const { sqlite, importer } = await fixture();
    const result = await importer(['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', '']).commands.commit(
      request({ operationTypeId: 'write-off' }),
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_OPERATION_TYPE_INVALID' } });
    expect(count(sqlite, 'inventory_items')).toBe(0);
  });

  it('refuses to write before the user picked a receipt type', async () => {
    const { sqlite, importer } = await fixture();
    const result = await importer(['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', '']).commands.commit(
      request({ operationTypeId: null }),
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_OPERATION_TYPE_INVALID' } });
    expect(count(sqlite, 'inventory_items')).toBe(0);
  });

  it('refuses a decision that no longer applies and writes nothing', async () => {
    const { sqlite, importer } = await fixture();
    const result = await importer(['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', '']).commands.commit(
      request(
        {},
        {
          decisions: {
            rows: [{ row: 99, problem: 'MISSING_VALUE', action: { kind: 'SKIP' } }],
            references: [],
          },
        },
      ),
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_DECISION_STALE' } });
    expect(count(sqlite, 'inventory_items')).toBe(0);
  });

  it('rolls back the cards and the new place when a later receipt is refused', async () => {
    const { sqlite, importer } = await fixture();
    const locationsBefore = count(sqlite, 'locations');
    // `receipt-external` requires a basis document; with none, the operation is refused after
    // the references and cards were already written in the same transaction.
    const result = await importer([
      'INV-1',
      'Шолом',
      'шт.',
      100,
      3,
      'Новий склад',
      '',
    ]).commands.commit(request({ operationTypeId: 'receipt-external' }));

    expect(result).toMatchObject({ ok: false, error: { code: 'BASIS_DOCUMENT_REQUIRED' } });
    expect(count(sqlite, 'inventory_items')).toBe(0);
    expect(count(sqlite, 'locations')).toBe(locationsBefore);
    expect(count(sqlite, 'operations')).toBe(0);
    expect(count(sqlite, 'balances')).toBe(0);
  });

  it('reports a sheet that is not in the file before writing anything', async () => {
    const { sqlite, importer } = await fixture();
    const result = await importer(['INV-1', 'Шолом', 'шт.', 100, 3, 'Склад', '']).commands.commit(
      request({}, { source: { filePath: '/statement.xlsx', sheet: 'Інший', headerRow: 1 } }),
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_SHEET_NOT_FOUND' } });
    expect(count(sqlite, 'inventory_items')).toBe(0);
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `pnpm vitest run tests/integration/excel-import-commit.test.ts`
Expected: FAIL — `excel-import-commands` не знайдено.

- [ ] **Step 7: Write `excel-import-commands.ts`**

```ts
/**
 * The write path of the Excel import: one transaction for the whole file. The file and the
 * registry are re-read and resolved inside it with the same `resolveImport` the preview used, so
 * what is written is what the user approved. A decision that no longer applies, a missing or
 * wrong operation type and an empty plan are refused before the first write. After the first
 * write a refusal from the card or operation rules throws `ImportRollback`, because a returned
 * `Result` does not roll the transaction back; `commit` turns it back into that failure.
 */
import type { ImportPlan, PlannedRef, Receipt } from '../../domain/excel-import/import-problems';
import { resolveImport } from '../../domain/excel-import/resolve-import';
import type { SourceRow } from '../../domain/excel-import/statement-rows';
import type { OperationDraft } from '../../domain/operations/operations';
import { err, ok, type Result } from '../../domain/result';
import type { ExcelImportRequest, ImportCommitDto } from '../../shared/excel-import/contract';
import type { InventoryCommands } from '../inventory/inventory-commands';
import type { OperationCommands } from '../operations/operation-commands';
import type { OperationTypeQuery } from '../operation-types/ports';
import { storageFailure } from '../storage-failure';
import type { TransactionRunner } from '../transaction-runner';
import { importFailures, type ExcelImportFailure } from './failures';
import { loadStatementRows } from './load-statement';
import type { ImportWriter, WorkbookReader } from './ports';

const importNote = 'Імпорт з Excel';

/** Thrown inside the transaction to roll it back; `commit` turns it into the failure it carries. */
class ImportRollback extends Error {
  public constructor(public readonly failure: ExcelImportFailure) {
    super(failure.code);
    this.name = 'ImportRollback';
  }
}

/** The plan only points at records it lists; a miss is a programming error, not a refusal. */
function at<Item>(items: readonly Item[], position: number): Item {
  const item = items[position];
  if (item === undefined) throw new Error('The import plan points past its own lists');
  return item;
}

export class ExcelImportCommands<Transaction> {
  public constructor(
    private readonly dependencies: {
      readonly reader: WorkbookReader;
      readonly transactions: TransactionRunner<Transaction>;
      readonly writer: ImportWriter<Transaction>;
      readonly cards: Pick<InventoryCommands<Transaction>, 'createInTransaction'>;
      readonly operations: Pick<OperationCommands<Transaction>, 'postWithin'>;
      readonly operationTypes: OperationTypeQuery;
      readonly system: {
        readonly createId: () => string;
        readonly createInventoryNumber: () => string;
      };
    },
  ) {}

  public async commit(
    request: ExcelImportRequest,
  ): Promise<Result<ImportCommitDto, ExcelImportFailure>> {
    const rows = await loadStatementRows(this.dependencies.reader, request.source);
    if (!rows.ok) return rows;
    try {
      return await this.dependencies.transactions.run<ImportCommitDto, ExcelImportFailure>({
        persistenceFailure: storageFailure,
        work: (transaction) => this.write(transaction, request, rows.value),
      });
    } catch (error) {
      if (error instanceof ImportRollback) return err(error.failure);
      throw error;
    }
  }

  private write(
    transaction: Transaction,
    request: ExcelImportRequest,
    rows: readonly SourceRow[],
  ): Result<ImportCommitDto, ExcelImportFailure> {
    const { writer, operationTypes } = this.dependencies;
    const { parameters } = request;

    if (parameters.operationTypeId === null) return err(importFailures.operationTypeInvalid);
    const receiptType = operationTypes.find(parameters.operationTypeId);
    if (!receiptType.ok) return receiptType;
    if (receiptType.value.primitive !== 'INCOMING' || !receiptType.value.isActive) {
      return err(importFailures.operationTypeInvalid);
    }

    const resolved = resolveImport({
      rows,
      mapping: request.mapping,
      catalog: writer.readCatalog(transaction),
      decisions: request.decisions,
      overrides: request.overrides,
      existingCardPolicy: parameters.existingCardPolicy,
    });
    const { rejectedDecisions, plan } = resolved;
    if (rejectedDecisions.rows.length > 0 || rejectedDecisions.references.length > 0) {
      return err(importFailures.decisionStale);
    }
    if (plan.receipts.length === 0 && plan.writeOffs.length === 0) {
      return err(importFailures.nothingToImport);
    }
    if (plan.writeOffs.length > 0) {
      if (parameters.writeOffOperationTypeId === null) {
        return err(importFailures.writeOffTypeRequired);
      }
      const writeOffType = operationTypes.find(parameters.writeOffOperationTypeId);
      if (!writeOffType.ok) return writeOffType;
      if (writeOffType.value.primitive !== 'OUTGOING' || !writeOffType.value.isActive) {
        return err(importFailures.operationTypeInvalid);
      }
    }

    this.apply(transaction, request, plan);

    return ok({
      newCards: plan.newCards.length,
      existingCardsIncreased: resolved.totals.existingCardsIncreased,
      existingCardsDecreased: resolved.totals.existingCardsDecreased,
      receipts: plan.receipts.length,
      writeOffs: plan.writeOffs.length,
      newReferences: plan.newReferences.length,
      rowsImported: resolved.totals.rowsImported,
      rowsSkipped: resolved.totals.rowsSkipped,
    });
  }

  /** Every check has passed; a refusal from here on rolls the whole transaction back. */
  private apply(transaction: Transaction, request: ExcelImportRequest, plan: ImportPlan): void {
    const { writer, cards, operations, system } = this.dependencies;
    const { parameters } = request;
    const referenceIds = plan.newReferences.map((reference) =>
      writer.insertReference(transaction, reference),
    );
    const idOf = (reference: PlannedRef, ids: readonly string[]): string =>
      reference.kind === 'EXISTING' ? reference.id : at(ids, reference.index);
    const optionalIdOf = (reference: PlannedRef | null, ids: readonly string[]): string | null =>
      reference === null ? null : idOf(reference, ids);

    const cardIds = plan.newCards.map((card) => {
      const id = system.createId();
      const created = cards.createInTransaction(transaction, {
        id,
        request: {
          inventoryNumber: card.inventoryNumber ?? system.createInventoryNumber(),
          name: card.name,
          unit: card.unit,
          unitPriceMinor: card.unitPriceMinor,
          bookId: optionalIdOf(card.book, referenceIds),
          sheet: card.sheet,
          categoryId: optionalIdOf(card.category, referenceIds),
          attachedDocumentId: null,
        },
      });
      if (!created.ok) throw new ImportRollback(created.error);
      return id;
    });

    const lineOf = (line: Receipt['lines'][number]) => ({
      inventoryItemId: idOf(line.card, cardIds),
      quantityMilli: line.quantityMilli,
      servedSince: null,
    });
    const holderOf = (receipt: Receipt) => ({
      locationId: idOf(receipt.location, referenceIds),
      personId: optionalIdOf(receipt.person, referenceIds),
    });
    const post = (draft: OperationDraft): void => {
      const posted = operations.postWithin(transaction, draft);
      if (!posted.ok) throw new ImportRollback(posted.error);
    };

    for (const writeOff of plan.writeOffs) {
      post({
        operationTypeId: parameters.writeOffOperationTypeId ?? '',
        state: 'POSTED',
        operationDate: parameters.operationDate,
        note: importNote,
        documentId: parameters.writeOffBasisDocumentId,
        source: holderOf(writeOff),
        destination: null,
        lines: writeOff.lines.map(lineOf),
      });
    }
    for (const receipt of plan.receipts) {
      post({
        operationTypeId: parameters.operationTypeId ?? '',
        state: 'POSTED',
        operationDate: parameters.operationDate,
        note: importNote,
        documentId: parameters.basisDocumentId,
        source: null,
        destination: holderOf(receipt),
        lines: receipt.lines.map(lineOf),
      });
    }
  }
}
```
`parameters.writeOffOperationTypeId ?? ''` досяжний лише коли `plan.writeOffs` непорожній, а це вже перевірено вище (тип списання обов'язковий); порожній рядок сюди ніколи не потрапляє.

- [ ] **Step 8: Run test to verify it passes**

Run: `pnpm vitest run tests/integration/excel-import-commit.test.ts`
Expected: PASS. Якщо тест відкату показує, що після відмови лишилися картки чи місце, перевірити, що `ImportRollback` кидається саме з тіла `work` (а не повертається) і що `commit` не перехоплює його раніше за `SqliteTransactionRunner`. Якщо тест «brings the registry up and down» падає на списанні, перевірити, що `OperationCommands.postWithin` приймає `destination: null` для механізму «Списання».

- [ ] **Step 9: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add src/application tests/support/create-excel-import.ts tests/integration/excel-import-commit.test.ts
git commit -m "feat(excel-import): write an import in one transaction

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---
### Task 11: Модуль `excel-import` у main

**Files:**
- Create: `src/main/modules/excel-import.ts`
- Modify: `src/main/modules/module-context.ts` (діалог вибору відомості)
- Modify: `src/main/modules/operations.ts` (`'postWithin'` у `Pick`)
- Modify: `src/main/modules/inventory.ts` (`'createInTransaction'` у `Pick`)
- Modify: `src/main/composition-root.ts` (діалог, реєстрація модуля)
- Modify: `tests/integration/ipc-handlers.test.ts` (заглушки `dialogs`)
- Test: `tests/integration/excel-import-ipc.test.ts`

**Interfaces:**
- Consumes: `ExcelImportInspection`, `ExcelReconcile`, `ExcelImportPreview`, `ExcelImportCommands` (Tasks 8, 10); `XlsxWorkbookReader`, `SqliteExcelImportReader`, `SqliteExcelImportWriter`, `createGeneratedInventoryNumber` (Task 9); `excelImportChannels`.
- Produces:
  - `type ExcelImportModule` (`inspection`, `reconciliation`, `preview`, `commands`, `files`)
  - `createExcelImportModule(context, collaborators): ExcelImportModule`
  - `registerExcelImportIpc(handle: Handle, module: ExcelImportModule): void`
  - `ModuleContext['dialogs']['chooseImportSource']: () => Promise<string | null>`

- [ ] **Step 1: Write the failing test**

`tests/integration/excel-import-ipc.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, ok } from '../../src/domain/result';
import type { Handle } from '../../src/main/ipc/handle';
import {
  registerExcelImportIpc,
  type ExcelImportModule,
} from '../../src/main/modules/excel-import';
import { excelImportChannels } from '../../src/shared/excel-import/contract';

type Handler = (request: unknown) => Promise<{ ok: boolean; error?: { code: string } }>;
const handlers = new Map<string, Handler>();
const handle = ((channel: { name: string }, handler: Handler) => {
  handlers.set(channel.name, handler);
}) as unknown as Handle;

const column = (index: number) => ({ kind: 'COLUMN' as const, column: index });
const none = { kind: 'NONE' as const };
const mapping = {
  INVENTORY_NUMBER: column(0),
  NAME: column(1),
  UNIT: column(2),
  PRICE: column(3),
  QUANTITY: column(4),
  LOCATION: { kind: 'FIXED' as const, value: 'Склад' },
  PERSON: none,
  BOOK: none,
  SHEET: none,
  CATEGORY: none,
};
const sourceOf = (filePath: string) => ({ filePath, sheet: 'Аркуш', headerRow: 1 });
const importRequestOf = (filePath: string) => ({
  source: sourceOf(filePath),
  mapping,
  parameters: {
    operationTypeId: 'type-1',
    operationDate: '2026-10-15',
    basisDocumentId: null,
    existingCardPolicy: 'SKIP' as const,
    writeOffOperationTypeId: null,
    writeOffBasisDocumentId: null,
  },
  decisions: { rows: [], references: [] },
  overrides: [],
});

const inspect = vi.fn(async () => ok({ status: 'OPENED' as const }));
const reconcile = vi.fn(async () => ok({}));
const preview = vi.fn(async () => ok({}));
const commit = vi.fn(async () => ok({}));
const chooseSource = vi.fn<() => Promise<string | null>>();

function register() {
  const chosen = new Set<string>();
  const module = {
    inspection: { inspect },
    reconciliation: { reconcile },
    preview: { preview },
    commands: { commit },
    files: { chooseSource, isChosen: (path: string) => chosen.has(path), remember: (path: string) => chosen.add(path) },
  } as unknown as ExcelImportModule;
  registerExcelImportIpc(handle, module);
}

const call = (channel: { name: string }, request: unknown) => {
  const handler = handlers.get(channel.name);
  if (handler === undefined) throw new Error(`No handler for ${channel.name}`);
  return handler(request);
};

beforeEach(() => {
  handlers.clear();
  vi.clearAllMocks();
  register();
});

describe('excelImport IPC', () => {
  it('opens the dialog, remembers the file and passes its path on', async () => {
    chooseSource.mockResolvedValue('/picked.xlsx');
    const result = await call(excelImportChannels.inspect, { filePath: null, sheet: null, headerRow: null });
    expect(result.ok).toBe(true);
    expect(inspect).toHaveBeenCalledWith({ filePath: '/picked.xlsx', sheet: null, headerRow: null });
    const again = await call(excelImportChannels.preview, importRequestOf('/picked.xlsx'));
    expect(again.ok).toBe(true);
    expect(preview).toHaveBeenCalledOnce();
  });

  it('reports a dismissed dialog without reading anything', async () => {
    chooseSource.mockResolvedValue(null);
    const result = await call(excelImportChannels.inspect, { filePath: null, sheet: null, headerRow: null });
    expect(result).toEqual({ ok: true, value: { status: 'CANCELLED' } });
    expect(inspect).not.toHaveBeenCalled();
  });

  it('refuses a path main never handed out, on every channel', async () => {
    const requests: [{ name: string }, unknown][] = [
      [excelImportChannels.inspect, { filePath: '/etc/passwd.xlsx', sheet: null, headerRow: null }],
      [excelImportChannels.reconcile, { source: sourceOf('/other.xlsx'), mapping }],
      [excelImportChannels.preview, importRequestOf('/other.xlsx')],
      [excelImportChannels.commit, importRequestOf('/other.xlsx')],
    ];
    for (const [channel, request] of requests) {
      const result = await call(channel, request);
      expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_FILE_NOT_CHOSEN' } });
    }
    expect(inspect).not.toHaveBeenCalled();
    expect(reconcile).not.toHaveBeenCalled();
    expect(preview).not.toHaveBeenCalled();
    expect(commit).not.toHaveBeenCalled();
  });

  it('serves a chosen file on reconcile and commit', async () => {
    chooseSource.mockResolvedValue('/picked.xlsx');
    await call(excelImportChannels.inspect, { filePath: null, sheet: null, headerRow: null });
    expect((await call(excelImportChannels.reconcile, { source: sourceOf('/picked.xlsx'), mapping })).ok).toBe(true);
    expect((await call(excelImportChannels.commit, importRequestOf('/picked.xlsx'))).ok).toBe(true);
    expect(reconcile).toHaveBeenCalledOnce();
    expect(commit).toHaveBeenCalledOnce();
  });

  it('keeps a use-case refusal as it is', async () => {
    chooseSource.mockResolvedValue('/picked.xlsx');
    await call(excelImportChannels.inspect, { filePath: null, sheet: null, headerRow: null });
    commit.mockResolvedValueOnce(err({ code: 'IMPORT_DECISION_STALE', message: 'x' }) as never);
    const result = await call(excelImportChannels.commit, importRequestOf('/picked.xlsx'));
    expect(result).toMatchObject({ ok: false, error: { code: 'IMPORT_DECISION_STALE' } });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/integration/excel-import-ipc.test.ts`
Expected: FAIL — `modules/excel-import` не знайдено.

- [ ] **Step 3: Add the dialog to `ModuleContext`**

У `src/main/modules/module-context.ts` до `dialogs` додати рядок після `chooseLabelsDestination`:

```ts
    /** The path of the statement the user picked, or `null` when the dialog was dismissed. */
    readonly chooseImportSource: () => Promise<string | null>;
```

- [ ] **Step 4: Widen the two module `Pick`s the import needs**

`src/main/modules/operations.ts`: у `OperationsModule.commands` додати `'postWithin'` до списку `Pick<OperationCommands<…>, 'post' | 'update' | … | 'rebuildBalances'>`.
`src/main/modules/inventory.ts`: у `InventoryModule.commands` розширити `'create' | 'update' | 'archive'` до `'create' | 'update' | 'archive' | 'createInTransaction'`.

- [ ] **Step 5: Write `src/main/modules/excel-import.ts`**

```ts
import type BetterSqlite3 from 'better-sqlite3';
import { ExcelImportCommands } from '../../application/excel-import/excel-import-commands';
import { ExcelImportInspection } from '../../application/excel-import/excel-import-inspection';
import { ExcelImportPreview } from '../../application/excel-import/excel-import-preview';
import { ExcelReconcile } from '../../application/excel-import/excel-reconcile';
import type { InventoryCommands } from '../../application/inventory/inventory-commands';
import type { OperationCommands } from '../../application/operations/operation-commands';
import { err, ok } from '../../domain/result';
import {
  SqliteExcelImportReader,
  SqliteExcelImportWriter,
} from '../../infrastructure/database/excel-import/sqlite-excel-import';
import { SqliteOperationTypeReader } from '../../infrastructure/database/operation-types/sqlite-operation-type-reader';
import { SqliteReferenceStore } from '../../infrastructure/database/references/sqlite-reference-store';
import { createGeneratedInventoryNumber } from '../../infrastructure/excel-import/generated-inventory-number';
import { XlsxWorkbookReader } from '../../infrastructure/excel-import/xlsx-workbook-reader';
import { excelImportChannels } from '../../shared/excel-import/contract';
import type { PublicError } from '../../shared/ipc/result';
import type { Handle } from '../ipc/handle';
import type { ApplicationResult } from '../ipc/secure-handler';
import type { ModuleContext } from './module-context';

/**
 * What the four `excelImport` channels call. `files` is the session's list of statements the user
 * picked: a channel works only on a path this module handed out, so the renderer can never make
 * main read an arbitrary file.
 */
export type ExcelImportModule = {
  readonly inspection: Pick<ExcelImportInspection, 'inspect'>;
  readonly reconciliation: Pick<ExcelReconcile, 'reconcile'>;
  readonly preview: Pick<ExcelImportPreview, 'preview'>;
  readonly commands: Pick<ExcelImportCommands<BetterSqlite3.Database>, 'commit'>;
  readonly files: {
    readonly chooseSource: ModuleContext['dialogs']['chooseImportSource'];
    readonly isChosen: (filePath: string) => boolean;
    readonly remember: (filePath: string) => void;
  };
};

/** Wires the import to the `.xlsx` reader, the registry and the card and operation commands. */
export function createExcelImportModule(
  context: Pick<ModuleContext, 'sqlite' | 'transactions' | 'system' | 'dialogs'>,
  collaborators: {
    readonly inventory: Pick<InventoryCommands<BetterSqlite3.Database>, 'createInTransaction'>;
    readonly operations: Pick<OperationCommands<BetterSqlite3.Database>, 'postWithin'>;
  },
): ExcelImportModule {
  const reader = new XlsxWorkbookReader();
  const registry = new SqliteExcelImportReader(context.sqlite);
  const chosen = new Set<string>();
  return {
    inspection: new ExcelImportInspection(reader),
    reconciliation: new ExcelReconcile(reader, registry),
    preview: new ExcelImportPreview(reader, registry),
    commands: new ExcelImportCommands({
      reader,
      transactions: context.transactions,
      writer: new SqliteExcelImportWriter(new SqliteReferenceStore(context.sqlite, context.system)),
      cards: collaborators.inventory,
      operations: collaborators.operations,
      operationTypes: new SqliteOperationTypeReader(context.sqlite),
      system: {
        createId: context.system.createId,
        createInventoryNumber: createGeneratedInventoryNumber,
      },
    }),
    files: {
      chooseSource: context.dialogs.chooseImportSource,
      isChosen: (filePath) => chosen.has(filePath),
      remember: (filePath) => {
        chosen.add(filePath);
      },
    },
  };
}

const notChosen: PublicError = {
  code: 'IMPORT_FILE_NOT_CHOSEN',
  message: 'Спершу оберіть файл відомості',
};

/** Registers the four typed `excelImport` channels; each works only on a file the user picked. */
export function registerExcelImportIpc(handle: Handle, module: ExcelImportModule): void {
  const { files } = module;
  const onChosen = <Value>(
    filePath: string,
    run: () => Promise<ApplicationResult<Value>>,
  ): Promise<ApplicationResult<Value>> =>
    files.isChosen(filePath) ? run() : Promise.resolve(err(notChosen));

  handle(excelImportChannels.inspect, async (request) => {
    let filePath = request.filePath;
    if (filePath === null) {
      filePath = await files.chooseSource();
      if (filePath === null) return ok({ status: 'CANCELLED' as const });
      files.remember(filePath);
    } else if (!files.isChosen(filePath)) {
      return err(notChosen);
    }
    return module.inspection.inspect({
      filePath,
      sheet: request.sheet,
      headerRow: request.headerRow,
    });
  });
  handle(excelImportChannels.reconcile, (request) =>
    onChosen(request.source.filePath, () => module.reconciliation.reconcile(request)),
  );
  handle(excelImportChannels.preview, (request) =>
    onChosen(request.source.filePath, () => module.preview.preview(request)),
  );
  handle(excelImportChannels.commit, (request) =>
    onChosen(request.source.filePath, () => module.commands.commit(request)),
  );
}
```

- [ ] **Step 6: Wire the composition root**

У `src/main/composition-root.ts`:
1. імпорт: `import { createExcelImportModule, registerExcelImportIpc } from './modules/excel-import';`
2. у `nativeDialogs()` після `chooseLabelsDestination` додати:

```ts
    chooseImportSource: async () => {
      if (mainWindow === undefined) return null;
      const chosen = await dialog.showOpenDialog(mainWindow, {
        title: 'Обрати відомість',
        properties: ['openFile'],
        filters: [{ name: 'Книга Excel', extensions: ['xlsx'] }],
      });
      return chosen.canceled || chosen.filePaths.length === 0 ? null : (chosen.filePaths[0] ?? null);
    },
```
3. у `registerApplicationHandlers` замінити `registerInventoryIpc(handle, createInventoryModule(moduleContext));` на

```ts
  const inventory = createInventoryModule(moduleContext);
  registerInventoryIpc(handle, inventory);
```
і після `registerLabelsIpc(...)` додати

```ts
  registerExcelImportIpc(
    handle,
    createExcelImportModule(moduleContext, {
      inventory: inventory.commands,
      operations: operations.commands,
    }),
  );
```

- [ ] **Step 7: Fix the test doubles that build `dialogs`**

У `tests/integration/ipc-handlers.test.ts` усюди, де об'єкт `dialogs` будується з `chooseLabelsDestination: …` (рядки зі `chooseLabelsDestination: async () => null` та `capabilities.chooseLabelsDestination ?? (async () => null)`), додати поруч `chooseImportSource: async () => null,`.

- [ ] **Step 8: Run the tests and the gate**

Run: `pnpm vitest run tests/integration/excel-import-ipc.test.ts tests/integration/ipc-handlers.test.ts && pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add src/main tests/integration/excel-import-ipc.test.ts tests/integration/ipc-handlers.test.ts
git commit -m "feat(excel-import): wire the four channels in main

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Рендерер — транспорт, модель форми й спільний крок «Файл і колонки»

Перед кодом прочитати `docs/rules/renderer.md`. Автотестів для renderer немає (правило репозиторію): перевірка — TypeScript, ESLint і ручний прохід у Task 14.

**Files:**
- Modify: `src/shared/excel-import/contract.ts` (реекспорт `emptyMapping`)
- Modify: `src/features/operations/index.ts` (вузький експорт `invalidateOperations`)
- Create: `src/features/excel-import/api/excel-import-api.ts`
- Create: `src/features/excel-import/lib/excel-import-copy.ts`
- Create: `src/features/excel-import/model/import-form.ts`
- Create: `src/features/excel-import/model/useStatementSource.ts`
- Create: `src/features/excel-import/ui/SourceStep/SourceStep.tsx`, `index.ts`
- Create: `src/features/excel-import/ui/FieldSourceSelect/FieldSourceSelect.tsx`, `index.ts`

**Interfaces:**
- Consumes: `excelImportChannels`, DTO-типи, `emptyMapping`, `missingMappings`, `importFields`, `importFieldTitles` (Task 7).
- Produces:
  - `useInspectFileMutation()`, `useReconcileQuery(request | null)`, `useImportPreviewQuery(request | null)`, `useCommitImportMutation()`, `useRegistryIsEmptyQuery()` (`excel-import-api.ts`)
  - `type ImportFormValues`, `defaultImportFormValues()`, `reconcileRequestOf(values)`, `importRequestOf(values)`, `withRowDecision`, `withReferenceDecision`, `withOverride` (`import-form.ts`)
  - `useStatementSource(): StatementSource` (`file`, `isOpening`, `chooseFile`, `changeSheet`, `changeHeaderRow`, `reread`)
  - `<SourceStep mode source />`

- [ ] **Step 1: Re-export `emptyMapping` from the contract**

У `src/shared/excel-import/contract.ts` змінити рядок реекспорту значень на
`export { emptyMapping, importFields, missingMappings, referenceFields } from '../../domain/excel-import/import-fields';`

- [ ] **Step 2: Export `invalidateOperations` from the operations feature**

У `src/features/operations/index.ts` додати:

```ts
// Importing a statement posts operations: the journal and the dashboard read them through this cache.
export { invalidateOperations } from './api/operation-api';
```

- [ ] **Step 3: Write the feature copy `lib/excel-import-copy.ts`**

```ts
import type {
  ReconcileStatus,
  RowActionKind,
  RowProblemKind,
} from '../../../shared/excel-import/contract';

/** How a reconciliation status reads on screen and in which colour its tag is drawn. */
export const reconcileStatusCopy: Readonly<
  Record<ReconcileStatus, { readonly label: string; readonly color: string }>
> = {
  MATCH: { label: 'Збігається', color: 'green' },
  FILE_MORE: { label: 'У файлі більше', color: 'blue' },
  SYSTEM_MORE: { label: 'В обліку більше', color: 'gold' },
  ONLY_IN_FILE: { label: 'Лише у файлі', color: 'red' },
  AMBIGUOUS: { label: 'Неоднозначно', color: 'orange' },
  ARCHIVED: { label: 'Архівна картка', color: 'default' },
};

/** The label of each action a review row can take; `USE_CARD` is completed with a card number. */
export const rowActionCopy: Readonly<Record<RowActionKind, string>> = {
  SKIP: 'Пропустити',
  SET_TO_FILE: 'Привести до файла',
  USE_FIRST_ROW: 'Взяти реквізити першого рядка',
  CREATE_NEW_CARD: 'Створити окрему картку',
  USE_CARD: 'Об’єднати з карткою',
};

/** The group heading and the one-line explanation of each kind of problem, in screen order. */
export const problemCopy: Readonly<
  Record<RowProblemKind, { readonly title: string; readonly hint: string }>
> = {
  MISSING_VALUE: {
    title: 'Не заповнено обов’язкове поле',
    hint: 'Впишіть значення тут (файл не зміниться) або пропустіть рядок.',
  },
  INVALID_NUMBER: {
    title: 'Число не вдалося прочитати',
    hint: 'Ціна — до двох знаків після коми, кількість — до трьох і більша за нуль. Виправте значення або пропустіть рядок.',
  },
  EXISTING_CARD: {
    title: 'Картка вже є в обліку',
    hint: 'Файл і облік — дві версії одного факту: кількості не додаються. Залиште облік як є або приведіть його до файла.',
  },
  CONFLICTS_WITH_EARLIER_ROW: {
    title: 'Суперечить попередньому рядку файла',
    hint: 'Той самий номер, але інші найменування, одиниця чи ціна.',
  },
  POSSIBLE_DUPLICATE: {
    title: 'Можливий дубль',
    hint: 'Різні номери, але однакові найменування, одиниця й ціна. За замовчуванням це окремі картки.',
  },
  AMBIGUOUS_CARD: {
    title: 'Підходить кілька карток',
    hint: 'Рядок без номера збігається з кількома картками за найменуванням.',
  },
  ARCHIVED_CARD: {
    title: 'Картка в архіві',
    hint: 'На архівну картку майно не надходить.',
  },
  INACTIVE_REFERENCE: {
    title: 'Деактивований запис довідника',
    hint: 'Місце, особа, книга чи категорія вимкнені; такий рядок пропускається.',
  },
};

export const referenceFieldCopy = {
  LOCATION: 'Місце зберігання',
  PERSON: 'Відповідальна особа',
  BOOK: 'Книга обліку',
  CATEGORY: 'Категорія',
} as const;
```

- [ ] **Step 4: Write the API adapter `api/excel-import-api.ts`**

```ts
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  ExcelImportRequest,
  ExcelInspectRequest,
  ExcelReconcileRequest,
  ImportCommitDto,
  ImportInspectOutcomeDto,
  ImportPreviewDto,
  ReconcileResult,
} from '../../../shared/excel-import/contract';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';
import { invalidateHome } from '../../home';
import { invalidateAllInventory } from '../../inventory';
import { invalidateAvailableBalances, invalidateOperations } from '../../operations';
import { invalidateReferenceOptions } from '../../references';

// Private to the feature; the hooks are its API. `reconcile` and `preview` key on the whole
// request, so a changed mapping, decision or override is a different query.
const excelImportKeys = {
  all: ['excel-import'] as const,
  registry: () => [...excelImportKeys.all, 'registry'] as const,
  reconcile: (request: ExcelReconcileRequest) =>
    [...excelImportKeys.all, 'reconcile', request] as const,
  previews: () => [...excelImportKeys.all, 'preview'] as const,
  preview: (request: ExcelImportRequest) => [...excelImportKeys.previews(), request] as const,
};

/**
 * Opens the file dialog (a `null` path) or re-reads the chosen file. Re-reading refreshes every
 * preview: the file on disk may have changed under the same request.
 */
export function useInspectFileMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: ExcelInspectRequest): Promise<ImportInspectOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.excelImport.inspect(request),
        'Не вдалося відкрити файл',
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: excelImportKeys.all }),
  });
}

/** `null` while the user has not asked for a reconciliation yet. */
export function useReconcileQuery(request: ExcelReconcileRequest | null) {
  return useQuery(
    queryOptions({
      queryKey: request === null ? excelImportKeys.all : excelImportKeys.reconcile(request),
      queryFn: (): Promise<ReconcileResult> =>
        request === null
          ? Promise.reject(new Error('No request'))
          : invokeAccountingApi(
              () => window.accountingApi.excelImport.reconcile(request),
              'Не вдалося звірити файл з обліком',
            ),
      enabled: request !== null,
    }),
  );
}

/** The review of an import; keeps the previous result on screen while a decision recomputes it. */
export function useImportPreviewQuery(request: ExcelImportRequest | null) {
  return useQuery({
    ...queryOptions({
      queryKey: request === null ? excelImportKeys.all : excelImportKeys.preview(request),
      queryFn: (): Promise<ImportPreviewDto> =>
        request === null
          ? Promise.reject(new Error('No request'))
          : invokeAccountingApi(
              () => window.accountingApi.excelImport.preview(request),
              'Не вдалося підготувати перегляд імпорту',
            ),
      enabled: request !== null,
    }),
    placeholderData: keepPreviousData,
  });
}

/** Whether the registry has no card at all (archived ones count), from the existing card search. */
export function useRegistryIsEmptyQuery() {
  return useQuery(
    queryOptions({
      queryKey: excelImportKeys.registry(),
      queryFn: async (): Promise<boolean> => {
        const page = await invokeAccountingApi(
          () =>
            window.accountingApi.inventory.search({
              query: '',
              limit: 1,
              offset: 0,
              state: 'ALL',
            }),
          'Не вдалося перевірити облік',
        );
        return page.items.length === 0;
      },
    }),
  );
}

/** Writes the import; owns every cache it changes: cards, balances, journal, books and the dashboard. */
export function useCommitImportMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: ExcelImportRequest): Promise<ImportCommitDto> =>
      invokeAccountingApi(
        () => window.accountingApi.excelImport.commit(request),
        'Не вдалося виконати імпорт',
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: excelImportKeys.all }),
        invalidateAllInventory(queryClient),
        invalidateOperations(queryClient),
        invalidateAvailableBalances(queryClient),
        invalidateHome(queryClient),
        invalidateReferenceOptions(queryClient, 'LOCATION'),
        invalidateReferenceOptions(queryClient, 'RESPONSIBLE_PERSON'),
        invalidateReferenceOptions(queryClient, 'ACCOUNTING_BOOK'),
        invalidateReferenceOptions(queryClient, 'INVENTORY_CATEGORY'),
      ]);
    },
  });
}
```
`queryFn` для `null`-запиту ніколи не виконується (`enabled: false`); відхилений `Promise.reject` потрібен лише для типів. Якщо ESLint чи TypeScript підкаже чистіший спосіб (`skipToken` з `@tanstack/react-query`), використати його замість `enabled` і `Promise.reject`.

- [ ] **Step 5: Write the form model `model/import-form.ts`**

```ts
import dayjs from 'dayjs';
import {
  emptyMapping,
  type ColumnMapping,
  type ExcelImportRequest,
  type ExcelReconcileRequest,
  type ExistingCardPolicy,
  type ImportDecisions,
  type ReferenceDecision,
  type RowDecision,
  type ValueOverride,
} from '../../../shared/excel-import/contract';

/**
 * Everything the user sets across the steps of both tools. React Hook Form owns it: the file the
 * user picked, the mapping, the import parameters and the review's decisions and typed values.
 * Ids are `''` until chosen; the request builders turn them into `null`.
 */
export type ImportFormValues = {
  readonly filePath: string;
  readonly sheet: string;
  readonly headerRow: number;
  readonly mapping: ColumnMapping;
  readonly parameters: {
    readonly operationTypeId: string;
    /** `YYYY-MM-DD`. */
    readonly operationDate: string;
    readonly basisDocumentId: string;
    readonly existingCardPolicy: ExistingCardPolicy;
    readonly writeOffOperationTypeId: string;
    readonly writeOffBasisDocumentId: string;
  };
  readonly decisions: ImportDecisions;
  readonly overrides: readonly ValueOverride[];
};

export const noDecisions: ImportDecisions = { rows: [], references: [] };

export function defaultImportFormValues(): ImportFormValues {
  return {
    filePath: '',
    sheet: '',
    headerRow: 1,
    mapping: emptyMapping,
    parameters: {
      operationTypeId: '',
      operationDate: dayjs().format('YYYY-MM-DD'),
      basisDocumentId: '',
      existingCardPolicy: 'SKIP',
      writeOffOperationTypeId: '',
      writeOffBasisDocumentId: '',
    },
    decisions: noDecisions,
    overrides: [],
  };
}

const idOrNull = (value: string): string | null => (value === '' ? null : value);

function sourceOf(values: ImportFormValues): ExcelReconcileRequest['source'] {
  return { filePath: values.filePath, sheet: values.sheet, headerRow: values.headerRow };
}

export function reconcileRequestOf(values: ImportFormValues): ExcelReconcileRequest {
  return { source: sourceOf(values), mapping: values.mapping };
}

export function importRequestOf(values: ImportFormValues): ExcelImportRequest {
  const { parameters } = values;
  return {
    source: sourceOf(values),
    mapping: values.mapping,
    parameters: {
      operationTypeId: idOrNull(parameters.operationTypeId),
      operationDate: parameters.operationDate,
      basisDocumentId: idOrNull(parameters.basisDocumentId),
      existingCardPolicy: parameters.existingCardPolicy,
      writeOffOperationTypeId: idOrNull(parameters.writeOffOperationTypeId),
      writeOffBasisDocumentId: idOrNull(parameters.writeOffBasisDocumentId),
    },
    decisions: values.decisions,
    overrides: values.overrides,
  };
}

/** A decision about one problem of one row replaces an earlier one for the same pair. */
export function withRowDecision(decisions: ImportDecisions, decision: RowDecision): ImportDecisions {
  const kept = decisions.rows.filter(
    (existing) => existing.row !== decision.row || existing.problem !== decision.problem,
  );
  return { ...decisions, rows: [...kept, decision] };
}

/** A decision about one reference name replaces an earlier one for the same field and name. */
export function withReferenceDecision(
  decisions: ImportDecisions,
  decision: ReferenceDecision,
): ImportDecisions {
  const kept = decisions.references.filter(
    (existing) => existing.field !== decision.field || existing.name !== decision.name,
  );
  return { ...decisions, references: [...kept, decision] };
}

/** A typed value replaces an earlier one for the same cell; an empty text removes the override. */
export function withOverride(
  overrides: readonly ValueOverride[],
  override: ValueOverride,
): readonly ValueOverride[] {
  const kept = overrides.filter(
    (existing) => existing.row !== override.row || existing.field !== override.field,
  );
  return override.value.trim() === '' ? kept : [...kept, override];
}
```

- [ ] **Step 6: Write the shared hook `model/useStatementSource.ts`**

```ts
import { App as AntdApp } from 'antd';
import { useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { useFailureToast } from '../../../renderer/lib/notifications';
import type {
  ExcelInspectRequest,
  ImportOpenedFileDto,
} from '../../../shared/excel-import/contract';
import { useInspectFileMutation } from '../api/excel-import-api';
import { noDecisions, type ImportFormValues } from './import-form';

export type StatementSource = {
  /** The open file; `undefined` until one is chosen. */
  readonly file: ImportOpenedFileDto | undefined;
  readonly isOpening: boolean;
  readonly chooseFile: () => Promise<void>;
  /** Re-reads with another sheet: the mapping is guessed anew and decisions are cleared. */
  readonly changeSheet: (sheet: string) => Promise<void>;
  readonly changeHeaderRow: (headerRow: number) => Promise<void>;
  /** Re-reads the same sheet after the user edited the file: mapping and decisions stay. */
  readonly reread: () => Promise<void>;
};

/**
 * Owns the file the user picked and its description, and writes what a choice implies into the
 * surrounding form: a new file or sheet resets mapping and decisions to the guess, a re-read
 * keeps them and warns when the number of rows changed under them.
 */
export function useStatementSource(): StatementSource {
  const { getValues, setValue } = useFormContext<ImportFormValues>();
  const { notification } = AntdApp.useApp();
  const failureToast = useFailureToast();
  const inspect = useInspectFileMutation();
  const [file, setFile] = useState<ImportOpenedFileDto | undefined>(undefined);

  async function open(request: ExcelInspectRequest, keepSettings: boolean): Promise<void> {
    try {
      const outcome = await inspect.mutateAsync(request);
      if (outcome.status === 'CANCELLED') return;
      const previousRows = file?.sheets.find((sheet) => sheet.name === outcome.sheet)?.rowCount;
      const currentRows = outcome.sheets.find((sheet) => sheet.name === outcome.sheet)?.rowCount;
      setFile(outcome);
      setValue('filePath', outcome.filePath);
      setValue('sheet', outcome.sheet);
      setValue('headerRow', outcome.headerRow);
      if (!keepSettings) {
        setValue('mapping', outcome.suggestedMapping);
        setValue('decisions', noDecisions);
        setValue('overrides', []);
      } else if (previousRows !== undefined && previousRows !== currentRows) {
        notification.warning({
          key: 'excel-import:rows-changed',
          message: 'Кількість рядків у файлі змінилася',
          description: 'Рішення прив’язані до номерів рядків, тому частина з них могла збитися.',
        });
      }
    } catch (error) {
      failureToast('Не вдалося відкрити файл')(error);
    }
  }

  return {
    file,
    isOpening: inspect.isPending,
    chooseFile: () => open({ filePath: null, sheet: null, headerRow: null }, false),
    changeSheet: (sheet) => open({ filePath: getValues('filePath'), sheet, headerRow: null }, false),
    changeHeaderRow: (headerRow) =>
      open({ filePath: getValues('filePath'), sheet: getValues('sheet'), headerRow }, false),
    reread: () =>
      open(
        {
          filePath: getValues('filePath'),
          sheet: getValues('sheet'),
          headerRow: getValues('headerRow'),
        },
        true,
      ),
  };
}
```

- [ ] **Step 7: Write `ui/FieldSourceSelect/FieldSourceSelect.tsx`**

```tsx
import { Flex, Input, Select } from 'antd';
import type { FieldSource } from '../../../../shared/excel-import/contract';

const unused = 'NONE';
const fixed = 'FIXED';

type FieldSourceSelectProps = {
  readonly id: string;
  readonly headers: readonly string[];
  readonly value: FieldSource;
  readonly onChange: (value: FieldSource) => void;
  /** Place and person may take one value for the whole file. */
  readonly allowFixed: boolean;
};

/**
 * One field's source: a column of the file, nothing, or — for place and person — one value for
 * the whole file typed here. Holds no state of its own: the mapping lives in the form.
 */
export function FieldSourceSelect({ id, headers, value, onChange, allowFixed }: FieldSourceSelectProps) {
  const options = [
    { value: unused, label: '— не використовувати —' },
    ...headers.map((header, column) => ({ value: String(column), label: `${column + 1}. ${header}` })),
    ...(allowFixed ? [{ value: fixed, label: 'Одне значення на весь файл…' }] : []),
  ];
  const selected =
    value.kind === 'COLUMN' ? String(value.column) : value.kind === 'FIXED' ? fixed : unused;

  function choose(next: string): void {
    if (next === unused) onChange({ kind: 'NONE' });
    else if (next === fixed) onChange({ kind: 'FIXED', value: value.kind === 'FIXED' ? value.value : '' });
    else onChange({ kind: 'COLUMN', column: Number(next) });
  }

  return (
    <Flex gap={8}>
      <Select id={id} value={selected} options={options} onChange={choose} style={{ minWidth: 260 }} />
      {value.kind === 'FIXED' ? (
        <Input
          aria-label="Значення для всього файла"
          value={value.value}
          onChange={(event) => onChange({ kind: 'FIXED', value: event.target.value })}
          placeholder="Значення"
        />
      ) : null}
    </Flex>
  );
}
```
`index.ts`: `export { FieldSourceSelect } from './FieldSourceSelect';`

- [ ] **Step 8: Write `ui/SourceStep/SourceStep.tsx`**

```tsx
import { Alert, Button, Flex, InputNumber, Select, Table, Typography } from 'antd';
import { useWatch } from 'react-hook-form';
import { formFieldFor } from '../../../../renderer/lib/components';
import {
  importFields,
  importFieldTitles,
  missingMappings,
  type ImportField,
} from '../../../../shared/excel-import/contract';
import type { ImportMode } from '../../../../shared/excel-import/contract';
import type { ImportFormValues } from '../../model/import-form';
import type { StatementSource } from '../../model/useStatementSource';
import { FieldSourceSelect } from '../FieldSourceSelect';

const Field = formFieldFor<ImportFormValues>();

/** Fields each tool asks for; the rest are hidden, so a reconciliation never shows price or book. */
const fieldsOf: Readonly<Record<ImportMode, readonly ImportField[]>> = {
  RECONCILE: ['INVENTORY_NUMBER', 'NAME', 'QUANTITY', 'UNIT', 'PRICE', 'LOCATION', 'PERSON'],
  IMPORT: importFields,
};

const requiredOf: Readonly<Record<ImportMode, readonly ImportField[]>> = {
  RECONCILE: ['QUANTITY'],
  IMPORT: ['NAME', 'UNIT', 'PRICE', 'QUANTITY', 'LOCATION'],
};

type SourceStepProps = {
  readonly mode: ImportMode;
  readonly source: StatementSource;
};

/**
 * The step both tools share: choose a file, its sheet and heading row, and bind the file's columns
 * to the fields the tool needs. The guess comes from the headings; every choice stays editable.
 */
export function SourceStep({ mode, source }: SourceStepProps) {
  const { file, isOpening, chooseFile, changeSheet, changeHeaderRow, reread } = source;
  const mapping = useWatch<ImportFormValues, 'mapping'>({ name: 'mapping' });
  const gaps = missingMappings(mapping, mode);

  return (
    <Flex vertical gap={16}>
      <Flex gap={12} align="center" wrap>
        <Button type="primary" loading={isOpening} onClick={() => void chooseFile()}>
          {file === undefined ? 'Обрати файл…' : 'Обрати інший файл…'}
        </Button>
        {file === undefined ? (
          <Typography.Text type="secondary">
            Файл Excel (.xlsx) із плоскою таблицею: один рядок заголовків, далі дані.
          </Typography.Text>
        ) : (
          <>
            <Typography.Text strong>{file.fileName}</Typography.Text>
            <Button onClick={() => void reread()}>Перечитати файл</Button>
          </>
        )}
      </Flex>

      {file === undefined ? null : (
        <>
          <Flex gap={16} wrap>
            <Field name="sheet" id="excel-sheet" label="Аркуш" spacing="none">
              {(field) => (
                <Select
                  id="excel-sheet"
                  value={field.value}
                  options={file.sheets.map((sheet) => ({
                    value: sheet.name,
                    label: `${sheet.name} (рядків: ${sheet.rowCount})`,
                  }))}
                  onChange={(sheet) => void changeSheet(sheet)}
                  style={{ minWidth: 240 }}
                />
              )}
            </Field>
            <Field name="headerRow" id="excel-header-row" label="Рядок заголовків" spacing="none">
              {(field) => (
                <InputNumber
                  id="excel-header-row"
                  min={1}
                  max={15}
                  precision={0}
                  value={field.value}
                  onChange={(value) => {
                    if (value !== null) void changeHeaderRow(value);
                  }}
                />
              )}
            </Field>
          </Flex>

          <Table
            size="small"
            pagination={false}
            scroll={{ x: true }}
            rowKey={(_, index) => String(index)}
            columns={file.headers.map((header, column) => ({
              title: `${column + 1}. ${header}`,
              dataIndex: column,
            }))}
            dataSource={file.sampleRows.map((row) => ({ ...row }))}
          />

          {gaps.length > 0 ? (
            <Alert
              type="info"
              showIcon
              title="Співставте обов’язкові колонки"
              description={gaps
                .map((gap) => (gap === 'IDENTITY' ? 'інвентарний номер або найменування' : importFieldTitles[gap]))
                .join(', ')}
            />
          ) : null}

          <Flex vertical gap={4}>
            {fieldsOf[mode].map((field) => (
              <Field
                key={field}
                name={`mapping.${field}`}
                id={`excel-mapping-${field}`}
                label={importFieldTitles[field]}
                required={requiredOf[mode].includes(field)}
                spacing="none"
              >
                {(controller) => (
                  <FieldSourceSelect
                    id={`excel-mapping-${field}`}
                    headers={file.headers}
                    value={controller.value}
                    onChange={controller.onChange}
                    allowFixed={field === 'LOCATION' || field === 'PERSON'}
                  />
                )}
              </Field>
            ))}
          </Flex>
        </>
      )}
    </Flex>
  );
}
```
`index.ts`: `export { SourceStep } from './SourceStep';`

Примітка: `dataSource={file.sampleRows.map((row) => ({ ...row }))}` перетворює масив на об'єкт із числовими ключами, щоб `dataIndex: column` працював; якщо типи Ant Design проти — зробити `Object.fromEntries(row.map((cell, column) => [column, cell]))`.

- [ ] **Step 9: Typecheck and lint**

Run: `pnpm typecheck && pnpm lint`
Expected: PASS. Якщо `formFieldFor<ImportFormValues>()` не приймає шлях `mapping.${field}` для вкладеного об'єкта з union-значеннями, звузити тип імені допоміжним `as const` шляхом, не змінюючи форму значень.

- [ ] **Step 10: Commit**

```bash
git add src/shared/excel-import src/features/operations/index.ts src/features/excel-import
git commit -m "feat(excel-import): add the renderer transport, form model and the shared source step

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 13: Рендерер — звірка, налаштування, узгодження, сторінки й каталог

Перед кодом прочитати `docs/rules/renderer.md` §3 (маршрути), §4 (запити), §6 (компоненти). Автотестів немає; перевірка — TypeScript, ESLint і ручний прохід у Task 14.

**Files:**
- Create: `src/features/excel-import/ui/ReconcileResultView/ReconcileResultView.tsx`, `index.ts`
- Create: `src/features/excel-import/ui/ImportSettings/ImportSettings.tsx`, `index.ts`
- Create: `src/features/excel-import/ui/ProblemActions/ProblemActions.tsx`, `index.ts`
- Create: `src/features/excel-import/ui/ImportReview/ImportReview.tsx`, `index.ts`
- Create: `src/features/excel-import/model/useImportFlow.ts`
- Create: `src/features/excel-import/pages/ReconcilePage/ReconcilePage.tsx`, `index.ts`
- Create: `src/features/excel-import/pages/ImportPage/ImportPage.tsx`, `index.ts`
- Create: `src/features/excel-import/routes.tsx`, `src/features/excel-import/index.ts`
- Modify: `src/renderer/app/router.tsx`
- Modify: `src/features/tools/pages/ToolsPage/ToolsPage.tsx`

**Interfaces:**
- Consumes: Task 12 (`api`, `model`, `SourceStep`, copy), `useOperationTypes` (feature `operation-types`), `BasisDocumentSelect` (feature `documents`), `Page`, `QueryState`, `EmptyState`, `LoadingState`, `useFailureToast`.
- Produces: `createExcelImportRoutes(parent)`; маршрути `/tools/excel-reconcile`, `/tools/excel-import`.

- [ ] **Step 1: Write `ui/ReconcileResultView/ReconcileResultView.tsx`**

```tsx
import { Alert, Collapse, Flex, Table, Tag, Typography } from 'antd';
import { formatQuantityNumber } from '../../../../renderer/lib/format-quantity';
import type { ReconcileLine, ReconcileResult } from '../../../../shared/excel-import/contract';
import { reconcileStatusCopy } from '../../lib/excel-import-copy';

const signed = (quantityMilli: number): string =>
  `${quantityMilli > 0 ? '+' : ''}${formatQuantityNumber(quantityMilli)}`;

const unreadableCopy = {
  MISSING_IDENTITY: 'немає ні номера, ні найменування',
  MISSING_QUANTITY: 'немає кількості',
  INVALID_QUANTITY: 'кількість не є числом',
} as const;

/**
 * The outcome of a reconciliation: totals per unit, counters, the table of differences and the
 * lists the file raises on the side (repeats, cards the file never mentions, unreadable rows).
 * The same view serves the standalone tool and the import's second step.
 */
export function ReconcileResultView({ result }: { readonly result: ReconcileResult }) {
  const { counts } = result;
  return (
    <Flex vertical gap={16}>
      {result.totals.map((total) => (
        <Alert
          key={total.unit}
          type={total.differenceMilli === 0 ? 'success' : 'warning'}
          showIcon
          title={`У файлі ${formatQuantityNumber(total.fileQuantityMilli)} ${total.unit}, в обліку ${formatQuantityNumber(total.systemQuantityMilli)} ${total.unit}. Різниця ${signed(total.differenceMilli)} ${total.unit}`}
        />
      ))}
      <Flex gap={8} wrap>
        <Tag color="green">Збігається: {counts.matched}</Tag>
        <Tag color="blue">У файлі більше: {counts.fileMore}</Tag>
        <Tag color="gold">В обліку більше: {counts.systemMore}</Tag>
        <Tag color="red">Лише у файлі: {counts.onlyInFile}</Tag>
        {counts.ambiguous > 0 ? <Tag color="orange">Неоднозначно: {counts.ambiguous}</Tag> : null}
        {counts.archived > 0 ? <Tag>Архівних: {counts.archived}</Tag> : null}
        {counts.duplicatedInFile > 0 ? <Tag>Повторюється у файлі: {counts.duplicatedInFile}</Tag> : null}
      </Flex>

      <Table<ReconcileLine>
        size="small"
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        rowKey={(line, index) => `${line.inventoryNumber}|${line.holder?.location ?? ''}|${index}`}
        dataSource={[...result.lines]}
        columns={[
          {
            title: 'Статус',
            render: (_, line) => {
              const copy = reconcileStatusCopy[line.status];
              return <Tag color={copy.color}>{copy.label}</Tag>;
            },
          },
          {
            title: 'Номер',
            render: (_, line) =>
              line.inventoryNumber === '' ? '—' : line.inventoryNumber,
          },
          {
            title: 'Найменування',
            render: (_, line) => (
              <Flex vertical>
                <span>{line.name}</span>
                {line.nameDiffers ? <Typography.Text type="warning">назва у файлі інша</Typography.Text> : null}
                {line.similar.length > 0 ? (
                  <Typography.Text type="secondary">схоже на картку {line.similar.join(', ')}</Typography.Text>
                ) : null}
                {line.candidates.length > 0 ? (
                  <Typography.Text type="secondary">підходять картки {line.candidates.join(', ')}</Typography.Text>
                ) : null}
              </Flex>
            ),
          },
          {
            title: 'Тримач',
            render: (_, line) =>
              line.holder === null ? '' : [line.holder.location, line.holder.person].filter(Boolean).join(' · '),
          },
          { title: 'У файлі', align: 'right', render: (_, line) => formatQuantityNumber(line.fileQuantityMilli) },
          { title: 'В обліку', align: 'right', render: (_, line) => formatQuantityNumber(line.systemQuantityMilli) },
          { title: 'Різниця', align: 'right', render: (_, line) => signed(line.differenceMilli) },
          { title: 'Рядки файла', render: (_, line) => line.rows.join(', ') },
        ]}
      />

      <Collapse
        items={[
          ...(result.duplicates.length > 0
            ? [
                {
                  key: 'duplicates',
                  label: `Повторюється у файлі (${result.duplicates.length})`,
                  children: result.duplicates.map((duplicate) => (
                    <div key={duplicate.label}>
                      {duplicate.label}: рядки {duplicate.rows.join(', ')}
                    </div>
                  )),
                },
              ]
            : []),
          ...(result.registryOnly.length > 0
            ? [
                {
                  key: 'registry-only',
                  label: `Є в обліку, немає у файлі (${result.registryOnly.length})`,
                  children: (
                    <>
                      <Typography.Paragraph type="secondary">
                        Файл може бути неповною відомістю, тому це не помилка.
                      </Typography.Paragraph>
                      {result.registryOnly.map((card) => (
                        <div key={card.inventoryNumber}>
                          {card.inventoryNumber} · {card.name}: {formatQuantityNumber(card.quantityMilli)} {card.unit}
                        </div>
                      ))}
                    </>
                  ),
                },
              ]
            : []),
          ...(result.unreadable.length > 0
            ? [
                {
                  key: 'unreadable',
                  label: `Рядки, які не вдалося прочитати (${result.unreadable.length})`,
                  children: result.unreadable.map((row) => (
                    <div key={row.row}>
                      Рядок {row.row} ({row.label}): {unreadableCopy[row.reason]}
                    </div>
                  )),
                },
              ]
            : []),
        ]}
      />
    </Flex>
  );
}
```
`index.ts`: `export { ReconcileResultView } from './ReconcileResultView';`

- [ ] **Step 2: Write `ui/ImportSettings/ImportSettings.tsx`**

```tsx
import { DatePicker, Flex, Radio, Select } from 'antd';
import dayjs from 'dayjs';
import { useWatch } from 'react-hook-form';
import { formFieldFor, GuidanceAlert } from '../../../../renderer/lib/components';
import { BasisDocumentSelect } from '../../../documents';
import { useOperationTypes } from '../../../operation-types';
import type { ImportFormValues } from '../../model/import-form';

const Field = formFieldFor<ImportFormValues>();

type ImportSettingsProps = {
  /** The review plans a technical write-off, so a write-off type is needed. */
  readonly needsWriteOff: boolean;
  /** The registry has no card yet, so there is no policy to choose. */
  readonly registryIsEmpty: boolean;
};

/**
 * The import's file-wide parameters: the receipt type, date and basis document, the policy for
 * cards already in the registry, and — only when the review plans one — the write-off type.
 */
export function ImportSettings({ needsWriteOff, registryIsEmpty }: ImportSettingsProps) {
  const types = useOperationTypes();
  const parameters = useWatch<ImportFormValues, 'parameters'>({ name: 'parameters' });
  const active = (types.data ?? []).filter((type) => type.isActive);
  const receiptType = active.find((type) => type.id === parameters.operationTypeId);
  const writeOffType = active.find((type) => type.id === parameters.writeOffOperationTypeId);
  const receiptTypes = active.filter((type) => type.primitive === 'INCOMING');
  const writeOffTypes = active.filter((type) => type.primitive === 'OUTGOING');

  return (
    <Flex vertical gap={12}>
      {receiptTypes.length === 0 ? (
        <GuidanceAlert title="Немає активного типу операції «Надходження». Створіть його в налаштуваннях обліку." />
      ) : null}
      <Field name="parameters.operationTypeId" id="import-operation-type" label="Тип операції надходження" required>
        {(field) => (
          <Select
            id="import-operation-type"
            value={field.value === '' ? undefined : field.value}
            options={receiptTypes.map((type) => ({ value: type.id, label: type.name }))}
            onChange={field.onChange}
            placeholder="Оберіть тип"
            style={{ maxWidth: 420 }}
          />
        )}
      </Field>
      <Field name="parameters.operationDate" id="import-operation-date" label="Дата операції" required>
        {(field) => (
          <DatePicker
            id="import-operation-date"
            format="DD.MM.YYYY"
            allowClear={false}
            value={dayjs(field.value)}
            onChange={(value) => field.onChange(value.format('YYYY-MM-DD'))}
          />
        )}
      </Field>
      {receiptType !== undefined && receiptType.allowedDocumentTypeIds.length > 0 ? (
        <Field
          name="parameters.basisDocumentId"
          id="import-basis-document"
          label="Документ-підстава"
          required={receiptType.basisDocumentRequired}
        >
          {(field) => (
            <BasisDocumentSelect
              id="import-basis-document"
              label="Документ-підстава"
              allowedDocumentTypeIds={receiptType.allowedDocumentTypeIds}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        </Field>
      ) : null}

      {registryIsEmpty ? null : (
        <Field
          name="parameters.existingCardPolicy"
          id="import-policy"
          label="Картки, що вже є в обліку"
        >
          {(field) => (
            <Radio.Group
              id="import-policy"
              value={field.value}
              onChange={(event) => field.onChange(event.target.value)}
              options={[
                { value: 'SKIP', label: 'Залишити як в обліку' },
                { value: 'SET_TO_FILE', label: 'Привести до файла' },
              ]}
            />
          )}
        </Field>
      )}

      {needsWriteOff ? (
        <>
          <GuidanceAlert title="Приведення до файла списує різницю зі зберігання технічною операцією. Оберіть її тип." />
          <Field name="parameters.writeOffOperationTypeId" id="import-write-off-type" label="Тип операції списання" required>
            {(field) => (
              <Select
                id="import-write-off-type"
                value={field.value === '' ? undefined : field.value}
                options={writeOffTypes.map((type) => ({ value: type.id, label: type.name }))}
                onChange={field.onChange}
                placeholder="Оберіть тип"
                style={{ maxWidth: 420 }}
              />
            )}
          </Field>
          {writeOffType !== undefined && writeOffType.allowedDocumentTypeIds.length > 0 ? (
            <Field
              name="parameters.writeOffBasisDocumentId"
              id="import-write-off-document"
              label="Документ-підстава списання"
              required={writeOffType.basisDocumentRequired}
            >
              {(field) => (
                <BasisDocumentSelect
                  id="import-write-off-document"
                  label="Документ-підстава списання"
                  allowedDocumentTypeIds={writeOffType.allowedDocumentTypeIds}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                />
              )}
            </Field>
          ) : null}
        </>
      ) : null}
    </Flex>
  );
}
```
`index.ts`: `export { ImportSettings } from './ImportSettings';`

Перевірити сигнатуру `GuidanceAlert` (`title`, необов'язковий `action`) і `useOperationTypes` (повертає `useQuery` з `data`); якщо `GuidanceAlert` не приймає лише `title` — підігнати виклик.

- [ ] **Step 3: Write `ui/ProblemActions/ProblemActions.tsx`**

```tsx
import { Flex, Input, Select, Typography } from 'antd';
import { useFormContext } from 'react-hook-form';
import {
  importFieldTitles,
  type ImportField,
  type RowAction,
  type RowProblem,
} from '../../../../shared/excel-import/contract';
import { rowActionCopy } from '../../lib/excel-import-copy';
import { withOverride, withRowDecision, type ImportFormValues } from '../../model/import-form';

const useCardSeparator = ':';

function candidatesOf(problem: RowProblem): readonly string[] {
  return problem.kind === 'POSSIBLE_DUPLICATE' || problem.kind === 'AMBIGUOUS_CARD'
    ? problem.candidates
    : [];
}

function optionValueOf(action: RowAction): string {
  return action.kind === 'USE_CARD' ? `USE_CARD${useCardSeparator}${action.inventoryNumber}` : action.kind;
}

function actionOf(optionValue: string): RowAction {
  if (optionValue.startsWith(`USE_CARD${useCardSeparator}`)) {
    return { kind: 'USE_CARD', inventoryNumber: optionValue.slice('USE_CARD'.length + 1) };
  }
  return { kind: optionValue as Exclude<RowAction['kind'], 'USE_CARD'> };
}

/** The fields a value problem can be fixed in, with the text the file currently has. */
function fixableFields(problem: RowProblem): readonly { field: ImportField; text: string }[] {
  if (problem.kind === 'MISSING_VALUE') {
    return problem.fields.map((field) => ({ field, text: '' }));
  }
  if (problem.kind === 'INVALID_NUMBER') {
    return problem.failures.map((failure) => ({ field: failure.field, text: failure.text }));
  }
  return [];
}

/**
 * The controls of one problem row: a choice among the actions the problem offers (the card to
 * join is one option per candidate) and, for a missing or unreadable value, a field to type the
 * correct one. Writes into the form's decisions and overrides; the review recomputes from them.
 */
export function ProblemActions({ problem }: { readonly problem: RowProblem }) {
  const { getValues, setValue } = useFormContext<ImportFormValues>();
  const candidates = candidatesOf(problem);
  const options = problem.actions.flatMap((kind) =>
    kind === 'USE_CARD'
      ? candidates.map((number) => ({
          value: `USE_CARD${useCardSeparator}${number}`,
          label: `${rowActionCopy.USE_CARD} №${number}`,
        }))
      : [{ value: kind, label: rowActionCopy[kind] }],
  );
  const fixable = fixableFields(problem);

  return (
    <Flex vertical gap={4}>
      {fixable.map(({ field, text }) => (
        <Input
          key={field}
          size="small"
          aria-label={`${importFieldTitles[field]}, рядок ${problem.row}`}
          addonBefore={importFieldTitles[field]}
          defaultValue={text}
          placeholder="Виправлене значення"
          onBlur={(event) =>
            setValue(
              'overrides',
              withOverride(getValues('overrides'), {
                row: problem.row,
                field,
                value: event.target.value,
              }),
            )
          }
        />
      ))}
      {options.length > 1 ? (
        <Select
          size="small"
          aria-label={`Дія для рядка ${problem.row}`}
          value={optionValueOf(problem.effective)}
          options={options}
          onChange={(optionValue) =>
            setValue(
              'decisions',
              withRowDecision(getValues('decisions'), {
                row: problem.row,
                problem: problem.kind,
                action: actionOf(optionValue),
              }),
            )
          }
          style={{ minWidth: 240 }}
        />
      ) : (
        <Typography.Text type="secondary">{options[0]?.label}</Typography.Text>
      )}
    </Flex>
  );
}
```
`index.ts`: `export { ProblemActions } from './ProblemActions';`

- [ ] **Step 4: Write `ui/ImportReview/ImportReview.tsx`**

```tsx
import { Alert, Button, Descriptions, Flex, Select, Table, Typography } from 'antd';
import { useFormContext } from 'react-hook-form';
import { formatQuantityNumber } from '../../../../renderer/lib/format-quantity';
import type {
  ImportPreviewDto,
  ReferenceProblem,
  RowProblem,
  RowProblemKind,
} from '../../../../shared/excel-import/contract';
import { problemCopy, referenceFieldCopy } from '../../lib/excel-import-copy';
import {
  noDecisions,
  withReferenceDecision,
  withRowDecision,
  type ImportFormValues,
} from '../../model/import-form';
import { ProblemActions } from '../ProblemActions';

const problemOrder = Object.keys(problemCopy) as RowProblemKind[];

function describe(problem: RowProblem): string {
  switch (problem.kind) {
    case 'MISSING_VALUE':
      return 'Не заповнено поле у файлі';
    case 'INVALID_NUMBER':
      return problem.failures
        .map((failure) => `«${failure.text}»`)
        .join(', ');
    case 'EXISTING_CARD':
      return [
        `У файлі ${formatQuantityNumber(problem.fileQuantityMilli)}, в обліку ${formatQuantityNumber(problem.registryQuantityMilli)}`,
        problem.setToFileBlocked
          ? `приведення неможливе: частки в експлуатації списують вручну (на зберіганні ${formatQuantityNumber(problem.storageQuantityMilli)})`
          : problem.setToFileDeltaMilli === 0
            ? 'кількості однакові'
            : problem.setToFileDeltaMilli > 0
              ? `буде оприбутковано ${formatQuantityNumber(problem.setToFileDeltaMilli)}`
              : `буде списано ${formatQuantityNumber(-problem.setToFileDeltaMilli)}`,
        problem.detailsDiffer === null
          ? ''
          : `реквізити відрізняються: у файлі «${problem.detailsDiffer.file.name}», в обліку «${problem.detailsDiffer.registry.name}» (береться з обліку)`,
        problem.rows.length > 1 ? `рядки ${problem.rows.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('; ');
    case 'CONFLICTS_WITH_EARLIER_ROW':
      return `Номер ${problem.inventoryNumber}: перший рядок ${problem.earlierRow} має «${problem.earlier.name}», цей — «${problem.file.name}»`;
    case 'POSSIBLE_DUPLICATE':
      return `Схоже на картки: ${problem.candidates.join(', ')}`;
    case 'AMBIGUOUS_CARD':
      return `Підходять: ${problem.candidates.join(', ')}`;
    case 'ARCHIVED_CARD':
      return `Картка ${problem.inventoryNumber} в архіві`;
    case 'INACTIVE_REFERENCE':
      return `Деактивовано: «${problem.name}»`;
  }
}

type ImportReviewProps = { readonly review: ImportPreviewDto };

/**
 * The working screen of an import: the totals the next click would write, the problems grouped by
 * kind with the actions each offers, and the unknown names. Every control writes a decision into
 * the form; the review is recomputed from the whole request, so the screen never disagrees with
 * what `commit` writes.
 */
export function ImportReview({ review }: ImportReviewProps) {
  const { getValues, setValue } = useFormContext<ImportFormValues>();
  const { totals } = review;
  const byKind = problemOrder
    .map((kind) => ({ kind, problems: review.problems.filter((problem) => problem.kind === kind) }))
    .filter((group) => group.problems.length > 0);

  function skipAll(problems: readonly RowProblem[]): void {
    let decisions = getValues('decisions');
    for (const problem of problems) {
      decisions = withRowDecision(decisions, {
        row: problem.row,
        problem: problem.kind,
        action: { kind: 'SKIP' },
      });
    }
    setValue('decisions', decisions);
  }

  function setAllToFile(problems: readonly RowProblem[], kind: 'SKIP' | 'SET_TO_FILE'): void {
    let decisions = getValues('decisions');
    for (const problem of problems) {
      decisions = withRowDecision(decisions, { row: problem.row, problem: problem.kind, action: { kind } });
    }
    setValue('decisions', decisions);
  }

  return (
    <Flex vertical gap={16}>
      <Descriptions
        size="small"
        bordered
        column={{ xs: 1, md: 2 }}
        items={[
          { key: 'cards', label: 'Нових карток', children: totals.newCards },
          { key: 'generated', label: 'З автономером', children: totals.generatedNumbers },
          { key: 'up', label: 'Наявних карток збільшено', children: totals.existingCardsIncreased },
          { key: 'down', label: 'Наявних карток зменшено', children: totals.existingCardsDecreased },
          { key: 'receipts', label: 'Надходжень', children: totals.receipts },
          { key: 'writeOffs', label: 'Технічних списань', children: totals.writeOffs },
          { key: 'refs', label: 'Нових записів довідників', children: totals.newReferences },
          { key: 'merged', label: 'Об’єднано дублів у файлі', children: totals.rowsMerged },
          { key: 'duplicates', label: 'Можливих дублів', children: totals.possibleDuplicates },
          { key: 'skipped', label: 'Пропущено рядків', children: totals.rowsSkipped },
        ]}
      />

      {review.rejectedDecisions.rows.length > 0 || review.rejectedDecisions.references.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          title="Частина рішень більше не діє"
          description="Файл чи облік змінилися. Імпорт не запуститься, доки ви не скинете рішення."
          action={
            <Button size="small" onClick={() => setValue('decisions', noDecisions)}>
              Скинути рішення
            </Button>
          }
        />
      ) : null}

      {review.referenceProblems.length > 0 ? (
        <Flex vertical gap={8}>
          <Typography.Title level={5}>Невідомі назви</Typography.Title>
          <Typography.Text type="secondary">
            Назви, яких немає в довідниках. За замовчуванням вони створюються; одруківку вкажіть як наявний запис.
          </Typography.Text>
          <Table<ReferenceProblem>
            size="small"
            pagination={false}
            rowKey={(problem) => `${problem.field}:${problem.foldedName}`}
            dataSource={[...review.referenceProblems]}
            columns={[
              { title: 'Довідник', render: (_, problem) => referenceFieldCopy[problem.field] },
              { title: 'Назва у файлі', dataIndex: 'name' },
              { title: 'Рядків', dataIndex: 'rowCount', align: 'right' },
              {
                title: 'Що зробити',
                render: (_, problem) => (
                  <Select
                    size="small"
                    aria-label={`Що зробити з «${problem.name}»`}
                    value={
                      problem.effective.kind === 'USE_EXISTING'
                        ? `USE_EXISTING:${problem.effective.id}`
                        : problem.effective.kind
                    }
                    options={[
                      { value: 'CREATE', label: 'Створити' },
                      ...review.references[problem.field].map((record) => ({
                        value: `USE_EXISTING:${record.id}`,
                        label: `Це те саме, що «${record.name}»`,
                      })),
                      { value: 'SKIP_ROWS', label: 'Пропустити рядки з цією назвою' },
                    ]}
                    showSearch={{ optionFilterProp: 'label' }}
                    onChange={(value) =>
                      setValue(
                        'decisions',
                        withReferenceDecision(getValues('decisions'), {
                          field: problem.field,
                          name: problem.foldedName,
                          action: value.startsWith('USE_EXISTING:')
                            ? { kind: 'USE_EXISTING', id: value.slice('USE_EXISTING:'.length) }
                            : { kind: value === 'SKIP_ROWS' ? 'SKIP_ROWS' : 'CREATE' },
                        }),
                      )
                    }
                    style={{ minWidth: 280 }}
                  />
                ),
              },
            ]}
          />
        </Flex>
      ) : null}

      {byKind.map(({ kind, problems }) => (
        <Flex vertical gap={8} key={kind}>
          <Flex justify="space-between" align="center" wrap gap={8}>
            <Typography.Title level={5} style={{ margin: 0 }}>
              {problemCopy[kind].title} ({problems.length})
            </Typography.Title>
            <Flex gap={8}>
              {kind === 'EXISTING_CARD' ? (
                <>
                  <Button size="small" onClick={() => setAllToFile(problems, 'SKIP')}>
                    Залишити всі як в обліку
                  </Button>
                  <Button size="small" onClick={() => setAllToFile(problems, 'SET_TO_FILE')}>
                    Привести всі до файла
                  </Button>
                </>
              ) : problems.every((problem) => problem.actions.includes('SKIP')) ? (
                <Button size="small" onClick={() => skipAll(problems)}>
                  Пропустити всі в групі
                </Button>
              ) : null}
            </Flex>
          </Flex>
          <Typography.Text type="secondary">{problemCopy[kind].hint}</Typography.Text>
          <Table<RowProblem>
            size="small"
            pagination={{ pageSize: 20, hideOnSinglePage: true }}
            rowKey={(problem) => `${problem.row}:${problem.kind}`}
            dataSource={[...problems]}
            columns={[
              { title: 'Рядок', dataIndex: 'row', width: 80 },
              { title: 'Позиція', dataIndex: 'label' },
              { title: 'Що не так', render: (_, problem) => describe(problem) },
              { title: 'Що зробити', render: (_, problem) => <ProblemActions problem={problem} /> },
            ]}
          />
        </Flex>
      ))}
    </Flex>
  );
}
```
`index.ts`: `export { ImportReview } from './ImportReview';`

Дію «Залишити всі як в обліку» реалізовано як рішення `SKIP`, а «Привести всі до файла» — як `SET_TO_FILE` (функція `setAllToFile`); `skipAll` для груп з єдиною дією `SKIP`.

- [ ] **Step 5: Write `model/useImportFlow.ts`**

```ts
import { useState } from 'react';
import { useWatch } from 'react-hook-form';
import type { ImportCommitDto } from '../../../shared/excel-import/contract';
import { useRegistryIsEmptyQuery } from '../api/excel-import-api';
import type { ImportFormValues } from './import-form';

/** The import's steps; the result travels with the last one. */
export type ImportStep =
  | { readonly step: 'COLUMNS' }
  | { readonly step: 'RECONCILE' }
  | { readonly step: 'SETTINGS' }
  | { readonly step: 'DONE'; readonly result: ImportCommitDto };

/**
 * Walks the import's steps. An empty registry has nothing to reconcile with, so «next» from the
 * columns goes straight to the settings. Whether the registry is empty is read, never copied.
 */
export function useImportFlow() {
  const registryIsEmpty = useRegistryIsEmptyQuery();
  const [state, setState] = useState<ImportStep>({ step: 'COLUMNS' });
  const filePath = useWatch<ImportFormValues, 'filePath'>({ name: 'filePath' });

  return {
    state,
    registryIsEmpty,
    hasFile: filePath !== '',
    toColumns: () => setState({ step: 'COLUMNS' }),
    afterColumns: () =>
      setState({ step: registryIsEmpty.data === true ? 'SETTINGS' : 'RECONCILE' }),
    toSettings: () => setState({ step: 'SETTINGS' }),
    finish: (result: ImportCommitDto) => setState({ step: 'DONE', result }),
  };
}
```

- [ ] **Step 6: Write `pages/ReconcilePage/ReconcilePage.tsx`**

```tsx
import { Button, Card, Flex } from 'antd';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { FormProvider, useForm, useFormContext, useWatch } from 'react-hook-form';
import {
  EmptyState,
  LoadingState,
  Page,
  QueryState,
} from '../../../../renderer/lib/components';
import {
  missingMappings,
  type ExcelReconcileRequest,
} from '../../../../shared/excel-import/contract';
import { useReconcileQuery, useRegistryIsEmptyQuery } from '../../api/excel-import-api';
import { defaultImportFormValues, reconcileRequestOf, type ImportFormValues } from '../../model/import-form';
import { useStatementSource } from '../../model/useStatementSource';
import { ReconcileResultView } from '../../ui/ReconcileResultView';
import { SourceStep } from '../../ui/SourceStep';

export function ReconcilePage() {
  const form = useForm<ImportFormValues>({ defaultValues: defaultImportFormValues() });
  return (
    <FormProvider {...form}>
      <ReconcileScreen />
    </FormProvider>
  );
}

function ReconcileScreen() {
  const registryIsEmpty = useRegistryIsEmptyQuery();
  const source = useStatementSource();
  const { getValues } = useFormContext<ImportFormValues>();
  const mapping = useWatch<ImportFormValues, 'mapping'>({ name: 'mapping' });
  const [requested, setRequested] = useState<ExcelReconcileRequest | null>(null);
  const reconciliation = useReconcileQuery(requested);
  const canReconcile = source.file !== undefined && missingMappings(mapping, 'RECONCILE').length === 0;

  return (
    <Page
      backTo="/tools"
      title="Звірка з відомістю"
      subtitle="Порівняйте зовнішню відомість Excel з обліком: нічого не записується"
      actions={
        registryIsEmpty.data === false ? (
          <Button
            type="primary"
            disabled={!canReconcile}
            loading={reconciliation.isFetching}
            onClick={() => setRequested(reconcileRequestOf(getValues()))}
          >
            Звірити
          </Button>
        ) : undefined
      }
    >
      <QueryState
        query={{
          data: registryIsEmpty.data,
          isLoading: registryIsEmpty.isLoading,
          isError: registryIsEmpty.isError,
        }}
        loading="Перевіряємо облік…"
        failed="Не вдалося перевірити облік"
      >
        {(isEmpty) =>
          isEmpty ? (
            <Flex vertical align="center" gap={12}>
              <EmptyState description="В обліку ще немає майна — звіряти нема з чим" />
              <Link to="/tools/excel-import">Перейти до імпорту з Excel</Link>
            </Flex>
          ) : (
            <Flex vertical gap={16}>
              <Card>
                <SourceStep mode="RECONCILE" source={source} />
              </Card>
              {requested === null ? null : reconciliation.isLoading ? (
                <LoadingState description="Звіряємо…" />
              ) : reconciliation.data === undefined ? null : (
                <Card title="Результат звірки">
                  <ReconcileResultView result={reconciliation.data} />
                </Card>
              )}
            </Flex>
          )
        }
      </QueryState>
    </Page>
  );
}
```
Помилку запиту `reconciliation.isError` показати через `useQueryFailureNotice` (`renderer/lib/notifications`) із ключем `'excel-import:reconcile'` — окремого стану на екрані для неї немає; те саме для `registryIsEmpty` із ключем `'excel-import:registry'`. Перед викликом прочитати сигнатуру `useQueryFailureNotice` у `src/renderer/lib/notifications/use-query-failure-notice.ts`.

- [ ] **Step 7: Write `pages/ImportPage/ImportPage.tsx`**

```tsx
import { Button, Card, Flex, Result, Steps } from 'antd';
import { useNavigate } from '@tanstack/react-router';
import { FormProvider, useForm, useFormContext, useWatch } from 'react-hook-form';
import { LoadingState, Page, QueryState } from '../../../../renderer/lib/components';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { missingMappings } from '../../../../shared/excel-import/contract';
import {
  useCommitImportMutation,
  useImportPreviewQuery,
  useReconcileQuery,
} from '../../api/excel-import-api';
import {
  defaultImportFormValues,
  importRequestOf,
  reconcileRequestOf,
  type ImportFormValues,
} from '../../model/import-form';
import { useImportFlow } from '../../model/useImportFlow';
import { useStatementSource } from '../../model/useStatementSource';
import { ImportReview } from '../../ui/ImportReview';
import { ImportSettings } from '../../ui/ImportSettings';
import { ReconcileResultView } from '../../ui/ReconcileResultView';
import { SourceStep } from '../../ui/SourceStep';

export function ImportPage() {
  const form = useForm<ImportFormValues>({ defaultValues: defaultImportFormValues() });
  return (
    <FormProvider {...form}>
      <ImportScreen />
    </FormProvider>
  );
}

const stepIndex = { COLUMNS: 0, RECONCILE: 1, SETTINGS: 2, DONE: 3 } as const;

function ImportScreen() {
  const flow = useImportFlow();
  const source = useStatementSource();
  const navigate = useNavigate();
  const failureToast = useFailureToast();
  const { control, getValues } = useFormContext<ImportFormValues>();
  // The whole form: the review follows every decision, override and parameter it holds, and the
  // request is built from these values, so the screen and the query never disagree.
  const values = useWatch<ImportFormValues>({ control });
  const commit = useCommitImportMutation();

  const columnsReady =
    source.file !== undefined && missingMappings(values.mapping, 'IMPORT').length === 0;

  const review = useImportPreviewQuery(
    flow.state.step === 'SETTINGS' ? importRequestOf(values) : null,
  );
  const reconciliation = useReconcileQuery(
    flow.state.step === 'RECONCILE' ? reconcileRequestOf(values) : null,
  );

  const needsWriteOff = (review.data?.totals.writeOffs ?? 0) > 0;
  const parametersReady =
    values.parameters.operationTypeId !== '' &&
    (!needsWriteOff || values.parameters.writeOffOperationTypeId !== '');
  const nothingToWrite =
    review.data === undefined || review.data.totals.receipts + review.data.totals.writeOffs === 0;
  const staleDecisions =
    review.data !== undefined &&
    (review.data.rejectedDecisions.rows.length > 0 ||
      review.data.rejectedDecisions.references.length > 0);

  async function runImport(): Promise<void> {
    try {
      flow.finish(await commit.mutateAsync(importRequestOf(getValues())));
    } catch (error) {
      failureToast('Не вдалося виконати імпорт')(error);
    }
  }

  const actions =
    flow.state.step === 'COLUMNS' ? (
      <Button type="primary" disabled={!columnsReady || flow.registryIsEmpty.isLoading} onClick={flow.afterColumns}>
        Далі
      </Button>
    ) : flow.state.step === 'RECONCILE' ? (
      <Flex gap={8}>
        <Button onClick={flow.toColumns}>Назад</Button>
        <Button type="primary" onClick={flow.toSettings}>
          До налаштувань імпорту
        </Button>
      </Flex>
    ) : flow.state.step === 'SETTINGS' ? (
      <Flex gap={8}>
        <Button onClick={flow.toColumns}>До колонок</Button>
        <Button
          type="primary"
          loading={commit.isPending}
          disabled={!parametersReady || nothingToWrite || staleDecisions}
          onClick={() => void runImport()}
        >
          Імпортувати
        </Button>
      </Flex>
    ) : undefined;

  return (
    <Page
      backTo="/tools"
      title="Імпорт з Excel"
      subtitle="Картки й надходження з відомості довільної форми зі звіркою й узгодженням перед записом"
      actions={actions}
    >
      <Steps
        size="small"
        current={stepIndex[flow.state.step]}
        items={[
          { title: 'Файл і колонки' },
          { title: 'Звірка' },
          { title: 'Налаштування й узгодження' },
          { title: 'Результат' },
        ]}
      />

      {flow.state.step === 'COLUMNS' ? (
        <Card>
          <SourceStep mode="IMPORT" source={source} />
        </Card>
      ) : null}

      {flow.state.step === 'RECONCILE' ? (
        <Card title="Звірка файла з обліком">
          {reconciliation.isLoading ? (
            <LoadingState description="Звіряємо…" />
          ) : reconciliation.data === undefined ? null : (
            <ReconcileResultView result={reconciliation.data} />
          )}
        </Card>
      ) : null}

      {flow.state.step === 'SETTINGS' ? (
        <Flex vertical gap={16}>
          <Card title="Параметри імпорту">
            <ImportSettings
              needsWriteOff={needsWriteOff}
              registryIsEmpty={flow.registryIsEmpty.data === true}
            />
          </Card>
          <Card title="Перегляд і узгодження">
            <QueryState
              query={{ data: review.data, isLoading: review.isLoading, isError: review.isError }}
              loading="Готуємо перегляд…"
              failed="Не вдалося підготувати перегляд імпорту"
            >
              {(preview) => <ImportReview review={preview} />}
            </QueryState>
          </Card>
        </Flex>
      ) : null}

      {flow.state.step === 'DONE' ? (
        <Result
          status="success"
          title="Імпорт завершено"
          subTitle={`Нових карток: ${flow.state.result.newCards}; надходжень: ${flow.state.result.receipts}; технічних списань: ${flow.state.result.writeOffs}; пропущено рядків: ${flow.state.result.rowsSkipped}`}
          extra={
            <Button type="primary" onClick={() => void navigate({ to: '/inventory' })}>
              До списку майна
            </Button>
          }
        />
      ) : null}
    </Page>
  );
}
```
Якщо `useWatch<ImportFormValues>({ control })` повертає в цій версії React Hook Form глибоко необов'язковий тип, зібрати повні значення з окремих `useWatch` по полях (`mapping`, `parameters`, `decisions`, `overrides`, `filePath`, `sheet`, `headerRow`) і передати їх у `importRequestOf`/`reconcileRequestOf`; тип функцій не послаблювати. Помилку `review.isError` показати через `useQueryFailureNotice` так само, як у `ReconcilePage`.

- [ ] **Step 8: Write the routes and the feature `index.ts`**

`src/features/excel-import/routes.tsx`:

```tsx
import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { ImportPage } from './pages/ImportPage';
import { ReconcilePage } from './pages/ReconcilePage';

export function createExcelImportRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  return [
    createRoute({
      getParentRoute: () => parentRoute,
      path: '/tools/excel-reconcile',
      staticData: { sectionKey: 'tools', screenLabel: 'Звірка з відомістю' },
      component: ReconcilePage,
    }),
    createRoute({
      getParentRoute: () => parentRoute,
      path: '/tools/excel-import',
      staticData: { sectionKey: 'tools', screenLabel: 'Імпорт з Excel' },
      component: ImportPage,
    }),
  ] as const;
}
```
`src/features/excel-import/index.ts`: `export { createExcelImportRoutes } from './routes';`
`pages/*/index.ts`: `export { ReconcilePage } from './ReconcilePage';` та `export { ImportPage } from './ImportPage';`.

У `src/renderer/app/router.tsx` додати `import { createExcelImportRoutes } from '../../features/excel-import';` і `...createExcelImportRoutes(rootRoute),` після `...createLabelsRoutes(rootRoute),`.

- [ ] **Step 9: Add the two cards to the tools catalog**

У `src/features/tools/pages/ToolsPage/ToolsPage.tsx`: імпортувати `DiffOutlined, ImportOutlined` з `@ant-design/icons` і додати після запису «Етикетки»:

```ts
  {
    title: 'Звірка з відомістю',
    description:
      'Порівняйте зовнішню відомість Excel з обліком: що збігається, де різниця, які номери лише у файлі',
    to: '/tools/excel-reconcile',
    icon: DiffOutlined,
  },
  {
    title: 'Імпорт з Excel',
    description:
      'Створіть картки й надходження з таблиці довільної форми: співставлення колонок, звірка й узгодження проблем перед записом',
    to: '/tools/excel-import',
    icon: ImportOutlined,
  },
```

- [ ] **Step 10: Typecheck, lint, test**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS. `eslint-plugin-react-hooks` v7 може вимагати переписати місця з `useMemo` і `getValues()` у рендері: розв'язувати переходом на `useWatch` по окремих полях, не вимикаючи правил.

- [ ] **Step 11: Commit**

```bash
git add src/features/excel-import src/features/tools src/renderer/app/router.tsx
git commit -m "feat(excel-import): add the reconciliation and import screens

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 14: Статус, ручний прохід і завершення

**Files:**
- Modify: `docs/status.md`
- Delete: `docs/superpowers/plans/2026-10-15-excel-import.md` (виконаний план видаляється: `CLAUDE.md`)

- [ ] **Step 1: Run the manual review from `CLAUDE.md`**

Пройти перелік «Before marking a step complete» (16 пунктів) і виправити порушення в зоні змін. Окремо перевірити:
- `domain/excel-import` не імпортує React, Electron, Node, SQLite чи `shared`;
- жодного `Number.parseFloat`, `parseFloat`, ділення чи множення на дроби в `domain`, `application`, `infrastructure/excel-import`;
- `balances` пишеться лише через `OperationCommands.postWithin`;
- транзакцію відкриває `ExcelImportCommands.commit` рівно один раз; жоден репозиторій чи адаптер її не відкриває;
- `ImportRollback` кидається лише всередині `work` і ловиться лише в `commit`;
- renderer не імпортує `domain`, `infrastructure`, Electron чи Node; `window.accountingApi` торкається лише `api/excel-import-api.ts`;
- кожен новий експортований модуль має англомовний interface comment, а коментарі з кирилицею лише всередині лапок.

- [ ] **Step 2: Run the whole gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS без пропущених тестів. Записати в `status.md` фактичні числа файлів і тестів із виводу.

- [ ] **Step 3: Manual walkthrough in Electron**

Run: `pnpm start` (на окремій базі: `pnpm seed`, відкрити `.pabak` через «Дані й резервні копії»). Перевірити й записати результат кожного пункту:
1. Каталог `/tools` показує «Звірка з відомістю» й «Імпорт з Excel».
2. Порожня база: звірка показує порожній стан з посиланням на імпорт; імпорт після колонок одразу відкриває налаштування (без кроку звірки й без політики).
3. На seed-базі звірка файла (зробити `.xlsx` з номерами «Бронежилет», «Шолом», «Аптечка»): збіг, «У файлі більше», «В обліку більше», номер лише у файлі, рядок без номера за назвою, повтор номера.
4. Файл із заголовком-назвою над таблицею: рядок заголовків вгадано правильно; зміна аркуша й рядка заголовків перераховує колонки.
5. Імпорт у порожню базу: нові місця й особа створені, картки й надходження в списку майна, залишки збігаються зі списком.
6. Повторний імпорт того самого файла: нічого не створюється, кнопка «Імпортувати» недоступна.
7. «Привести до файла» на наявних картках: різниця оприбутковується, меншу кількість списано технічною операцією; картка з частками в експлуатації лишилась без змін із поясненням.
8. «Перечитати файл» після правки в Excel зберігає рішення; зміна кількості рядків показує попередження.
9. Невідомий запис довідника: «Це те саме, що …», «Пропустити рядки» і «Створити» дають очікуваний підсумок.
10. Скасований діалог вибору файла нічого не змінює й не показує помилки.

- [ ] **Step 4: Update `docs/status.md`**

Додати абзац поруч з іншими інструментами (формат як у «Етикетки»): «Інструменти «Звірка з відомістю» (`/tools/excel-reconcile`) і «Імпорт з Excel» (`/tools/excel-import`) реалізовано: …» — стисло перелічити: читання `.xlsx` довільної форми зі співставленням колонок і підказкою за заголовками; одна функція збігу рядка з карткою (за номером, без номера — за найменуванням, одиницею й ціною); звірку по картці й по тримачу з підсумками по одиницях; імпорт зі звіркою кроком, політику «Залишити як в обліку» / «Привести до файла» (кількості не додаються, різниця надходить або технічно списується зі зберігання, частки в експлуатації не чіпаються); узгодження проблем із діями з однієї таблиці; один запис у одній транзакції з відкатом; чотири канали IPC (`inspect`, `reconcile`, `preview`, `commit`); залежність `read-excel-file` (MIT). Додати рядок про перевірку: числа гейта з кроку 2 і результат ручного проходу з кроку 3 (або чесне «ручного проходу не виконано: його потребує користувач»).

- [ ] **Step 5: Delete the executed plan and commit**

```bash
git rm docs/superpowers/plans/2026-10-15-excel-import.md
git add docs/status.md
git commit -m "docs(excel-import): record the import tools in the status and drop the executed plan

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 6: Hand the branch back**

Повідомити користувачеві: гілка `feat/excel-import` готова; що перевірено автоматично (числа гейта), що — вручну (пункти кроку 3), що лишилось без ручного проходу. Не зливати гілку без прямого прохання.
