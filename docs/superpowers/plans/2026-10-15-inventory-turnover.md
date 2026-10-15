# Оборотна відомість за період — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Додати в «Інструменти» екран «Оборотна відомість»: для кожного інвентарного номера в розрізі тримача — залишок на початок, надійшло, вибуло, залишок на кінець; таблиця на екрані й експорт у XLSX.

**Architecture:** Чиста доменна функція `turnoverOf` бере проведені операції й межі періоду, використовує наявні `historicalOperationDeltas` і `netBalancesOf` (одна арифметика п'яти механізмів) і повертає обороти по тримачах та залишки-частки на початок і кінець. Читач `SqliteInventoryTurnoverReader` відбирає картки тим самим кодом фільтрів, що список майна, накладає фільтри місця й особи на рядки-тримачі й оцінює вартість (початок і кінець — розподілом `allocateLineValue` по частках, надійшло й вибуло — `calculateLineTotal`). Екран і use cases живуть у фічі/папці `inventory`, як «Залишки на дату».

**Tech Stack:** TypeScript, better-sqlite3 (сирий SQL), Zod 4, Vitest (тільки бекенд), React 19, Ant Design 6, TanStack Router/Query, `write-excel-file` (уже підключений).

**Spec:** `docs/superpowers/specs/2026-10-15-inventory-turnover-design.md`

## Global Constraints

- Цілі числа: кількість × 1000, гроші в копійках. Ніякої арифметики з плаваючою крапкою в `domain`, `application`, `infrastructure`.
- Журнал — істина; `balances` не читається й не змінюється. Нова арифметика рухів не з'являється: лише `historicalOperationDeltas` і `netBalancesOf`.
- Кількість сумується лише в межах одного інвентарного номера (§8.1); підсумковий рядок містить кількість позицій і суми в гривнях.
- Транзакцію відкриває use case; тут усе читання, без транзакцій.
- Кожен IPC-канал: власний контракт, `z.strictObject`, перевірка відправника (дає `createHandle`). Нові коди збоїв: `TURNOVER_PERIOD_INVALID`, `TURNOVER_PERIOD_REVERSED`, `TURNOVER_PERIOD_IN_FUTURE` (додати в `PublicErrorCode`). Збій журналу — наявні `INCONSISTENT_JOURNAL`, `BALANCE_QUANTITY_OUT_OF_RANGE`.
- Весь користувацький текст українською, коментарі в коді англійською (цитати користувацького тексту в «…»; `tests/unit/comment-language.test.ts` це перевіряє). Експортований модуль має англійський інтерфейсний коментар перед тілом.
- Ліцензії: нових залежностей немає. Нових глобальних `utils/helpers/common` немає.
- Renderer без автотестів: перевірка TypeScript, ESLint і ручним проходом. Бекенд — Vitest.
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test`.
- Коміти завершуються рядком `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Перед кодом у зоні прочитати `docs/rules/backend.md` (бекенд) або `docs/rules/renderer.md` (renderer).

## Review Focus

- Операція з датою рівно початку й рівно кінця входить до періоду; день перед початком — до залишку на початок; день після кінця не враховується ніде.
- Введення в експлуатацію й повернення на зберігання в межах одного тримача не дають ані «надійшло», ані «вибуло».
- Передача між двома тримачами дає однакові суми: «надійшло» одному й «вибуло» іншому; рівність «початок + надійшло − вибуло = кінець» виконується в кількості для кожного рядка.
- Операція заднім числом дає від'ємний початок чи кінець: рядок лишається з від'ємною кількістю, вартість «—» і позначкою «Суперечливі дати операцій»; підсумок гривень не падає й не рахує «—» нулем у позначці.
- Перевернутий, майбутній чи некалендарний період — типізована відмова до читання й до діалогу вибору файла; порожня вибірка не відкриває діалог.

---

### Task 1: Специфікація

**Files:**
- Modify: `docs/spec.md` (нова частина в кінці §8.8, перед `### 8.9. Довідка`; новий рядок 63 у таблиці рішень)

**Interfaces:** Consumes: нічого. Produces: тексти, на які посилаються довідка й коментарі.

- [ ] **Step 1: Додати підрозділ.** У `docs/spec.md` перед рядком `### 8.9. Довідка` вставити:

```markdown
**Оборотна відомість.** Адреса `/tools/turnover`; кнопка «Назад» веде до каталогу. Для кожного інвентарного номера в розрізі тримача (місце зберігання + відповідальна особа; частки різних дат одного тримача згорнуто) звіт показує залишок на початок, «надійшло», «вибуло» і залишок на кінець — кількість і вартість. Період обирається двома датами: початок і кінець включно, початок не пізніший за кінець, кінець не пізніший за сьогодні; за замовчуванням від першого числа поточного місяця до сьогодні. Період і фільтри зберігаються в параметрах адреси.

Залишок на початок — стан за проведеними операціями з `operation_date` раніше за початок, залишок на кінець — за операціями з датою не пізнішою за кінець (§4.6). «Надійшло» й «вибуло» рахуються по кожній проведеній операції періоду окремо: чистий рух тримача за всіма його частками, додатний іде в «надійшло», від'ємний у «вибуло». Передача між тримачами — «надійшло» отримувачу й «вибуло» відправнику; надходження ззовні — «надійшло», списання й передача іншій частині — «вибуло». Введення в експлуатацію й повернення на зберігання не змінюють кількість у тримача й в оборот не входять. Тому залишок на кінець у кількості завжди дорівнює залишку на початок плюс «надійшло» мінус «вибуло».

Вартість — кількість × поточна ціна картки (історії цін немає). Залишки на початок і кінець розподіляються між частками так само, як у списку майна, і збігаються із «Залишками на дату» до копійки; «надійшло» й «вибуло» оцінюються окремо по тримачу, тому в гривнях рівність може розійтися на копійку-дві; файл це зазначає приміткою. Кількість не сумується між різними номерами (§8.1): останній рядок містить кількість позицій і суми в гривнях по чотирьох колонках вартості.

До звіту входять тримачі, у яких ненульовий початок, «надійшло», «вибуло» або кінець. Фільтри: пошук, книга й аркуш, категорія, документ, стан картки; місце й особа відбирають рядки-тримачі, а не картки; стану експлуатації немає. Якщо початок або кінець тримача від'ємний (операцію внесено заднім числом), рядок лишається з від'ємною кількістю, вартість показує «—», а в колонці «Примітка» стоїть «Суперечливі дати операцій».

Експорт записує ту саму таблицю у `.xlsx` (§8.2): шапка «Оборотна відомість», рядок «Період: ДД.ММ.РРРР — ДД.ММ.РРРР», застосовані фільтри, примітки про поточну ціну й заокруглення; два рівні (рядок картки з підсумком і рядки тримачів; картка з одним тримачем — одним рядком). Ім'я файла починається словами «Оборотна відомість ДД.ММ.РРРР — ДД.ММ.РРРР». Порожня вибірка не експортується.

### 8.9. Довідка
```

(Рядок `### 8.9. Довідка` лишається один: вставка його замінює.)

- [ ] **Step 2: Рядок рішення.** У таблиці рішень після рядка `| 62  |` додати:

```markdown
| 63  | Оборотна відомість                                 | Рух тримача за операцію — чиста сума по всіх його частках: додатна — «надійшло», від'ємна — «вибуло»; початок і кінець — чиста сума рухів до відповідної дати | Одна арифметика п'яти механізмів; введення в експлуатацію не змінює кількість у тримача; рівність початок + рух = кінець у кількості виконується за побудовою |
```

- [ ] **Step 3: Commit**

```bash
git add docs/spec.md
git commit -m "docs(spec): inventory turnover statement

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Домен — обороти по тримачах

**Files:**
- Create: `src/domain/inventory/turnover.ts`
- Test: `tests/unit/turnover.test.ts`

**Interfaces:**
- Consumes: `historicalOperationDeltas`, `netBalancesOf`, `RecordedMovement`, `BalanceSnapshot`, `BalanceQuantityRangeError`, `InconsistentJournalError` з `src/domain/operations/balance-stages.ts`; `Holder` з `src/domain/inventory/inventory.ts`.
- Produces:

```ts
export type HolderTurnover = {
  readonly inventoryItemId: string;
  readonly holder: Holder;
  readonly openingMilli: number;
  readonly receivedMilli: number;
  readonly issuedMilli: number; // positive: how much left the holder
  readonly closingMilli: number;
};
export type TurnoverStatement = {
  readonly holders: readonly HolderTurnover[];
  readonly openingShares: readonly BalanceSnapshot[];
  readonly closingShares: readonly BalanceSnapshot[];
};
export function turnoverOf(input: {
  readonly operations: readonly RecordedMovement[];
  readonly periodStart: string;
  readonly periodEnd: string;
}): Result<TurnoverStatement, InconsistentJournalError | BalanceQuantityRangeError>;
```

- [ ] **Step 1: Write the failing tests.** Створити `tests/unit/turnover.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { turnoverOf } from '../../src/domain/inventory/turnover';
import type { RecordedMovement } from '../../src/domain/operations/balance-stages';

const warehouse = { locationId: 'warehouse', personId: null };
const unit = { locationId: 'unit', personId: 'p-1' };

function movement(input: {
  id: string;
  primitive: RecordedMovement['primitive'];
  date: string;
  quantityMilli: number;
  source?: RecordedMovement['source'];
  destination?: RecordedMovement['destination'];
}): RecordedMovement {
  return {
    id: input.id,
    primitive: input.primitive,
    operationDate: input.date,
    source: input.source ?? (input.primitive === 'INCOMING' ? null : warehouse),
    destination: input.destination ?? (input.primitive === 'OUTGOING' ? null : warehouse),
    lines: [{ inventoryItemId: 'A', quantityMilli: input.quantityMilli, servedSince: null }],
  };
}

const receipt = (date: string, quantityMilli: number, id = `receipt-${date}`) =>
  movement({ id, primitive: 'INCOMING', date, quantityMilli });
const writeOff = (date: string, quantityMilli: number, id = `write-off-${date}`) =>
  movement({ id, primitive: 'OUTGOING', date, quantityMilli });

function statement(operations: RecordedMovement[], periodStart = '2026-03-01', periodEnd = '2026-03-31') {
  const result = turnoverOf({ operations, periodStart, periodEnd });
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

const rowOf = (holders: ReturnType<typeof statement>['holders'], locationId: string) =>
  holders.find((row) => row.holder.locationId === locationId);

describe('turnover of holders over a period', () => {
  it('gives the sender an issue and the receiver a receipt for a transfer, and balances each row', () => {
    const result = statement([
      receipt('2026-01-01', 5000),
      movement({
        id: 'transfer',
        primitive: 'TRANSFER',
        date: '2026-03-05',
        quantityMilli: 2000,
        source: warehouse,
        destination: unit,
      }),
    ]);

    expect(rowOf(result.holders, 'warehouse')).toMatchObject({
      openingMilli: 5000,
      receivedMilli: 0,
      issuedMilli: 2000,
      closingMilli: 3000,
    });
    expect(rowOf(result.holders, 'unit')).toMatchObject({
      openingMilli: 0,
      receivedMilli: 2000,
      issuedMilli: 0,
      closingMilli: 2000,
    });
    for (const row of result.holders) {
      expect(row.closingMilli).toBe(row.openingMilli + row.receivedMilli - row.issuedMilli);
    }
  });

  it('gives commissioning inside one holder no turnover but splits its closing shares', () => {
    const result = statement([
      receipt('2026-01-01', 3000),
      movement({ id: 'commission', primitive: 'COMMISSION', date: '2026-03-10', quantityMilli: 1000 }),
    ]);

    expect(rowOf(result.holders, 'warehouse')).toMatchObject({
      openingMilli: 3000,
      receivedMilli: 0,
      issuedMilli: 0,
      closingMilli: 3000,
    });
    expect(result.openingShares).toHaveLength(1);
    expect(result.closingShares.map((share) => [share.servedSince, share.quantityMilli])).toEqual([
      [null, 2000],
      ['2026-03-10', 1000],
    ]);
  });

  it('counts the first and last day in the period, the day before in the opening and the day after nowhere', () => {
    const result = statement([
      receipt('2026-02-28', 1000, 'before'),
      receipt('2026-03-01', 2000, 'first-day'),
      receipt('2026-03-31', 4000, 'last-day'),
      receipt('2026-04-01', 8000, 'after'),
    ]);

    expect(rowOf(result.holders, 'warehouse')).toMatchObject({
      openingMilli: 1000,
      receivedMilli: 6000,
      issuedMilli: 0,
      closingMilli: 7000,
    });
  });

  it('nets each operation on its own, so a receipt and a write-off in one period are both shown', () => {
    const result = statement([receipt('2026-03-02', 5000), writeOff('2026-03-03', 3000)]);

    expect(rowOf(result.holders, 'warehouse')).toMatchObject({
      openingMilli: 0,
      receivedMilli: 5000,
      issuedMilli: 3000,
      closingMilli: 2000,
    });
  });

  it('keeps a negative opening and closing when a write-off was dated before any receipt', () => {
    const result = statement([writeOff('2026-02-01', 2000)]);

    expect(rowOf(result.holders, 'warehouse')).toMatchObject({
      openingMilli: -2000,
      receivedMilli: 0,
      issuedMilli: 0,
      closingMilli: -2000,
    });
  });

  it('drops a holder whose figures are all zero', () => {
    const result = statement([receipt('2026-01-01', 1000), writeOff('2026-01-02', 1000)]);

    expect(result.holders).toEqual([]);
  });

  it('refuses a movement without lines as an inconsistent journal', () => {
    const empty = { ...receipt('2026-03-02', 1000, 'empty'), lines: [] };

    expect(turnoverOf({ operations: [empty], periodStart: '2026-03-01', periodEnd: '2026-03-31' })).toMatchObject({
      ok: false,
      error: { code: 'INCONSISTENT_JOURNAL', operationId: 'empty' },
    });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm vitest run tests/unit/turnover.test.ts`
Expected: FAIL — модуль `turnover` не існує.

- [ ] **Step 3: Implement.** Створити `src/domain/inventory/turnover.ts`:

```ts
import { err, ok, type Result } from '../result';
import {
  historicalOperationDeltas,
  netBalancesOf,
  type BalanceQuantityRangeError,
  type BalanceSnapshot,
  type InconsistentJournalError,
  type RecordedMovement,
} from '../operations/balance-stages';
import type { Holder } from './inventory';

/** What one holder had, received, issued and had left for one inventory number over a period. */
export type HolderTurnover = {
  readonly inventoryItemId: string;
  readonly holder: Holder;
  readonly openingMilli: number;
  readonly receivedMilli: number;
  /** Positive: how much left the holder. */
  readonly issuedMilli: number;
  readonly closingMilli: number;
};

export type TurnoverStatement = {
  readonly holders: readonly HolderTurnover[];
  /** Shares as of the end of the day before the period starts. */
  readonly openingShares: readonly BalanceSnapshot[];
  /** Shares as of the end of the last day of the period. */
  readonly closingShares: readonly BalanceSnapshot[];
};

type Figures = {
  inventoryItemId: string;
  holder: Holder;
  openingMilli: number;
  receivedMilli: number;
  issuedMilli: number;
  closingMilli: number;
};

function holderIdentity(inventoryItemId: string, holder: Holder): string {
  return JSON.stringify([inventoryItemId, holder.locationId, holder.personId]);
}

function rangeError(inventoryItemId: string, holder: Holder): BalanceQuantityRangeError {
  return {
    code: 'BALANCE_QUANTITY_OUT_OF_RANGE',
    message: 'Кількість залишку перевищує безпечний числовий діапазон',
    inventoryItemId,
    holder,
    servedSince: null,
  };
}

/**
 * Turnover of every holder over `[periodStart, periodEnd]` (calendar dates, both inclusive) from
 * the posted operations: opening is the net balance of operations dated before the start, closing
 * the net balance of operations dated up to the end, and each operation inside the period moves a
 * holder by its net quantity over all of the holder's shares — positive is received, negative is
 * issued. A move between shares of one holder (commissioning, returning to storage) nets to zero
 * and is no turnover. Because closing and opening are sums over the same operations plus the
 * period's, `closing = opening + received − issued` holds for every row by construction. A
 * negative opening or closing (operations entered with back dates) is returned as is. Holders
 * whose four figures are all zero are left out.
 */
export function turnoverOf(input: {
  readonly operations: readonly RecordedMovement[];
  readonly periodStart: string;
  readonly periodEnd: string;
}): Result<TurnoverStatement, InconsistentJournalError | BalanceQuantityRangeError> {
  const { operations, periodStart, periodEnd } = input;
  const upToEnd = operations.filter((operation) => operation.operationDate <= periodEnd);
  const before = upToEnd.filter((operation) => operation.operationDate < periodStart);
  const inPeriod = upToEnd.filter((operation) => operation.operationDate >= periodStart);

  const opening = netBalancesOf(before);
  if (!opening.ok) return opening;
  const closing = netBalancesOf(upToEnd);
  if (!closing.ok) return closing;

  const figures = new Map<string, Figures>();
  const figuresOf = (inventoryItemId: string, holder: Holder): Figures => {
    const identity = holderIdentity(inventoryItemId, holder);
    let found = figures.get(identity);
    if (found === undefined) {
      found = {
        inventoryItemId,
        holder,
        openingMilli: 0,
        receivedMilli: 0,
        issuedMilli: 0,
        closingMilli: 0,
      };
      figures.set(identity, found);
    }
    return found;
  };
  const add = (
    row: Figures,
    field: 'openingMilli' | 'receivedMilli' | 'issuedMilli' | 'closingMilli',
    amountMilli: number,
  ): BalanceQuantityRangeError | null => {
    const sum = row[field] + amountMilli;
    if (!Number.isSafeInteger(sum)) return rangeError(row.inventoryItemId, row.holder);
    row[field] = sum;
    return null;
  };

  for (const share of opening.value) {
    const failure = add(figuresOf(share.inventoryItemId, share.holder), 'openingMilli', share.quantityMilli);
    if (failure) return err(failure);
  }
  for (const share of closing.value) {
    const failure = add(figuresOf(share.inventoryItemId, share.holder), 'closingMilli', share.quantityMilli);
    if (failure) return err(failure);
  }
  for (const operation of inPeriod) {
    const deltas = historicalOperationDeltas(operation);
    if (!deltas.ok) return deltas;
    const netByHolder = new Map<string, { inventoryItemId: string; holder: Holder; netMilli: number }>();
    for (const delta of deltas.value) {
      const identity = holderIdentity(delta.inventoryItemId, delta.holder);
      const current = netByHolder.get(identity) ?? {
        inventoryItemId: delta.inventoryItemId,
        holder: delta.holder,
        netMilli: 0,
      };
      current.netMilli += delta.quantityDeltaMilli;
      if (!Number.isSafeInteger(current.netMilli)) {
        return err(rangeError(delta.inventoryItemId, delta.holder));
      }
      netByHolder.set(identity, current);
    }
    for (const { inventoryItemId, holder, netMilli } of netByHolder.values()) {
      if (netMilli === 0) continue;
      const failure =
        netMilli > 0
          ? add(figuresOf(inventoryItemId, holder), 'receivedMilli', netMilli)
          : add(figuresOf(inventoryItemId, holder), 'issuedMilli', -netMilli);
      if (failure) return err(failure);
    }
  }

  const holders = [...figures.entries()]
    .filter(
      ([, row]) =>
        row.openingMilli !== 0 ||
        row.receivedMilli !== 0 ||
        row.issuedMilli !== 0 ||
        row.closingMilli !== 0,
    )
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, row]) => row);
  return ok({ holders, openingShares: opening.value, closingShares: closing.value });
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm vitest run tests/unit/turnover.test.ts`
Expected: PASS (7 тестів).

- [ ] **Step 5: Commit**

```bash
git add src/domain/inventory/turnover.ts tests/unit/turnover.test.ts
git commit -m "feat(domain): turnover of holders over a period

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Спільна шапка експорту

**Files:**
- Create: `src/application/inventory/inventory-export-heading.ts`
- Modify: `src/application/inventory/inventory-export.ts`
- Modify: `src/application/inventory/inventory-as-of.ts` (прибрати локальний `formatDateLabel`)

**Interfaces:**
- Consumes: `ReferenceQuery`, `DocumentQueries`, `InventoryFilters`.
- Produces: `describeInventoryFilters(input: { filters: InventoryFilters; references: ReferenceQuery; documents: Pick<DocumentQueries, 'list'> }): Promise<Result<readonly string[], InventoryFailure>>` (рядки шапки з назвами застосованих фільтрів, включно з рядком `Стан: …`); `holderFilterSuffix(filters: InventoryFilters, references: ReferenceQuery): Promise<Result<string, InventoryFailure>>` (` — <назви>` або порожній рядок); `formatDateLabel(calendarDate: string): string` (`YYYY-MM-DD` → `ДД.ММ.РРРР`).

Це рефакторинг без зміни поведінки: тести `tests/unit/inventory-export.test.ts` і `tests/unit/inventory-as-of.test.ts` — страховка; нових не потрібно.

- [ ] **Step 1: Створити модуль.** `src/application/inventory/inventory-export-heading.ts`:

```ts
import type { Result } from '../../domain/result';
import { ok } from '../../domain/result';
import type { DocumentDto } from '../../shared/documents/contract';
import type { DocumentQueries } from '../documents/document-queries';
import type { ReferenceQuery } from '../references/reference-query';
import type { InventoryFailure } from './failures';
import type { InventoryFilters } from './ports';

const stateHeadingLabels = {
  ACTIVE: 'активні',
  ARCHIVED: 'архівні',
  ALL: 'усі',
} as const;

const serviceStateHeadingLabels = {
  STORED: 'на зберіганні',
  PARTIAL: 'частково в експлуатації',
  IN_SERVICE: 'в експлуатації',
} as const;

/** The same label the document field and the filter chip show (§8.2). */
function documentHeadingLabel(
  document: Pick<DocumentDto, 'documentTypeName' | 'number' | 'documentDate'>,
): string {
  const label = `${document.documentTypeName} · ${document.number ?? 'Без номера'}`;
  return document.documentDate ? `${label} · ${document.documentDate}` : label;
}

/** `2026-03-10` → `10.03.2026`. */
export function formatDateLabel(calendarDate: string): string {
  const [year, month, day] = calendarDate.split('-');
  return `${day}.${month}.${year}`;
}

/**
 * The heading lines every inventory spreadsheet shares: one line per applied filter, named by the
 * reference it points at, then the state line. A filter whose reference is gone adds no line.
 * Fails only with what reading the references or documents fails with.
 */
export async function describeInventoryFilters(input: {
  readonly filters: InventoryFilters;
  readonly references: ReferenceQuery;
  readonly documents: Pick<DocumentQueries, 'list'>;
}): Promise<Result<readonly string[], InventoryFailure>> {
  const { filters, references, documents } = input;
  const lines: string[] = [];
  if (filters.bookId) {
    const book = await references.get('ACCOUNTING_BOOK', filters.bookId);
    if (!book.ok) return book;
    if (book.value) {
      lines.push(`Книга обліку: ${book.value.name}`);
    }
  }
  if (filters.sheet) {
    lines.push(`Аркуш: ${filters.sheet}`);
  }
  if (filters.categoryId) {
    const category = await references.get('INVENTORY_CATEGORY', filters.categoryId);
    if (!category.ok) return category;
    if (category.value) {
      lines.push(`Категорія: ${category.value.name}`);
    }
  }
  if (filters.locationId) {
    const location = await references.get('LOCATION', filters.locationId);
    if (!location.ok) return location;
    if (location.value) {
      lines.push(`Місце зберігання: ${location.value.name}`);
    }
  }
  if (filters.personId) {
    const person = await references.get('RESPONSIBLE_PERSON', filters.personId);
    if (!person.ok) return person;
    if (person.value) {
      lines.push(`Відповідальна особа: ${person.value.name}`);
    }
  }
  if (filters.documentId) {
    const page = await documents.list({
      query: '',
      ids: [filters.documentId],
      limit: 1,
      offset: 0,
    });
    if (!page.ok) return page;
    const document = page.value.items[0];
    if (document) {
      lines.push(`Документ: ${documentHeadingLabel(document)}`);
    }
  }
  lines.push(`Стан: ${stateHeadingLabels[filters.state ?? 'ACTIVE']}`);
  if (filters.serviceState) {
    lines.push(`Експлуатація: ${serviceStateHeadingLabels[filters.serviceState]}`);
  }
  return ok(lines);
}

/** ` — <place>, <person>` for the holder filters that name something, or an empty string. */
export async function holderFilterSuffix(
  filters: InventoryFilters,
  references: ReferenceQuery,
): Promise<Result<string, InventoryFailure>> {
  const names: string[] = [];
  if (filters.locationId) {
    const location = await references.get('LOCATION', filters.locationId);
    if (!location.ok) return location;
    if (location.value) {
      names.push(location.value.name);
    }
  }
  if (filters.personId) {
    const person = await references.get('RESPONSIBLE_PERSON', filters.personId);
    if (!person.ok) return person;
    if (person.value) {
      names.push(person.value.name);
    }
  }
  return ok(names.length > 0 ? ` — ${names.join(', ')}` : '');
}
```

- [ ] **Step 2: Перевести `InventoryExport`.** У `inventory-export.ts`:
  - видалити `stateHeadingLabels`, `serviceStateHeadingLabels`, `documentHeadingLabel`, приватні `resolveHolderFilterNames` і `DocumentDto`-імпорт, якщо став зайвим;
  - додати `import { describeInventoryFilters, holderFilterSuffix } from './inventory-export-heading';`;
  - `suggestFileName` замінити на:

```ts
  private async suggestFileName(
    filters: InventoryFilters,
  ): Promise<Result<string, InventoryFailure>> {
    const suffix = await holderFilterSuffix(filters, this.references);
    if (!suffix.ok) return suffix;
    return ok(this.edition.fileName({ holderSuffix: suffix.value, now: this.now() }));
  }
```

  - `buildHeading` замінити на:

```ts
  private async buildHeading(
    filters: InventoryFilters,
  ): Promise<Result<readonly string[], InventoryFailure>> {
    const described = await describeInventoryFilters({
      filters,
      references: this.references,
      documents: this.documents,
    });
    if (!described.ok) return described;
    return ok([this.edition.title, ...described.value, ...this.edition.closingLines(this.now())]);
  }
```

- [ ] **Step 3: Прибрати дублікат дати.** У `inventory-as-of.ts` видалити локальну `formatDateLabel` і додати `import { formatDateLabel } from './inventory-export-heading';`.

- [ ] **Step 4: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm vitest run tests/unit/inventory-export.test.ts tests/unit/inventory-as-of.test.ts`
Expected: PASS без змін у результатах (прибрати зайві імпорти, якщо лінтер скаржиться).

- [ ] **Step 5: Commit**

```bash
git add src/application/inventory
git commit -m "refactor(inventory): share filter heading lines and holder file-name suffix

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Читання відомості — контракт, порт, адаптер

**Files:**
- Modify: `src/shared/inventory/contract.ts` (DTO; канали додає Task 6)
- Modify: `src/application/inventory/ports.ts` (порт `InventoryTurnoverReader`)
- Modify: `src/infrastructure/database/inventory/sqlite-inventory-reader.ts` (метод `cardsMatching`)
- Create: `src/infrastructure/database/inventory/sqlite-inventory-turnover-reader.ts`
- Test: `tests/integration/inventory-turnover.test.ts`

**Interfaces:**
- Consumes: `turnoverOf` (Task 2); `SqliteOperationJournal.readPostedUpTo`; `allocateLineValue`, `calculateLineTotal` з `src/domain/inventory/inventory.ts`; `InventoryAsOfReadFailure` (ports.ts); `readCatalogOrFailure`.
- Produces (shared):

```ts
export type InventoryTurnoverFiguresDto = {
  readonly openingMilli: number; readonly receivedMilli: number;
  readonly issuedMilli: number;  readonly closingMilli: number;
  readonly openingValueMinor: number | null;   // null: negative balance, not valued
  readonly receivedValueMinor: number;
  readonly issuedValueMinor: number;
  readonly closingValueMinor: number | null;
};
export type InventoryTurnoverHolderDto = InventoryTurnoverFiguresDto & {
  readonly locationId: string; readonly locationName: string;
  readonly personId: string | null; readonly personName: string | null;
  readonly hasContradiction: boolean;
};
export type InventoryTurnoverItemDto = {
  readonly inventoryItemId: string; readonly inventoryNumber: string; readonly name: string;
  readonly unit: string; readonly unitPriceMinor: number;
  readonly figures: InventoryTurnoverFiguresDto;   // sum over the shown holders; null values count as 0
  readonly hasContradiction: boolean;
  readonly holders: readonly InventoryTurnoverHolderDto[];
};
export type InventoryTurnoverDto = {
  readonly items: readonly InventoryTurnoverItemDto[];
  readonly totals: {
    readonly positionCount: number;
    readonly openingValueMinor: number; readonly receivedValueMinor: number;
    readonly issuedValueMinor: number;  readonly closingValueMinor: number;
  };
  readonly hasContradiction: boolean;
};
```

- Produces (application port):

```ts
export type InventoryTurnoverFilters = Omit<InventoryFilters, 'serviceState'>;
export type InventoryTurnoverPeriod = { readonly from: string; readonly to: string };
export type InventoryTurnoverCard = {
  readonly id: string; readonly inventoryNumber: string; readonly name: string;
  readonly unit: string; readonly unitPriceMinor: number;
};
export interface InventoryTurnoverReader {
  statement(input: { filters: InventoryTurnoverFilters; period: InventoryTurnoverPeriod }):
    Result<InventoryTurnoverDto, InventoryAsOfReadFailure>;
}
```

- [ ] **Step 1: Типи контракту й порт.** Додати в `contract.ts` після `InventoryAsOfPageDto` шість типів з блоку «Produces (shared)» вище (з інтерфейсними коментарями англійською: `null` у `openingValueMinor`/`closingValueMinor` — від'ємний залишок, вартість не оцінюється). У `ports.ts` після `InventoryAsOfReader` додати чотири типи з блоку «Produces (application port)» (імпортувати `InventoryTurnoverDto` з контракту) і коментар: `statement` відбирає картки фільтрами картки, фільтри `locationId`/`personId` відбирають рядки-тримачі.

- [ ] **Step 2: Write the failing integration tests.** Створити `tests/integration/inventory-turnover.test.ts`. Фікстура така сама, як у `tests/integration/inventory-as-of.test.ts` (скопіювати `fixture()` з функцією `post`, типом `Side`, посиланнями на `seedConfiguration`, додатковим типом операції `commissioning`, двома місцями, особою `p-1`, двома картками `A` (ціна 100) і `B` (ціна 250)), але читачі — `new SqliteInventoryTurnoverReader(sqlite)` і `new SqliteInventoryAsOfReader(sqlite, clock)`. Додати допоміжні:

```ts
function statement(
  reader: SqliteInventoryTurnoverReader,
  period: { from: string; to: string },
  filters: Partial<InventoryTurnoverFilters> = {},
) {
  const result = reader.statement({ filters: { query: '', state: 'ALL', ...filters }, period });
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}
const holderOf = (item: InventoryTurnoverDto['items'][number] | undefined, locationId: string) =>
  item?.holders.find((holder) => holder.locationId === locationId);
```

і кейси:

```ts
it('shows opening, received, issued and closing per holder with their values', () => {
  const { reader, post, warehouse, unit } = fixture();   // `reader` is the turnover reader here
  post({ type: 'opening', date: '2026-01-01', source: null, destination: warehouse, lines: [{ item: 'A', quantityMilli: 5000 }] });
  post({ type: 'issue-to-unit', date: '2026-03-05', source: warehouse, destination: unit, lines: [{ item: 'A', quantityMilli: 2000 }] });

  const result = statement(reader, { from: '2026-03-01', to: '2026-03-31' });

  expect(holderOf(result.items[0], 'loc-1')).toMatchObject({
    openingMilli: 5000, receivedMilli: 0, issuedMilli: 2000, closingMilli: 3000,
    openingValueMinor: 500, receivedValueMinor: 0, issuedValueMinor: 200, closingValueMinor: 300,
    hasContradiction: false,
  });
  expect(holderOf(result.items[0], 'loc-2')).toMatchObject({
    openingMilli: 0, receivedMilli: 2000, issuedMilli: 0, closingMilli: 2000,
    receivedValueMinor: 200, closingValueMinor: 200,
  });
  expect(result.items[0]?.figures).toMatchObject({ openingMilli: 5000, receivedMilli: 2000, issuedMilli: 2000, closingMilli: 5000 });
  expect(result.totals).toMatchObject({ positionCount: 1, openingValueMinor: 500, receivedValueMinor: 200, issuedValueMinor: 200, closingValueMinor: 500 });
});

it('gives commissioning no turnover', ...);   // opening 3000 to warehouse, commissioning 1000 inside the period: received/issued 0, closing 3000
it('puts the first and the last day in the period', ...);  // receipts on 2026-02-28, 03-01, 03-31, 04-01
it('selects holder rows, not cards, by the place and person filters', ...);
  // A split warehouse/unit; filter personId 'p-1' → only the unit row, item.figures sums only that row; locationId 'loc-1' → warehouse row only
it('leaves out a card with no figures in the period', ...);  // item B never moved → absent
it('keeps a negative balance as a row with no value and a contradiction mark', ...);
  // write-off dated 2026-02-01 w/o receipt: opening/closing -2000, openingValueMinor/closingValueMinor null, hasContradiction true, totals.hasContradiction true, totals.openingValueMinor 0
it('filters cards by name and by archived state', ...);
it('values opening and closing exactly as the as-of read does', ...);
  // two holders, shares with a commissioning; for each of 'loc-1' and 'loc-2' compare the holder's openingValueMinor with asOf(from − 1 day) and closingValueMinor with asOf(to) `holderValueMinor` of the same person/location filter (use SqliteInventoryAsOfReader.search with `locationId`)
it('values received and issued per holder independently of the allocation', ...);
  // price 333, receive 1000 milli in two holders over the period → each receivedValueMinor === calculateLineTotal result 333 (no allocation)
it('returns a typed failure for a journal row without lines', ...);
```

Кожен кейс написати повністю за зразком першого (розставити `post`, перевірити поля). Кейс «as-of» використовує друге дзеркальне створення `SqliteInventoryAsOfReader(sqlite, clock)` з тієї ж бази.

- [ ] **Step 3: Run to verify it fails**

Run: `pnpm vitest run tests/integration/inventory-turnover.test.ts`
Expected: FAIL — модуль `sqlite-inventory-turnover-reader` не існує.

- [ ] **Step 4: Метод вибору карток.** У `sqlite-inventory-reader.ts` додати публічний метод (після `listForExport`):

```ts
  /**
   * The cards the card-level filters select — search text, book and sheet, category, document and
   * state — in inventory-number order, with no balance condition: a card with nothing left may
   * still have turned over in a period. Holder and service filters are not read. A storage error
   * is thrown; the caller wraps the read.
   */
  public cardsMatching(
    filters: Pick<
      InventorySearchRequest,
      'query' | 'bookId' | 'categoryId' | 'sheet' | 'documentId' | 'state'
    >,
  ): InventoryTurnoverCard[] {
    const { where, parameters } = this.buildInventoryFilter(filters);
    return this.sqlite
      .prepare(
        `SELECT inventory_items.id AS id,
                inventory_items.inventory_number AS inventoryNumber,
                inventory_items.name AS name,
                inventory_items.unit AS unit,
                inventory_items.unit_price_minor AS unitPriceMinor
         FROM inventory_items
         ${where}
         ORDER BY inventory_items.inventory_number, inventory_items.id`,
      )
      .all(...parameters) as InventoryTurnoverCard[];
  }
```

(імпортувати тип `InventoryTurnoverCard` з `ports`).

- [ ] **Step 5: Implement the adapter.** Створити `sqlite-inventory-turnover-reader.ts`:

```ts
import type BetterSqlite3 from 'better-sqlite3';
import type {
  InventoryAsOfReadFailure,
  InventoryTurnoverCard,
  InventoryTurnoverFilters,
  InventoryTurnoverPeriod,
  InventoryTurnoverReader,
} from '../../../application/inventory/ports';
import { allocateLineValue, calculateLineTotal } from '../../../domain/inventory/inventory';
import { turnoverOf, type HolderTurnover } from '../../../domain/inventory/turnover';
import type { BalanceSnapshot } from '../../../domain/operations/balance-stages';
import { err, ok, type Result } from '../../../domain/result';
import type {
  InventoryTurnoverDto,
  InventoryTurnoverFiguresDto,
  InventoryTurnoverHolderDto,
  InventoryTurnoverItemDto,
} from '../../../shared/inventory/contract';
import { SqliteOperationJournal } from '../operations/sqlite-operation-journal';
import { CatalogValueOverflowError, readCatalogOrFailure } from '../read-or-storage-failure';
import { SqliteInventoryReader } from './sqlite-inventory-reader';

type HolderNames = { locationName: string; personName: string | null };

function holderKey(locationId: string, personId: string | null): string {
  return JSON.stringify([locationId, personId]);
}

function lineTotal(unitPriceMinor: number, quantityMilli: number): number {
  if (quantityMilli === 0) return 0;
  const total = calculateLineTotal({ unitPriceMinor, quantityMilli });
  if (!total.ok) throw new CatalogValueOverflowError();
  return total.value;
}

/** Value of every positive share by the same allocation the list uses, summed per holder. */
function allocatedValueByHolder(
  shares: readonly BalanceSnapshot[],
  unitPriceMinor: number,
): Map<string, number> {
  const positive = shares.filter((share) => share.quantityMilli > 0);
  const allocations = allocateLineValue({
    unitPriceMinor,
    holders: positive.map((share) => ({
      locationId: share.holder.locationId,
      personId: share.holder.personId,
      quantityMilli: share.quantityMilli,
    })),
  });
  if (!allocations.ok) throw new CatalogValueOverflowError();
  const byHolder = new Map<string, number>();
  positive.forEach((share, index) => {
    const key = holderKey(share.holder.locationId, share.holder.personId);
    byHolder.set(key, (byHolder.get(key) ?? 0) + (allocations.value[index]?.valueMinor ?? 0));
  });
  return byHolder;
}

function sumFigures(
  rows: readonly InventoryTurnoverFiguresDto[],
): InventoryTurnoverFiguresDto {
  const total = (pick: (row: InventoryTurnoverFiguresDto) => number): number => {
    const sum = rows.reduce((accumulator, row) => accumulator + pick(row), 0);
    if (!Number.isSafeInteger(sum)) throw new CatalogValueOverflowError();
    return sum;
  };
  return {
    openingMilli: total((row) => row.openingMilli),
    receivedMilli: total((row) => row.receivedMilli),
    issuedMilli: total((row) => row.issuedMilli),
    closingMilli: total((row) => row.closingMilli),
    openingValueMinor: total((row) => row.openingValueMinor ?? 0),
    receivedValueMinor: total((row) => row.receivedValueMinor),
    issuedValueMinor: total((row) => row.issuedValueMinor),
    closingValueMinor: total((row) => row.closingValueMinor ?? 0),
  };
}

/**
 * SQLite `InventoryTurnoverReader`: the journal's posted operations up to the end of the period
 * go through `turnoverOf`; cards come from the same filter code as the list, the holder filters
 * select holder rows, and opening and closing values use the list's allocation so they equal
 * the as-of read to the kopiyka while received and issued are valued per holder on their own.
 * `balances` is never read.
 */
export class SqliteInventoryTurnoverReader implements InventoryTurnoverReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public statement(input: {
    readonly filters: InventoryTurnoverFilters;
    readonly period: InventoryTurnoverPeriod;
  }): Result<InventoryTurnoverDto, InventoryAsOfReadFailure> {
    const read = readCatalogOrFailure({
      sqlite: this.sqlite,
      read: () => this.build(input.filters, input.period),
    });
    if (!read.ok) return read;
    return read.value;
  }

  private build(
    filters: InventoryTurnoverFilters,
    period: InventoryTurnoverPeriod,
  ): Result<InventoryTurnoverDto, InventoryAsOfReadFailure> {
    const journal = new SqliteOperationJournal({
      createId: () => {
        throw new Error('A turnover read cannot create ids');
      },
    });
    const turnover = turnoverOf({
      operations: journal.readPostedUpTo(this.sqlite, period.to),
      periodStart: period.from,
      periodEnd: period.to,
    });
    if (!turnover.ok) return err(turnover.error);

    const cards = new SqliteInventoryReader(this.sqlite).cardsMatching(filters);
    const names = this.holderNames(turnover.value.holders);
    const items: InventoryTurnoverItemDto[] = [];
    for (const card of cards) {
      const item = this.itemOf(card, turnover.value, filters, names);
      if (item !== null) items.push(item);
    }
    const figures = sumFigures(items.map((item) => item.figures));
    return ok({
      items,
      totals: {
        positionCount: items.length,
        openingValueMinor: figures.openingValueMinor ?? 0,
        receivedValueMinor: figures.receivedValueMinor,
        issuedValueMinor: figures.issuedValueMinor,
        closingValueMinor: figures.closingValueMinor ?? 0,
      },
      hasContradiction: items.some((item) => item.hasContradiction),
    });
  }

  private itemOf(
    card: InventoryTurnoverCard,
    statement: TurnoverStatement,
    filters: InventoryTurnoverFilters,
    names: Map<string, HolderNames>,
  ): InventoryTurnoverItemDto | null {
    const rows = statement.holders.filter(
      (row) =>
        row.inventoryItemId === card.id &&
        (!filters.locationId || row.holder.locationId === filters.locationId) &&
        (filters.personId === undefined ||
          (filters.personId === null
            ? row.holder.personId === null
            : row.holder.personId === filters.personId)),
    );
    if (rows.length === 0) return null;
    const openingValues = allocatedValueByHolder(
      statement.openingShares.filter((share) => share.inventoryItemId === card.id),
      card.unitPriceMinor,
    );
    const closingValues = allocatedValueByHolder(
      statement.closingShares.filter((share) => share.inventoryItemId === card.id),
      card.unitPriceMinor,
    );
    const holders = rows
      .map((row): InventoryTurnoverHolderDto => {
        const key = holderKey(row.holder.locationId, row.holder.personId);
        const label = names.get(key);
        return {
          locationId: row.holder.locationId,
          locationName: label?.locationName ?? '—',
          personId: row.holder.personId,
          personName: label?.personName ?? null,
          openingMilli: row.openingMilli,
          receivedMilli: row.receivedMilli,
          issuedMilli: row.issuedMilli,
          closingMilli: row.closingMilli,
          openingValueMinor:
            row.openingMilli < 0 ? null : row.openingMilli === 0 ? 0 : (openingValues.get(key) ?? 0),
          receivedValueMinor: lineTotal(card.unitPriceMinor, row.receivedMilli),
          issuedValueMinor: lineTotal(card.unitPriceMinor, row.issuedMilli),
          closingValueMinor:
            row.closingMilli < 0 ? null : row.closingMilli === 0 ? 0 : (closingValues.get(key) ?? 0),
          hasContradiction: row.openingMilli < 0 || row.closingMilli < 0,
        };
      })
      .sort(
        (left, right) =>
          left.locationName.localeCompare(right.locationName) ||
          (left.personName ?? '').localeCompare(right.personName ?? ''),
      );
    return {
      inventoryItemId: card.id,
      inventoryNumber: card.inventoryNumber,
      name: card.name,
      unit: card.unit,
      unitPriceMinor: card.unitPriceMinor,
      figures: sumFigures(holders),
      hasContradiction: holders.some((holder) => holder.hasContradiction),
      holders,
    };
  }

  /** Place and person names of every holder the statement mentions, by holder key. */
  private holderNames(rows: readonly HolderTurnover[]): Map<string, HolderNames> {
    const locationIds = [...new Set(rows.map((row) => row.holder.locationId))];
    const personIds = [
      ...new Set(rows.flatMap((row) => (row.holder.personId === null ? [] : [row.holder.personId]))),
    ];
    const nameById = (table: 'locations' | 'responsible_people', ids: readonly string[]) =>
      new Map(
        (
          this.sqlite
            .prepare(
              `SELECT id, name FROM ${table} WHERE id IN (SELECT value FROM json_each(?))`,
            )
            .all(JSON.stringify(ids)) as { id: string; name: string }[]
        ).map((row) => [row.id, row.name]),
      );
    const locations = nameById('locations', locationIds);
    const people = nameById('responsible_people', personIds);
    return new Map(
      rows.map((row) => [
        holderKey(row.holder.locationId, row.holder.personId),
        {
          locationName: locations.get(row.holder.locationId) ?? '—',
          personName: row.holder.personId === null ? null : (people.get(row.holder.personId) ?? null),
        },
      ]),
    );
  }
}
```

Імпорт `type TurnoverStatement` додається до імпорту з `turnover.ts`; `build` передає `turnover.value` у `itemOf`. Імена таблиць у `nameById` — закритий тип `'locations' | 'responsible_people'`, не рядок користувача.

- [ ] **Step 6: Run to verify it passes**

Run: `pnpm vitest run tests/integration/inventory-turnover.test.ts`
Expected: PASS. Якщо кейс «values opening and closing exactly as the as-of read» розходиться, це дефект розподілу (Task 4), а не тесту.

- [ ] **Step 7: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src tests
git commit -m "feat(inventory): read the turnover statement of a period from the journal

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Use cases запиту й експорту

**Files:**
- Create: `src/application/inventory/inventory-turnover.ts` (use cases, перевірка періоду)
- Create: `src/application/inventory/inventory-turnover-table.ts` (побудова `SpreadsheetTable`)
- Modify: `src/application/inventory/failures.ts` (коди збоїв)
- Modify: `src/shared/ipc/result.ts` (`PublicErrorCode`)
- Modify: `src/shared/inventory/contract.ts` (тип `InventoryTurnoverRequest`; схеми й канали додає Task 6)
- Test: `tests/unit/inventory-turnover.test.ts`

**Interfaces:**
- Consumes: `InventoryTurnoverReader` (Task 4), `describeInventoryFilters`, `holderFilterSuffix`, `formatDateLabel` (Task 3), `SpreadsheetWriter`, `ReferenceQuery`, `DocumentQueries`, `normalizeInventoryFilters`, `isValidCalendarDate`.
- Produces:

```ts
export class InventoryTurnoverQueries {
  constructor(reader: InventoryTurnoverReader, today: () => string);
  search(request: InventoryTurnoverRequest): Promise<Result<InventoryTurnoverDto, InventoryFailure>>;
}
export class InventoryTurnoverExport {
  constructor(reader: InventoryTurnoverReader, references: ReferenceQuery, writer: SpreadsheetWriter,
              documents: Pick<DocumentQueries, 'list'>, today: () => string);
  execute(input: { request: InventoryTurnoverRequest;
                   chooseDestination: (suggestedFileName: string) => Promise<string | null> }):
    Promise<Result<InventoryExportOutcomeDto, InventoryFailure>>;
}
export function buildTurnoverTable(input: { statement: InventoryTurnoverDto; heading: readonly string[] }): SpreadsheetTable;
```

Тип запиту (у контракті, як `z.infer` у Task 6; тут тимчасово явний): `InventoryTurnoverRequest = Omit<InventoryExportListRequest, 'holderScope' | 'serviceState'> & { readonly from: string; readonly to: string }`.

- [ ] **Step 1: Збої й код.** У `failures.ts` додати до літерального переліку `code` `'TURNOVER_PERIOD_INVALID' | 'TURNOVER_PERIOD_REVERSED' | 'TURNOVER_PERIOD_IN_FUTURE'`; у `shared/ipc/result.ts` додати ці три коди до `PublicErrorCode` поруч з `'AS_OF_DATE_IN_FUTURE'`. У `contract.ts` після `InventoryAsOfExportRequest` додати тимчасовий тип запиту (вище).

- [ ] **Step 2: Write the failing tests.** Створити `tests/unit/inventory-turnover.test.ts`:

```ts
describe('InventoryTurnoverQueries', () => {
  it('refuses a period that is not on the calendar, reversed or in the future without reading', async () => {
    // for each: ['2026-02-30','2026-03-31'] → TURNOVER_PERIOD_INVALID;
    //           ['2026-03-31','2026-03-01'] → TURNOVER_PERIOD_REVERSED;
    //           ['2026-03-01','2026-10-06'] with today 2026-10-05 → TURNOVER_PERIOD_IN_FUTURE;
    // assert reader.calls is empty each time
  });
  it('accepts a one-day period ending today and passes the filters to the reader', ...);
});

describe('InventoryTurnoverExport', () => {
  it('refuses a bad period before the destination dialog opens', ...);
  it('reports an empty selection before the dialog', ...);
  it('names the file after the period and the holder filters', ...);   // 'Оборотна відомість 01.03.2026 — 31.03.2026.xlsx'
  it('writes the heading, the two levels and the total row', ...);
});

describe('buildTurnoverTable', () => {
  it('writes a single holder card on one row and a split card as a position row with its holders below', () => {...});
  it('shows «—» and the note for a holder with a negative balance and never sums a missing value', () => {...});
  it('closes the table with the position count and the four money totals, with no summed quantity', () => {...});
});
```

Кожен кейс написати повністю. Допоміжні функції файла: `fakeReader(statement)` (реалізує `InventoryTurnoverReader`, пише `calls`), `FakeReferenceQuery` і `FakeDocumentQuery` (скопіювати з `tests/unit/inventory-export.test.ts`), `fakeWriter` (пише `lastTable`, `lastDestinationPath`), `statementOf()` (одна картка `A` з двома тримачами: склад і підрозділ/особа; числа з першого кейсу Task 4) і `holderWithContradiction()`. Очікування таблиці: 16 колонок (див. нижче); рядок картки з двома тримачами має `role: 'GROUP'` і за ним два рядки тримачів; останній рядок `role: 'TOTAL'` із текстом `Разом: 1 поз.` у другій колонці й `MONEY`-клітинками у колонках сум.

- [ ] **Step 3: Run to verify it fails**

Run: `pnpm vitest run tests/unit/inventory-turnover.test.ts`
Expected: FAIL (модулі не існують).

- [ ] **Step 4: Implement the table builder.** Створити `src/application/inventory/inventory-turnover-table.ts`:

```ts
import type {
  InventoryTurnoverDto,
  InventoryTurnoverFiguresDto,
  InventoryTurnoverHolderDto,
  InventoryTurnoverItemDto,
} from '../../shared/inventory/contract';
import type { SpreadsheetCell, SpreadsheetRow, SpreadsheetTable } from './ports';

const columns: SpreadsheetTable['columns'] = [
  { title: '№ п/п', width: 6 },
  { title: 'Найменування', width: 32 },
  { title: 'Інвентарний номер', width: 18 },
  { title: 'Одиниця', width: 10 },
  { title: 'Ціна за одиницю', width: 14 },
  { title: 'Місце зберігання', width: 24 },
  { title: 'Відповідальна особа', width: 24 },
  { title: 'Залишок на початок: кількість', width: 16 },
  { title: 'Залишок на початок: сума', width: 16 },
  { title: 'Надійшло: кількість', width: 14 },
  { title: 'Надійшло: сума', width: 14 },
  { title: 'Вибуло: кількість', width: 14 },
  { title: 'Вибуло: сума', width: 14 },
  { title: 'Залишок на кінець: кількість', width: 16 },
  { title: 'Залишок на кінець: сума', width: 16 },
  { title: 'Примітка', width: 28 },
];

const contradictionNote = 'Суперечливі дати операцій';
const unassignedPersonLabel = 'Не закріплено';

const text = (value: string): SpreadsheetCell => ({ kind: 'TEXT', value });
const money = (minor: number): SpreadsheetCell => ({ kind: 'MONEY', minor });
const quantity = (milli: number): SpreadsheetCell => ({ kind: 'QUANTITY', milli });
const optionalMoney = (minor: number | null): SpreadsheetCell =>
  minor === null ? text('—') : money(minor);

function figureCells(figures: InventoryTurnoverFiguresDto): SpreadsheetCell[] {
  return [
    quantity(figures.openingMilli),
    optionalMoney(figures.openingValueMinor),
    quantity(figures.receivedMilli),
    money(figures.receivedValueMinor),
    quantity(figures.issuedMilli),
    money(figures.issuedValueMinor),
    quantity(figures.closingMilli),
    optionalMoney(figures.closingValueMinor),
  ];
}

function itemCells(item: InventoryTurnoverItemDto, position: number): SpreadsheetCell[] {
  return [
    text(String(position)),
    text(item.name),
    text(item.inventoryNumber),
    text(item.unit),
    money(item.unitPriceMinor),
  ];
}

function holderCells(holder: InventoryTurnoverHolderDto): SpreadsheetCell[] {
  return [text(holder.locationName), text(holder.personName ?? unassignedPersonLabel)];
}

const noteCell = (contradictory: boolean): SpreadsheetCell =>
  text(contradictory ? contradictionNote : '');

/**
 * The turnover table: a card standing on one holder is one row, a card on several holders is a
 * position row with its subtotal and one row per holder below it; the last row counts positions
 * and totals the four money columns. Quantity is never summed across cards (§8.1). A balance the
 * statement did not value shows «—» and the contradiction note; the totals count it as zero.
 */
export function buildTurnoverTable(input: {
  readonly statement: InventoryTurnoverDto;
  readonly heading: readonly string[];
}): SpreadsheetTable {
  const rows: SpreadsheetRow[] = [];
  input.statement.items.forEach((item, index) => {
    const position = index + 1;
    const [only] = item.holders;
    if (item.holders.length === 1 && only !== undefined) {
      rows.push({
        cells: [
          ...itemCells(item, position),
          ...holderCells(only),
          ...figureCells(only),
          noteCell(only.hasContradiction),
        ],
      });
      return;
    }
    rows.push({
      role: 'GROUP',
      cells: [
        ...itemCells(item, position),
        text(''),
        text(''),
        ...figureCells(item.figures),
        noteCell(item.hasContradiction),
      ],
    });
    for (const holder of item.holders) {
      rows.push({
        cells: [
          text(''),
          text(''),
          text(''),
          text(''),
          text(''),
          ...holderCells(holder),
          ...figureCells(holder),
          noteCell(holder.hasContradiction),
        ],
      });
    }
  });
  const totals = input.statement.totals;
  rows.push({
    role: 'TOTAL',
    cells: [
      text(''),
      text(`Разом: ${totals.positionCount} поз.`),
      text(''),
      text(''),
      text(''),
      text(''),
      text(''),
      text(''),
      money(totals.openingValueMinor),
      text(''),
      money(totals.receivedValueMinor),
      text(''),
      money(totals.issuedValueMinor),
      text(''),
      money(totals.closingValueMinor),
      text(''),
    ],
  });
  return {
    sheetName: 'Оборотна відомість',
    heading: input.heading,
    columns,
    rows,
  };
}
```

(Якщо `SpreadsheetTable` має інші обов'язкові поля — прочитати його визначення в `ports.ts` і додати.)

- [ ] **Step 5: Implement the use cases.** Створити `inventory-turnover.ts`:

```ts
import { isValidCalendarDate } from '../../domain/calendar-date';
import { err, ok, type Result } from '../../domain/result';
import type {
  InventoryExportOutcomeDto,
  InventoryTurnoverDto,
  InventoryTurnoverRequest,
} from '../../shared/inventory/contract';
import type { DocumentQueries } from '../documents/document-queries';
import type { ReferenceQuery } from '../references/reference-query';
import type { InventoryFailure } from './failures';
import {
  describeInventoryFilters,
  formatDateLabel,
  holderFilterSuffix,
} from './inventory-export-heading';
import { sanitizeFileNameFragment } from './inventory-export';
import { normalizeInventoryFilters } from './inventory-filters';
import { buildTurnoverTable } from './inventory-turnover-table';
import type {
  InventoryFilters,
  InventoryTurnoverFilters,
  InventoryTurnoverPeriod,
  InventoryTurnoverReader,
  SpreadsheetWriter,
} from './ports';

/** Both dates real calendar dates, start not after end, end not after today. */
function checkPeriod(
  request: Pick<InventoryTurnoverRequest, 'from' | 'to'>,
  today: string,
): Result<InventoryTurnoverPeriod, InventoryFailure> {
  if (!isValidCalendarDate(request.from) || !isValidCalendarDate(request.to)) {
    return err({
      code: 'TURNOVER_PERIOD_INVALID',
      message: 'Початок і кінець періоду мають бути календарними датами',
    });
  }
  if (request.from > request.to) {
    return err({
      code: 'TURNOVER_PERIOD_REVERSED',
      message: 'Початок періоду не може бути пізнішим за його кінець',
    });
  }
  if (request.to > today) {
    return err({
      code: 'TURNOVER_PERIOD_IN_FUTURE',
      message: 'Період не може закінчуватися пізніше за сьогодні',
    });
  }
  return ok({ from: request.from, to: request.to });
}

/** The card filters of a request, normalized exactly as the list normalizes them. */
function filtersOf(request: InventoryTurnoverRequest): InventoryTurnoverFilters {
  const { from: _from, to: _to, ...filters } = request;
  const normalized: InventoryFilters = normalizeInventoryFilters(filters);
  const { serviceState: _serviceState, ...withoutServiceState } = normalized;
  return withoutServiceState;
}

/** Screen reads of the turnover statement; never writes. */
export class InventoryTurnoverQueries {
  public constructor(
    private readonly reader: InventoryTurnoverReader,
    private readonly today: () => string,
  ) {}

  /** `TURNOVER_PERIOD_*` come before any read. */
  public async search(
    request: InventoryTurnoverRequest,
  ): Promise<Result<InventoryTurnoverDto, InventoryFailure>> {
    const period = checkPeriod(request, this.today());
    if (!period.ok) return period;
    return this.reader.statement({ filters: filtersOf(request), period: period.value });
  }
}

/**
 * Writes the statement of a period to a spreadsheet through the `SpreadsheetWriter` port. The
 * period is checked and the selection read before the caller is asked for a destination, so a bad
 * period or an empty statement never opens a dialog.
 */
export class InventoryTurnoverExport {
  public constructor(
    private readonly reader: InventoryTurnoverReader,
    private readonly references: ReferenceQuery,
    private readonly writer: SpreadsheetWriter,
    private readonly documents: Pick<DocumentQueries, 'list'>,
    private readonly today: () => string,
  ) {}

  public async execute(input: {
    readonly request: InventoryTurnoverRequest;
    readonly chooseDestination: (suggestedFileName: string) => Promise<string | null>;
  }): Promise<Result<InventoryExportOutcomeDto, InventoryFailure>> {
    const period = checkPeriod(input.request, this.today());
    if (!period.ok) return period;
    const filters = filtersOf(input.request);
    const statement = this.reader.statement({ filters, period: period.value });
    if (!statement.ok) return statement;
    if (statement.value.items.length === 0) {
      return err({
        code: 'EXPORT_EMPTY_SELECTION',
        message: 'Немає майна для експорту за застосованими фільтрами',
      });
    }
    const suffix = await holderFilterSuffix(filters, this.references);
    if (!suffix.ok) return suffix;
    const periodLabel = `${formatDateLabel(period.value.from)} — ${formatDateLabel(period.value.to)}`;
    const destinationPath = await input.chooseDestination(
      `${sanitizeFileNameFragment(`Оборотна відомість ${periodLabel}${suffix.value}`)}.xlsx`,
    );
    if (destinationPath === null) {
      return ok({ status: 'CANCELLED' });
    }
    const described = await describeInventoryFilters({
      filters,
      references: this.references,
      documents: this.documents,
    });
    if (!described.ok) return described;
    const table = buildTurnoverTable({
      statement: statement.value,
      heading: [
        'Оборотна відомість',
        `Період: ${periodLabel}`,
        ...described.value,
        'Вартість — за поточною ціною картки',
        'Залишки на початок і кінець розподілено між тримачами за правилом списку майна; «надійшло» і «вибуло» оцінено окремо, тому в гривнях рівність може розходитись на копійку-дві',
        ...(statement.value.hasContradiction
          ? ['Є тримачі з від’ємним залишком: суперечливі дати операцій, вартість для них не оцінюється']
          : []),
      ],
    });
    const written = await this.writer.write({ destinationPath, table });
    if (!written.ok) return written;
    return ok({
      status: 'CREATED',
      filePath: destinationPath,
      rowCount: statement.value.items.length,
    });
  }
}
```

Якщо лінтер забороняє невикористані змінні `_from`, `_to`, `_serviceState`, замінити деструктуризацію на явний вибір полів (`query`, `bookId`, `categoryId`, `sheet`, `locationId`, `personId`, `documentId`, `state`). `InventoryExport.sanitizeFileNameFragment` уже експортується (Task 6 «Залишків на дату»).

- [ ] **Step 6: Run to verify it passes**

Run: `pnpm vitest run tests/unit/inventory-turnover.test.ts`
Expected: PASS.

- [ ] **Step 7: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src tests
git commit -m "feat(inventory): turnover statement queries and export use cases

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 6: IPC-канали й композиція

**Files:**
- Modify: `src/shared/inventory/contract.ts`
- Modify: `src/main/modules/inventory.ts`
- Test: `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: `InventoryTurnoverQueries`, `InventoryTurnoverExport` (Task 5), `SqliteInventoryTurnoverReader` (Task 4).
- Produces: `inventoryChannels.searchTurnover`, `inventoryChannels.exportTurnover`; `window.accountingApi.inventory.searchTurnover(request)`, `.exportTurnover(request)`; `InventoryModule` отримує `turnoverQueries` і `turnoverExport`.

- [ ] **Step 1: Write the failing tests.** У `tests/integration/ipc-handlers.test.ts`:
  - у перелік ключів `api.inventory` додати `'searchTurnover', 'exportTurnover'` між `'exportAsOf'` і `'openExport'`;
  - у масив викликів каналів додати:

```ts
      {
        invoke: () => api.inventory.searchTurnover({ query: '', from: '2026-03-01', to: '2026-03-31' }),
        channel: inventoryChannels.searchTurnover.name,
        request: { query: '', from: '2026-03-01', to: '2026-03-31' },
      },
      {
        invoke: () => api.inventory.exportTurnover({ query: '', from: '2026-03-01', to: '2026-03-31' }),
        channel: inventoryChannels.exportTurnover.name,
        request: { query: '', from: '2026-03-01', to: '2026-03-31' },
      },
```

  - тест схем:

```ts
  it('accepts a turnover search and export and rejects a malformed date, a service state or an unknown key', () => {
    expect(inventoryChannels.searchTurnover.request.safeParse({ query: '', from: '2026-03-01', to: '2026-03-31' }).success).toBe(true);
    expect(inventoryChannels.exportTurnover.request.safeParse({ query: '', from: '2026-03-01', to: '2026-03-31', locationId: 'loc-1' }).success).toBe(true);
    expect(inventoryChannels.searchTurnover.request.safeParse({ query: '', from: '01.03.2026', to: '2026-03-31' }).success).toBe(false);
    expect(inventoryChannels.searchTurnover.request.safeParse({ query: '', from: '2026-03-01' }).success).toBe(false);
    expect(inventoryChannels.searchTurnover.request.safeParse({ query: '', from: '2026-03-01', to: '2026-03-31', serviceState: 'STORED' }).success).toBe(false);
    expect(inventoryChannels.exportTurnover.request.safeParse({ query: '', from: '2026-03-01', to: '2026-03-31', unexpectedPrivilege: 'ipcRenderer' }).success).toBe(false);
  });
```

  - у тестовий харнес: у тип `TestIpcServices` додати `inventoryTurnoverExport: InventoryModule['turnoverExport'];` з дефолтом у `createStubIpcServices` (`execute: async () => ({ ok: true, value: { status: 'CREATED', filePath: '/home/відомість.xlsx', rowCount: 1 } })`), у виклик `registerInventoryIpc` додати `turnoverQueries: { search: async () => ({ ok: true, value: { items: [], totals: { positionCount: 0, openingValueMinor: 0, receivedValueMinor: 0, issuedValueMinor: 0, closingValueMinor: 0 }, hasContradiction: false } }) }` і `turnoverExport: services.inventoryTurnoverExport ?? defaults.inventoryTurnoverExport`;
  - тест обробника експорту (за зразком `as-of` кейсу): `execute` отримує `{ request: { query: '', personId: 'person-1', from, to }, chooseDestination }`, файл запам'ятовується.

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts`
Expected: FAIL.

- [ ] **Step 2: Контракт.** У `contract.ts` замінити тимчасовий `InventoryTurnoverRequest` на `z.infer`: перед `inventoryOpenExportRequestSchema` додати

```ts
const turnoverDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
// A real calendar date, start ≤ end and "not after today" are application rules: main answers
// them with `TURNOVER_PERIOD_*`; the schema only fixes the wire format. No service-state filter:
// a period has no single service state.
const inventoryTurnoverRequestSchema = z.strictObject({
  query: z.string(),
  bookId: identifierSchema.optional(),
  categoryId: identifierSchema.optional(),
  sheet: z.string().optional(),
  locationId: identifierSchema.optional(),
  personId: identifierSchema.optional(),
  documentId: identifierSchema.optional(),
  state: z.enum(['ACTIVE', 'ARCHIVED', 'ALL']).optional(),
  from: turnoverDateSchema,
  to: turnoverDateSchema,
});
```

тип `export type InventoryTurnoverRequest = z.infer<typeof inventoryTurnoverRequestSchema>;` (видалити тимчасовий) і канали після `exportAsOf`:

```ts
  searchTurnover: defineChannel<InventoryTurnoverDto>()({
    name: 'accounting:inventory:search-turnover',
    request: inventoryTurnoverRequestSchema,
  }),
  exportTurnover: defineChannel<InventoryExportOutcomeDto>()({
    name: 'accounting:inventory:export-turnover',
    request: inventoryTurnoverRequestSchema,
  }),
```

- [ ] **Step 3: Модуль main.** У `src/main/modules/inventory.ts`: імпортувати `InventoryTurnoverExport`, `InventoryTurnoverQueries` і `SqliteInventoryTurnoverReader`; у `InventoryModule` додати `turnoverQueries: Pick<InventoryTurnoverQueries, 'search'>` і `turnoverExport: Pick<InventoryTurnoverExport, 'execute'>`; у `createInventoryModule` створити `const turnoverReader = new SqliteInventoryTurnoverReader(context.sqlite);` і додати

```ts
    turnoverQueries: new InventoryTurnoverQueries(turnoverReader, context.system.today),
    turnoverExport: new InventoryTurnoverExport(
      turnoverReader,
      new SqliteReferenceStore(context.sqlite, context.system),
      new XlsxSpreadsheetWriter(),
      new DocumentQueries(new SqliteDocumentReader(context.sqlite)),
      context.system.today,
    ),
```

у `registerInventoryIpc` після `exportAsOf`:

```ts
  handle(inventoryChannels.searchTurnover, (request) => module.turnoverQueries.search(request));
  handle(inventoryChannels.exportTurnover, async (request) => {
    const exported = await module.turnoverExport.execute({
      request,
      chooseDestination: module.files.chooseExportDestination,
    });
    if (exported.ok && exported.value.status === 'CREATED') {
      module.files.rememberExportedFile(exported.value.filePath);
    }
    return exported;
  });
```

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts`
Expected: PASS.

- [ ] **Step 5: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src tests
git commit -m "feat(ipc): channels for the turnover statement

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Екран «Оборотна відомість»

**Files:**
- Modify: `src/features/inventory/model/inventory-list-filters.ts` (параметр `inventoryFiltersFromParams` вужчий)
- Modify: `src/features/inventory/ui/InventoryFilterDrawer/InventoryFilterDrawer.tsx` (необов'язкове поле «Експлуатація»)
- Modify: `src/features/inventory/ui/InventoryFilterChips/InventoryFilterChips.tsx` (необов'язковий перемикач)
- Modify: `src/features/inventory/api/inventory-api.ts` (три хуки)
- Modify: `src/features/inventory/routes.tsx`
- Modify: `src/features/tools/pages/ToolsPage/ToolsPage.tsx`
- Modify: `src/features/help/model/chapters/tools.ts`
- Create: `src/features/inventory/model/inventory-turnover-search-params.ts`, `inventory-turnover-request.ts`, `useInventoryTurnoverSearch.ts`, `turnover-table-rows.ts`
- Create: `src/features/inventory/pages/InventoryTurnoverPage/InventoryTurnoverPage.tsx`, `index.ts`
- Create: `src/features/inventory/ui/InventoryTurnoverTable/InventoryTurnoverTable.tsx`, `index.ts`

**Interfaces:**
- Consumes: канали Task 6; `InventoryFilterDrawer`, `InventoryFilterChips`, `inventoryFilterPatch`, `inventoryFiltersFromParams`, `formatHryvnia`, `formatQuantityNumber`.
- Produces: маршрут `/tools/turnover`.

Перед кодом прочитати `docs/rules/renderer.md`. Renderer без автотестів: Step 9–10.

- [ ] **Step 1: Параметри адреси.** `model/inventory-turnover-search-params.ts`:

```ts
import { z } from 'zod';
import { inventorySearchParamsSchema } from './inventory-search-params';

const dateParam = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .catch(undefined);

// An absent or malformed date falls back to the default period, which the model resolves, so
// the URL stays clean for the default case.
export const inventoryTurnoverSearchParamsSchema = inventorySearchParamsSchema
  .pick({
    query: true,
    bookId: true,
    categoryId: true,
    sheet: true,
    locationId: true,
    personId: true,
    documentId: true,
    state: true,
  })
  .extend({ from: dateParam, to: dateParam });

export type InventoryTurnoverSearchParams = z.infer<typeof inventoryTurnoverSearchParamsSchema>;
```

- [ ] **Step 2: Вужчий параметр фільтрів.** У `inventory-list-filters.ts` змінити сигнатуру `inventoryFiltersFromParams` на

```ts
export function inventoryFiltersFromParams(
  params: Pick<
    InventorySearchParams,
    'bookId' | 'categoryId' | 'sheet' | 'locationId' | 'personId' | 'documentId' | 'state'
  > &
    Partial<Pick<InventorySearchParams, 'serviceState'>>,
): InventoryFilterValues {
```

(тіло без змін).

- [ ] **Step 3: Drawer і чіпи.** У `InventoryFilterDrawer`: додати в `InventoryFilterDrawerProps` `readonly withServiceState?: boolean;` (за замовчуванням `true`; коментар: відомість за період не має єдиного стану експлуатації), у деструктуризацію `withServiceState = true`, і загорнути `<Select aria-label="Експлуатація" …/>` у `{withServiceState && (…)}`. У `InventoryFilterChips` зробити `holderScope` і `onHolderScopeChange` необов'язковими (`readonly holderScope?: InventoryHolderScope; readonly onHolderScopeChange?: …`), ввести `const scopeSwitchShown = holderFilterApplied && holderScope !== undefined && onHolderScopeChange !== undefined;`, використати його в ранньому поверненні (`chips.length === 0 && !scopeSwitchShown`) і в умові відображення `Segmented`.

- [ ] **Step 4: Запит і хуки API.** `model/inventory-turnover-request.ts`:

```ts
import type { InventoryTurnoverRequest } from '../../../shared/inventory/contract';
import type { InventoryFilterValues } from './inventory-list-filters';

/** Sparse request from the typed filters and the period: an unset filter is omitted, the default
 * state `ACTIVE` too, as the list's requests do. */
export function inventoryTurnoverRequestFrom(input: {
  readonly query: string;
  readonly filters: InventoryFilterValues;
  readonly from: string;
  readonly to: string;
}): InventoryTurnoverRequest {
  const { query, filters, from, to } = input;
  return {
    query,
    ...(filters.bookId ? { bookId: filters.bookId } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.sheet ? { sheet: filters.sheet } : {}),
    ...(filters.locationId ? { locationId: filters.locationId } : {}),
    ...(filters.personId ? { personId: filters.personId } : {}),
    ...(filters.documentId ? { documentId: filters.documentId } : {}),
    ...(filters.state !== 'ACTIVE' ? { state: filters.state } : {}),
    from,
    to,
  };
}
```

У `api/inventory-api.ts` додати (імпорти `InventoryTurnoverDto`, `InventoryTurnoverRequest`):

```ts
function inventoryTurnoverOptions(parameters: InventoryTurnoverRequest) {
  return queryOptions({
    // Under `lists()`, so every mutation that changes balances refreshes the statement too.
    queryKey: [...inventoryKeys.lists(), 'turnover', parameters] as const,
    queryFn: (): Promise<InventoryTurnoverDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.searchTurnover(parameters),
        'Не вдалося завантажити оборотну відомість',
      ),
  });
}

/** Keeps the previous result while the next period or filter loads. */
export function useInventoryTurnoverQuery(parameters: InventoryTurnoverRequest) {
  return useQuery({ ...inventoryTurnoverOptions(parameters), placeholderData: keepPreviousData });
}

export function useExportInventoryTurnoverMutation() {
  return useMutation({
    mutationFn: (request: InventoryTurnoverRequest): Promise<InventoryExportOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.exportTurnover(request),
        'Не вдалося експортувати оборотну відомість',
      ),
  });
}
```

- [ ] **Step 5: Модель екрана.** Спершу винести спільну чисту частину очищення одного фільтра: у `inventory-list-filters.ts` додати

```ts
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

/** The filters after clearing exactly one of them; clearing the book also clears its sheet, as the
 * apply path does. */
export function filtersAfterClearing(
  filters: InventoryFilterValues,
  key: keyof InventoryFilterValues,
): InventoryFilterValues {
  return key === 'bookId'
    ? { ...filters, bookId: null, sheet: '' }
    : { ...filters, [key]: unsetFilterValues[key] };
}

/** Every filter unset: the state a screen returns to on «Скинути фільтри». */
export const clearedFilterValues: InventoryFilterValues = unsetFilterValues;
```

і замінити в `useInventorySearch.ts` та `useInventoryAsOfSearch.ts` локальні `unsetFilterValues` і тіла `clearFilter`/`clearFilters` на `applyFilters(filtersAfterClearing(filters, key))` і `applyFilters(clearedFilterValues)` (видалити локальну константу). Потім створити `model/useInventoryTurnoverSearch.ts` за зразком `useInventoryAsOfSearch` з відмінностями: `getRouteApi('/tools/turnover')`; період `from`/`to` з параметрів або за замовчуванням (`firstDayOfCurrentMonth()` і `todayCalendarDate()` — дві локальні функції цього файла, `Date` + `String(...).padStart(2, '0')`); `setPeriod(from: string | undefined, to: string | undefined)` пише `{ ...current, from, to }`; `applyFilters`, `clearFilter`, `clearFilters`, `commitQuery`, `hasAppliedFilters` як у «Залишків на дату», але без `page`, `sort`, `holderScope`; запит `useInventoryTurnoverQuery(inventoryTurnoverRequestFrom({ query, filters, from, to }))`. Повертає `{ from, to, today, setPeriod, query, commitQuery, filters, applyFilters, clearFilter, clearFilters, hasAppliedFilters, turnover }`. Після рефакторингу повторюються лише тонкі виклики `navigate`, які не можна об'єднати без втрати типів маршруту.

- [ ] **Step 6: Рядки таблиці.** `model/turnover-table-rows.ts`:

```ts
import type {
  InventoryTurnoverFiguresDto,
  InventoryTurnoverHolderDto,
  InventoryTurnoverItemDto,
} from '../../../shared/inventory/contract';

/** One line of the on-screen statement: a card standing on one holder, a card's subtotal with its
 * holders listed below, or one of those holders. */
export type TurnoverTableRow = {
  readonly key: string;
  readonly kind: 'CARD' | 'CARD_TOTAL' | 'HOLDER';
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly locationName: string;
  readonly personName: string;
  readonly figures: InventoryTurnoverFiguresDto;
  readonly hasContradiction: boolean;
};

const unassignedPersonLabel = 'Не закріплено';

function holderLabels(holder: InventoryTurnoverHolderDto) {
  return { locationName: holder.locationName, personName: holder.personName ?? unassignedPersonLabel };
}

/** Flattens the statement the way the file lays it out: one row for a single holder, otherwise a
 * subtotal row and a row per holder. */
export function turnoverTableRows(items: readonly InventoryTurnoverItemDto[]): TurnoverTableRow[] {
  return items.flatMap((item): TurnoverTableRow[] => {
    const card = {
      inventoryNumber: item.inventoryNumber,
      name: item.name,
      unit: item.unit,
    };
    const [only] = item.holders;
    if (item.holders.length === 1 && only !== undefined) {
      return [
        {
          key: item.inventoryItemId,
          kind: 'CARD',
          ...card,
          ...holderLabels(only),
          figures: only,
          hasContradiction: only.hasContradiction,
        },
      ];
    }
    return [
      {
        key: item.inventoryItemId,
        kind: 'CARD_TOTAL',
        ...card,
        locationName: '',
        personName: '',
        figures: item.figures,
        hasContradiction: item.hasContradiction,
      },
      ...item.holders.map(
        (holder): TurnoverTableRow => ({
          key: `${item.inventoryItemId}:${holder.locationId}:${holder.personId ?? ''}`,
          kind: 'HOLDER',
          inventoryNumber: '',
          name: '',
          unit: item.unit,
          ...holderLabels(holder),
          figures: holder,
          hasContradiction: holder.hasContradiction,
        }),
      ),
    ];
  });
}
```

- [ ] **Step 7: Таблиця.** `ui/InventoryTurnoverTable/InventoryTurnoverTable.tsx`: Ant Design `Table<TurnoverTableRow>` з `rowKey="key"`, клієнтським сторінкуванням (`pageSize: 50`, `showSizeChanger: false`), груповими колонками («Залишок на початок», «Надійшло», «Вибуло», «Залишок на кінець», кожна з двох дочірніх «Кількість» і «Сума»), колонками «Найменування», «Інвентарний номер», «Місце зберігання», «Відповідальна особа» і «Примітка» (`Суперечливі дати операцій`, `Tag color="warning"`); кількість `formatQuantity(milli, unit)` (для `CARD_TOTAL` і `HOLDER` одиниця береться з рядка), сума `formatHryvnia(minor)` або «—» для `null`; рядок `CARD_TOTAL` напівжирний (`rowClassName` з CSS Module `InventoryTurnoverTable.module.css`, без селекторів на `.ant-*`); рядок підсумку через `summary` (`Разом: N поз.` і чотири суми); порожній стан `Empty` із текстом «За цей період немає руху майна» і, коли застосовано фільтри, дією «Скинути фільтри». Props: `rows: readonly TurnoverTableRow[]`, `totals: InventoryTurnoverDto['totals']`, `loading: boolean`, `hasAppliedFilters: boolean`, `onClearFilters: () => void` (п'ять, усі доменні значення). `index.ts`: `export { InventoryTurnoverTable } from './InventoryTurnoverTable';`.

- [ ] **Step 8: Сторінка й маршрут.** `pages/InventoryTurnoverPage/InventoryTurnoverPage.tsx` за зразком `InventoryAsOfPage`: `Page backTo="/tools"`, заголовок «Оборотна відомість», підзаголовок «Залишок на початок, надійшло, вибуло й залишок на кінець за період у розрізі відповідальних осіб і місць зберігання»; дії: `Експортувати` (вимкнена при порожній вибірці, `useExportInventoryTurnoverMutation`, повідомлення «Оборотну відомість експортовано» з кнопкою «Відкрити» через `useOpenInventoryExportMutation`, ключ `inventory-turnover-export:<path>`); керування: `DatePicker.RangePicker` (`value={[dayjs(from), dayjs(to)]}`, `allowClear={false}`, `format="DD.MM.YYYY"`, `disabledDate` для дат пізніше за `today`, `onChange` викликає `setPeriod`), `RouteSearchField`, `InventoryFilterDrawer withServiceState={false}`; `InventoryFilterChips` без перемикача (`holderScope` не передається); `Alert type="warning"` «Суперечливі дати операцій» над таблицею, коли `turnover.data?.hasContradiction`, з поясненням (рядки з від'ємним залишком, перевірте дати операцій); таблиця `InventoryTurnoverTable rows={turnoverTableRows(items)}`; помилка запиту — `Alert type="error"` з `RendererError.message`. `index.ts`: `export { InventoryTurnoverPage } from './InventoryTurnoverPage';`. У `routes.tsx` додати

```ts
  const turnoverRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/tools/turnover',
    validateSearch: inventoryTurnoverSearchParamsSchema,
    staticData: { sectionKey: 'tools', screenLabel: 'Оборотна відомість' },
    component: InventoryTurnoverPage,
  });
```

і додати `turnoverRoute` у повернений кортеж.

- [ ] **Step 9: Плитка й довідка.** У `ToolsPage.tsx` імпортувати `TableOutlined` з `@ant-design/icons` і додати третій елемент `tools`: `title: 'Оборотна відомість'`, `description: 'Залишок на початок, надійшло, вибуло й залишок на кінець за період для звітів бухгалтерії, з експортом у XLSX'`, `to: '/tools/turnover'`, `icon: TableOutlined`. У `src/features/help/model/chapters/tools.ts` додати тему `id: 'turnover'`, `title: 'Скласти оборотну відомість за період'`, `when: 'Бухгалтерії потрібні залишок на початок, надходження, вибуття й залишок на кінець за період.'`, кроки (відкрити «Інструменти» → «Оборотна відомість» з посиланням `{ to: '/tools/turnover' }`; обрати період і, за потреби, особу чи місце; натиснути «Експортувати»), `result: 'Таблиця показує обороти кожного номера по тримачах; файл XLSX містить ту саму таблицю з періодом у шапці.'`, `pitfalls`: вартість за поточною ціною картки; у гривнях рівність початок + надійшло − вибуло = кінець може розійтися на копійку-дві; при від'ємному залишку застосунок покаже попередження «Суперечливі дати операцій».

- [ ] **Step 10: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 11: Ручна перевірка в Electron** (на ізольованій демонстраційній базі; робочу не чіпати) — якщо виконавець не може керувати вікном, записати це у журнал як ruling і передати користувачеві перелік: (1) плитка в «Інструментах», «Назад» до каталогу; (2) період за замовчуванням і заборона майбутніх дат; (3) передача між особами дає «надійшло» одній і «вибуло» іншій; (4) введення в експлуатацію не дає обороту; (5) фільтр особи показує лише її рядки; (6) картка з кількома тримачами має рядок підсумку; (7) файл XLSX із шапкою, періодом, примітками й підсумком; (8) попередження про суперечливі дати.

- [ ] **Step 12: Commit**

```bash
git add src
git commit -m "feat(inventory): turnover statement tool

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Статус і архітектура

**Files:**
- Modify: `docs/status.md`, `docs/architecture.md`
- Delete: `docs/superpowers/plans/2026-10-15-inventory-turnover.md`

- [ ] **Step 1: `docs/status.md`.** Додати абзац у стилі наявних: інструмент реалізовано, що перевірено (кількість тестів із гейту), що не перевірено (ручний прохід). Нічого, чого не запускали.
- [ ] **Step 2: `docs/architecture.md`.** Додати розділ «Оборотна відомість — рух тримача як чиста сума по операції (рішення 63)»: рух по операції згортається за тримачем (частки одного тримача разом), тому введення в експлуатацію не дає обороту; початок і кінець — `netBalancesOf`, а не окремий механізм, тому рівність у кількості виконується за побудовою; вартість початку й кінця — розподіл списку, «надійшло»/«вибуло» — окремо, звідси можливе розходження на копійку; `describeInventoryFilters` — одна реалізація шапки для двох експортів.
- [ ] **Step 3: Прибрати план.** `git rm docs/superpowers/plans/2026-10-15-inventory-turnover.md`.
- [ ] **Step 4: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add docs
git commit -m "docs: status and architecture for the turnover statement

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

## Self-Review

**Spec coverage.** Розріз і рядок на тримача — Task 4 (`itemOf`), 7 (таблиця). Правило руху й введення в експлуатацію без обороту — Task 2 (тести), Task 1 (спека). Період і межі — Task 2 (тест меж), Task 5 (перевірка). Рівність — Task 2 (тест на кожен рядок). Вартість (розподіл для початку й кінця, окремо для руху) — Task 4 (читач і тести, зокрема збіг з «Залишками на дату»). Від'ємний залишок — Task 2, 4, 5, 7. Підсумок і §8.1 — Task 5 (таблиця), Task 7 (summary). Вибірка рядків — Task 2 (нулі відкинуто), Task 4 (картка без рядків). Фільтри — Task 4 (`cardsMatching` + рядки тримачів), Task 7 (drawer без експлуатації). Подання, адреса, довідка — Task 7. IPC зі `z.strictObject` — Task 6. Спека, рішення 63 — Task 1, 8. Прогалин не знайдено.

**Відхилення від затвердженої спеки.** Немає; уточнення: розподіл вартості початку й кінця робиться по частках (а не по об'єднаних тримачах), бо так рахує список і «Залишки на дату»; це потрібно, щоб збіг був до копійки (Task 4).

**Узгодженість типів.** `HolderTurnover`/`TurnoverStatement` (Task 2) споживаються читачем (Task 4). `InventoryTurnoverReader.statement` (Task 4) викликається в use cases (Task 5) із тими самими `filters`/`period`. `InventoryTurnoverRequest` (Task 5 тимчасово, Task 6 як `z.infer`) однаковий за формою. `describeInventoryFilters`/`holderFilterSuffix`/`formatDateLabel` (Task 3) використані в Task 5. `InventoryTurnoverDto` (Task 4) — вхід `buildTurnoverTable` (Task 5) і `turnoverTableRows` (Task 7).

**Review Focus → тести.** Межі періоду — Task 2 («counts the first and last day…»). Введення в експлуатацію — Task 2 і Task 4. Передача — Task 2 і Task 4. Від'ємний залишок — Task 2, 4, 5. Некоректний період і порожня вибірка — Task 5.
