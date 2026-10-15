# Перевірка даних — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Додати в «Інструменти» екран «Перевірка даних»: перелік дрібних проблем наповнення (картки без категорії чи ціни, схожі назви, особи без залишків, невикористані активні записи довідників), де кожен рядок веде туди, де проблему можна виправити; інструмент лише читає.

**Architecture:** Нова фіча `data-quality` у кожній зоні за `docs/rules/backend.md` §0. Чиста доменна нормалізація й групування назв; читач SQLite виконує п'ять запитів лише на читання й повертає закритий набір груп; use case додає час перевірки; канал `dataQuality.report` без параметрів. У renderer — окрема фіча зі сторінкою `/tools/data-quality`, один `Record` за кодом групи задає тексти й порядок, а посилання на виправлення пишуться літеральними маршрутами.

**Tech Stack:** TypeScript, better-sqlite3 (сирий SQL), Zod 4, Vitest (тільки бекенд), React 19, Ant Design 6, TanStack Router/Query.

**Spec:** `docs/superpowers/specs/2026-10-16-data-quality-design.md`

## Global Constraints

- Тільки читання: жодних записів у базу, транзакцій і нових таблиць. Читач не використовує `balances` для запису й не змінює жодного рядка.
- Цілі числа: гроші в копійках, кількість × 1000; «без ціни» — `unit_price_minor = 0`, без плаваючої арифметики.
- Перевіряються лише активні картки (`is_active = 1`) та активні записи довідників; архівні й неактивні виключені.
- Кожен IPC-канал: власний контракт, `z.strictObject` (або `z.undefined()` для каналу без запиту), перевірка відправника (дає `createHandle`), типізований `Result`.
- Читач і адаптери: помилки сховища — через `readOrStorageFailure` (єдиний `catch` у `infrastructure/database`).
- Весь користувацький текст українською й поруч із фічею, що ним володіє; коментарі англійською (цитати користувацького тексту в «…»; `tests/unit/comment-language.test.ts` це перевіряє). Експортований модуль має англійський інтерфейсний коментар перед тілом.
- Закритий набір кодів груп відображається в тексти й поведінку одним вичерпним `Record`, а не умовними гілками в кількох файлах.
- Ліцензії: нових залежностей немає. Глобальних `utils/helpers/common` не створювати.
- Renderer без автотестів: перевірка TypeScript, ESLint і ручним проходом. Бекенд — Vitest.
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test`.
- Коміти завершуються рядком `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Перед кодом у зоні прочитати `docs/rules/backend.md` або `docs/rules/renderer.md`.

## Review Focus

- Архівна картка й неактивний запис довідника ніколи не потрапляють у звіт, навіть коли відповідають умові проблеми.
- «Схожі назви»: регістр, розділові знаки, пробіли й апострофи не враховуються, цифри враховуються («Бронежилет А1» ≠ «Бронежилет А2»); назва з самих розділових знаків не групується з іншою такою ж.
- Особа з додатним залишком в іншому місці не вважається «без залишків»; особа лише з нульовим залишком — вважається.
- Місце з операцією (навіть чернеткою) чи закріпленою особою вважається використаним; книга, що має лише архівні картки, — також.
- Порожня база дає звіт із п'ятьма порожніми групами в сталому порядку (а не помилку); читання нічого не змінює.

---

### Task 1: Специфікація й довідка по правилах

**Files:**
- Modify: `docs/spec.md` (нова частина в кінці §8.8, перед `### 8.9. Довідка`; новий рядок 64 у таблиці рішень)
- Modify: `docs/rules/backend.md` (рядок таблиці просторів імен)

**Interfaces:** Consumes: нічого. Produces: тексти, на які посилаються коментарі.

- [ ] **Step 1: Підрозділ у §8.8.** У `docs/spec.md` перед `### 8.9. Довідка` вставити (рядок `### 8.9. Довідка` лишається один):

```markdown
**Перевірка даних.** Адреса `/tools/data-quality`; кнопка «Назад» веде до каталогу. Екран показує перелік дрібних проблем наповнення й нічого не змінює; це не «Перевірити цілісність даних» з розділу «Дані» (§8.6), яка перевіряє файл бази, зовнішні ключі й відповідність журналу проєкції. Перевіряються лише активні картки майна й активні записи довідників; архівні картки й неактивні записи в перелік не потрапляють.

П'ять перевірок:

- **Картка без категорії** — активна картка, якій категорію не призначено.
- **Картка без ціни** — активна картка з ціною за одиницю, що дорівнює нулю.
- **Схожі назви** — активні картки, назви яких збігаються після нормалізації: регістр, розділові знаки, апострофи й зайві пробіли не враховуються, цифри враховуються («Стіл», «стіл », «Стіл.» схожі, «Бронежилет А1» і «Бронежилет А2» — ні). Збіги групуються: кожна група показує всі свої картки. Назва лише з розділових знаків ні з чим не групується.
- **Особа без залишків** — активна відповідальна особа, у якої немає жодного додатного залишку в жодному місці.
- **Невикористаний запис довідника** — активна книга обліку чи категорія без жодної картки (архівні враховуються); активне місце зберігання без додатних залишків, без операцій будь-якого стану й без закріплених осіб; активний журнал реєстрації без документів; активний статус, якого немає в жодному маршруті типу документа. Осіб тут немає: їх покриває «Особа без залишків».

Екран показує зведення («Знайдено N зауважень» або «Зауважень немає»), під ним секції за перевірками з лічильником; кожна розгортається, порожня показує «Зауважень немає». Кожен рядок є посиланням: картка веде на свою сторінку, особа — на сторінку особи, місце — на сторінку місця, книга, категорія, журнал реєстрації й статус — на вкладку налаштувань з пошуком за назвою. Кнопка «Перевірити знову» перечитує звіт; звіт читається й при кожному відкритті екрана. Експорту немає.

### 8.9. Довідка
```

- [ ] **Step 2: Рядок рішення.** У таблиці рішень після рядка `| 63  |` додати:

```markdown
| 64  | Перевірка даних                                    | Закритий набір із п'яти перевірок наповнення, лише читання; «схожі назви» — збіг після нормалізації, без нечіткого порівняння | Кожна знахідка є справжньою проблемою без хибних спрацювань; нечітке порівняння дало б шум на близьких, але різних найменуваннях |
```

- [ ] **Step 3: Простір імен у правилах.** У `docs/rules/backend.md` у таблиці просторів імен додати рядок після рядка `inventory`:

```markdown
| `data-quality`                                                                             | `dataQuality`                                                                             |
```

(зберегти вирівнювання колонок таблиці з сусідніми рядками.)

- [ ] **Step 4: Commit**

```bash
git add docs/spec.md docs/rules/backend.md
git commit -m "docs(spec): data quality check

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Домен — схожі назви

**Files:**
- Create: `src/domain/data-quality/similar-names.ts`
- Test: `tests/unit/similar-names.test.ts`

**Interfaces:**
- Consumes: нічого.
- Produces:

```ts
export function normalizeCardName(name: string): string;
export type NamedCard = { readonly id: string; readonly inventoryNumber: string; readonly name: string };
export type SimilarNameGroup = { readonly cards: readonly NamedCard[] };
/** Groups of two or more cards whose normalized names are equal, ordered by normalized name; cards inside a group by inventory number. */
export function groupSimilarNames(cards: readonly NamedCard[]): SimilarNameGroup[];
```

- [ ] **Step 1: Write the failing tests.** Створити `tests/unit/similar-names.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { groupSimilarNames, normalizeCardName } from '../../src/domain/data-quality/similar-names';

const card = (id: string, inventoryNumber: string, name: string) => ({ id, inventoryNumber, name });

describe('normalizeCardName', () => {
  it('ignores case, punctuation, surrounding and repeated spaces', () => {
    expect(normalizeCardName('Стіл')).toBe('стіл');
    expect(normalizeCardName('  стіл ')).toBe('стіл');
    expect(normalizeCardName('Стіл.')).toBe('стіл');
    expect(normalizeCardName('Стіл   письмовий,  дерев’яний')).toBe('стіл письмовий дерев яний');
  });

  it('drops apostrophes so that spelling variants of one word meet', () => {
    expect(normalizeCardName("Об'єкт")).toBe(normalizeCardName('Обєкт'));
    expect(normalizeCardName('Об’єкт')).toBe(normalizeCardName('Обʼєкт'));
  });

  it('keeps digits, so numbered items stay different', () => {
    expect(normalizeCardName('Бронежилет А1')).not.toBe(normalizeCardName('Бронежилет А2'));
  });

  it('turns a name of punctuation only into an empty string', () => {
    expect(normalizeCardName(' - . ')).toBe('');
  });
});

describe('groupSimilarNames', () => {
  it('groups cards of equal normalized names and orders cards by inventory number', () => {
    const groups = groupSimilarNames([
      card('b', 'N-2', 'стіл '),
      card('a', 'N-1', 'Стіл'),
      card('c', 'N-3', 'Стіл.'),
      card('d', 'N-4', 'Крісло'),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.cards.map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });

  it('leaves a name that occurs once and numbered variants alone', () => {
    expect(
      groupSimilarNames([card('a', 'N-1', 'Бронежилет А1'), card('b', 'N-2', 'Бронежилет А2')]),
    ).toEqual([]);
  });

  it('never groups names that normalize to nothing', () => {
    expect(groupSimilarNames([card('a', 'N-1', '-'), card('b', 'N-2', '.')])).toEqual([]);
  });

  it('orders groups by normalized name', () => {
    const groups = groupSimilarNames([
      card('1', 'N-1', 'Яблуко'),
      card('2', 'N-2', 'яблуко'),
      card('3', 'N-3', 'Ґанок'),
      card('4', 'N-4', 'ґанок'),
      card('5', 'N-5', 'Абажур'),
      card('6', 'N-6', 'абажур'),
    ]);

    expect(groups.map((group) => group.cards[0]?.name.toLocaleLowerCase('uk-UA'))).toEqual([
      'абажур',
      'ґанок',
      'яблуко',
    ]);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm vitest run tests/unit/similar-names.test.ts`
Expected: FAIL — модуль не існує.

- [ ] **Step 3: Implement.** Створити `src/domain/data-quality/similar-names.ts`:

```ts
/** A card as the similar-name check sees it: identity, number for ordering, and the name. */
export type NamedCard = {
  readonly id: string;
  readonly inventoryNumber: string;
  readonly name: string;
};

/** Two or more cards whose names normalize to the same text. */
export type SimilarNameGroup = {
  readonly cards: readonly NamedCard[];
};

const apostrophes = /['’ʼ`]/gu;
const notLettersOrDigits = /[^\p{L}\p{N}]+/gu;

/**
 * The form in which two card names are compared: lower case, apostrophes dropped (so «Об'єкт» and
 * «Обєкт» meet), every other run of punctuation or spaces collapsed to one space, edges trimmed.
 * Digits stay, so «А1» and «А2» differ. A name of punctuation only becomes an empty string.
 */
export function normalizeCardName(name: string): string {
  return name
    .toLocaleLowerCase('uk-UA')
    .replace(apostrophes, '')
    .replace(notLettersOrDigits, ' ')
    .trim();
}

/**
 * Groups of two or more cards with equal normalized names, ordered by that name, the cards of a
 * group by inventory number. A name that normalizes to nothing joins no group.
 */
export function groupSimilarNames(cards: readonly NamedCard[]): SimilarNameGroup[] {
  const byName = new Map<string, NamedCard[]>();
  for (const card of cards) {
    const key = normalizeCardName(card.name);
    if (key === '') continue;
    byName.set(key, [...(byName.get(key) ?? []), card]);
  }
  return [...byName.entries()]
    .filter(([, members]) => members.length >= 2)
    .sort(([left], [right]) => left.localeCompare(right, 'uk'))
    .map(([, members]) => ({
      cards: [...members].sort((left, right) =>
        left.inventoryNumber.localeCompare(right.inventoryNumber, 'uk'),
      ),
    }));
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm vitest run tests/unit/similar-names.test.ts`
Expected: PASS (8 тестів).

- [ ] **Step 5: Commit**

```bash
git add src/domain/data-quality tests/unit/similar-names.test.ts
git commit -m "feat(domain): similar card names

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Читання звіту — контракт, use case, читач

**Files:**
- Create: `src/shared/data-quality/contract.ts`
- Create: `src/application/data-quality/ports.ts`, `failures.ts`, `data-quality-queries.ts`
- Create: `src/infrastructure/database/data-quality/sqlite-data-quality-reader.ts`
- Test: `tests/integration/data-quality.test.ts`, `tests/unit/data-quality-queries.test.ts`

**Interfaces:**
- Consumes: `groupSimilarNames` (Task 2); `readOrStorageFailure` (`src/infrastructure/database/read-or-storage-failure.ts`); `StorageFailure`.
- Produces (shared):

```ts
export type DataQualityGroupCode =
  | 'CARD_WITHOUT_CATEGORY' | 'CARD_WITHOUT_PRICE' | 'SIMILAR_CARD_NAMES'
  | 'PERSON_WITHOUT_BALANCE' | 'UNUSED_REFERENCE';
export type DataQualityCardDto = { readonly kind: 'CARD'; readonly inventoryItemId: string; readonly inventoryNumber: string; readonly name: string };
export type DataQualityTargetDto =
  | DataQualityCardDto
  | { readonly kind: 'PERSON'; readonly personId: string; readonly name: string }
  | { readonly kind: 'LOCATION'; readonly locationId: string; readonly name: string }
  | { readonly kind: 'REFERENCE'; readonly referenceKind: UnusedReferenceKind; readonly name: string };
export type UnusedReferenceKind = 'ACCOUNTING_BOOK' | 'INVENTORY_CATEGORY' | 'DOCUMENT_REGISTER' | 'STATUS';
export type DataQualityGroupDto =
  | { readonly code: 'SIMILAR_CARD_NAMES'; readonly clusters: readonly (readonly DataQualityCardDto[])[] }
  | { readonly code: Exclude<DataQualityGroupCode, 'SIMILAR_CARD_NAMES'>; readonly items: readonly DataQualityTargetDto[] };
export type DataQualityReportDto = { readonly checkedAt: string; readonly groups: readonly DataQualityGroupDto[] };
export const dataQualityChannels: { report: defineChannel<DataQualityReportDto>() with request z.undefined(), name 'accounting:data-quality:report' };
```

- Produces (application): `interface DataQualityReader { groups(): Result<readonly DataQualityGroupDto[], StorageFailure> }`; `type DataQualityFailure = StorageFailure`; `class DataQualityQueries { constructor(reader: DataQualityReader, now: () => Date = () => new Date()); report(): Promise<Result<DataQualityReportDto, DataQualityFailure>> }`.

- [ ] **Step 1: Контракт.** Створити `src/shared/data-quality/contract.ts`:

```ts
import { z } from 'zod';
import { defineChannel } from '../ipc/channel';

/** The closed set of checks, in the order the screen lists them. */
export type DataQualityGroupCode =
  | 'CARD_WITHOUT_CATEGORY'
  | 'CARD_WITHOUT_PRICE'
  | 'SIMILAR_CARD_NAMES'
  | 'PERSON_WITHOUT_BALANCE'
  | 'UNUSED_REFERENCE';

/** The reference catalogs that have no page of their own: their records are edited in settings. */
export type UnusedReferenceKind =
  | 'ACCOUNTING_BOOK'
  | 'INVENTORY_CATEGORY'
  | 'DOCUMENT_REGISTER'
  | 'STATUS';

export type DataQualityCardDto = {
  readonly kind: 'CARD';
  readonly inventoryItemId: string;
  readonly inventoryNumber: string;
  readonly name: string;
};

/** What a problem row points at; the renderer turns each kind into exactly one link. */
export type DataQualityTargetDto =
  | DataQualityCardDto
  | { readonly kind: 'PERSON'; readonly personId: string; readonly name: string }
  | { readonly kind: 'LOCATION'; readonly locationId: string; readonly name: string }
  | {
      readonly kind: 'REFERENCE';
      readonly referenceKind: UnusedReferenceKind;
      readonly name: string;
    };

/** `clusters` — each cluster is the cards one normalized name groups; `items` — one row each. */
export type DataQualityGroupDto =
  | {
      readonly code: 'SIMILAR_CARD_NAMES';
      readonly clusters: readonly (readonly DataQualityCardDto[])[];
    }
  | {
      readonly code: Exclude<DataQualityGroupCode, 'SIMILAR_CARD_NAMES'>;
      readonly items: readonly DataQualityTargetDto[];
    };

/** Always one group per check, in `DataQualityGroupCode` order; a clean check has no rows. */
export type DataQualityReportDto = {
  readonly checkedAt: string;
  readonly groups: readonly DataQualityGroupDto[];
};

/** The `dataQuality` namespace of `AccountingApi`. */
export const dataQualityChannels = {
  report: defineChannel<DataQualityReportDto>()({
    name: 'accounting:data-quality:report',
    request: z.undefined(),
  }),
} as const;
```

- [ ] **Step 2: Application.** Створити `src/application/data-quality/failures.ts`:

```ts
import type { StorageFailure } from '../storage-failure';

/** The only expected failure of the check: the database could not be read. */
export type DataQualityFailure = StorageFailure;
```

`ports.ts`:

```ts
import type { Result } from '../../domain/result';
import type { DataQualityGroupDto } from '../../shared/data-quality/contract';
import type { DataQualityFailure } from './failures';

/** The five checks as groups, one per `DataQualityGroupCode`, in that order; reads only. */
export interface DataQualityReader {
  groups(): Result<readonly DataQualityGroupDto[], DataQualityFailure>;
}
```

`data-quality-queries.ts`:

```ts
import { ok, type Result } from '../../domain/result';
import type { DataQualityReportDto } from '../../shared/data-quality/contract';
import type { DataQualityFailure } from './failures';
import type { DataQualityReader } from './ports';

/** The data-quality report: what the reader found and when it was asked. Never writes. */
export class DataQualityQueries {
  public constructor(
    private readonly reader: DataQualityReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  public report(): Promise<Result<DataQualityReportDto, DataQualityFailure>> {
    const groups = this.reader.groups();
    if (!groups.ok) return Promise.resolve(groups);
    return Promise.resolve(ok({ checkedAt: this.now().toISOString(), groups: groups.value }));
  }
}
```

- [ ] **Step 3: Write the failing tests.** `tests/unit/data-quality-queries.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { DataQualityQueries } from '../../src/application/data-quality/data-quality-queries';
import { err, ok } from '../../src/domain/result';

describe('DataQualityQueries', () => {
  it('stamps the groups with the time of the check', async () => {
    const queries = new DataQualityQueries(
      { groups: () => ok([{ code: 'CARD_WITHOUT_PRICE', items: [] }]) },
      () => new Date('2026-10-16T09:30:00.000Z'),
    );

    expect(await queries.report()).toEqual({
      ok: true,
      value: {
        checkedAt: '2026-10-16T09:30:00.000Z',
        groups: [{ code: 'CARD_WITHOUT_PRICE', items: [] }],
      },
    });
  });

  it('passes a storage failure through untouched', async () => {
    const failure = { code: 'STORAGE_FAILURE', message: 'Недоступне сховище' } as const;
    const queries = new DataQualityQueries({ groups: () => err(failure) });

    expect(await queries.report()).toEqual({ ok: false, error: failure });
  });
});
```

`tests/integration/data-quality.test.ts` (повний вміст; фікстура — база без сіду для карток, довідників і осіб, окрема seeded-база для документів):

```ts
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteDataQualityReader } from '../../src/infrastructure/database/data-quality/sqlite-data-quality-reader';
import type { DataQualityGroupDto } from '../../src/shared/data-quality/contract';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
afterEach(() => contexts.splice(0).forEach((context) => context.close()));

function fixture(options: { seeded?: boolean } = {}) {
  const context = openDatabase(':memory:');
  contexts.push(context);
  const { sqlite } = context;
  if (options.seeded) seedConfiguration(sqlite);
  const reader = new SqliteDataQualityReader(sqlite);
  const card = (
    id: string,
    inventoryNumber: string,
    name: string,
    extra: { priceMinor?: number; active?: boolean } = {},
  ) =>
    sqlite
      .prepare(
        `INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor, is_active)
         VALUES (?, ?, ?, 'шт.', ?, ?)`,
      )
      .run(id, inventoryNumber, name, extra.priceMinor ?? 100, extra.active === false ? 0 : 1);
  return { sqlite, reader, card };
}

function groupsOf(reader: SqliteDataQualityReader): Map<string, DataQualityGroupDto> {
  const result = reader.groups();
  if (!result.ok) throw new Error(result.error.code);
  return new Map(result.value.map((group) => [group.code, group]));
}

function itemsOf(reader: SqliteDataQualityReader, code: string) {
  const group = groupsOf(reader).get(code);
  if (!group || !('items' in group)) throw new Error(`no group ${code}`);
  return group.items;
}

describe('data quality reader', () => {
  it('returns the five groups, empty, in a fixed order on an empty database', () => {
    const { reader } = fixture();
    const result = reader.groups();

    expect(result).toEqual({
      ok: true,
      value: [
        { code: 'CARD_WITHOUT_CATEGORY', items: [] },
        { code: 'CARD_WITHOUT_PRICE', items: [] },
        { code: 'SIMILAR_CARD_NAMES', clusters: [] },
        { code: 'PERSON_WITHOUT_BALANCE', items: [] },
        { code: 'UNUSED_REFERENCE', items: [] },
      ],
    });
  });

  it('lists active cards with no category and leaves out categorized and archived ones', () => {
    const { sqlite, reader, card } = fixture();
    sqlite.exec(`INSERT INTO inventory_categories (id, name) VALUES ('cat', 'Меблі')`);
    card('a', 'N-A', 'Без категорії');
    card('b', 'N-B', 'З категорією');
    card('c', 'N-C', 'Архівна', { active: false });
    sqlite.exec(`INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES ('b', 'cat')`);

    expect(itemsOf(reader, 'CARD_WITHOUT_CATEGORY')).toEqual([
      { kind: 'CARD', inventoryItemId: 'a', inventoryNumber: 'N-A', name: 'Без категорії' },
    ]);
  });

  it('lists active cards with a zero price and leaves out priced and archived ones', () => {
    const { reader, card } = fixture();
    card('a', 'N-A', 'Без ціни', { priceMinor: 0 });
    card('b', 'N-B', 'З ціною', { priceMinor: 1 });
    card('c', 'N-C', 'Архівна без ціни', { priceMinor: 0, active: false });

    expect(itemsOf(reader, 'CARD_WITHOUT_PRICE').map((item) => (item.kind === 'CARD' ? item.inventoryItemId : null))).toEqual(['a']);
  });

  it('clusters active cards with similar names and leaves out numbered variants and archived twins', () => {
    const { reader, card } = fixture();
    card('1', 'N-1', 'Стіл');
    card('2', 'N-2', 'стіл ');
    card('3', 'N-3', 'Стіл.');
    card('4', 'N-4', 'Бронежилет А1');
    card('5', 'N-5', 'Бронежилет А2');
    card('6', 'N-6', 'Стіл', { active: false });
    card('7', 'N-7', "Об'єкт");
    card('8', 'N-8', 'Обєкт');

    const group = groupsOf(reader).get('SIMILAR_CARD_NAMES');
    if (!group || !('clusters' in group)) throw new Error('no clusters');

    expect(group.clusters.map((cluster) => cluster.map((member) => member.inventoryItemId))).toEqual([
      ['7', '8'],
      ['1', '2', '3'],
    ]);
  });

  it('lists active people with no positive balance anywhere', () => {
    const { sqlite, reader, card } = fixture();
    sqlite.exec(`
      INSERT INTO locations (id, name) VALUES ('loc', 'Склад');
      INSERT INTO responsible_people (id, name, is_active) VALUES
        ('holder', 'Має майно', 1), ('empty', 'Без майна', 1),
        ('zero', 'Лише нуль', 1), ('off', 'Неактивна', 0);
    `);
    card('a', 'N-A', 'Річ');
    sqlite.exec(`
      INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, served_since, quantity_milli)
      VALUES ('a', 'loc', 'holder', NULL, 1000), ('a', 'loc', 'zero', NULL, 0);
    `);

    expect(itemsOf(reader, 'PERSON_WITHOUT_BALANCE')).toEqual([
      { kind: 'PERSON', personId: 'empty', name: 'Без майна' },
      { kind: 'PERSON', personId: 'zero', name: 'Лише нуль' },
    ]);
  });

  it('lists active books and categories that no card uses, archived cards counting as use', () => {
    const { sqlite, reader, card } = fixture();
    sqlite.exec(`
      INSERT INTO accounting_books (id, name, is_active) VALUES
        ('used', 'Книга з картками', 1), ('archived-use', 'Книга з архівною', 1),
        ('free', 'Порожня книга', 1), ('off', 'Неактивна книга', 0);
      INSERT INTO inventory_categories (id, name, is_active) VALUES
        ('c-used', 'Використана', 1), ('c-free', 'Вільна', 1), ('c-off', 'Неактивна', 0);
    `);
    card('a', 'N-A', 'Одна');
    card('b', 'N-B', 'Архівна', { active: false });
    sqlite.exec(`
      UPDATE inventory_items SET book_id = 'used' WHERE id = 'a';
      UPDATE inventory_items SET book_id = 'archived-use' WHERE id = 'b';
      INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES ('a', 'c-used');
    `);

    expect(itemsOf(reader, 'UNUSED_REFERENCE')).toEqual([
      { kind: 'REFERENCE', referenceKind: 'ACCOUNTING_BOOK', name: 'Порожня книга' },
      { kind: 'REFERENCE', referenceKind: 'INVENTORY_CATEGORY', name: 'Вільна' },
    ]);
  });

  it('treats a place with a balance, an operation or an assigned person as used', () => {
    const { sqlite, reader, card } = fixture();
    sqlite.exec(`
      INSERT INTO operation_types (id, name, primitive) VALUES ('opening', 'Початковий залишок', 'INCOMING');
      INSERT INTO locations (id, name, is_active) VALUES
        ('with-balance', 'З залишком', 1), ('with-draft', 'З чернеткою', 1),
        ('with-person', 'З особою', 1), ('free', 'Вільне', 1), ('off', 'Неактивне', 0);
      INSERT INTO responsible_people (id, name) VALUES ('p', 'Особа');
      INSERT INTO location_person_assignments (location_id, person_id) VALUES ('with-person', 'p');
      INSERT INTO operations (id, operation_type_id, state, operation_date, destination_location_id)
      VALUES ('draft', 'opening', 'DRAFT', '2026-03-01', 'with-draft');
    `);
    card('a', 'N-A', 'Річ');
    sqlite.exec(`
      INSERT INTO balances (inventory_item_id, location_id, responsible_person_id, served_since, quantity_milli)
      VALUES ('a', 'with-balance', NULL, NULL, 1000);
    `);

    expect(itemsOf(reader, 'UNUSED_REFERENCE')).toEqual([
      { kind: 'LOCATION', locationId: 'free', name: 'Вільне' },
    ]);
  });

  it('lists active registers without documents and statuses outside every route', () => {
    const { sqlite, reader } = fixture({ seeded: true });
    sqlite.exec(`
      INSERT INTO document_registers (id, name, is_active) VALUES
        ('R-used', 'Журнал із документами', 1), ('R-free', 'Порожній журнал', 1), ('R-off', 'Неактивний', 0);
      INSERT INTO statuses (id, name, is_active) VALUES ('orphan', 'Без маршруту', 1), ('orphan-off', 'Неактивний', 0);
      INSERT INTO documents (id, document_type_id, status_id, register_id)
      VALUES ('d1', 'demand-invoice', 'drafted', 'R-used');
    `);

    expect(itemsOf(reader, 'UNUSED_REFERENCE')).toEqual([
      { kind: 'REFERENCE', referenceKind: 'DOCUMENT_REGISTER', name: 'Порожній журнал' },
      { kind: 'REFERENCE', referenceKind: 'STATUS', name: 'Без маршруту' },
    ]);
  });

  it('changes nothing in the database', () => {
    const { sqlite, reader, card } = fixture();
    sqlite.exec(`INSERT INTO responsible_people (id, name) VALUES ('p', 'Особа')`);
    card('a', 'N-A', 'Стіл', { priceMinor: 0 });
    card('b', 'N-B', 'стіл');
    const tables = sqlite
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
      .pluck()
      .all() as string[];
    const snapshot = () =>
      tables.map((table) => [
        table,
        (sqlite.prepare(`SELECT COUNT(*) FROM "${table}"`).pluck().get() as number),
      ]);
    const before = snapshot();

    reader.groups();
    reader.groups();

    expect(snapshot()).toEqual(before);
  });
});
```

Порядок рядків у групі невикористаних записів: книги, категорії, місця, журнали, статуси, за назвою всередині виду; кластери — за нормалізованою назвою.

Run: `pnpm vitest run tests/unit/data-quality-queries.test.ts tests/integration/data-quality.test.ts`
Expected: FAIL — модулі не існують.

- [ ] **Step 4: Implement the reader.** Створити `src/infrastructure/database/data-quality/sqlite-data-quality-reader.ts`:

```ts
import type BetterSqlite3 from 'better-sqlite3';
import type { DataQualityFailure } from '../../../application/data-quality/failures';
import type { DataQualityReader } from '../../../application/data-quality/ports';
import { groupSimilarNames } from '../../../domain/data-quality/similar-names';
import type { Result } from '../../../domain/result';
import type {
  DataQualityCardDto,
  DataQualityGroupDto,
  DataQualityTargetDto,
  UnusedReferenceKind,
} from '../../../shared/data-quality/contract';
import { readOrStorageFailure } from '../read-or-storage-failure';

type CardRow = { readonly inventoryItemId: string; readonly inventoryNumber: string; readonly name: string };
type NamedRow = { readonly id: string; readonly name: string };

const cardSelect = `
  SELECT inventory_items.id AS inventoryItemId,
         inventory_items.inventory_number AS inventoryNumber,
         inventory_items.name AS name
  FROM inventory_items`;

/** The unused-record query of each catalog that has no page of its own. */
const unusedReferenceQueries = {
  ACCOUNTING_BOOK: `SELECT id, name FROM accounting_books
    WHERE is_active = 1
      AND NOT EXISTS (SELECT 1 FROM inventory_items WHERE inventory_items.book_id = accounting_books.id)`,
  INVENTORY_CATEGORY: `SELECT id, name FROM inventory_categories
    WHERE is_active = 1
      AND NOT EXISTS (
        SELECT 1 FROM inventory_item_categories
        WHERE inventory_item_categories.category_id = inventory_categories.id)`,
  DOCUMENT_REGISTER: `SELECT id, name FROM document_registers
    WHERE is_active = 1
      AND NOT EXISTS (SELECT 1 FROM documents WHERE documents.register_id = document_registers.id)`,
  // A document's status is always a row of its type's route, so "in no route" also means "on no
  // document".
  STATUS: `SELECT id, name FROM statuses
    WHERE is_active = 1
      AND NOT EXISTS (
        SELECT 1 FROM document_type_statuses
        WHERE document_type_statuses.status_id = statuses.id)`,
} as const satisfies Record<UnusedReferenceKind, string>;

const byName = (left: { readonly name: string }, right: { readonly name: string }): number =>
  left.name.localeCompare(right.name, 'uk');

const toCard = (row: CardRow): DataQualityCardDto => ({ kind: 'CARD', ...row });

/**
 * SQLite `DataQualityReader`: five read-only checks over active cards and active catalog records.
 * It writes nothing and opens no transaction; a storage error becomes `StorageFailure`.
 */
export class SqliteDataQualityReader implements DataQualityReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public groups(): Result<readonly DataQualityGroupDto[], DataQualityFailure> {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: (): readonly DataQualityGroupDto[] => [
        { code: 'CARD_WITHOUT_CATEGORY', items: this.cardsWithoutCategory() },
        { code: 'CARD_WITHOUT_PRICE', items: this.cardsWithoutPrice() },
        { code: 'SIMILAR_CARD_NAMES', clusters: this.similarNameClusters() },
        { code: 'PERSON_WITHOUT_BALANCE', items: this.peopleWithoutBalance() },
        { code: 'UNUSED_REFERENCE', items: this.unusedReferences() },
      ],
    });
  }

  private cardsWithoutCategory(): DataQualityTargetDto[] {
    return (
      this.sqlite
        .prepare(
          `${cardSelect}
           WHERE inventory_items.is_active = 1
             AND NOT EXISTS (
               SELECT 1 FROM inventory_item_categories
               WHERE inventory_item_categories.inventory_item_id = inventory_items.id)
           ORDER BY inventory_items.inventory_number, inventory_items.id`,
        )
        .all() as CardRow[]
    ).map(toCard);
  }

  private cardsWithoutPrice(): DataQualityTargetDto[] {
    return (
      this.sqlite
        .prepare(
          `${cardSelect}
           WHERE inventory_items.is_active = 1 AND inventory_items.unit_price_minor = 0
           ORDER BY inventory_items.inventory_number, inventory_items.id`,
        )
        .all() as CardRow[]
    ).map(toCard);
  }

  private similarNameClusters(): (readonly DataQualityCardDto[])[] {
    const rows = this.sqlite
      .prepare(`${cardSelect} WHERE inventory_items.is_active = 1`)
      .all() as CardRow[];
    return groupSimilarNames(
      rows.map((row) => ({
        id: row.inventoryItemId,
        inventoryNumber: row.inventoryNumber,
        name: row.name,
      })),
    ).map((group) =>
      group.cards.map(
        (member): DataQualityCardDto => ({
          kind: 'CARD',
          inventoryItemId: member.id,
          inventoryNumber: member.inventoryNumber,
          name: member.name,
        }),
      ),
    );
  }

  private peopleWithoutBalance(): DataQualityTargetDto[] {
    const rows = this.sqlite
      .prepare(
        `SELECT responsible_people.id AS id, responsible_people.name AS name
         FROM responsible_people
         WHERE responsible_people.is_active = 1
           AND NOT EXISTS (
             SELECT 1 FROM balances
             WHERE balances.responsible_person_id = responsible_people.id
               AND balances.quantity_milli > 0)`,
      )
      .all() as NamedRow[];
    return rows
      .sort(byName)
      .map((row) => ({ kind: 'PERSON', personId: row.id, name: row.name }));
  }

  /** Books, categories, places, registers, statuses: the order the settings tabs list them. */
  private unusedReferences(): DataQualityTargetDto[] {
    return [
      ...this.unusedCatalogRecords('ACCOUNTING_BOOK'),
      ...this.unusedCatalogRecords('INVENTORY_CATEGORY'),
      ...this.unusedLocations(),
      ...this.unusedCatalogRecords('DOCUMENT_REGISTER'),
      ...this.unusedCatalogRecords('STATUS'),
    ];
  }

  private unusedCatalogRecords(kind: UnusedReferenceKind): DataQualityTargetDto[] {
    return (this.sqlite.prepare(unusedReferenceQueries[kind]).all() as NamedRow[])
      .sort(byName)
      .map((row): DataQualityTargetDto => ({ kind: 'REFERENCE', referenceKind: kind, name: row.name }));
  }

  /** A place is in use by a positive balance, any operation (a draft too) or a pinned person. */
  private unusedLocations(): DataQualityTargetDto[] {
    return (
      this.sqlite
        .prepare(
          `SELECT locations.id AS id, locations.name AS name
           FROM locations
           WHERE locations.is_active = 1
             AND NOT EXISTS (
               SELECT 1 FROM balances
               WHERE balances.location_id = locations.id AND balances.quantity_milli > 0)
             AND NOT EXISTS (
               SELECT 1 FROM operations
               WHERE operations.source_location_id = locations.id
                  OR operations.destination_location_id = locations.id)
             AND NOT EXISTS (
               SELECT 1 FROM location_person_assignments
               WHERE location_person_assignments.location_id = locations.id)`,
        )
        .all() as NamedRow[]
    )
      .sort(byName)
      .map((row): DataQualityTargetDto => ({ kind: 'LOCATION', locationId: row.id, name: row.name }));
  }
}
```

- [ ] **Step 5: Run to verify it passes**

Run: `pnpm vitest run tests/unit/data-quality-queries.test.ts tests/integration/data-quality.test.ts`
Expected: PASS (11 тестів: 9 інтеграційних у `data-quality.test.ts` і 2 юніт у `data-quality-queries.test.ts`). Порядок кластерів перевіряється за українським колаціонуванням: «об єкт» стоїть перед «стіл».

- [ ] **Step 6: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src tests
git commit -m "feat(data-quality): read the data quality report

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: IPC-канал і композиція

**Files:**
- Create: `src/main/modules/data-quality.ts`
- Modify: `src/shared/ipc/registry.ts`, `src/main/composition-root.ts`
- Test: `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: `DataQualityQueries`, `SqliteDataQualityReader` (Task 3).
- Produces: `window.accountingApi.dataQuality.report()`; `createDataQualityModule(context)`, `registerDataQualityIpc(handle, module)`, тип `DataQualityModule = { queries: Pick<DataQualityQueries, 'report'> }`.

- [ ] **Step 1: Write the failing tests.** У `tests/integration/ipc-handlers.test.ts` продублювати кожне місце, де згадується `home` / `homeChannels`:
  - імпорти: `import { dataQualityChannels } from '../../src/shared/data-quality/contract';` і `import { registerDataQualityIpc, type DataQualityModule } from '../../src/main/modules/data-quality';`;
  - у `expect(Object.keys(api)).toEqual([...])` додати `'dataQuality'` останнім (після `'references'`), а після блоку `expect(Object.keys(api.home)).toEqual(['getDashboard']);` додати `expect(Object.keys(api.dataQuality)).toEqual(['report']);`;
  - у масив викликів каналів: `{ invoke: () => api.dataQuality.report(), channel: dataQualityChannels.report.name, request: undefined }`;
  - у тип `TestIpcServices` і `createStubIpcServices` додати `dataQuality: DataQualityModule['queries']` зі стабом `report: async () => ({ ok: true, value: { checkedAt: '2026-10-16T09:30:00.000Z', groups: [] } })`, а в `registerForTest` — `registerDataQualityIpc(createHandle({...так само, як для home...}), { queries: services.dataQuality ?? defaults.dataQuality })`;
  - у список очікуваних імен каналів тесту «registers exactly the typed channel allowlist» додати `...Object.values(dataQualityChannels).map((channel) => channel.name),`;
  - окремий тест: обробник каналу без запиту викликає `report` і повертає значення:

```ts
  it('answers the data quality report without a request', async () => {
    const { handlers } = registerForTest(createStubIpcServices());

    const result = await handlers.get(dataQualityChannels.report.name)?.({} as IpcMainInvokeEvent, undefined);

    expect(result).toEqual({
      ok: true,
      value: { checkedAt: '2026-10-16T09:30:00.000Z', groups: [] },
    });
  });
```

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts`
Expected: FAIL.

- [ ] **Step 2: Модуль main.** Створити `src/main/modules/data-quality.ts`:

```ts
import { DataQualityQueries } from '../../application/data-quality/data-quality-queries';
import { SqliteDataQualityReader } from '../../infrastructure/database/data-quality/sqlite-data-quality-reader';
import { dataQualityChannels } from '../../shared/data-quality/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** The data-quality report query; it has no write command and no desktop capability. */
export type DataQualityModule = { readonly queries: Pick<DataQualityQueries, 'report'> };

/** Wires the report to the read-only SQLite adapter of the given database. */
export function createDataQualityModule(context: Pick<ModuleContext, 'sqlite'>): DataQualityModule {
  return { queries: new DataQualityQueries(new SqliteDataQualityReader(context.sqlite)) };
}

/** Registers the one typed `dataQuality` channel. */
export function registerDataQualityIpc(handle: Handle, module: DataQualityModule): void {
  handle(dataQualityChannels.report, () => module.queries.report());
}
```

- [ ] **Step 3: Реєстр і корінь.** У `src/shared/ipc/registry.ts` додати імпорт `import { dataQualityChannels } from '../data-quality/contract';` і останнім полем `accountingChannels` — `dataQuality: dataQualityChannels,` (після `references`). У `src/main/composition-root.ts` додати `import { createDataQualityModule, registerDataQualityIpc } from './modules/data-quality';` і після `registerReferencesIpc(...)` рядок `registerDataQualityIpc(handle, createDataQualityModule(moduleContext));`.

- [ ] **Step 4: Run to verify it passes**

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts`
Expected: PASS.

- [ ] **Step 5: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS. Якщо інший тест перераховує простори імен жорстко (`tests/unit/channel-api.test.ts`), додати `dataQuality`.

- [ ] **Step 6: Commit**

```bash
git add src tests
git commit -m "feat(ipc): data quality report channel

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Екран «Перевірка даних»

**Files:**
- Create: `src/features/data-quality/index.ts`, `routes.tsx`
- Create: `src/features/data-quality/api/data-quality-api.ts`
- Create: `src/features/data-quality/model/data-quality-groups.ts`
- Create: `src/features/data-quality/ui/DataQualityTargetLink/DataQualityTargetLink.tsx`, `index.ts`
- Create: `src/features/data-quality/ui/DataQualityGroups/DataQualityGroups.tsx`, `DataQualityGroups.module.css`, `index.ts`
- Create: `src/features/data-quality/pages/DataQualityPage/DataQualityPage.tsx`, `index.ts`
- Modify: `src/renderer/app/router.tsx`, `src/features/tools/pages/ToolsPage/ToolsPage.tsx`, `src/features/help/model/chapters/tools.ts`

**Interfaces:**
- Consumes: `window.accountingApi.dataQuality.report` (Task 4); `DataQualityReportDto` та споріднені типи; `QueryState`, `Page`, `formatDateTime`.
- Produces: маршрут `/tools/data-quality`; `createDataQualityRoutes`.

Перед кодом прочитати `docs/rules/renderer.md`. Renderer без автотестів: Step 8–9.

- [ ] **Step 1: API.** `api/data-quality-api.ts`:

```ts
import { queryOptions, useQuery } from '@tanstack/react-query';
import type { DataQualityReportDto } from '../../../shared/data-quality/contract';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

const dataQualityKeys = {
  all: ['data-quality'] as const,
  report: () => [...dataQualityKeys.all, 'report'] as const,
};

/** The report is stale at once, so every opening of the screen reads it afresh. */
export function useDataQualityReportQuery() {
  return useQuery(
    queryOptions({
      queryKey: dataQualityKeys.report(),
      queryFn: (): Promise<DataQualityReportDto> =>
        invokeAccountingApi(
          () => window.accountingApi.dataQuality.report(),
          'Не вдалося виконати перевірку даних',
        ),
    }),
  );
}
```

- [ ] **Step 2: Модель.** `model/data-quality-groups.ts` — один `Record` за кодом групи (порядок задає масив кодів) і чиста лічба:

```ts
import type {
  DataQualityGroupCode,
  DataQualityGroupDto,
  DataQualityReportDto,
} from '../../../shared/data-quality/contract';

/** Title and hint of every check; the single place the closed set of checks maps to copy. */
export const dataQualityGroupTexts = {
  CARD_WITHOUT_CATEGORY: {
    title: 'Картки без категорії',
    hint: 'Відкрийте картку й оберіть категорію.',
  },
  CARD_WITHOUT_PRICE: {
    title: 'Картки без ціни',
    hint: 'Ціна за одиницю дорівнює нулю: вартість таких карток у звітах нульова.',
  },
  SIMILAR_CARD_NAMES: {
    title: 'Картки зі схожими назвами',
    hint: 'Назви збігаються з точністю до регістру, пробілів і розділових знаків, а номери різні: можливо, це дублікат.',
  },
  PERSON_WITHOUT_BALANCE: {
    title: 'Особи без залишків',
    hint: 'У активної особи немає майна: якщо вона більше не відповідає за майно, її можна деактивувати.',
  },
  UNUSED_REFERENCE: {
    title: 'Невикористані записи довідників',
    hint: 'Активний запис, на який ніхто не посилається: його можна деактивувати або видалити з обігу.',
  },
} as const satisfies Record<DataQualityGroupCode, { readonly title: string; readonly hint: string }>;

/** How many problems a check found: rows, or clusters of similar names. */
export function groupProblemCount(group: DataQualityGroupDto): number {
  return group.code === 'SIMILAR_CARD_NAMES' ? group.clusters.length : group.items.length;
}

export function reportProblemCount(report: DataQualityReportDto): number {
  return report.groups.reduce((total, group) => total + groupProblemCount(group), 0);
}
```

- [ ] **Step 3: Посилання.** `ui/DataQualityTargetLink/DataQualityTargetLink.tsx` — літеральні маршрути, один `<Link>` на вид цілі:

```tsx
import { Link } from '@tanstack/react-router';
import type {
  DataQualityTargetDto,
  UnusedReferenceKind,
} from '../../../../shared/data-quality/contract';

// Books, categories, registers and statuses have no page of their own: their records are edited
// in the settings tab of the catalog, found by name.
const settingsTabByReferenceKind = {
  ACCOUNTING_BOOK: 'books',
  INVENTORY_CATEGORY: 'categories',
  DOCUMENT_REGISTER: 'registers',
  STATUS: 'statuses',
} as const satisfies Record<UnusedReferenceKind, string>;

type DataQualityTargetLinkProps = { readonly target: DataQualityTargetDto };

/** One problem row: the record's name as a link to where the problem can be fixed. */
export function DataQualityTargetLink({ target }: DataQualityTargetLinkProps) {
  switch (target.kind) {
    case 'CARD':
      return (
        <Link to="/inventory/$inventoryId" params={{ inventoryId: target.inventoryItemId }}>
          {target.inventoryNumber} · {target.name}
        </Link>
      );
    case 'PERSON':
      return (
        <Link to="/settings/people/$personId" params={{ personId: target.personId }}>
          {target.name}
        </Link>
      );
    case 'LOCATION':
      return (
        <Link to="/settings/locations/$locationId" params={{ locationId: target.locationId }}>
          {target.name}
        </Link>
      );
    case 'REFERENCE':
      return (
        <Link
          to="/settings"
          search={{ tab: settingsTabByReferenceKind[target.referenceKind], query: target.name }}
        >
          {target.name}
        </Link>
      );
  }
}
```

`index.ts`: `export { DataQualityTargetLink } from './DataQualityTargetLink';`.

- [ ] **Step 4: Групи.** `ui/DataQualityGroups/DataQualityGroups.tsx`:

```tsx
import type { CollapseProps } from 'antd';
import { Badge, Collapse, Flex, Typography } from 'antd';
import type {
  DataQualityGroupDto,
  DataQualityReportDto,
  DataQualityTargetDto,
  UnusedReferenceKind,
} from '../../../../shared/data-quality/contract';
import { dataQualityGroupTexts, groupProblemCount } from '../../model/data-quality-groups';
import { DataQualityTargetLink } from '../DataQualityTargetLink';
import styles from './DataQualityGroups.module.css';

const referenceKindLabels = {
  ACCOUNTING_BOOK: 'Книга обліку',
  INVENTORY_CATEGORY: 'Категорія',
  DOCUMENT_REGISTER: 'Журнал реєстрації',
  STATUS: 'Статус',
} as const satisfies Record<UnusedReferenceKind, string>;

/** The kind of record a row of the unused-records check names, `null` where the link says it. */
function kindLabel(target: DataQualityTargetDto): string | null {
  if (target.kind === 'REFERENCE') return referenceKindLabels[target.referenceKind];
  if (target.kind === 'LOCATION') return 'Місце зберігання';
  return null;
}

function GroupContent({ group }: { readonly group: DataQualityGroupDto }) {
  return (
    <>
      <Typography.Text type="secondary" className={styles.hint}>
        {dataQualityGroupTexts[group.code].hint}
      </Typography.Text>
      {group.code === 'SIMILAR_CARD_NAMES' ? (
        group.clusters.map((cluster) => (
          <section key={cluster[0]?.inventoryItemId} className={styles.cluster}>
            <Typography.Text strong>{cluster[0]?.name}</Typography.Text>
            <ul className={styles.list}>
              {cluster.map((card) => (
                <li key={card.inventoryItemId}>
                  <DataQualityTargetLink target={card} />
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <ul className={styles.list}>
          {group.items.map((target) => (
            <li key={JSON.stringify(target)}>
              {kindLabel(target) !== null ? (
                <Typography.Text type="secondary">{kindLabel(target)}: </Typography.Text>
              ) : null}
              <DataQualityTargetLink target={target} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

type DataQualityGroupsProps = { readonly report: DataQualityReportDto };

// One collapsible section per check, in the report's order: the count of problems in the header,
// the hint and the linked rows inside. A clean check is a disabled section reading «Зауважень немає».
export function DataQualityGroups({ report }: DataQualityGroupsProps) {
  const items: CollapseProps['items'] = report.groups.map((group) => {
    const count = groupProblemCount(group);
    return {
      key: group.code,
      collapsible: count === 0 ? 'disabled' : undefined,
      label: (
        <Flex justify="space-between" align="center" gap="small">
          <Typography.Text>{dataQualityGroupTexts[group.code].title}</Typography.Text>
          {count === 0 ? (
            <Typography.Text type="secondary">Зауважень немає</Typography.Text>
          ) : (
            <Badge count={count} color="var(--ant-color-warning)" />
          )}
        </Flex>
      ),
      children: <GroupContent group={group} />,
    };
  });

  return (
    <Collapse
      items={items}
      styles={{
        header: { alignItems: 'center', padding: '15px 16px' },
        body: { padding: '0 16px 16px' },
      }}
    />
  );
}
```

`DataQualityGroups.module.css`:

```css
.hint {
  display: block;
  margin-bottom: 8px;
}

.cluster {
  margin-top: 12px;
}

.list {
  margin: 4px 0 0;
  padding-inline-start: 20px;
}
```

`index.ts`: `export { DataQualityGroups } from './DataQualityGroups';`.

- [ ] **Step 5: Сторінка.** `pages/DataQualityPage/DataQualityPage.tsx`:

```tsx
import { Alert, Button, Space, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { Page, QueryState } from '../../../../renderer/lib/components';
import { formatDateTime } from '../../../../renderer/lib/format-date';
import { useDataQualityReportQuery } from '../../api/data-quality-api';
import { reportProblemCount } from '../../model/data-quality-groups';
import { DataQualityGroups } from '../../ui/DataQualityGroups';

export function DataQualityPage() {
  const report = useDataQualityReportQuery();

  return (
    <Page
      backTo="/tools"
      title="Перевірка даних"
      subtitle="Дрібні проблеми наповнення: картки без категорії чи ціни, схожі назви, особи без залишків, невикористані записи довідників"
      actions={
        <Button loading={report.isFetching} onClick={() => void report.refetch()}>
          Перевірити знову
        </Button>
      }
    >
      <QueryState
        query={report}
        loading="Перевіряємо дані…"
        failed="Не вдалося виконати перевірку даних"
      >
        {(data) => {
          const problemCount = reportProblemCount(data);
          return (
            <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
              <Alert
                type={problemCount === 0 ? 'success' : 'warning'}
                showIcon
                title={problemCount === 0 ? 'Зауважень немає' : `Знайдено зауважень: ${problemCount}`}
                description={`Перевірено ${formatDateTime(data.checkedAt)}. Перевірка лише читає дані й нічого не змінює.`}
              />
              <DataQualityGroups report={data} />
              <Typography.Text type="secondary">
                Цілісність файла бази й журналу перевіряється окремо, у розділі{' '}
                <Link to="/data">«Дані»</Link>.
              </Typography.Text>
            </Space>
          );
        }}
      </QueryState>
    </Page>
  );
}
```

`index.ts`: `export { DataQualityPage } from './DataQualityPage';`.

- [ ] **Step 6: Маршрут.** `routes.tsx`:

```tsx
import { type AnyRoute, createRoute } from '@tanstack/react-router';
import { DataQualityPage } from './pages/DataQualityPage';

export function createDataQualityRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  return [
    createRoute({
      getParentRoute: () => parentRoute,
      path: '/tools/data-quality',
      staticData: { sectionKey: 'tools', screenLabel: 'Перевірка даних' },
      component: DataQualityPage,
    }),
  ] as const;
}
```

`index.ts`: `export { createDataQualityRoutes } from './routes';`. У `src/renderer/app/router.tsx` додати `import { createDataQualityRoutes } from '../../features/data-quality';` і `...createDataQualityRoutes(rootRoute),` у `addChildren` після `...createToolsRoutes(rootRoute)`.

- [ ] **Step 7: Плитка й довідка.** У `ToolsPage.tsx` імпортувати `SafetyCertificateOutlined` з `@ant-design/icons` і додати елемент `tools`: `title: 'Перевірка даних'`, `description: 'Дрібні проблеми наповнення: картки без категорії чи ціни, схожі назви, особи без залишків, невикористані записи довідників'`, `to: '/tools/data-quality'`, `icon: SafetyCertificateOutlined`. У `src/features/help/model/chapters/tools.ts` додати тему `id: 'data-quality'`, `title: 'Перевірити наповнення даних'`, `when: 'Хочеться навести лад у картках і довідниках: знайти картки без категорії чи ціни, дублікати й записи, якими ніхто не користується.'`, кроки (відкрити «Інструменти» → «Перевірка даних» з посиланням `{ to: '/tools/data-quality' }`; розгорнути секцію з зауваженнями; натиснути рядок, що відкриє картку чи налаштування, і виправити), `result: 'Після виправлення натисніть «Перевірити знову»: рядок зникне зі списку.'`, `pitfalls`: перевірка нічого не змінює сама; архівні картки й неактивні записи не перевіряються; схожі назви — не обов'язково дублікати: однакова назва з різними номерами буває в однотипного майна; цілісність файла бази й журналу перевіряє розділ «Дані».

- [ ] **Step 8: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS. Якщо типізований `search` для `to="/settings"` вимагає й інших полів, передати лише `tab` і `query`: схема має `.default` на обох.

- [ ] **Step 9: Ручна перевірка в Electron** (на ізольованій демонстраційній базі; робочу не чіпати) — якщо виконавець не може керувати вікном, записати це в журнал як ruling і передати користувачеві перелік: (1) плитка в «Інструментах», «Назад» до каталогу; (2) зведення й лічильники секцій збігаються з базою; (3) картка без категорії веде на свою сторінку; (4) після виправлення й «Перевірити знову» рядок зникає; (5) кластер схожих назв показує всі картки; (6) особа веде на `/settings/people/…`, місце — на `/settings/locations/…`; (7) книга чи категорія відкриває вкладку налаштувань із пошуком за назвою; (8) порожня база показує «Зауважень немає».

- [ ] **Step 10: Commit**

```bash
git add src
git commit -m "feat(data-quality): data quality check tool

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Статус і архітектура

**Files:**
- Modify: `docs/status.md`, `docs/architecture.md`
- Delete: `docs/superpowers/plans/2026-10-16-data-quality.md`

- [ ] **Step 1: `docs/status.md`.** Додати абзац у стилі наявних: інструмент реалізовано, що перевірено (кількість тестів із гейту), що не перевірено (ручний прохід). Нічого, чого не запускали.
- [ ] **Step 2: `docs/architecture.md`.** Додати розділ «Перевірка даних — закритий набір перевірок наповнення (рішення 64)»: звіт — п'ять груп за стабільним кодом, одна відповідність код → текст у renderer; читач лише читає й не відкриває транзакцій; «схожі назви» — точний збіг після нормалізації в чистому домені, нечітке порівняння відхилено через хибні спрацювання на близьких, але різних найменуваннях; «статус без маршруту» вичерпує «статус без документів», бо документ завжди має рядок маршруту свого типу; чому не розширено «Перевірити цілісність даних»: інше питання (файл і журнал проти наповнення).
- [ ] **Step 3: Прибрати план.** `git rm docs/superpowers/plans/2026-10-16-data-quality.md`.
- [ ] **Step 4: Run the gate**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add docs
git commit -m "docs: status and architecture for the data quality check

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

## Self-Review

**Spec coverage.** П'ять перевірок і їхні межі — Task 3 (читач і тести: архівні й неактивні виключені, нульовий баланс, місце з чернеткою/особою, книга з архівною карткою, реєстр, статус поза маршрутом). Нормалізація й групи — Task 2. Порожня база й сталий порядок — Task 3. Лише читання — Task 3 (тест незмінності й відсутність записів у читачі). Канал `dataQuality.report` і `z.undefined()` — Task 3–4. Посилання за видом — Task 5. Зведення, секції, «Перевірити знову», актуальність при відкритті — Task 5. Спека, рішення 64, простір імен — Task 1, 6. Прогалин не знайдено.

**Відхилення від затвердженої спеки.** Одне, суто логічне: правило «статус, якого немає в жодному маршруті й на жодному документі» реалізовано як «немає в жодному маршруті», бо складений зовнішній ключ `documents(document_type_id, status_id)` гарантує, що статус документа завжди є в маршруті його типу; поведінка та сама, коментар у читачі й запис в архітектурі це пояснюють.

**Узгодженість типів.** `DataQualityGroupDto` (Task 3) читає `data-quality-groups.ts` (Task 5) за `code`, `items`, `clusters`; `DataQualityTargetDto` розбирає `DataQualityTargetLink` вичерпним `switch`. `DataQualityReader.groups()` (Task 3) викликає `DataQualityQueries` (Task 3) і модуль main (Task 4). `UnusedReferenceKind` (контракт) відображається у вкладки налаштувань `Record`-ом (Task 5).

**Review Focus → тести.** Архівні/неактивні — Task 3 (усі кейси перевірок). Нормалізація й цифри — Task 2. Особа з залишком в іншому місці та лише з нулем — Task 3 («people with no positive balance»; особа `holder` має залишок у місці, `zero` лише нульовий). Використане місце й книга з архівною карткою — Task 3. Порожня база й незмінність — Task 3.
