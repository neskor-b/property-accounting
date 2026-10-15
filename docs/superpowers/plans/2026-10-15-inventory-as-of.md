# Залишки на дату — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Додати в «Інструменти» екран «Залишки на дату»: ті самі фільтри, що в списку майна, плюс дата; таблиця на екрані й експорт у XLSX наявним механізмом.

**Architecture:** Залишки на дату — чиста сума рухів проведених операцій з `operation_date ≤ X`, обчислена доменною функцією з наявних `historicalOperationDeltas`. Адаптер матеріалізує додатні частки в тимчасову таблицю `balances_as_of`, а наявний `SqliteInventoryReader`, якому передано назву таблиці залишків, виконує ті самі запити фільтрів. Від'ємні частки (наслідок внесення заднім числом) не входять до вибірки, а виносяться окремим переліком попереджень. Екран живе у фічі `inventory` за адресою `/tools/inventory-as-of` (прецедент: `document-templates` теж володіє маршрутами `/tools/...`).

**Tech Stack:** TypeScript, better-sqlite3 (сирий SQL), Zod 4, Vitest (тільки бекенд), React 19, Ant Design 6, TanStack Router/Query, `write-excel-file` (уже підключений).

**Spec:** `docs/superpowers/specs/2026-10-15-inventory-as-of-design.md` (Task 1 уточнює три місця: від'ємні частки, місце екрана, спосіб підстановки джерела залишків).

## Global Constraints

- Цілі числа: кількість × 1000, гроші в копійках. Ніякої арифметики з плаваючою крапкою в `domain`, `application`, `infrastructure`.
- Журнал — істина; `balances` не змінюється й не читається для запиту на дату. Тимчасова таблиця `balances_as_of` — не проєкція, а знімок читання; її створює лише адаптер читання й скидає до виходу з методу.
- Транзакцію відкриває use case; читачі транзакцій не відкривають. Запит на дату — читання без транзакції.
- Кожен IPC-канал: власний контракт, `z.strictObject`, перевірка відправника (дає `createHandle`). Нові коди збоїв: `AS_OF_DATE_INVALID`, `AS_OF_DATE_IN_FUTURE` (додати в `PublicErrorCode`). Збій журналу — наявні `INCONSISTENT_JOURNAL`, `BALANCE_QUANTITY_OUT_OF_RANGE`.
- Весь користувацький текст українською, коментарі в коді англійською (цитати користувацького тексту в «…»; тест `tests/unit/comment-language.test.ts` це перевіряє).
- Ліцензії: нових залежностей немає.
- Renderer без автотестів: перевірка TypeScript, ESLint і ручний прохід. Бекенд — Vitest, тести поруч із модулем або в `tests/integration`.
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test`.
- Коміти завершуються рядком `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Перед кодом у зоні прочитати `docs/rules/backend.md` (бекенд) або `docs/rules/renderer.md` (renderer).

## Review Focus

- Операція з датою рівно X входить до залишку на X; з датою X+1 — ні (межа включно).
- Видачу внесено заднім числом раніше за надходження: частка на дату від'ємна, і вона не губиться мовчки, а потрапляє в перелік попереджень на екрані та у файл.
- Картка, що на дату не мала жодної ненульової частки (створена пізніше або повністю списана), не потрапляє до вибірки, а повністю списана раніше за X картка не дає порожнього рядка.
- Дата в майбутньому, не календарна («2026-02-30») або порожня: типізована відмова без читання бази й без діалогу вибору файла.
- Повторні виклики на різні дати поспіль не залишають тимчасову таблицю: друге читання не бачить даних першого (і після помилки в середині читання таблиця теж скидається).

---

### Task 1: Специфікація й уточнення дизайну

**Files:**
- Modify: `docs/spec.md` (§4.6, рядок 6 таблиці рішень, нова частина в §8.8)
- Modify: `docs/superpowers/specs/2026-10-15-inventory-as-of-design.md`

**Interfaces:** Consumes: нічого. Produces: узгоджені тексти, на які посилаються коментарі й довідка.

- [ ] **Step 1: Переписати §4.6.** У `docs/spec.md` знайти речення «Система не обчислює залишок «станом на дату» і не забороняє внесення заднім числом.» і замінити на:

```markdown
Під час внесення система не обчислює залишок «станом на дату» і не забороняє внесення заднім числом. Інструмент «Залишки на дату» (§8.8) обчислює такий залишок на вимогу з проведеного журналу: береться чиста сума рухів з `operation_date` не пізнішою за обрану дату, без послідовного програвання й без перевірки достатності. Тому внесення заднім числом може дати від'ємну частку на дату; такі частки не входять до вибірки й показуються окремим попередженням.
```

- [ ] **Step 2: Переписати рядок 6 таблиці рішень** (стовпці «Рішення» і «Обґрунтування»; решту рядка зберегти з тим самим числом `|`):

Рішення: `Поточний залишок перевіряється під час проведення; залишок на дату обчислюється на вимогу інструментом «Залишки на дату»`.
Обґрунтування: `Записи вносяться із затримкою; хронологічна перевірка заважала б процесу. Звіт на дату читає журнал і нічого не блокує`.

- [ ] **Step 3: Додати в кінець §8.8 підрозділ «Залишки на дату»** (після «Шаблони…» і «Розмітка у Word» абзаців — перед наступним заголовком `###`, якщо він є):

```markdown
**Залишки на дату.** Адреса `/tools/inventory-as-of`; кнопка «Назад» веде до каталогу. Екран має поле дати (за замовчуванням сьогодні; не пізніша за сьогодні), ті самі фільтри й перемикач «Тримача / Усього», що список майна (§8.2), таблицю й кнопку «Експортувати». Дата й фільтри зберігаються в параметрах адреси.

Залишок частки на дату — сума рухів проведених операцій з `operation_date` не пізнішою за дату (§4.6). Кількість береться на дату, вартість — кількість × поточна ціна картки (історії цін немає; файл це зазначає). Стан експлуатації частки визначає її дата введення: на дату X частка в експлуатації, якщо дата введення не пізніша за X; строк рахується до X. Категорія, архівність і ціна картки — поточні. До вибірки входять картки, що мали на дату хоч одну додатну частку; фільтри місця й особи відбирають за залишком на дату.

Частки з від'ємним залишком на дату не входять до таблиці, а показуються попередженням «суперечливі дати операцій»: інвентарний номер, назва, місце, особа, дата введення й кількість. Перелік охоплює всі такі частки, звужені лише фільтрами місця й особи, і так само потрапляє в шапку файла.

Експорт використовує ту саму таблицю, що експорт списку (§8.2), з шапкою «Залишки на дату», рядком «Станом на ДД.ММ.РРРР», приміткою про поточну ціну картки й попередженнями. Ім'я файла починається словами «Залишки на ДД.ММ.РРРР». Порожня вибірка не експортується.
```

- [ ] **Step 4: Уточнити дизайн-спеку.** У `docs/superpowers/specs/2026-10-15-inventory-as-of-design.md`:
  - у таблиці рішень рядок 3 замінити на: `Від'ємна частка | Не входить до вибірки; виноситься переліком попереджень «суперечливі дати операцій» (екран і файл) | Збережена семантика читача (лише додатні частки); дані не ховаються, бо перелік називає кожну частку`;
  - у рядку 7 замінити «додатної частки» на «додатної частки на дату»;
  - у розділі «Backend» → «Читач» замінити опис на: читач `SqliteInventoryReader` отримує назву таблиці залишків (`balances` або `balances_as_of`) і використовує її у всіх запитах відбору, підсумків і розподілу; тимчасова таблиця містить лише додатні частки;
  - у розділі «Renderer» замінити «Нова фіча `src/features/inventory-as-of`» на «Сторінка `InventoryAsOfPage` у фічі `inventory`, маршрут `/tools/inventory-as-of`»; повторно використовуються `InventoryFilterDrawer`, `InventoryFilterChips`, `InventoryTable` без розширення публічного API.

- [ ] **Step 5: Commit**

```bash
git add docs/spec.md docs/superpowers/specs/2026-10-15-inventory-as-of-design.md
git commit -m "docs(spec): inventory balance as of a date

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Домен — чиста сума рухів

**Files:**
- Modify: `src/domain/operations/balance-stages.ts` (додати експорт після `replayPostedOperations`)
- Test: `tests/unit/balance-stages.test.ts` (додати `describe` в кінець файла)

**Interfaces:**
- Consumes: `historicalOperationDeltas`, `groupDeltas`, `keyOf`, `RecordedMovement`, `BalanceSnapshot` (усі в цьому ж файлі).
- Produces: `netBalancesOf(operations: readonly RecordedMovement[]): Result<BalanceSnapshot[], InconsistentJournalError | BalanceQuantityRangeError>`. Нульові частки відкинуто; від'ємні лишаються; порядок результату — за `compareBalanceKeys` (частка зберігання перша).

- [ ] **Step 1: Write the failing tests.** Додати в кінець `tests/unit/balance-stages.test.ts` (імпорт `netBalancesOf` додати до наявного імпорту з `balance-stages`; тип `RecordedMovement` імпортувати як `import type { RecordedMovement } from '../../src/domain/operations/balance-stages';`):

```ts
describe('net balances of posted operations', () => {
  const holderA = { locationId: 'warehouse', personId: null };

  function movement(
    id: string,
    primitive: RecordedMovement['primitive'],
    operationDate: string,
    quantityMilli: number,
  ): RecordedMovement {
    return {
      id,
      primitive,
      operationDate,
      source: primitive === 'INCOMING' ? null : holderA,
      destination: primitive === 'OUTGOING' ? null : holderA,
      lines: [{ inventoryItemId: 'inventory-a', quantityMilli, servedSince: null }],
    };
  }

  const share = (servedSince: string | null, quantityMilli: number) => ({
    inventoryItemId: 'inventory-a',
    holder: holderA,
    servedSince,
    quantityMilli,
  });

  it('sums receipts and write-offs without regard to their order', () => {
    const receipt = movement('receipt', 'INCOMING', '2026-01-01', 5000);
    const writeOff = movement('write-off', 'OUTGOING', '2026-02-01', 2000);

    expect(netBalancesOf([receipt, writeOff])).toEqual({ ok: true, value: [share(null, 3000)] });
    expect(netBalancesOf([writeOff, receipt])).toEqual({ ok: true, value: [share(null, 3000)] });
  });

  it('keeps a negative share when a write-off is dated before any receipt', () => {
    const writeOff = movement('write-off', 'OUTGOING', '2026-02-01', 2000);

    expect(netBalancesOf([writeOff])).toEqual({ ok: true, value: [share(null, -2000)] });
  });

  it('drops a share that nets to zero', () => {
    const receipt = movement('receipt', 'INCOMING', '2026-01-01', 1000);
    const writeOff = movement('write-off', 'OUTGOING', '2026-01-02', 1000);

    expect(netBalancesOf([receipt, writeOff])).toEqual({ ok: true, value: [] });
  });

  it('splits a share into storage and a dated service share on commissioning', () => {
    const receipt = movement('receipt', 'INCOMING', '2026-01-01', 3000);
    const commissioning = movement('commission', 'COMMISSION', '2026-03-01', 1000);

    expect(netBalancesOf([receipt, commissioning])).toEqual({
      ok: true,
      value: [share(null, 2000), share('2026-03-01', 1000)],
    });
  });

  it('refuses a movement without lines as an inconsistent journal', () => {
    const empty = { ...movement('empty', 'INCOMING', '2026-01-01', 1000), lines: [] };

    expect(netBalancesOf([empty])).toMatchObject({
      ok: false,
      error: { code: 'INCONSISTENT_JOURNAL', operationId: 'empty' },
    });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm vitest run tests/unit/balance-stages.test.ts`
Expected: FAIL — `netBalancesOf` is not exported.

- [ ] **Step 3: Implement.** У `src/domain/operations/balance-stages.ts` після `replayPostedOperations` додати:

```ts
/**
 * The net balance every share holds after the given posted operations: each operation's
 * historical deltas summed per share, with no ordering and no sufficiency check. Operations
 * entered with back dates can leave a share negative; this returns it as is and the caller
 * decides how to show it. Shares that net to zero are dropped.
 */
export function netBalancesOf(
  operations: readonly RecordedMovement[],
): Result<BalanceSnapshot[], InconsistentJournalError | BalanceQuantityRangeError> {
  const deltas: BalanceDelta[] = [];
  for (const operation of operations) {
    const operationDeltas = historicalOperationDeltas(operation);
    if (!operationDeltas.ok) return operationDeltas;
    for (const delta of operationDeltas.value) {
      deltas.push(delta);
    }
  }
  const grouped = groupDeltas(deltas);
  if (!grouped.ok) return grouped;
  return ok(
    grouped.value
      .filter((delta) => delta.quantityDeltaMilli !== 0)
      .map((delta) => ({ ...keyOf(delta), quantityMilli: delta.quantityDeltaMilli })),
  );
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm vitest run tests/unit/balance-stages.test.ts`
Expected: PASS (усі, включно з наявними).

- [ ] **Step 5: Commit**

```bash
git add src/domain/operations/balance-stages.ts tests/unit/balance-stages.test.ts
git commit -m "feat(domain): net balances of posted operations

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Читач майна приймає таблицю залишків

**Files:**
- Modify: `src/infrastructure/database/inventory/sqlite-inventory-reader.ts`

**Interfaces:**
- Consumes: нічого нового.
- Produces: `export type BalancesTable = 'balances' | 'balances_as_of'`; `export type CatalogSystem`; `export const defaultSystem`; конструктор `new SqliteInventoryReader(sqlite, system = defaultSystem, balances: BalancesTable = 'balances')`. Поведінка за замовчуванням не змінюється. Для `'balances_as_of'` вибірка містить лише картки, що мають рядок у цій таблиці. `getCard` завжди читає `balances`.

Це рефакторинг: наявні тести (`tests/integration/*inventory*`, `catalog-services`) є страховкою, нових не потрібно, поведінку за таблицею `balances_as_of` перевіряє Task 4.

- [ ] **Step 1: Підготувати експорти.** У файлі додати `export` перед `type CatalogSystem` і перед `const defaultSystem`, а після `type CatalogSystem` додати:

```ts
/** The table the reader's selection, totals and holder rows read: the live projection, or the
 * connection-scoped snapshot `SqliteInventoryAsOfReader` fills for one date. */
export type BalancesTable = 'balances' | 'balances_as_of';
```

- [ ] **Step 2: Конструктор і прапорець історичного читання.** Замінити конструктор на:

```ts
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly system: CatalogSystem = defaultSystem,
    private readonly balances: BalancesTable = 'balances',
  ) {
```

(тіло конструктора без змін).

- [ ] **Step 3: `inventoryRowSelect` стає геттером** (поле-ініціалізатор виконується раніше за присвоєння параметр-властивостей, тож таблиці ще не знає). Замінити `private readonly inventoryRowSelect = \`...\`;` на:

```ts
  private get inventoryRowSelect(): string {
    return `
    SELECT
      inventory_items.id,
      ...
    FROM inventory_items
    LEFT JOIN ${this.balances} AS balances
      ON balances.inventory_item_id = inventory_items.id
    LEFT JOIN accounting_books
    ...
  `;
  }
```

Тіло SQL лишити таким самим; змінити лише `LEFT JOIN balances` на `LEFT JOIN ${this.balances} AS balances`. Коментар над полем залишити над геттером.

- [ ] **Step 4: Підставити таблицю в решту запитів, не чіпаючи `readInventoryRow`.**
  - `serviceStates`: `FROM balances` → `FROM ${this.balances} AS balances` (рядок у шаблонному літералі вже в backticks).
  - `buildInventoryFilter`: у `EXISTS (SELECT 1 FROM balances WHERE …)` замінити на `EXISTS (SELECT 1 FROM ${this.balances} AS balances WHERE ${holderConditions.join(' AND ')})`.
  - `readBalanceRowsByItem`: `FROM balances` → `FROM ${this.balances} AS balances`.

- [ ] **Step 5: Обмеження вибірки на дату.** У `buildInventoryFilter` одразу після `const state = …` та блоку `if (state === …)` додати:

```ts
    if (this.balances !== 'balances') {
      // A card with no share on the date is not part of that date's selection.
      clauses.push(`inventory_items.id IN (SELECT inventory_item_id FROM ${this.balances})`);
    }
```

- [ ] **Step 6: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm vitest run tests/integration tests/unit`
Expected: PASS без змін у результатах.

- [ ] **Step 7: Commit**

```bash
git add src/infrastructure/database/inventory/sqlite-inventory-reader.ts
git commit -m "refactor(inventory): reader takes the balances table it reads

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Читання на дату — контракт, порт, адаптер

**Files:**
- Modify: `src/shared/inventory/contract.ts` (типи й схеми; канали додає Task 7)
- Modify: `src/application/inventory/ports.ts` (порт `InventoryAsOfReader`)
- Modify: `src/infrastructure/database/operations/sqlite-operation-journal.ts` (`readPostedUpTo`)
- Create: `src/infrastructure/database/inventory/sqlite-inventory-as-of-reader.ts`
- Test: `tests/integration/inventory-as-of.test.ts`

**Interfaces:**
- Consumes: `netBalancesOf` (Task 2); `SqliteInventoryReader(sqlite, system, 'balances_as_of')` (Task 3); `InventoryListQuery`, `InventoryFilters`, `InventoryExportRow` (ports.ts).
- Produces (shared): `InventoryAsOfContradictionDto`, `InventoryAsOfPageDto`.
- Produces (application port):

```ts
export interface InventoryAsOfReader {
  search(query: InventoryListQuery, asOf: string): Result<InventoryAsOfPageDto, InventoryAsOfReadFailure>;
  listForExport(filters: InventoryFilters, asOf: string): Result<readonly InventoryExportRow[], InventoryAsOfReadFailure>;
  contradictions(filters: Pick<InventoryFilters, 'locationId' | 'personId'>, asOf: string): Result<readonly InventoryAsOfContradictionDto[], InventoryAsOfReadFailure>;
}
export type InventoryAsOfReadFailure = InventoryReadFailure | InconsistentJournalError | BalanceQuantityRangeError;
```

- [ ] **Step 1: Типи контракту.** У `src/shared/inventory/contract.ts` після `InventoryExportOpenOutcomeDto` додати:

```ts
/** A share whose balance on the date came out negative, because an operation was entered with a
 * date earlier than the receipt it depends on. `quantityMilli` is negative. */
export type InventoryAsOfContradictionDto = {
  readonly inventoryItemId: string;
  readonly inventoryNumber: string;
  readonly name: string;
  readonly locationName: string;
  readonly personName: string | null;
  readonly servedSince: string | null;
  readonly quantityMilli: number;
};

/** A page of the catalog as of a date, plus the shares the date's journal left negative. */
export type InventoryAsOfPageDto = PageDto<InventorySummaryDto> & {
  readonly contradictions: readonly InventoryAsOfContradictionDto[];
};
```

(Схеми й канали — Task 7.)

- [ ] **Step 2: Порт і тип збою.** У `src/application/inventory/ports.ts` додати імпорти `BalanceQuantityRangeError`, `InconsistentJournalError` з `'../../domain/operations/balance-stages'` і `InventoryAsOfContradictionDto`, `InventoryAsOfPageDto` з shared-контракту, а в кінець секції читача додати:

```ts
/** What a read as of a date can fail with: storage, an overflowing total, or a journal that
 * cannot be turned into balances. */
export type InventoryAsOfReadFailure =
  | InventoryReadFailure
  | InconsistentJournalError
  | BalanceQuantityRangeError;

/**
 * The catalog as of a date: the same selection, filters and holder totals as `InventoryReader`,
 * over the balances the journal's posted operations dated up to `asOf` (inclusive) net to. Shares
 * that net to a negative quantity are not part of the selection; `contradictions` names them.
 */
export interface InventoryAsOfReader {
  search(
    query: InventoryListQuery,
    asOf: string,
  ): Result<InventoryAsOfPageDto, InventoryAsOfReadFailure>;
  listForExport(
    filters: InventoryFilters,
    asOf: string,
  ): Result<readonly InventoryExportRow[], InventoryAsOfReadFailure>;
  /** Narrowed only by the holder filters, never by the card filters. */
  contradictions(
    filters: Pick<InventoryFilters, 'locationId' | 'personId'>,
    asOf: string,
  ): Result<readonly InventoryAsOfContradictionDto[], InventoryAsOfReadFailure>;
}
```

- [ ] **Step 3: Journal read.** У `sqlite-operation-journal.ts` замінити тіло `readPostedChronologically` так, щоб обидва читання ділили відображення id → запис:

```ts
  public readPostedChronologically(transaction: Database): OperationRecord[] {
    const operationIds = transaction
      .prepare(`SELECT id FROM operations WHERE state = 'POSTED' ORDER BY posted_at, id`)
      .all() as { id: string }[];
    return this.findAll(transaction, operationIds);
  }

  /** Posted operations dated on or before `operationDate` (`YYYY-MM-DD`), in posting order. */
  public readPostedUpTo(transaction: Database, operationDate: string): OperationRecord[] {
    const operationIds = transaction
      .prepare(
        `SELECT id FROM operations
         WHERE state = 'POSTED' AND operation_date <= ?
         ORDER BY posted_at, id`,
      )
      .all(operationDate) as { id: string }[];
    return this.findAll(transaction, operationIds);
  }

  private findAll(transaction: Database, operationIds: readonly { id: string }[]): OperationRecord[] {
    return operationIds.map(({ id }) => {
      const operation = this.find(transaction, id);
      if (!operation) {
        throw new Error('Posted operation disappeared during transaction');
      }
      return operation;
    });
  }
```

- [ ] **Step 4: Write the failing integration tests.** Створити `tests/integration/inventory-as-of.test.ts`:

```ts
import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { normalizeInventorySearch } from '../../src/application/inventory/inventory-filters';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteInventoryAsOfReader } from '../../src/infrastructure/database/inventory/sqlite-inventory-as-of-reader';
import { createInventory } from '../support/create-inventory';
import { operationClock } from '../support/operation-clock';
import { createOperationCommands, createOperationFixture } from '../support/operation-fixture';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

type Side = { locationId: string; personId: string | null } | null;

function fixture() {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  seedConfiguration(sqlite);
  sqlite.exec(`
    INSERT INTO operation_types (id, name, primitive, basis_document_required)
    VALUES ('commissioning', 'Введення в експлуатацію', 'COMMISSION', 0);
    INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад'), ('loc-2', 'Підрозділ');
    INSERT INTO responsible_people (id, name) VALUES ('p-1', 'Бачурний');
    INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor)
    VALUES ('A', 'N-A', 'Майно А', 'шт.', 100), ('B', 'N-B', 'Майно Б', 'шт.', 250);
  `);
  const clock = { createId: randomUUID, now: () => new Date().toISOString(), today: () => '2026-10-05' };
  const reader = new SqliteInventoryAsOfReader(sqlite, clock);
  let sequence = 0;

  /** Writes a posted journal row directly: this reader never looks at `balances`. */
  function post(input: {
    type: string;
    date: string;
    source: Side;
    destination: Side;
    lines: { item: string; quantityMilli: number; servedSince?: string | null }[];
  }): void {
    const id = randomUUID();
    sequence += 1;
    sqlite
      .prepare(
        `INSERT INTO operations (id, operation_type_id, state, operation_date,
           source_location_id, source_person_id, destination_location_id, destination_person_id, posted_at)
         VALUES (?, ?, 'POSTED', ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.type,
        input.date,
        input.source?.locationId ?? null,
        input.source?.personId ?? null,
        input.destination?.locationId ?? null,
        input.destination?.personId ?? null,
        `2026-10-01T10:00:${String(sequence).padStart(2, '0')}.000Z`,
      );
    for (const line of input.lines) {
      sqlite
        .prepare(
          `INSERT INTO operation_lines (id, operation_id, inventory_item_id, served_since, quantity_milli)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(randomUUID(), id, line.item, line.servedSince ?? null, line.quantityMilli);
    }
  }

  const warehouse = { locationId: 'loc-1', personId: null };
  const unit = { locationId: 'loc-2', personId: 'p-1' };
  return { sqlite, clock, reader, post, warehouse, unit };
}

function query(overrides: Partial<Parameters<typeof normalizeInventorySearch>[0]> = {}) {
  return normalizeInventorySearch({ query: '', state: 'ALL', limit: 200, offset: 0, ...overrides });
}

function search(
  reader: SqliteInventoryAsOfReader,
  asOf: string,
  overrides: Partial<Parameters<typeof normalizeInventorySearch>[0]> = {},
) {
  const result = reader.search(query(overrides), asOf);
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

const temporaryTables = (sqlite: BetterSqlite3.Database) =>
  sqlite.prepare(`SELECT name FROM sqlite_temp_master WHERE name = 'balances_as_of'`).all();

describe('inventory as of a date', () => {
  it('includes an operation dated exactly on the date and excludes the next day', () => {
    const { reader, post, warehouse } = fixture();
    post({ type: 'opening', date: '2026-03-10', source: null, destination: warehouse, lines: [{ item: 'A', quantityMilli: 5000 }] });

    expect(search(reader, '2026-03-09').items).toEqual([]);
    expect(search(reader, '2026-03-10').items.map((item) => [item.id, item.totalQuantityMilli])).toEqual([['A', 5000]]);
  });

  it('shows the quantity a card had on the date, not today', () => {
    const { reader, post, warehouse } = fixture();
    post({ type: 'opening', date: '2026-01-01', source: null, destination: warehouse, lines: [{ item: 'A', quantityMilli: 5000 }] });
    post({ type: 'write-off', date: '2026-04-01', source: warehouse, destination: null, lines: [{ item: 'A', quantityMilli: 2000 }] });

    expect(search(reader, '2026-03-31').items[0]).toMatchObject({ totalQuantityMilli: 5000, totalValueMinor: 500 });
    expect(search(reader, '2026-04-01').items[0]).toMatchObject({ totalQuantityMilli: 3000, totalValueMinor: 300 });
  });

  it('leaves out a card that was written off entirely before the date', () => {
    const { reader, post, warehouse } = fixture();
    post({ type: 'opening', date: '2026-01-01', source: null, destination: warehouse, lines: [{ item: 'A', quantityMilli: 1000 }] });
    post({ type: 'write-off', date: '2026-02-01', source: warehouse, destination: null, lines: [{ item: 'A', quantityMilli: 1000 }] });

    expect(search(reader, '2026-03-01').items).toEqual([]);
  });

  it('filters by holder on the balance the date left there', () => {
    const { reader, post, warehouse, unit } = fixture();
    post({ type: 'opening', date: '2026-01-01', source: null, destination: warehouse, lines: [{ item: 'A', quantityMilli: 5000 }] });
    post({ type: 'issue-to-unit', date: '2026-06-01', source: warehouse, destination: unit, lines: [{ item: 'A', quantityMilli: 2000 }] });

    const before = search(reader, '2026-05-31', { personId: 'p-1' });
    const after = search(reader, '2026-06-01', { personId: 'p-1' });

    expect(before.items).toEqual([]);
    expect(after.items[0]).toMatchObject({ id: 'A', holderQuantityMilli: 2000, holderValueMinor: 200 });
  });

  it('dates the service state by the share launch date and counts the term to the date', () => {
    const { reader, post, warehouse } = fixture();
    post({ type: 'opening', date: '2026-01-01', source: null, destination: warehouse, lines: [{ item: 'A', quantityMilli: 3000 }] });
    post({ type: 'commissioning', date: '2026-03-01', source: warehouse, destination: warehouse, lines: [{ item: 'A', quantityMilli: 1000 }] });

    expect(search(reader, '2026-02-28').items[0]?.serviceState).toEqual({ kind: 'STORED' });
    expect(search(reader, '2026-05-01').items[0]?.serviceState).toMatchObject({
      kind: 'PARTIAL',
      since: '2026-03-01',
      term: { years: 0, months: 2, days: 0 },
    });
  });

  it('reports a share the journal leaves negative instead of listing it', () => {
    const { reader, post, warehouse } = fixture();
    post({ type: 'write-off', date: '2026-02-01', source: warehouse, destination: null, lines: [{ item: 'A', quantityMilli: 2000 }] });
    post({ type: 'opening', date: '2026-03-01', source: null, destination: warehouse, lines: [{ item: 'A', quantityMilli: 5000 }] });

    const early = search(reader, '2026-02-15');
    const late = search(reader, '2026-03-01');

    expect(early.items).toEqual([]);
    expect(early.contradictions).toEqual([
      {
        inventoryItemId: 'A',
        inventoryNumber: 'N-A',
        name: 'Майно А',
        locationName: 'Склад',
        personName: null,
        servedSince: null,
        quantityMilli: -2000,
      },
    ]);
    expect(late.contradictions).toEqual([]);
    expect(late.items[0]).toMatchObject({ totalQuantityMilli: 3000 });
  });

  it('narrows contradictions by holder filters only', () => {
    const { reader, post, warehouse, unit } = fixture();
    post({ type: 'write-off', date: '2026-02-01', source: warehouse, destination: null, lines: [{ item: 'A', quantityMilli: 1000 }] });
    post({ type: 'write-off', date: '2026-02-01', source: unit, destination: null, lines: [{ item: 'B', quantityMilli: 1000 }] });

    const result = reader.contradictions({ personId: 'p-1' }, '2026-03-01');

    expect(result.ok && result.value.map((row) => row.inventoryItemId)).toEqual(['B']);
  });

  it('leaves no temporary table behind and does not carry one date into the next', () => {
    const { sqlite, reader, post, warehouse } = fixture();
    post({ type: 'opening', date: '2026-01-01', source: null, destination: warehouse, lines: [{ item: 'A', quantityMilli: 1000 }] });

    expect(search(reader, '2026-01-01').items).toHaveLength(1);
    expect(temporaryTables(sqlite)).toEqual([]);
    expect(search(reader, '2025-12-31').items).toEqual([]);
    expect(temporaryTables(sqlite)).toEqual([]);
  });

  it('returns a typed failure for a journal row without lines and still drops the table', () => {
    const { sqlite, reader } = fixture();
    sqlite
      .prepare(
        `INSERT INTO operations (id, operation_type_id, state, operation_date, destination_location_id, posted_at)
         VALUES ('empty', 'opening', 'POSTED', '2026-01-01', 'loc-1', '2026-01-01T00:00:00.000Z')`,
      )
      .run();

    const result = reader.search(query(), '2026-02-01');

    expect(result).toMatchObject({ ok: false, error: { code: 'INCONSISTENT_JOURNAL' } });
    expect(temporaryTables(sqlite)).toEqual([]);
  });

  it('gives today the same selection as the live list for a consistent journal', async () => {
    const { sqlite, clock, reader } = fixture();
    const inventory = createInventory(sqlite, clock);
    const operations = createOperationCommands(createOperationFixture(sqlite), operationClock);
    for (const item of ['A', 'B']) {
      const posted = await operations.post({
        operationTypeId: 'opening',
        state: 'POSTED',
        operationDate: '2026-01-01',
        note: null,
        documentId: null,
        source: null,
        destination: { locationId: 'loc-1', personId: null },
        lines: [{ inventoryItemId: item, quantityMilli: 2500, servedSince: null }],
      });
      if (!posted.ok) throw new Error(posted.error.code);
    }

    const live = await inventory.queries.search(query());
    const asOfToday = reader.search(query(), '2026-10-05');

    if (!live.ok || !asOfToday.ok) throw new Error('read failed');
    expect(asOfToday.value.items).toEqual(live.value.items);
    expect(asOfToday.value.total).toBe(live.value.total);
  });
});
```

- [ ] **Step 5: Run to verify it fails**

Run: `pnpm vitest run tests/integration/inventory-as-of.test.ts`
Expected: FAIL — модуль `sqlite-inventory-as-of-reader` не існує.

- [ ] **Step 6: Implement the adapter.** Створити `src/infrastructure/database/inventory/sqlite-inventory-as-of-reader.ts`:

```ts
import type BetterSqlite3 from 'better-sqlite3';
import type {
  InventoryAsOfReader,
  InventoryAsOfReadFailure,
  InventoryExportRow,
  InventoryFilters,
  InventoryListQuery,
} from '../../../application/inventory/ports';
import { err, ok, type Result } from '../../../domain/result';
import { netBalancesOf, type BalanceSnapshot } from '../../../domain/operations/balance-stages';
import type {
  InventoryAsOfContradictionDto,
  InventoryAsOfPageDto,
} from '../../../shared/inventory/contract';
import { SqliteOperationJournal } from '../operations/sqlite-operation-journal';
import { readCatalogOrFailure } from '../read-or-storage-failure';
import {
  defaultSystem,
  SqliteInventoryReader,
  type CatalogSystem,
} from './sqlite-inventory-reader';

/** What one read sees: the reader over the date's snapshot and the shares that netted negative. */
type DateSnapshot = {
  readonly reader: SqliteInventoryReader;
  readonly negativeShares: readonly BalanceSnapshot[];
};

/**
 * SQLite `InventoryAsOfReader`. Every call replays nothing: it nets the posted journal up to the
 * date, writes the positive shares into the connection's temporary table `balances_as_of`, reads
 * through a `SqliteInventoryReader` pointed at it and drops the table before returning, whether
 * the read succeeds or throws. The live `balances` table is never read or written.
 */
export class SqliteInventoryAsOfReader implements InventoryAsOfReader {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly system: CatalogSystem = defaultSystem,
  ) {}

  public search(query: InventoryListQuery, asOf: string) {
    return this.readAsOf(asOf, ({ reader, negativeShares }) => {
      const page = reader.search(query);
      if (!page.ok) return page;
      const contradictions = this.contradictionsOf(negativeShares, query);
      const result: InventoryAsOfPageDto = { ...page.value, contradictions };
      return ok(result);
    });
  }

  public listForExport(filters: InventoryFilters, asOf: string) {
    return this.readAsOf(asOf, ({ reader }) => reader.listForExport(filters));
  }

  public contradictions(
    filters: Pick<InventoryFilters, 'locationId' | 'personId'>,
    asOf: string,
  ) {
    return this.readAsOf(asOf, ({ negativeShares }) =>
      ok(this.contradictionsOf(negativeShares, filters)),
    );
  }

  private readAsOf<Value>(
    asOf: string,
    read: (snapshot: DateSnapshot) => Result<Value, InventoryAsOfReadFailure>,
  ): Result<Value, InventoryAsOfReadFailure> {
    const snapshot = readCatalogOrFailure({
      sqlite: this.sqlite,
      read: () => this.materialize(asOf),
    });
    if (!snapshot.ok) return snapshot;
    try {
      if (!snapshot.value.ok) return snapshot.value;
      return read(snapshot.value.value);
    } finally {
      this.sqlite.exec('DROP TABLE IF EXISTS temp.balances_as_of');
    }
  }

  private materialize(asOf: string): Result<DateSnapshot, InventoryAsOfReadFailure> {
    const journal = new SqliteOperationJournal({
      createId: () => {
        throw new Error('An as-of read cannot create ids');
      },
    });
    const netted = netBalancesOf(journal.readPostedUpTo(this.sqlite, asOf));
    if (!netted.ok) return err(netted.error);
    this.sqlite.exec('DROP TABLE IF EXISTS temp.balances_as_of');
    this.sqlite.exec(`
      CREATE TEMP TABLE balances_as_of (
        inventory_item_id TEXT NOT NULL,
        location_id TEXT NOT NULL,
        responsible_person_id TEXT,
        served_since TEXT,
        quantity_milli INTEGER NOT NULL
      )
    `);
    const insert = this.sqlite.prepare(
      `INSERT INTO balances_as_of
         (inventory_item_id, location_id, responsible_person_id, served_since, quantity_milli)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (const share of netted.value) {
      if (share.quantityMilli > 0) {
        insert.run(
          share.inventoryItemId,
          share.holder.locationId,
          share.holder.personId,
          share.servedSince,
          share.quantityMilli,
        );
      }
    }
    return ok({
      reader: new SqliteInventoryReader(
        this.sqlite,
        { ...this.system, today: () => asOf },
        'balances_as_of',
      ),
      negativeShares: netted.value.filter((share) => share.quantityMilli < 0),
    });
  }

  private contradictionsOf(
    negativeShares: readonly BalanceSnapshot[],
    holder: Pick<InventoryFilters, 'locationId' | 'personId'>,
  ): InventoryAsOfContradictionDto[] {
    const describe = this.sqlite.prepare(
      `SELECT inventory_items.inventory_number AS inventoryNumber,
              inventory_items.name AS name,
              locations.name AS locationName,
              (SELECT responsible_people.name FROM responsible_people WHERE responsible_people.id = ?)
                AS personName
       FROM inventory_items, locations
       WHERE inventory_items.id = ? AND locations.id = ?`,
    );
    return negativeShares
      .filter(
        (share) =>
          (!holder.locationId || share.holder.locationId === holder.locationId) &&
          (holder.personId === undefined ||
            (holder.personId === null
              ? share.holder.personId === null
              : share.holder.personId === holder.personId)),
      )
      .map((share) => {
        const names = describe.get(
          share.holder.personId,
          share.inventoryItemId,
          share.holder.locationId,
        ) as Pick<
          InventoryAsOfContradictionDto,
          'inventoryNumber' | 'name' | 'locationName' | 'personName'
        >;
        return {
          inventoryItemId: share.inventoryItemId,
          ...names,
          servedSince: share.servedSince,
          quantityMilli: share.quantityMilli,
        };
      })
      .sort(
        (left, right) =>
          left.inventoryNumber.localeCompare(right.inventoryNumber) ||
          left.locationName.localeCompare(right.locationName) ||
          (left.personName ?? '').localeCompare(right.personName ?? '') ||
          (left.servedSince ?? '').localeCompare(right.servedSince ?? ''),
      );
  }
}
```

Примітка для виконавця: `SqliteInventoryReader.search/listForExport` повертають `Result<…, StorageFailure | CatalogValueOverflow>`; вони вже вкладаються в `InventoryAsOfReadFailure`. `InventoryExportRow` імпортований для типового виведення — якщо лінтер вважає імпорт зайвим, прибрати.

- [ ] **Step 7: Run to verify it passes**

Run: `pnpm vitest run tests/integration/inventory-as-of.test.ts`
Expected: PASS (9 тестів). Якщо тест «server same selection as live» розходиться лише в `createdAt`/`updatedAt`, вони однакові — це та сама картка; розходження в іншому поле означає помилку в Task 3, не пом'якшувати тест.

- [ ] **Step 8: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add src/shared/inventory/contract.ts src/application/inventory/ports.ts src/infrastructure/database tests/integration/inventory-as-of.test.ts
git commit -m "feat(inventory): read the catalog as of a date from the journal

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Експорт отримує «видання»

**Files:**
- Modify: `src/application/inventory/inventory-export.ts`
- Test: `tests/unit/inventory-export.test.ts` (додати кейс; наявні мають лишитися зеленими без змін)

**Interfaces:**
- Consumes: нічого нового.
- Produces: `export type InventoryExportEdition`, `export const inventoryListEdition`, шостий параметр конструктора `InventoryExport(reader, references, writer, documents, now?, edition = inventoryListEdition)`.

```ts
export type InventoryExportEdition = {
  readonly title: string;      // first heading line
  readonly sheetName: string;
  /** The suffix is « — <holder names>» or empty; the result is the suggested file name. */
  readonly fileName: (input: { holderSuffix: string; now: Date }) => string;
  /** Heading lines that close the filter lines (the as-of line, notes, warnings). */
  readonly closingLines: (now: Date) => readonly string[];
};
```

- [ ] **Step 1: Write the failing test.** У `tests/unit/inventory-export.test.ts` додати кейс, що створює `InventoryExport` з нестандартним виданням і перевіряє заголовок, назву аркуша й ім'я файла. Скопіювати побудову fakes з найближчого наявного кейсу цього файла (читач із одним рядком, `FakeReferenceQuery`, фейковий writer, що запам'ятовує `table`, `chooseDestination` що запам'ятовує запропоноване ім'я) і перевірити:

```ts
    expect(suggestedName).toBe('Залишки на 2026-10-05.xlsx');
    expect(writtenTable.sheetName).toBe('Залишки на дату');
    expect(writtenTable.heading).toEqual([
      'Залишки на дату',
      'Стан: активні',
      'Станом на 2026-10-05',
    ]);
```

де видання:

```ts
const edition: InventoryExportEdition = {
  title: 'Залишки на дату',
  sheetName: 'Залишки на дату',
  fileName: () => 'Залишки на 2026-10-05.xlsx',
  closingLines: () => ['Станом на 2026-10-05'],
};
```

(і `new InventoryExport(reader, references, writer, documents, () => fixedNow, edition)`).

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm vitest run tests/unit/inventory-export.test.ts`
Expected: FAIL (тип/параметр не існує).

- [ ] **Step 3: Implement.** У `inventory-export.ts`:
  1. Після `sanitizeFileNameFragment` додати експортований тип `InventoryExportEdition` (як вище, з інтерфейсним коментарем) і:

```ts
/** The edition of the catalog list: today's date in the file name, a generated-at closing line. */
export const inventoryListEdition: InventoryExportEdition = {
  title: 'Перелік майна',
  sheetName: 'Перелік майна',
  fileName: ({ holderSuffix, now }) =>
    `${sanitizeFileNameFragment(`Перелік майна${holderSuffix}`)} — ${now.toISOString().slice(0, 10)}.xlsx`,
  closingLines: (now) => [`Станом на ${formatHeadingTimestamp(now)}`],
};
```

  2. Додати в конструктор останній параметр `private readonly edition: InventoryExportEdition = inventoryListEdition`.
  3. У `suggestFileName` замінити останні два рядки (`dateLabel` і `return ok(...)`) на `return ok(this.edition.fileName({ holderSuffix: suffix, now: this.now() }));`.
  4. У `buildTable` замінити `sheetName: 'Перелік майна'` на `sheetName: this.edition.sheetName`.
  5. У `buildHeading` замінити `const lines: string[] = ['Перелік майна'];` на `const lines: string[] = [this.edition.title];`, а рядок `lines.push(\`Станом на ${formatHeadingTimestamp(this.now())}\`);` на `lines.push(...this.edition.closingLines(this.now()));`.
  6. Оновити інтерфейсний коментар класу: одним реченням згадати видання.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm vitest run tests/unit/inventory-export.test.ts`
Expected: PASS (нові й наявні).

- [ ] **Step 5: Commit**

```bash
git add src/application/inventory/inventory-export.ts tests/unit/inventory-export.test.ts
git commit -m "refactor(inventory): export takes an edition for title, file name and closing lines

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Use case «Залишки на дату»

**Files:**
- Create: `src/application/inventory/inventory-as-of.ts`
- Modify: `src/application/inventory/failures.ts`
- Modify: `src/shared/ipc/result.ts` (додати `'AS_OF_DATE_INVALID' | 'AS_OF_DATE_IN_FUTURE'` до `PublicErrorCode`, поруч з `'EXPORT_EMPTY_SELECTION'`)
- Test: `tests/unit/inventory-as-of.test.ts`

**Interfaces:**
- Consumes: `InventoryAsOfReader` (Task 4), `InventoryExport`, `InventoryExportEdition` (Task 5), `isValidCalendarDate` (`src/domain/calendar-date.ts`), `normalizeInventorySearch`, `normalizeInventoryFilters`.
- Produces:

```ts
export class InventoryAsOfQueries {
  constructor(reader: InventoryAsOfReader, today: () => string);
  search(request: InventoryAsOfSearchRequest): Promise<Result<InventoryAsOfPageDto, InventoryFailure | InventoryAsOfReadFailure>>;
}
export class InventoryAsOfExport {
  constructor(reader: InventoryAsOfReader, references: ReferenceQuery, writer: SpreadsheetWriter, documents: Pick<DocumentQueries,'list'>, today: () => string, now?: () => Date);
  execute(input: { asOf: string; filters: InventoryFilters; holderScope: InventoryHolderScope; chooseDestination: (suggestedFileName: string) => Promise<string | null> }): Promise<Result<InventoryExportOutcomeDto, InventoryFailure | InventoryAsOfReadFailure>>;
}
```

`InventoryAsOfSearchRequest` — тип Task 7 (`z.infer` схеми). Щоб Task 6 компілювався самостійно, у цьому завданні визначити його локально як `InventorySearchRequest & { readonly asOf: string }` і в Task 7 замінити імпортом з контракту.

- [ ] **Step 1: Збої.** У `failures.ts` додати `'AS_OF_DATE_INVALID' | 'AS_OF_DATE_IN_FUTURE'` до літерального переліку `code` (поруч з `'EXPORT_WRITE_FAILURE'`) і додати до `InventoryFailure` членом `| InconsistentJournalError | BalanceQuantityRangeError` (імпорт типів із `'../../domain/operations/balance-stages'`). Після цього `InventoryAsOfReadFailure` у `ports.ts` лишається окремим типом читача, а `InventoryFailure` покриває все, що може вийти з use case.

- [ ] **Step 2: Write the failing tests.** Створити `tests/unit/inventory-as-of.test.ts` з fake-читачем (`InventoryAsOfReader`, що пам'ятає виклики й повертає задані значення) та перевірити:

```ts
describe('InventoryAsOfQueries', () => {
  it('refuses a date that is not on the calendar without reading', async () => {
    const reader = fakeReader();
    const queries = new InventoryAsOfQueries(reader, () => '2026-10-05');

    const result = await queries.search({ query: '', asOf: '2026-02-30' });

    expect(result).toMatchObject({ ok: false, error: { code: 'AS_OF_DATE_INVALID' } });
    expect(reader.calls).toEqual([]);
  });

  it('refuses a date after today without reading', async () => {
    const reader = fakeReader();
    const queries = new InventoryAsOfQueries(reader, () => '2026-10-05');

    const result = await queries.search({ query: '', asOf: '2026-10-06' });

    expect(result).toMatchObject({ ok: false, error: { code: 'AS_OF_DATE_IN_FUTURE' } });
    expect(reader.calls).toEqual([]);
  });

  it('accepts today and normalizes the page bounds like the live list', async () => {
    const reader = fakeReader();
    const queries = new InventoryAsOfQueries(reader, () => '2026-10-05');

    await queries.search({ query: '  рукавиці ', asOf: '2026-10-05', limit: 9999 });

    expect(reader.calls).toEqual([
      { method: 'search', asOf: '2026-10-05', query: expect.objectContaining({ query: 'рукавиці', limit: 200, offset: 0, state: 'ACTIVE' }) },
    ]);
  });
});

describe('InventoryAsOfExport', () => {
  it('refuses a bad date before the destination dialog opens', async () => {
    let dialogOpened = false;
    const exported = await buildExport({ today: '2026-10-05' }).execute({
      asOf: '2026-10-06',
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async () => {
        dialogOpened = true;
        return null;
      },
    });

    expect(exported).toMatchObject({ ok: false, error: { code: 'AS_OF_DATE_IN_FUTURE' } });
    expect(dialogOpened).toBe(false);
  });

  it('reports an empty selection before the dialog', async () => {
    let dialogOpened = false;
    const exported = await buildExport({ today: '2026-10-05', rows: [] }).execute({
      asOf: '2026-10-05',
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async () => {
        dialogOpened = true;
        return null;
      },
    });

    expect(exported).toMatchObject({ ok: false, error: { code: 'EXPORT_EMPTY_SELECTION' } });
    expect(dialogOpened).toBe(false);
  });

  it('names the file after the date and puts the notes and warnings in the heading', async () => {
    const written: SpreadsheetTable[] = [];
    const names: string[] = [];
    const exported = await buildExport({
      today: '2026-10-05',
      rows: [exportRow()],
      contradictions: [contradiction()],
      written,
    }).execute({
      asOf: '2026-03-10',
      filters: { query: '' },
      holderScope: 'HOLDER',
      chooseDestination: async (name) => {
        names.push(name);
        return '/tmp/out.xlsx';
      },
    });

    expect(exported).toEqual({ ok: true, value: { status: 'CREATED', filePath: '/tmp/out.xlsx', rowCount: 1 } });
    expect(names).toEqual(['Залишки на 10.03.2026.xlsx']);
    expect(written[0]?.heading).toEqual(expect.arrayContaining([
      'Залишки на дату',
      'Станом на 10.03.2026',
      'Вартість — за поточною ціною картки',
      'Суперечливі дати операцій: N-A · Склад · −2',
    ]));
  });
});
```

де `fakeReader()`, `buildExport()`, `exportRow()`, `contradiction()` — локальні допоміжні функції файла: `fakeReader` реалізує три методи порту, зберігає `calls`, повертає `ok` з переданими даними; `buildExport` збирає `InventoryAsOfExport` з fake-читачем, `FakeReferenceQuery` (скопіювати з `tests/unit/inventory-export.test.ts`), writer, що пушить `table` у `written`, і `documents`, що повертає порожню сторінку; `exportRow()` — один `InventoryExportRow` (скопіювати з того ж тесту), `contradiction()` — `{ inventoryItemId: 'A', inventoryNumber: 'N-A', name: 'Майно А', locationName: 'Склад', personName: null, servedSince: null, quantityMilli: -2000 }`. Формат рядка попередження: `Суперечливі дати операцій: ${inventoryNumber} · ${locationName}[ · ${personName}] · −${formatQuantityMilli(abs)}`. Одиниці виміру немає в `InventoryAsOfContradictionDto`, тому рядок її не містить.

- [ ] **Step 3: Run to verify it fails**

Run: `pnpm vitest run tests/unit/inventory-as-of.test.ts`
Expected: FAIL (модуль не існує).

- [ ] **Step 4: Implement.** Створити `src/application/inventory/inventory-as-of.ts`:

```ts
import { isValidCalendarDate } from '../../domain/calendar-date';
import { formatQuantityMilli } from '../../domain/quantity';
import { err, ok, type Result } from '../../domain/result';
import type {
  InventoryAsOfContradictionDto,
  InventoryAsOfPageDto,
  InventoryExportOutcomeDto,
  InventorySearchRequest,
} from '../../shared/inventory/contract';
import type { DocumentQueries } from '../documents/document-queries';
import type { ReferenceQuery } from '../references/reference-query';
import type { InventoryFailure } from './failures';
import { InventoryExport, type InventoryExportEdition } from './inventory-export';
import { normalizeInventoryFilters, normalizeInventorySearch } from './inventory-filters';
import type {
  InventoryAsOfReader,
  InventoryFilters,
  InventoryHolderScope,
  SpreadsheetWriter,
} from './ports';

/** A catalog search over the balances of a date (`YYYY-MM-DD`). */
export type InventoryAsOfSearchRequest = InventorySearchRequest & { readonly asOf: string };

/** The date must be a real calendar date, not later than today. */
function checkAsOfDate(asOf: string, today: string): Result<string, InventoryFailure> {
  if (!isValidCalendarDate(asOf)) {
    return err({
      code: 'AS_OF_DATE_INVALID',
      message: 'Дата має бути календарною датою у форматі ДД.ММ.РРРР',
    });
  }
  if (asOf > today) {
    return err({
      code: 'AS_OF_DATE_IN_FUTURE',
      message: 'Залишки можна переглянути лише станом на сьогодні або раніше',
    });
  }
  return ok(asOf);
}

function formatDateLabel(calendarDate: string): string {
  const [year, month, day] = calendarDate.split('-');
  return `${day}.${month}.${year}`;
}

/** Screen reads of the catalog as of a date; never writes. */
export class InventoryAsOfQueries {
  public constructor(
    private readonly reader: InventoryAsOfReader,
    private readonly today: () => string,
  ) {}

  /**
   * Same page bounds, filters and defaults as `InventoryQueries.search`. `AS_OF_DATE_INVALID` and
   * `AS_OF_DATE_IN_FUTURE` come before any read.
   */
  public async search(
    request: InventoryAsOfSearchRequest,
  ): Promise<Result<InventoryAsOfPageDto, InventoryFailure>> {
    const date = checkAsOfDate(request.asOf, this.today());
    if (!date.ok) return date;
    const { asOf: _asOf, ...search } = request;
    return this.reader.search(normalizeInventorySearch(search), date.value);
  }
}

/**
 * Exports the catalog as of a date through `InventoryExport`: the same table, with the edition
 * that names the date, the price note and the shares the journal left negative. The date is
 * checked before the destination dialog opens, the contradictions are read once for the heading.
 */
export class InventoryAsOfExport {
  public constructor(
    private readonly reader: InventoryAsOfReader,
    private readonly references: ReferenceQuery,
    private readonly writer: SpreadsheetWriter,
    private readonly documents: Pick<DocumentQueries, 'list'>,
    private readonly today: () => string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  public async execute(input: {
    readonly asOf: string;
    readonly filters: InventoryFilters;
    readonly holderScope: InventoryHolderScope;
    readonly chooseDestination: (suggestedFileName: string) => Promise<string | null>;
  }): Promise<Result<InventoryExportOutcomeDto, InventoryFailure>> {
    const date = checkAsOfDate(input.asOf, this.today());
    if (!date.ok) return date;
    const filters = normalizeInventoryFilters(input.filters);
    const contradictions = this.reader.contradictions(filters, date.value);
    if (!contradictions.ok) return contradictions;
    const exporter = new InventoryExport(
      { listForExport: (selection) => this.reader.listForExport(selection, date.value) },
      this.references,
      this.writer,
      this.documents,
      this.now,
      asOfEdition(date.value, contradictions.value),
    );
    return exporter.execute({
      filters,
      holderScope: input.holderScope,
      chooseDestination: input.chooseDestination,
    });
  }
}

function asOfEdition(
  asOf: string,
  contradictions: readonly InventoryAsOfContradictionDto[],
): InventoryExportEdition {
  const label = formatDateLabel(asOf);
  return {
    title: 'Залишки на дату',
    sheetName: 'Залишки на дату',
    fileName: ({ holderSuffix }) => `Залишки на ${label}${holderSuffix}.xlsx`,
    closingLines: () => [
      `Станом на ${label}`,
      'Вартість — за поточною ціною картки',
      ...contradictions.map(
        (share) =>
          `Суперечливі дати операцій: ${share.inventoryNumber} · ${share.locationName}${
            share.personName ? ` · ${share.personName}` : ''
          } · −${formatQuantityMilli(-share.quantityMilli)}`,
      ),
    ],
  };
}
```

Примітки: `fileName` отримує `holderSuffix` разом із префіксом « — » (див. `suggestFileName`) і має пройти через санітизацію, якщо в імені особи є заборонені символи; тому в `InventoryExport.suggestFileName` `holderSuffix` уже очищається? Ні: очищення (`sanitizeFileNameFragment`) застосовувалось до всього фрагмента в списковому виданні. Для виданні «на дату» обгорнути так: експортувати `sanitizeFileNameFragment` з `inventory-export.ts` і викликати в `fileName`: `${sanitizeFileNameFragment(`Залишки на ${label}${holderSuffix}`)}.xlsx`; додати `export` перед `function sanitizeFileNameFragment` і імпортувати її тут. Тест кроку 2 очікує `Залишки на 10.03.2026.xlsx` (без holder-фільтрів суфікс порожній).
`const { asOf: _asOf, ...search } = request;` — якщо лінтер забороняє невикористану змінну з підкресленням, замінити на `const search = { ...request }; delete (search as { asOf?: string }).asOf;` — але надається перевага деструктуризації; перевірити `pnpm lint`.

- [ ] **Step 5: Run to verify it passes**

Run: `pnpm vitest run tests/unit/inventory-as-of.test.ts tests/unit/inventory-export.test.ts`
Expected: PASS.

- [ ] **Step 6: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/application src/shared/ipc/result.ts tests/unit/inventory-as-of.test.ts
git commit -m "feat(inventory): as-of queries and export use cases

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 7: IPC-канали й композиція

**Files:**
- Modify: `src/shared/inventory/contract.ts`
- Modify: `src/application/inventory/inventory-as-of.ts` (імпортувати `InventoryAsOfSearchRequest` з контракту замість локального типу)
- Modify: `src/main/modules/inventory.ts`
- Test: `tests/integration/ipc-handlers.test.ts` (додати кейси; за зразком наявних для `inventoryChannels.search/exportList`)

**Interfaces:**
- Consumes: `InventoryAsOfQueries`, `InventoryAsOfExport` (Task 6), `SqliteInventoryAsOfReader` (Task 4).
- Produces: `inventoryChannels.searchAsOf`, `inventoryChannels.exportAsOf`; `window.accountingApi.inventory.searchAsOf(request)`, `.exportAsOf(request)` (виводяться автоматично). `InventoryModule` отримує `asOfQueries` і `asOfExport`.

- [ ] **Step 1: Write the failing tests.** У `tests/integration/ipc-handlers.test.ts`, у `describe` з перевірками схем `inventoryChannels`, додати:

```ts
  it('accepts a dated search and export and rejects a malformed date or an unknown key', () => {
    expect(
      inventoryChannels.searchAsOf.request.safeParse({ query: '', asOf: '2026-03-10', limit: 50, offset: 0 })
        .success,
    ).toBe(true);
    expect(
      inventoryChannels.exportAsOf.request.safeParse({ query: '', asOf: '2026-03-10', holderScope: 'HOLDER' })
        .success,
    ).toBe(true);
    expect(inventoryChannels.searchAsOf.request.safeParse({ query: '', asOf: '10.03.2026' }).success).toBe(false);
    expect(inventoryChannels.searchAsOf.request.safeParse({ query: '' }).success).toBe(false);
    expect(
      inventoryChannels.exportAsOf.request.safeParse({
        query: '',
        asOf: '2026-03-10',
        holderScope: 'HOLDER',
        unexpectedPrivilege: 'ipcRenderer',
      }).success,
    ).toBe(false);
  });
```

Також знайти в цьому файлі тест, що перебирає всі зареєстровані канали (`accountingChannelNames`) і перевіряє, що кожен має обробник у `registerInventoryIpc`/composition-root; якщо в тестах `InventoryModule` будується вручну (фейк-модуль), додати в нього `asOfQueries` і `asOfExport` із `vi.fn()`-заглушками за зразком наявних `queries`/`export`.

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts`
Expected: FAIL (`searchAsOf` не існує).

- [ ] **Step 3: Контракт.** У `contract.ts` після `inventoryExportListRequestSchema` додати:

```ts
const asOfDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
// A real calendar date and "not after today" are application rules: main answers them with
// `AS_OF_DATE_INVALID` / `AS_OF_DATE_IN_FUTURE`; the schema only fixes the wire format.
const inventoryAsOfSearchRequestSchema = inventorySearchRequestSchema.extend({
  asOf: asOfDateSchema,
});
const inventoryAsOfExportRequestSchema = inventoryExportListRequestSchema.extend({
  asOf: asOfDateSchema,
});
```

поруч з типами `export type InventoryAsOfSearchRequest = z.infer<typeof inventoryAsOfSearchRequestSchema>; export type InventoryAsOfExportRequest = z.infer<typeof inventoryAsOfExportRequestSchema>;` і в `inventoryChannels` після `exportList`:

```ts
  searchAsOf: defineChannel<InventoryAsOfPageDto>()({
    name: 'accounting:inventory:search-as-of',
    request: inventoryAsOfSearchRequestSchema,
  }),
  exportAsOf: defineChannel<InventoryExportOutcomeDto>()({
    name: 'accounting:inventory:export-as-of',
    request: inventoryAsOfExportRequestSchema,
  }),
```

У `inventory-as-of.ts` видалити локальний `InventoryAsOfSearchRequest` і імпортувати його з контракту (`import type { …, InventoryAsOfSearchRequest } from '../../shared/inventory/contract'`).

- [ ] **Step 4: Модуль main.** У `src/main/modules/inventory.ts`:
  - імпорти `InventoryAsOfExport`, `InventoryAsOfQueries` з `'../../application/inventory/inventory-as-of'` і `SqliteInventoryAsOfReader` з `'../../infrastructure/database/inventory/sqlite-inventory-as-of-reader'`;
  - у тип `InventoryModule` додати:

```ts
  readonly asOfQueries: Pick<InventoryAsOfQueries, 'search'>;
  readonly asOfExport: Pick<InventoryAsOfExport, 'execute'>;
```

  - у `createInventoryModule` перед `return` створити `const asOfReader = new SqliteInventoryAsOfReader(context.sqlite);` і в об'єкт додати:

```ts
    asOfQueries: new InventoryAsOfQueries(asOfReader, context.system.today),
    asOfExport: new InventoryAsOfExport(
      asOfReader,
      new SqliteReferenceStore(context.sqlite, context.system),
      new XlsxSpreadsheetWriter(),
      new DocumentQueries(new SqliteDocumentReader(context.sqlite)),
      context.system.today,
    ),
```

  - у `registerInventoryIpc` додати:

```ts
  handle(inventoryChannels.searchAsOf, (request) => module.asOfQueries.search(request));
  handle(inventoryChannels.exportAsOf, async ({ asOf, holderScope, ...filters }) => {
    const exported = await module.asOfExport.execute({
      asOf,
      filters,
      holderScope,
      chooseDestination: module.files.chooseExportDestination,
    });
    if (exported.ok && exported.value.status === 'CREATED') {
      module.files.rememberExportedFile(exported.value.filePath);
    }
    return exported;
  });
```

(Файл після експорту відкриває наявний канал `openExport`, його не дублюємо.)

- [ ] **Step 5: Run to verify it passes**

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts`
Expected: PASS.

- [ ] **Step 6: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS. Якщо `tests/unit/channel-api.test.ts` або інший тест перераховує канали жорстко, оновити очікуваний перелік двома новими іменами.

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "feat(ipc): channels for the inventory as of a date

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Екран «Залишки на дату»

**Files:**
- Create: `src/features/inventory/model/inventory-as-of-search-params.ts`
- Create: `src/features/inventory/model/useInventoryAsOfSearch.ts`
- Create: `src/features/inventory/pages/InventoryAsOfPage/InventoryAsOfPage.tsx`, `index.ts`
- Create: `src/features/inventory/ui/AsOfContradictionsAlert/AsOfContradictionsAlert.tsx`, `index.ts`
- Modify: `src/features/inventory/api/inventory-api.ts` (три хуки)
- Modify: `src/features/inventory/routes.tsx` (маршрут)
- Modify: `src/features/tools/pages/ToolsPage/ToolsPage.tsx` (плитка)
- Modify: `src/features/help/model/chapters/tools.ts` (тема довідки)

**Interfaces:**
- Consumes: канали Task 7; наявні `InventoryFilterDrawer`, `InventoryFilterChips`, `InventoryTable`, `inventoryFiltersFromParams`, `inventoryFilterPatch`, `inventorySearchRequestFrom`, `inventoryExportListRequestFrom` (усі всередині фічі `inventory`, імпорти відносні).
- Produces: маршрут `/tools/inventory-as-of`.

Перед кодом прочитати `docs/rules/renderer.md`. Цей екран renderer без автотестів: перевірка — Step 8–9.

- [ ] **Step 1: Параметри адреси.** Створити `model/inventory-as-of-search-params.ts`:

```ts
import { z } from 'zod';
import { inventorySearchParamsSchema } from './inventory-search-params';

// An absent or malformed date falls back to "today", which the model resolves; the URL then stays
// clean for the default case.
export const inventoryAsOfSearchParamsSchema = inventorySearchParamsSchema.extend({
  asOf: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
});

export type InventoryAsOfSearchParams = z.infer<typeof inventoryAsOfSearchParamsSchema>;
```

- [ ] **Step 2: Хуки API.** У `api/inventory-api.ts` додати імпорти `InventoryAsOfExportRequest`, `InventoryAsOfPageDto`, `InventoryAsOfSearchRequest` з контракту й після `useInventorySearchQuery`:

```ts
function inventoryAsOfSearchOptions(parameters: InventoryAsOfSearchRequest) {
  return queryOptions({
    queryKey: [...inventoryKeys.all, 'as-of', parameters] as const,
    queryFn: (): Promise<InventoryAsOfPageDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.searchAsOf(parameters),
        'Не вдалося завантажити залишки на дату',
      ),
  });
}

/** Keeps the previous result while the next date, page or filter loads, as the live list does. */
export function useInventoryAsOfSearchQuery(parameters: InventoryAsOfSearchRequest) {
  return useQuery({ ...inventoryAsOfSearchOptions(parameters), placeholderData: keepPreviousData });
}

export function useExportInventoryAsOfMutation() {
  return useMutation({
    mutationFn: (request: InventoryAsOfExportRequest): Promise<InventoryExportOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.exportAsOf(request),
        'Не вдалося експортувати залишки на дату',
      ),
  });
}
```

Ключ `[...inventoryKeys.all, 'as-of', …]` лежить під `inventoryKeys.all`, тож наявні `invalidateAllInventory` скидають і його; перевірити, що `invalidateAllInventory` інвалідує `inventoryKeys.all` (прочитати функцію в цьому ж файлі); якщо вона інвалідує лише `lists()`, замінити ключ на `[...inventoryKeys.lists(), 'as-of', parameters]`.

- [ ] **Step 3: Модель екрана.** Створити `model/useInventoryAsOfSearch.ts` — тонкий аналог `useInventorySearch` з тією самою логікою фільтрів і датою. Після `getRouteApi` робота з параметрами така сама, тому повторно використати модельні функції, а не копіювати їхню логіку:

```ts
import { getRouteApi } from '@tanstack/react-router';
import { useInventoryAsOfSearchQuery } from '../api/inventory-api';
import {
  inventoryFilterPatch,
  inventoryFiltersFromParams,
  inventorySearchRequestFrom,
  type InventoryFilterValues,
  type InventoryHolderScope,
} from './inventory-list-filters';
import type { InventorySort } from './useInventorySearch';

const asOfRoute = getRouteApi('/tools/inventory-as-of');
const inventoryPageSize = 20;

const unsetFilterValues: InventoryFilterValues = {
  bookId: null,
  categoryId: null,
  sheet: '',
  locationId: null,
  personId: null,
  documentId: null,
  state: 'ACTIVE',
  serviceState: null,
};

function todayCalendarDate(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Route state of the as-of screen: the date, the list's filters, paging and sort. */
export function useInventoryAsOfSearch() {
  const params = asOfRoute.useSearch();
  const navigate = asOfRoute.useNavigate();
  const asOf = params.asOf ?? todayCalendarDate();
  const filters = inventoryFiltersFromParams(params);
  const offset = (params.page - 1) * inventoryPageSize;
  const search = useInventoryAsOfSearchQuery({
    ...inventorySearchRequestFrom(params, offset),
    asOf,
  });

  function applyFilters(next: InventoryFilterValues): void {
    const patch = inventoryFilterPatch(next);
    navigate({ search: (current) => ({ ...current, ...patch, page: 1 }) });
  }

  function clearFilter(key: keyof InventoryFilterValues): void {
    if (key === 'bookId') {
      applyFilters({ ...filters, bookId: null, sheet: '' });
      return;
    }
    applyFilters({ ...filters, [key]: unsetFilterValues[key] });
  }

  return {
    asOf,
    today: todayCalendarDate(),
    /** Writes the date; an emptied picker means "today" and leaves the URL clean. */
    setAsOf: (next: string | undefined) =>
      navigate({ search: (current) => ({ ...current, asOf: next, page: 1 }) }),
    query: params.query,
    commitQuery: (text: string) =>
      navigate({ search: (current) => ({ ...current, query: text, page: 1 }) }),
    filters,
    applyFilters,
    clearFilter,
    clearFilters: () => applyFilters(unsetFilterValues),
    hasAppliedFilters: Boolean(
      params.bookId ||
      params.categoryId ||
      params.sheet ||
      params.locationId ||
      params.personId ||
      params.documentId ||
      params.serviceState ||
      params.state !== 'ACTIVE',
    ),
    holderScope: params.holderScope,
    setHolderScope: (next: InventoryHolderScope) =>
      navigate({ search: (current) => ({ ...current, holderScope: next }) }),
    sort: params.sortKey ? { key: params.sortKey, direction: params.sortDirection } : null,
    setSort: (next: InventorySort | null) =>
      navigate({
        search: (current) => ({
          ...current,
          sortKey: next?.key,
          sortDirection: next?.direction ?? 'ASC',
          page: 1,
        }),
      }),
    page: params.page,
    setPage: (page: number) => navigate({ search: (current) => ({ ...current, page }) }),
    pageSize: inventoryPageSize,
    search,
  };
}
```

Примітка: ці навігаційні обгортки повторюють `useInventorySearch` вдруге; якщо після цього кроку виявиться, що вони побайтово збігаються ще з одним хуком, винести в спільний модуль (правило «третього разу»).

- [ ] **Step 4: Попередження про суперечливі дати.** Створити `ui/AsOfContradictionsAlert/AsOfContradictionsAlert.tsx`:

```tsx
import { Alert } from 'antd';
import type { InventoryAsOfContradictionDto } from '../../../../shared/inventory/contract';
import { formatQuantity } from '../../../../renderer/lib/format-quantity';

// Names every share the date's journal left negative. Shown above the table; renders nothing
// when the dates agree.
type AsOfContradictionsAlertProps = {
  readonly contradictions: readonly InventoryAsOfContradictionDto[];
};

export function AsOfContradictionsAlert({ contradictions }: AsOfContradictionsAlertProps) {
  if (contradictions.length === 0) {
    return null;
  }
  return (
    <Alert
      type="warning"
      showIcon
      title="Суперечливі дати операцій"
      description={
        <>
          <p style={{ margin: 0 }}>
            Станом на цю дату залишок цих часток від'ємний: операцію внесено заднім числом раніше
            за надходження. Перевірте дати операцій. Такі частки не входять до таблиці.
          </p>
          <ul style={{ margin: '8px 0 0', paddingInlineStart: 20 }}>
            {contradictions.map((share) => (
              <li key={`${share.inventoryItemId}:${share.locationName}:${share.personName}:${share.servedSince}`}>
                {share.inventoryNumber} · {share.name} · {share.locationName}
                {share.personName ? ` · ${share.personName}` : ''}
                {share.servedSince ? ` · в експлуатації з ${share.servedSince}` : ''} ·{' '}
                {formatQuantity(share.quantityMilli, '')}
              </li>
            ))}
          </ul>
        </>
      }
    />
  );
}
```

і `index.ts` у цій теці: `export { AsOfContradictionsAlert } from './AsOfContradictionsAlert';`. Перед використанням прочитати `src/renderer/lib/format-quantity.ts`: якщо `formatQuantity` вимагає непорожню одиницю або не підтримує від'ємні значення, замінити виклик на `formatQuantityMilli`-еквівалент того ж файла; Ant Design 6 `Alert` у цьому репозиторії приймає `title` (див. `InventoryPage`), тому поле `message` не використовувати. Дату вивести через `formatDate` з `renderer/lib/format-date` (`formatDate(share.servedSince)`), якщо вона приймає `YYYY-MM-DD`.

- [ ] **Step 5: Сторінка.** Створити `pages/InventoryAsOfPage/InventoryAsOfPage.tsx` на основі `InventoryPage` з такими відмінностями: `backTo="/tools"`, заголовок «Залишки на дату», підзаголовок «Що було в особи чи на місці зберігання станом на обрану дату», поле дати, експорт через `useExportInventoryAsOfMutation`, без кнопки «Створити майно»:

```tsx
import { Alert, App as AntdApp, Button, DatePicker, Flex, Space } from 'antd';
import dayjs from 'dayjs';
import { failureNotification, RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { Page, RouteSearchField } from '../../../../renderer/lib/components';
import {
  useExportInventoryAsOfMutation,
  useOpenInventoryExportMutation,
} from '../../api/inventory-api';
import { inventoryExportListRequestFrom } from '../../model/inventory-list-filters';
import { useInventoryAsOfSearch } from '../../model/useInventoryAsOfSearch';
import { AsOfContradictionsAlert } from '../../ui/AsOfContradictionsAlert';
import { InventoryFilterChips } from '../../ui/InventoryFilterChips';
import { InventoryFilterDrawer } from '../../ui/InventoryFilterDrawer';
import { InventoryTable } from '../../ui/InventoryTable';

const searchFieldLabel = 'Інвентарний номер або найменування';
const exportFailureMessage = 'Не вдалося експортувати залишки на дату';
const openFailureMessage = 'Не вдалося відкрити файл';

function searchErrorMessage(error: Error | null): string {
  return error instanceof RendererError ? error.message : 'Не вдалося завантажити залишки на дату';
}

export function InventoryAsOfPage() {
  const { notification } = AntdApp.useApp();
  const {
    asOf,
    today,
    setAsOf,
    applyFilters,
    clearFilter,
    clearFilters,
    commitQuery,
    filters,
    hasAppliedFilters,
    holderScope,
    page,
    pageSize,
    query,
    search,
    setHolderScope,
    setPage,
    setSort,
    sort,
  } = useInventoryAsOfSearch();
  const exportAsOf = useExportInventoryAsOfMutation();
  const openInventoryExport = useOpenInventoryExportMutation();
  const isSelectionEmpty = (search.data?.total ?? 0) === 0;

  async function openExportedFile(filePath: string, notificationKey: string): Promise<void> {
    try {
      await openInventoryExport.mutateAsync({ filePath });
      notification.destroy(notificationKey);
    } catch (error) {
      notification.error(failureNotification(error, openFailureMessage));
    }
  }

  async function exportList(): Promise<void> {
    try {
      const outcome = await exportAsOf.mutateAsync({
        ...inventoryExportListRequestFrom(query, filters, holderScope),
        asOf,
      });
      if (outcome.status === 'CREATED') {
        const notificationKey = `inventory-as-of-export:${outcome.filePath}`;
        notification.success({
          key: notificationKey,
          message: 'Залишки на дату експортовано',
          description: `${outcome.filePath} · ${outcome.rowCount} поз.`,
          btn: (
            <Button
              size="small"
              type="primary"
              onClick={() => void openExportedFile(outcome.filePath, notificationKey)}
            >
              Відкрити
            </Button>
          ),
        });
      }
    } catch (error) {
      notification.error(failureNotification(error, exportFailureMessage));
    }
  }

  return (
    <Page
      backTo="/tools"
      title="Залишки на дату"
      subtitle="Що було в особи чи на місці зберігання станом на обрану дату"
      actions={
        <Button
          loading={exportAsOf.isPending}
          disabled={isSelectionEmpty}
          onClick={() => void exportList()}
        >
          Експортувати
        </Button>
      }
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Flex gap="middle" align="center" justify="space-between" wrap>
          <Flex gap="middle" align="center">
            <DatePicker
              aria-label="Станом на дату"
              value={dayjs(asOf, 'YYYY-MM-DD')}
              onChange={(date) => setAsOf(date ? date.format('YYYY-MM-DD') : undefined)}
              disabledDate={(date) => date.format('YYYY-MM-DD') > today}
              allowClear={false}
              format="DD.MM.YYYY"
              placeholder="Оберіть дату"
            />
            <RouteSearchField label={searchFieldLabel} routeText={query} onCommit={commitQuery} />
          </Flex>
          <InventoryFilterDrawer filters={filters} onApply={applyFilters} />
        </Flex>

        <InventoryFilterChips
          filters={filters}
          clearFilter={clearFilter}
          clearFilters={clearFilters}
          holderScope={holderScope}
          onHolderScopeChange={setHolderScope}
        />

        <AsOfContradictionsAlert contradictions={search.data?.contradictions ?? []} />

        {search.isError ? (
          <Alert type="error" showIcon title={searchErrorMessage(search.error)} />
        ) : (
          <InventoryTable
            items={search.data?.items ?? []}
            loading={search.isFetching}
            page={page}
            pageSize={pageSize}
            total={search.data?.total ?? 0}
            onPageChange={setPage}
            sort={sort}
            onSortChange={setSort}
            hasQuery={query !== ''}
            hasAppliedFilters={hasAppliedFilters}
            onClearFilters={clearFilters}
            filters={filters}
            holderScope={holderScope}
          />
        )}
      </Space>
    </Page>
  );
}
```

і `index.ts`: `export { InventoryAsOfPage } from './InventoryAsOfPage';`. Перевірити, що `InventoryTable` не вимагає `emptyAction` (у `InventoryPage` він необов'язковий — `emptyAction?:`), і що `RouteSearchField` читає текст через `routeText`, а не прив'язаний до маршруту `/inventory` (прочитати `src/renderer/lib/components/RouteSearchField/RouteSearchField.tsx`: якщо він сам викликає `useNavigate` до `/inventory`, віддати йому лише `routeText`/`onCommit`, як зараз, — це так).

- [ ] **Step 6: Маршрут.** У `routes.tsx` додати імпорти `inventoryAsOfSearchParamsSchema` і `InventoryAsOfPage` та перед `return`:

```ts
  const asOfRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/tools/inventory-as-of',
    validateSearch: inventoryAsOfSearchParamsSchema,
    staticData: { sectionKey: 'tools', screenLabel: 'Залишки на дату' },
    component: InventoryAsOfPage,
  });
```

і `return [listRoute, createCardRoute, cardRoute, asOfRoute] as const;`.

- [ ] **Step 7: Плитка в каталозі.** У `ToolsPage.tsx` імпортувати `HistoryOutlined` з `@ant-design/icons` і додати другий елемент у масив `tools`:

```ts
  {
    title: 'Залишки на дату',
    description: 'Що було в особи чи на місці зберігання станом на обрану дату, з експортом у XLSX',
    to: '/tools/inventory-as-of',
    icon: HistoryOutlined,
  },
```

- [ ] **Step 8: Довідка.** У `src/features/help/model/chapters/tools.ts` додати тему (перед закриттям масиву `topics`, за формою наявних тем):

```ts
    {
      id: 'inventory-as-of',
      title: 'Дізнатися залишки на минулу дату',
      when: 'Потрібно знати, що числилося за особою чи на місці зберігання станом на певний день.',
      steps: [
        {
          text: 'Відкрийте «Інструменти» → «Залишки на дату».',
          open: {
            label: 'Відкрити «Залишки на дату»',
            link: { to: '/tools/inventory-as-of' },
          },
        },
        { text: 'Оберіть дату й, за потреби, фільтри: особу, місце, категорію чи стан експлуатації.' },
        { text: 'Щоб зберегти результат, натисніть «Експортувати».' },
      ],
      result:
        'Таблиця показує залишки станом на обрану дату; файл XLSX містить ту саму таблицю з датою в шапці.',
      pitfalls: [
        'Вартість рахується за поточною ціною картки: історії цін застосунок не веде.',
        'Якщо операцію внесено заднім числом раніше за надходження, застосунок покаже попередження «Суперечливі дати операцій» і назве такі частки. Виправте дати в операціях.',
      ],
    },
```

Перевірити тип `HelpTopic` у `help-topic.ts`: якщо поле `pitfalls` має іншу форму, привести до нього.

- [ ] **Step 9: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS. `tests/unit/comment-language.test.ts` проходить (коментарі англійською).

- [ ] **Step 10: Ручна перевірка в Electron** (за `docs/rules/renderer.md`, на ізольованій демонстраційній базі, робочу не чіпати: `tests/support/seed-demo-database.ts` дає приклад як її створити)

Run: `pnpm start`
Перевірити й записати результат: (1) «Інструменти» показує плитку, вона веде на екран, «Назад» повертає до каталогу; (2) дата за замовчуванням сьогодні, майбутні дати недоступні; (3) дата до першого надходження дає порожню таблицю, експорт неактивний; (4) на дату між двома операціями кількість збігається з журналом картки; (5) фільтр особи+дата показує частку особи; (6) перезавантаження зберігає дату й фільтри; (7) «Експортувати» створює XLSX із шапкою «Залишки на дату» і «Станом на ДД.ММ.РРРР», кнопка «Відкрити» відкриває файл; (8) на базі з операцією заднім числом з'являється попередження й воно ж у шапці файла.

- [ ] **Step 11: Commit**

```bash
git add src
git commit -m "feat(inventory): balances as of a date tool

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Статус і архітектура

**Files:**
- Modify: `docs/status.md`, `docs/architecture.md`
- Delete: `docs/superpowers/plans/2026-10-15-inventory-as-of.md` (виконаний план видаляється, `docs/superpowers/plans/README.md`)

**Interfaces:** Consumes: результат Task 1–8. Produces: оновлений опис реалізації.

- [ ] **Step 1: `docs/status.md`.** Додати абзац у стилі наявних: інструмент реалізовано, що перевірено (результати Task 8 Step 10 і гейту з кількістю тестів), що не перевірено. Не писати нічого, чого не запускали.
- [ ] **Step 2: `docs/architecture.md`.** Додати рішення в кінець таблиці рішень (наступний вільний номер): «Залишок на дату — чиста сума рухів за `operation_date`, не програвання журналу», обґрунтування: заднє число робить порядок довільним, сума від порядку не залежить; наслідок — від'ємні частки виносяться попередженням; читач майна приймає таблицю залишків, тому фільтри не дублюються. Одним реченням згадати тимчасову таблицю `balances_as_of` і що `balances` не змінюється.
- [ ] **Step 3: Прибрати план.** `git rm docs/superpowers/plans/2026-10-15-inventory-as-of.md`.
- [ ] **Step 4: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add docs
git commit -m "docs: status and architecture for the as-of-date tool

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

## Self-Review

**Spec coverage.** Дата `operation_date` включно — Task 2, 4 (тест межі). Чиста сума — Task 2. Від'ємні частки — Task 4 (перелік), 6 (шапка файла), 8 (екран). Вартість за поточною ціною — Task 4 (читач) і Task 6 (примітка). Стан експлуатації на дату — Task 4 (`today: () => asOf`, тест). Реквізити картки поточні — читач не змінюється. Картки без частки на дату — Task 3 (`IN (SELECT …)`), Task 4 (тест). Дата ≤ сьогодні й календарна — Task 6. Ті самі фільтри — Task 3 (одна реалізація). Екран, експорт, адреса, «Назад», каталог — Task 8. IPC зі `z.strictObject` і перевіркою відправника — Task 7. Спека й довідка — Task 1, 8. Прогалин не знайдено.

**Відхилення від затвердженого дизайну, які Task 1 фіксує в документах:** (1) від'ємні частки не рядками таблиці, а переліком попереджень — через збережену семантику читача `> 0`; (2) екран у фічі `inventory`, а не в новій фічі — щоб не розширювати публічний API фічі; (3) джерело залишків — параметр таблиці в читачі, а не CTE.

**Узгодженість типів.** `InventoryAsOfReader.search/listForExport/contradictions` (Task 4) викликаються з тими самими сигнатурами в Task 6. `InventoryExportEdition` (Task 5) створюється в `asOfEdition` (Task 6) з тими самими полями. `InventoryAsOfSearchRequest` спершу локальний (Task 6), потім із контракту (Task 7), назва та форма збігаються. `InventoryAsOfPageDto` (Task 4) повертається каналом `searchAsOf` (Task 7) і читається хуком (Task 8).

**Review Focus → тести.** Межа включно — Task 4 («includes an operation dated exactly…»). Заднє число — Task 4 («reports a share the journal leaves negative…»). Картки без частки — Task 4 («leaves out a card…»). Неправильна дата — Task 6 (три кейси). Тимчасова таблиця — Task 4 («leaves no temporary table…» і кейс помилки).
