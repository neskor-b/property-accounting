# Порожня стартова база (12a) — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Прибрати з `create-schema.ts` усі стартові дані конфігурації обліку й віддати головній похідний прогрес налаштування, щоб порожня база не була глухим кутом.

**Architecture:** Пʼять `INSERT` зникають зі схеми й переїжджають у тестову фікстуру, тож продакшн-база стартує порожньою, а тести лишаються на тому самому наборі. `HomeQueryRepository` дістає другий метод — лічильники активних записів чотирьох таблиць конфігурації; чиста функція `resolveSetupProgress` виводить із них чотири кроки; `ViewHome` додає результат третім доданком до вже наявних `content` і `balanceHealth`. Нових каналів IPC немає.

**Tech Stack:** TypeScript 5.9, better-sqlite3, Vitest, Electron. Без нових залежностей.

**Spec:** `docs/superpowers/specs/2026-09-09-onboarding-12-design.md` (рішення 93–103; 12a покриває 93, 94, 95, 96, 97, 100, 101)

## Global Constraints

- **Зона бекенду.** Усі файли цього плану лежать у `src/application`, `src/infrastructure` і `tests`. Перед першою правкою прочитати `docs/rules/backend.md` — `CLAUDE.md` вимагає це явно і забороняє вгадувати конвенції з сусіднього коду.
- **Гейт.** `pnpm typecheck && pnpm lint && pnpm test` — обовʼязковий. З Cowork-сесії через міст запускаються лише перші дві ноги, прямими бінарниками: `./node_modules/.bin/tsc --noEmit` і `./node_modules/.bin/eslint --ext .ts,.tsx .`. `pnpm` немає в PATH мостової VM, а `vitest` там падає з `Cannot find module @rollup/rollup-linux-arm64-gnu` (`node_modules` зібрані під macOS). **`pnpm test` запускає користувач на своєму Mac.** Ніколи не стверджувати, що тести проходять, не отримавши від нього результат.
- **Git через міст.** Identity у VM немає: комітити як `git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG' ... MSG`. Глобальний конфіг на машині користувача не писати.
- **Мова.** Повідомлення для користувача, назви доменних понять і коментарі в `src/application` — українською. `create-schema.ts` коментується англійською — там тримати англійську. Комміт-меседжі англійською, як усі попередні.
- **Жодних нових пакетів.** `CLAUDE.md` має закритий перелік залежностей.
- **Іменування.** `CLAUDE.md` відхиляє оманливі назви. `HomeSummaryDto.locationCount` уже означає «скільки місць тримають залишок»; лічильники конфігурації **не** можуть зватись так само й називаються `activeLocationCount`, `activeStatusCount`, `activeDocumentTypeCount`, `activeOperationTypeCount`.
- **Комміт-трейлер.** Кожен комміт закінчується:

```
Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017TXFEj46MkrSFsXygT7CHu
```

## Структура файлів

**Створюються:**

- `tests/support/seed-configuration.ts` — SQL стартової конфігурації, вилучений зі схеми, як тестова фікстура. Не тест-файл: `vitest run --dir tests unit integration` збирає лише `unit/` і `integration/`, тож `support/` не потрапляє в добірку.
- `src/application/use-cases/home/setup-progress.ts` — чиста функція виведення кроків, за зразком `operations/balance-health.ts`. Без залежностей від бази й від `ViewHome`.
- `tests/unit/setup-progress.test.ts`

**Змінюються:**

- `src/infrastructure/database/create-schema.ts` — видалення пʼяти блоків `INSERT` (рядки 166–174, 248–282 у поточному стані файлу).
- `src/application/ports/home-query-repository.ts` — новий тип `ConfigurationCountsDto` і другий метод порту.
- `src/infrastructure/database/sqlite-home-queries.ts` — реалізація методу.
- `src/application/use-cases/home/view-home.ts` — третій доданок у DTO.
- `tests/unit/view-home.test.ts` — фейковий порт дістає другий метод; нові твердження.
- `tests/integration/database-schema.test.ts` — три твердження про стартові рядки розвертаються; решта переходить на фікстуру.
- `tests/integration/home-queries.test.ts`, `operation-service.test.ts`, `operation-types.test.ts`, `document-types.test.ts`, `catalog-services.test.ts`, `operation-queries.test.ts`, `ipc-handlers.test.ts` — виклик фікстури.
- `docs/spec.md`, `docs/architecture.md`, `docs/status.md`.

**Не чіпаються:** `src/shared/ipc/channels.ts`, `src/main/register-ipc.ts`, `src/preload/accounting-api.ts` — канал уже існує й віддає ширший DTO без правок. `tests/unit/documents.test.ts` і `tests/unit/document-types.test.ts` вживають `'drafted'` як звичайний рядок без бази.

---

### Task 1: Стартові дані переїжджають зі схеми в тестову фікстуру

Найбільша й **неподільна** задача плану: видалення рядків зі схеми ламає шість тестових файлів у ту саму мить, тож фікстура, видалення й правки тестів мають бути одним коммітом. Розділити їх неможливо без червоного гейта посередині.

**Files:**
- Create: `tests/support/seed-configuration.ts`
- Modify: `src/infrastructure/database/create-schema.ts` (видалити рядки 166–174 і 248–282)
- Test: `tests/integration/database-schema.test.ts`, `tests/integration/home-queries.test.ts`, `tests/integration/operation-service.test.ts`, `tests/integration/operation-types.test.ts`, `tests/integration/document-types.test.ts`, `tests/integration/catalog-services.test.ts`, `tests/integration/operation-queries.test.ts`, `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: нічого — це перша задача.
- Produces: `seedConfiguration(sqlite: BetterSqlite3.Database): void` з `tests/support/seed-configuration.ts`. Заводить рівно ті 6 типів операцій, 6 типів документів, 4 статуси, 24 кроки маршрутів і 6 звʼязків підстав, які досі заводила схема, з тими самими ідентифікаторами.

- [ ] **Крок 1: Написати фікстуру**

Створити `tests/support/seed-configuration.ts`:

```ts
import type BetterSqlite3 from 'better-sqlite3';

/**
 * Конфігурація обліку, яку схема заводила до пункту 12a. Продакшн-база стартує
 * порожньою (рішення 93): назви типів і статусів — паперові артефакти
 * користувача, а не універсальні значення. Тести, яким набір потрібен як тло,
 * заводять його самі через цю фікстуру.
 */
const configurationSql = `
  INSERT INTO operation_types (id, name, primitive, basis_document_required)
  VALUES
    ('opening', 'Початковий залишок', 'INCOMING', 0),
    ('receipt-external', 'Надходження ззовні', 'INCOMING', 1),
    ('issue-to-unit', 'Видача в підрозділ', 'TRANSFER', 1),
    ('transfer-to-other-unit', 'Передача іншій частині', 'OUTGOING', 1),
    ('write-off', 'Списання', 'OUTGOING', 1),
    ('issue-consumables', 'Видача розхідників', 'OUTGOING', 1);

  INSERT INTO document_types (
    id, name, causes_movement,
    requires_number, requires_document_date,
    requires_register, requires_register_entry_number
  ) VALUES
    ('expense-invoice', 'Видаткова накладна', 1, 1, 1, 1, 1),
    ('demand-invoice', 'Накладна-вимога', 1, 1, 1, 1, 1),
    ('request', 'Заявка', 0, 1, 1, 1, 1),
    ('transfer-act', 'Акт приймання-передачі', 1, 1, 1, 1, 1),
    ('write-off-act', 'Акт списання', 1, 1, 1, 1, 1),
    ('distribution-sheet', 'Роздавальна відомість', 1, 1, 1, 0, 0);

  INSERT INTO statuses (id, name) VALUES
    ('drafted', 'Оформлено'),
    ('handed-over', 'Передано'),
    ('returned', 'Повернуто'),
    ('closed', 'Закрито');

  INSERT INTO document_type_statuses (document_type_id, status_id, sort_order, is_final)
  SELECT document_types.id, route.status_id, route.sort_order, route.is_final
  FROM document_types
  CROSS JOIN (
    SELECT 'drafted' AS status_id, 0 AS sort_order, 0 AS is_final
    UNION ALL SELECT 'handed-over', 1, 0
    UNION ALL SELECT 'returned', 2, 0
    UNION ALL SELECT 'closed', 3, 1
  ) AS route
  WHERE document_types.id IN (
    'expense-invoice', 'demand-invoice', 'request',
    'transfer-act', 'write-off-act', 'distribution-sheet'
  );

  INSERT INTO operation_type_document_types (operation_type_id, document_type_id) VALUES
    ('receipt-external', 'expense-invoice'),
    ('receipt-external', 'transfer-act'),
    ('issue-to-unit', 'demand-invoice'),
    ('transfer-to-other-unit', 'transfer-act'),
    ('write-off', 'write-off-act'),
    ('issue-consumables', 'distribution-sheet');
`;

export function seedConfiguration(sqlite: BetterSqlite3.Database): void {
  sqlite.exec(configurationSql);
}
```

Уточнення проти оригіналу зі схеми: `WHERE document_types.id IN (...)` у вставці маршрутів. У схемі `CROSS JOIN` йшов по всій таблиці, бо там вона гарантовано містила рівно ці шість рядків. У тесті фікстуру можуть викликати після власних вставок типів документів, і тоді крос-джойн роздав би маршрут ще й чужим типам.

- [ ] **Крок 2: Написати падаючий тест на порожню конфігурацію**

У `tests/integration/database-schema.test.ts` **замінити** тест `'seeds six operation types mapped to three primitives'` (рядки 435–449) на:

```ts
    it('leaves every configuration table empty for the user to fill', () => {
      const context = openBareDatabase();
      const countOf = (table: string) =>
        (context.sqlite.prepare(`SELECT COUNT(*) AS rows FROM ${table}`).get() as { rows: number }).rows;

      expect({
        operationTypes: countOf('operation_types'),
        documentTypes: countOf('document_types'),
        statuses: countOf('statuses'),
        documentTypeStatuses: countOf('document_type_statuses'),
        operationTypeDocumentTypes: countOf('operation_type_document_types'),
      }).toEqual({
        operationTypes: 0,
        documentTypes: 0,
        statuses: 0,
        documentTypeStatuses: 0,
        operationTypeDocumentTypes: 0,
      });
    });
```

У тому самому файлі перейменувати наявний `openTestDatabase()` на `openBareDatabase()` і додати поруч сіючий варіант — **два іменовані хелпери, не булевий аргумент**, який `CLAUDE.md` відхиляє:

```ts
function openBareDatabase(): DatabaseContext {
  const path = createTestDatabasePath();
  return openTrackedDatabase(path);
}

function openTestDatabase(): DatabaseContext {
  const context = openBareDatabase();
  seedConfiguration(context.sqlite);
  return context;
}
```

Імпорт: `import { seedConfiguration } from '../support/seed-configuration';`

- [ ] **Крок 3: Переконатись, що тест падає**

Запустити на Mac користувача: `pnpm test -- database-schema`
Очікується: FAIL — `operationTypes: 6, documentTypes: 6, statuses: 4, ...` замість нулів, бо схема ще сіє.

- [ ] **Крок 4: Прибрати стартові дані зі схеми**

У `src/infrastructure/database/create-schema.ts` видалити з рядка `baseline`:

- блок `INSERT INTO operation_types (...) VALUES (...)` разом із порожнім рядком після нього (одразу після `CREATE UNIQUE INDEX operation_type_name_unique`, перед `CREATE TABLE operation_type_document_types`);
- усе від `INSERT INTO document_types (` до закривної дужки останнього блоку `INSERT INTO operation_type_document_types (...) VALUES (...)` включно — тобто чотири блоки поспіль наприкінці `baseline`, одразу після `CREATE UNIQUE INDEX balance_unassigned_holder_unique`.

Після правки `baseline` закінчується індексом `balance_unassigned_holder_unique`. Нічого іншого у файлі не рухати: `SCHEMA_STAMP` лишається тим самим (рішення 94 — форма схеми не змінилась, змінились лише рядки, а штамп є маркером сумісності копій, не лічильником версій), `readStamp`, `createSchema` і `operationHistoryIndexes` без змін.

- [ ] **Крок 5: Провести решту тестів через фікстуру**

У кожному файлі додати імпорт `import { seedConfiguration } from '../support/seed-configuration';` і викликати фікстуру одразу після відкриття бази — **до** будь-яких власних вставок тесту, бо вони посилаються на заведені нею ідентифікатори.

`tests/integration/database-schema.test.ts`, блок `describe('document configuration')`, хелпер `open()`:

```ts
  function open(): BetterSqlite3.Database {
    const sqlite = new BetterSqlite3(':memory:');
    sqlite.pragma('foreign_keys = ON');
    createSchema(sqlite);
    seedConfiguration(sqlite);
    return sqlite;
  }
```

`tests/integration/operation-service.test.ts` (`openDatabase` на рядку 23), `operation-queries.test.ts` (рядок 25), `catalog-services.test.ts` (рядок 31), `operation-types.test.ts` (рядок 18) — кожен має власний `openTestDatabase()`; додати рядок перед `return context`:

```ts
  seedConfiguration(context.sqlite);
```

`tests/integration/document-types.test.ts` — власного хелпера немає, база відкривається в `beforeEach`; додати виклик одразу після `createSchema(sqlite)`:

```ts
beforeEach(() => {
  sqlite = new BetterSqlite3(':memory:');
  sqlite.pragma('foreign_keys = ON');
  createSchema(sqlite);
  seedConfiguration(sqlite);
  service = new ManageDocumentTypes(new SqliteDocumentTypeRepository(sqlite));
});
```

`tests/integration/ipc-handlers.test.ts` — рівно один виклик `openDatabase(':memory:')` на рядку 1679; додати `seedConfiguration(database.sqlite);` одразу після нього.

`tests/integration/home-queries.test.ts` — тут одразу зробити **два** хелпери, бо Task 3 користуватиметься обома:

```ts
function openBareDatabase(): DatabaseContext {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-home-'));
  directories.push(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  contexts.push(context);
  return context;
}

function openTestDatabase(): DatabaseContext {
  const context = openBareDatabase();
  seedConfiguration(context.sqlite);
  return context;
}
```

Наявні виклики `openTestDatabase()` у цьому файлі не чіпати — вони й далі мають бачити засіяну базу.

- [ ] **Крок 6: Переписати три твердження, які були про стартові дані**

`tests/integration/database-schema.test.ts`, `it('seeds six document types and marks only the request as not causing movement')` — перейменувати на `'fixture document types mark only the request as not causing movement'`, тіло без змін (`open()` тепер сіє).

Те саме для `it('gives every document type a four-step route with exactly one final status')` → `'a fixture route has four steps with exactly one final status'` і `it('seeds the basis document allowlist for the five operation types that need one')` → `'the fixture basis document allowlist covers the five operation types that need one'`. Тіла цих трьох тестів не змінюються: вони перевіряють ту саму форму даних, лише джерело даних стало фікстурою.

`tests/integration/home-queries.test.ts`, `it('returns empty statistics and active quick actions on an empty database')` — `expect(content.quickActions).toHaveLength(6)` лишається чинним, бо `openTestDatabase()` тепер сіє. Назву тесту уточнити на `'returns empty statistics and the configured quick actions'`, бо «empty database» більше не описує стан.

- [ ] **Крок 7: Прогнати гейт**

Через міст:

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
```

Очікується: typecheck чистий; eslint без помилок і рівно з двома давніми попередженнями (невикористаний `Flex` у `InventoryDetailsFields.tsx`, `no-non-null-assertion` в `operation-api.ts`).

Попросити користувача запустити на Mac: `pnpm test`
Очікується: 31 файл + 1 новий, усі тести проходять. **Не рухатись далі, доки користувач не підтвердив зелений прогін.**

- [ ] **Крок 8: Комміт**

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" \
  add src/infrastructure/database/create-schema.ts tests/support/seed-configuration.ts tests/integration
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
feat: start from an empty accounting configuration

The schema no longer seeds operation types, document types, statuses,
status routes or the basis document allowlist. Type and status names are
the user's own paper artefacts, so an invented default only seeds the
spelling drift the reference tables exist to prevent — the argument that
already left accounting_books and document_registers empty. The removed
rows move to tests/support/seed-configuration.ts for the tests that need
the set as a backdrop.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017TXFEj46MkrSFsXygT7CHu
MSG
```

---

### Task 2: Чиста функція `resolveSetupProgress`

**Files:**
- Create: `src/application/use-cases/home/setup-progress.ts`
- Test: `tests/unit/setup-progress.test.ts`

**Interfaces:**
- Consumes: нічого з Task 1 — задача незалежна від фікстури.
- Produces:
  - `type SetupStepId = 'statuses' | 'document-types' | 'operation-types' | 'locations'`
  - `type SetupStepDto = { readonly id: SetupStepId; readonly done: boolean }`
  - `type SetupProgressDto = { readonly complete: boolean; readonly steps: readonly SetupStepDto[] }`
  - `function resolveSetupProgress(counts: ConfigurationCountsDto): SetupProgressDto`
  - Тип входу `ConfigurationCountsDto` вводить Task 3; ця задача оголошує його імпорт наперед, тож Task 3 має йти **одразу після** цієї, поки гейт не зелений.

Порядок кроків задає масив у цьому файлі й ніхто інший: він відповідає порядку зовнішніх ключів (маршрут типу документа потребує статусів, перелік підстав типу операції потребує типів документів, `balances.location_id NOT NULL` потребує місця), і рендерер його не перевпорядковує.

- [ ] **Крок 1: Написати падаючий тест**

Створити `tests/unit/setup-progress.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { resolveSetupProgress } from '../../src/application/use-cases/home/setup-progress';

const empty = {
  activeStatusCount: 0,
  activeDocumentTypeCount: 0,
  activeOperationTypeCount: 0,
  activeLocationCount: 0,
};

describe('resolveSetupProgress', () => {
  it('reports every step undone on an untouched database', () => {
    expect(resolveSetupProgress(empty)).toEqual({
      complete: false,
      steps: [
        { id: 'statuses', done: false },
        { id: 'document-types', done: false },
        { id: 'operation-types', done: false },
        { id: 'locations', done: false },
      ],
    });
  });

  it('keeps the dependency order regardless of which steps are done', () => {
    const progress = resolveSetupProgress({ ...empty, activeOperationTypeCount: 2 });

    expect(progress.steps.map((step) => step.id)).toEqual([
      'statuses',
      'document-types',
      'operation-types',
      'locations',
    ]);
    expect(progress.steps.find((step) => step.id === 'operation-types')?.done).toBe(true);
    expect(progress.complete).toBe(false);
  });

  it('treats a single active record as enough for its step', () => {
    expect(resolveSetupProgress({ ...empty, activeStatusCount: 1 }).steps[0]).toEqual({
      id: 'statuses',
      done: true,
    });
  });

  it('completes only when all four steps are done', () => {
    expect(
      resolveSetupProgress({
        activeStatusCount: 4,
        activeDocumentTypeCount: 1,
        activeOperationTypeCount: 3,
        activeLocationCount: 1,
      }).complete,
    ).toBe(true);
  });
});
```

- [ ] **Крок 2: Переконатись, що тест падає**

Запустити на Mac користувача: `pnpm test -- setup-progress`
Очікується: FAIL — `Failed to resolve import "../../src/application/use-cases/home/setup-progress"`.

- [ ] **Крок 3: Написати мінімальну реалізацію**

Створити `src/application/use-cases/home/setup-progress.ts`:

```ts
import type { ConfigurationCountsDto } from '../../ports/home-query-repository';

/**
 * Стан налаштування обліку — похідний, без власного стану (рішення 95): крок
 * виконано, якщо у відповідній таблиці є хоч один активний запис. Тому після
 * заміни робочої бази прогрес повертається сам, без окремого коду.
 */
export type SetupStepId =
  | 'statuses'
  | 'document-types'
  | 'operation-types'
  | 'locations';

export type SetupStepDto = {
  readonly id: SetupStepId;
  readonly done: boolean;
};

export type SetupProgressDto = {
  readonly complete: boolean;
  readonly steps: readonly SetupStepDto[];
};

/**
 * Порядок кроків диктує не подання, а зовнішні ключі: маршрут типу документа
 * потребує статусів, перелік допустимих підстав типу операції потребує типів
 * документів, а `balances.location_id NOT NULL` не дає залишку існувати без
 * місця. Саме цей невидимий ланцюг чек-ліст і показує.
 */
export function resolveSetupProgress(counts: ConfigurationCountsDto): SetupProgressDto {
  const steps: readonly SetupStepDto[] = [
    { id: 'statuses', done: counts.activeStatusCount > 0 },
    { id: 'document-types', done: counts.activeDocumentTypeCount > 0 },
    { id: 'operation-types', done: counts.activeOperationTypeCount > 0 },
    { id: 'locations', done: counts.activeLocationCount > 0 },
  ];

  return { complete: steps.every((step) => step.done), steps };
}
```

- [ ] **Крок 4: Провести тест**

Тест ще не пройде: `ConfigurationCountsDto` не існує, доки Task 3 не додасть його до порту. Це очікувано — Task 2 і Task 3 разом дають перший зелений гейт. Перейти до Task 3 без комміту.

---

### Task 3: Лічильники конфігурації в порту й адаптері

**Files:**
- Modify: `src/application/ports/home-query-repository.ts` (додати тип і метод у кінець файлу / інтерфейсу)
- Modify: `src/infrastructure/database/sqlite-home-queries.ts` (новий публічний метод класу `SqliteHomeQueries`)
- Test: `tests/integration/home-queries.test.ts`

**Interfaces:**
- Consumes: `seedConfiguration` з Task 1 (тест користується сіючим `openTestDatabase()`).
- Produces:
  - `type ConfigurationCountsDto = { readonly activeStatusCount: number; readonly activeDocumentTypeCount: number; readonly activeOperationTypeCount: number; readonly activeLocationCount: number }`
  - `HomeQueryRepository.getConfigurationCounts(): Promise<ConfigurationCountsDto>`

- [ ] **Крок 1: Написати падаючий тест**

Додати в `tests/integration/home-queries.test.ts`, у той самий `describe('home dashboard queries')`:

```ts
  it('counts nothing on a database whose configuration was never filled', async () => {
    const context = openBareDatabase();

    await expect(new SqliteHomeQueries(context.sqlite).getConfigurationCounts()).resolves.toEqual({
      activeStatusCount: 0,
      activeDocumentTypeCount: 0,
      activeOperationTypeCount: 0,
      activeLocationCount: 0,
    });
  });

  it('counts only active configuration records', async () => {
    const context = openTestDatabase();
    context.sqlite.exec(`
      INSERT INTO locations (id, name) VALUES ('warehouse', 'Склад');
      UPDATE statuses SET is_active = 0 WHERE id = 'closed';
    `);

    await expect(new SqliteHomeQueries(context.sqlite).getConfigurationCounts()).resolves.toEqual({
      activeStatusCount: 3,
      activeDocumentTypeCount: 6,
      activeOperationTypeCount: 6,
      activeLocationCount: 1,
    });
  });
```

Обидва хелпери — `openBareDatabase()` і сіючий `openTestDatabase()` — уже є в цьому файлі з Task 1 крок 5. Нових писати не треба.

- [ ] **Крок 2: Переконатись, що тест падає**

Запустити на Mac користувача: `pnpm test -- home-queries`
Очікується: FAIL — `getConfigurationCounts is not a function`.

- [ ] **Крок 3: Розширити порт**

У `src/application/ports/home-query-repository.ts` додати перед `export interface HomeQueryRepository`:

```ts
/**
 * Лічильники таблиць, без яких облік не запрацює. Читаються тим самим
 * фасадом головної, бо єдиний екран, що їх показує, — головна (рішення 97).
 * Назви навмисно не збігаються з `HomeSummaryDto.locationCount`: там ідеться
 * про місця, що тримають залишок, тут — про активні записи довідника.
 */
export type ConfigurationCountsDto = {
  readonly activeStatusCount: number;
  readonly activeDocumentTypeCount: number;
  readonly activeOperationTypeCount: number;
  readonly activeLocationCount: number;
};
```

І другий метод в інтерфейс:

```ts
export interface HomeQueryRepository {
  getDashboardContent(): Promise<HomeDashboardContentDto>;
  getConfigurationCounts(): Promise<ConfigurationCountsDto>;
}
```

- [ ] **Крок 4: Реалізувати в адаптері**

У `src/infrastructure/database/sqlite-home-queries.ts` додати `ConfigurationCountsDto` до наявного `import type { ... } from '../../application/ports/home-query-repository'` і новий публічний метод одразу після `getDashboardContent`, до приватних:

```ts
  public async getConfigurationCounts(): Promise<ConfigurationCountsDto> {
    try {
      return this.sqlite.prepare(`
        SELECT
          (SELECT COUNT(*) FROM statuses WHERE is_active = 1) AS activeStatusCount,
          (SELECT COUNT(*) FROM document_types WHERE is_active = 1) AS activeDocumentTypeCount,
          (SELECT COUNT(*) FROM operation_types WHERE is_active = 1) AS activeOperationTypeCount,
          (SELECT COUNT(*) FROM locations WHERE is_active = 1) AS activeLocationCount
      `).get() as ConfigurationCountsDto;
    } catch {
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати стан налаштування обліку',
      );
    }
  }
```

Один запит, чотири скалярні підзапити: чотири окремі `COUNT` дали б чотири звернення там, де правило одне.

- [ ] **Крок 5: Провести тести**

Запустити на Mac користувача: `pnpm test -- home-queries setup-progress`
Очікується: PASS в обох файлах — `resolveSetupProgress` з Task 2 тепер має свій тип входу.

- [ ] **Крок 6: Прогнати гейт і закоммітити Task 2 + Task 3 разом**

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
```

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" \
  add src/application/use-cases/home/setup-progress.ts \
      src/application/ports/home-query-repository.ts \
      src/infrastructure/database/sqlite-home-queries.ts \
      tests/unit/setup-progress.test.ts tests/integration/home-queries.test.ts
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
feat: derive the accounting setup progress from configuration counts

A step counts as done when its table holds at least one active record, so
the progress needs no stored flag and comes back on its own after the
working database is replaced. The counts come from the home read facade
that already serves the screen; resolveSetupProgress owns the order,
which follows the foreign keys rather than the layout.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017TXFEj46MkrSFsXygT7CHu
MSG
```

---

### Task 4: `ViewHome` віддає прогрес налаштування

**Files:**
- Modify: `src/application/use-cases/home/view-home.ts`
- Test: `tests/unit/view-home.test.ts`

**Interfaces:**
- Consumes: `resolveSetupProgress`, `SetupProgressDto` (Task 2); `ConfigurationCountsDto`, `HomeQueryRepository.getConfigurationCounts` (Task 3).
- Produces: `HomeDashboardDto` дістає поле `readonly setupProgress: SetupProgressDto`. Рендерер читає його в 12b; канал `accounting:home:get-dashboard` не змінюється — `register-ipc.ts` і `accounting-api.ts` не чіпаються взагалі, тип тече через них сам.

- [ ] **Крок 1: Написати падаючий тест**

У `tests/unit/view-home.test.ts` розширити фейковий порт і додати два тести. Наявний `viewHomeWith` приймає лише перевірку залишків; щоб не плодити другий хелпер, дати йому другий параметр із дефолтом:

```ts
const emptyCounts = {
  activeStatusCount: 0,
  activeDocumentTypeCount: 0,
  activeOperationTypeCount: 0,
  activeLocationCount: 0,
};

function viewHomeWith(
  check: { ok: true; value: BalanceCheckDto } | { ok: false; error: { code: 'INCONSISTENT_JOURNAL'; message: string; operationId: string } },
  counts = emptyCounts,
) {
  return new ViewHome(
    { getDashboardContent: async () => content, getConfigurationCounts: async () => counts },
    { checkBalances: async () => check },
  );
}
```

Нові тести в тому самому `describe('ViewHome')`:

```ts
  it('reports an unconfigured ledger as four undone steps', async () => {
    const result = await viewHomeWith({ ok: true, value: { wasConsistent: true, operationCount: 0, balanceCount: 0 } }).execute();

    expect(result).toMatchObject({
      ok: true,
      value: {
        setupProgress: {
          complete: false,
          steps: [
            { id: 'statuses', done: false },
            { id: 'document-types', done: false },
            { id: 'operation-types', done: false },
            { id: 'locations', done: false },
          ],
        },
      },
    });
  });

  it('reports a fully configured ledger as complete', async () => {
    const result = await viewHomeWith(
      { ok: true, value: { wasConsistent: true, operationCount: 0, balanceCount: 0 } },
      { activeStatusCount: 4, activeDocumentTypeCount: 6, activeOperationTypeCount: 6, activeLocationCount: 1 },
    ).execute();

    expect(result).toMatchObject({ ok: true, value: { setupProgress: { complete: true } } });
  });
```

- [ ] **Крок 2: Переконатись, що тест падає**

Запустити на Mac користувача: `pnpm test -- view-home`
Очікується: FAIL — `setupProgress` відсутній у результаті (обидва нові тести); два давні тести проходять.

- [ ] **Крок 3: Написати реалізацію**

`src/application/use-cases/home/view-home.ts` цілком:

```ts
import type {
  AppError,
  BalanceConsistencyRepository,
} from '../../ports/operation-repository';
import type {
  HomeDashboardContentDto,
  HomeQueryRepository,
} from '../../ports/home-query-repository';
import {
  resolveBalanceHealth,
  type BalanceHealthDto,
} from '../operations/balance-health';
import {
  resolveSetupProgress,
  type SetupProgressDto,
} from './setup-progress';
import { ok, type Result } from '../../../domain/result';

export type HomeDashboardDto = HomeDashboardContentDto & {
  readonly balanceHealth: BalanceHealthDto;
  readonly setupProgress: SetupProgressDto;
};

export class ViewHome {
  public constructor(
    private readonly homeQueries: HomeQueryRepository,
    private readonly balanceConsistency: BalanceConsistencyRepository,
  ) {}

  public async execute(): Promise<Result<HomeDashboardDto, AppError>> {
    const content = await this.homeQueries.getDashboardContent();
    const counts = await this.homeQueries.getConfigurationCounts();
    const health = resolveBalanceHealth(
      await this.balanceConsistency.checkBalances(),
    );
    if (!health.ok) {
      return health;
    }
    return ok({
      ...content,
      balanceHealth: health.value,
      setupProgress: resolveSetupProgress(counts),
    });
  }
}
```

- [ ] **Крок 4: Провести тести**

Запустити на Mac користувача: `pnpm test`
Очікується: усі файли зелені, включно з `ipc-handlers`, який будує справжній композиційний корінь і тому першим спіймав би невідповідність порту.

- [ ] **Крок 5: Прогнати гейт**

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
```

Очікується: чисто, з тими самими двома давніми попередженнями. Якщо `tsc` скаржиться на щось у `src/features/home` — це означає, що рендерер десь конструює `HomeDashboardDto` вручну; таке місце виправляється тут-таки, бо 12a має лишити гейт зеленим.

- [ ] **Крок 6: Комміт**

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" \
  add src/application/use-cases/home/view-home.ts tests/unit/view-home.test.ts
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
feat: carry the setup progress on the home dashboard DTO

ViewHome already composes screen content with a separately resolved
balance health; the setup progress joins as a third summand in the same
shape. No new IPC channel and no second request: the existing dashboard
call carries it.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017TXFEj46MkrSFsXygT7CHu
MSG
```

---

### Task 5: Документація

Останній крок зрізу. Тут немає тестів — перевірка в тому, що жодне речення документації не описує поведінку, якої в коді вже немає.

**Files:**
- Modify: `docs/spec.md` (§5 преамбула, §5.5, §8.7, §12 рядок 8, §13 пункт 5)
- Modify: `docs/architecture.md` (§5.1 — нові підрозділи)
- Modify: `docs/status.md` (§2, §3, §5 чек-ліст із перенумерацією)

- [ ] **Крок 1: Виправити `docs/spec.md`**

Преамбула §5 (рядок 212), замінити речення «Початкові значення постачаються з застосунком як заповнені за замовчуванням, а не як зашитий перелік.» на:

```
Застосунок не постачає жодного початкового значення: після встановлення всі переліки цього розділу порожні, і користувач заводить їх сам. Назва типу документа й назва статусу — такі самі наявні паперові артефакти конкретного обліку, як назва книги обліку (§5.6); вигаданий дефолт лише посіяв би розходження написань, якому конфігурований шар і покликаний запобігти.
```

§5.5 (рядок 302), замінити абзац «Початковий набір статусів мінімальний і повністю переналаштовується: ... завершальний — `закрито`.» на:

```
Статуси заводить користувач: стартового набору немає. Маршрут кожного типу документа — впорядкований перелік його статусів із рівно одним завершальним (§5.2); порядок і завершальність визначає той, хто заводить тип.
```

§8.7, після абзацу про порожній список, додати абзац:

```
**Порожня конфігурація** — окремий випадок того самого правила. Після встановлення застосунку немає жодного статусу, типу документа, типу операції чи місця зберігання, тож більшість екранів порожні одночасно. Головна показує, які кроки налаштування ще не зроблені й у якому порядку їх робити, — порядок диктують залежності між переліками, а не подання. Решта інтерфейсу лишається доступною: розділи не ховаються й не блокуються.
```

§12, рядок 8 таблиці: замінити «Довідник із шістьма початковими записами» на «Довідник, який користувач заводить сам» і обґрунтування — на «Шість початкових записів прибрано пунктом 12a: назви типів операцій різняться між частинами, а вигаданий дефолт потрапляє в проведені операції».

§13, пункт 5: видалити цілком і перенумерувати 6 на 5. Питання закривається: набору, який треба було підтвердити, більше немає.

- [ ] **Крок 2: Дописати `docs/architecture.md` §5.1**

Додати три підрозділи в кінець §5.1, у стилі наявних. Текст аргументів переказується з рішень спеки (вона в заголовку цього плану) під формат `architecture.md` — «що ухвалено, чому саме так, що відкинуто»; вигадувати нові обґрунтування не треба:

- **«Конфігурація стартує порожньою»** — рішення 93 і 94: аргумент §249 про книги й журнали поширюється на типи й статуси; штамп схеми не рухається, бо форма схеми не змінилась.
- **«Стан налаштування — похідний, як статус нового документа»** — рішення 95 і 96: крок виведений із наявності активного запису, порядок кроків диктують зовнішні ключі, після заміни бази прогрес повертається сам.
- **«Прогрес налаштування читає фасад головної»** — рішення 97: третій доданок у `ViewHome` замість другого каналу; чому не рендерер.

- [ ] **Крок 3: Оновити `docs/status.md`**

§2, рядок «§5.5 Статуси й маршрути» — додати, що стартових статусів більше немає.
§3, рядок «§8.1 Головна» — додати, що дашборд несе прогрес налаштування (показ — 12b).
§5 чек-ліст: додати виконаний пункт **12a** з описом і рішеннями 93–97, 100, 101; додати невиконаний **12b**; перенумерувати «Міграційний скрипт Excel» на **13**, «Приймальний прохід» на **14**. У пункті 13 дописати, що він спирається на 12a: імпорт лежить у базу, конфігурацію якої користувач завів сам.
§1 (абзац стану) — одне речення про порожню стартову базу.

- [ ] **Крок 4: Перевірити, що документація не бреше**

Перечитати змінені місця й звірити з кодом: чи не лишилось у `docs/spec.md` згадки конкретних назв статусів або типів як наперед заданих. Швидка перевірка:

```bash
grep -n "оформлено\|передано\|повернуто\|закрито\|шістьма\|за замовчуванням" docs/spec.md
```

Очікується: збіги лише там, де йдеться про приклад або про поле «активна за замовчуванням» (§4), а не про постачений набір.

- [ ] **Крок 5: Комміт**

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" add docs/
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
docs: record the empty starting configuration across the specification

The specification promised seeded defaults in three places; the code no
longer does. Section 5 now states the opposite with the argument that
already kept the reference tables empty, §13's open question about the
starter status set is closed, and the checklist gains 12a and 12b with
the Excel import renumbered behind them.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017TXFEj46MkrSFsXygT7CHu
MSG
```

---

## Після виконання

1. Попросити користувача пройти застосунок вручну: `pnpm start` на свіжій базі — переконатись, що застосунок стартує, налаштування показують сім порожніх вкладок, а `/data` працює як і раніше. Головна ще нічого про налаштування не каже — це 12b.
2. Видалити цей файл (`docs/superpowers/plans/README.md`: виконаний план не накопичується).
3. Наступна сесія — брейншторм не потрібен, спека вже покриває 12b: писати план 12b за тією самою спекою.
