# Дані й резервні копії (11a) — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** дати екран `/data` з розташуванням робочої бази, створенням переносної резервної копії одним файлом і перевіркою цілісності даних на трьох рівнях — не змінюючи робочу базу в жодній гілці виконання.

**Architecture:** порядок кроків копії — правило в `application` (`CreateBackup`) за портом `DatabaseSnapshotGateway`; байти, файли й pragma — в `infrastructure`; нативний діалог збереження й `shell` — у `main`, як інжектовані можливості реєстратора IPC. Формат копії — контейнер «JSON-заголовок + байти бази» з кодеком в обидва боки. Renderer дістає нову фічу `data` з маршрутом `/data` і пʼятим пунктом навігації.

**Tech Stack:** TypeScript, Electron 43, better-sqlite3 13 (`.backup()`), `node:crypto`, `node:fs`, Zod 4, React 19, Ant Design 6, TanStack Query/Router, Vitest (backend only).

**Spec:** `docs/superpowers/specs/2026-09-07-data-and-backups-design.md`

## Global Constraints

- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test` — усі три чисті. Після задачі 1 `pnpm lint` має показувати рівно **два** попередження (давні: невикористаний `Flex` у `InventoryDetailsFields.tsx` і `no-non-null-assertion` в `operations/api/operation-api.ts`) і жодного нового.
- Правила зон обовʼязкові: `src/features/**`, `src/renderer/**` → `docs/rules/renderer.md`; `src/domain/**`, `src/application/**`, `src/infrastructure/**`, `src/main/**`, `src/preload/**` → `docs/rules/backend.md`. Прочитати відповідний файл перед першою правкою в зоні.
- `application` **ніколи** не імпортує `shared` — у проєкті немає жодного такого імпорту, і цей план його не додає. Застосункові типи й серіалізовні DTO лишаються двома формами.
- Renderer не має привілейованого доступу: тільки `window.accountingApi`. Жодного `node:fs`, `electron`, `better-sqlite3` у `features/**`.
- Кожен новий канал IPC: власний контракт, перевірка відправника, схема входу — `z.strictObject` там, де вхід є, і `z.undefined()` там, де його немає (як наявні `dataRebuildBalances`, `homeGetDashboard`). Усі чотири канали цього плану входу не мають.
- Очікувані відмови — типізований `Result` зі стабільним кодом. Ніколи `null` як сигнал помилки, ніколи проковтнутий виняток.
- Усі рядки для користувача — українською, колоковані з фічею-власницею. Повідомлення бекенду теж українською, як у наявних `storageFailure()`.
- Жодних нових залежностей: `node:crypto`, `node:fs`, `node:path` покривають задачу.
- Renderer не покривається автотестами (політика проєкту): перевірка — TypeScript, ESLint і ручний прохід через `pnpm start`.
- Формат комітів — як у репозиторії: `feat:`, `fix:`, `refactor:`, `docs:`, англійською, імперативом.

## Структура файлів

**Створюються:**

| Файл | Відповідальність |
|---|---|
| `src/application/use-cases/operations/balance-health.ts` | `BalanceHealthDto` і `resolveBalanceHealth` — спільні для `ViewHome` і `CheckDataIntegrity` |
| `src/application/ports/database-maintenance.ts` | `DatabaseSnapshotGateway`, `DatabaseIntegrityChecks`, `StructureCheckDto`, `DatabaseSnapshot`, `BackupReceipt`, `BackupFailure`, `MaintenanceError` |
| `src/application/use-cases/data/create-backup.ts` | `CreateBackup` — порядок кроків копії й гілки відмов |
| `src/application/use-cases/data/check-data-integrity.ts` | `CheckDataIntegrity` — структура плюс стан залишків в один звіт |
| `src/infrastructure/backup/backup-container.ts` | Чистий кодек контейнера: `encodeBackupContainer`, `decodeBackupContainer` |
| `src/infrastructure/backup/sqlite-database-snapshot-gateway.ts` | Знімок через `.backup()`, перевірка знімка, запечатування, прибирання |
| `src/infrastructure/database/structure-check.ts` | `readStructureCheck(sqlite)` — дві pragma в один `StructureCheckDto` |
| `src/infrastructure/database/sqlite-integrity-checks.ts` | `DatabaseIntegrityChecks` над робочою базою |
| `src/features/data/routes.tsx` | Маршрут `/data` і `dataNavigationItem` |
| `src/features/data/pages/DataPage/DataPage.tsx` | Екран: три секції |
| `src/features/data/ui/DatabaseLocationSection/DatabaseLocationSection.tsx` | Шлях бази, копіювання, показ у теці |
| `src/features/data/ui/BackupSection/BackupSection.tsx` | Створення копії й результат |
| `src/features/data/ui/IntegrityReportSection/IntegrityReportSection.tsx` | Звіт із трьох рядків і дія відновлення залишків |
| `src/features/data/api/data-api.ts` | Хуки й приватні ключі кешу, `invalidateDataIntegrity` |
| `tests/unit/balance-health.test.ts` | Чотири гілки `resolveBalanceHealth` |
| `tests/unit/backup-container.test.ts` | Round-trip і шість відмов декодера |
| `tests/unit/create-backup.test.ts` | Порядок кроків і гілки відмов на фейковому шлюзі |
| `tests/integration/backup-and-integrity.test.ts` | Справжня база, справжні файли: копія, відмови, звіт цілісності |

**Змінюються:**

| Файл | Що саме |
|---|---|
| `src/shared/contracts.ts` | `HomeBalanceHealthDto` → `BalanceHealthDto`; нові DTO даних; два нові `PublicErrorCode`; чотири методи в `AccountingApi.data` |
| `src/shared/ipc/channels.ts` | Чотири нові канали |
| `src/application/use-cases/home/view-home.ts` | Переходить на `resolveBalanceHealth` |
| `src/preload/accounting-api.ts` | Чотири методи `data` |
| `src/main/register-ipc.ts` | `IpcServices.data` розширюється; дві інжектовані можливості; чотири `register` |
| `src/main/composition-root.ts` | Складання адаптерів і use case; діалог і `shell` |
| `src/renderer/app/router.tsx` | `createDataRoutes`; прибрати невикористаний `createRoute` |
| `src/renderer/app/ApplicationShell/ApplicationShell.tsx` | `dataNavigationItem` |
| `src/renderer/app/BalanceRebuildProvider/BalanceRebuildProvider.tsx` | Четвертий інвалідатор |
| `src/features/data/index.ts` | Публічний API фічі |
| Три компоненти майна, `sqlite-home-queries.ts`, `router.tsx` | Прибирання lint-боргу (задача 1) |
| `tests/integration/ipc-handlers.test.ts` | Нова сигнатура `createIpcServices`, перевірки чотирьох каналів |
| `docs/rules/backend.md`, `docs/architecture.md`, `docs/status.md` | Закриття зрізу |

---

### Task 1: Прибрати lint-борг пункту 10

Вісім попереджень, що зʼявились разом із головною і записані боргом у `docs/status.md` §5. Гейт зрізу має починатися з чистого, інакше нові попередження загубляться серед старих.

**Files:**
- Modify: `src/features/inventory/ui/InventoryCardTabs/InventoryAllocationTab.tsx:4-5`
- Modify: `src/features/inventory/ui/InventorySummary/InventorySummary.tsx:4-5`
- Modify: `src/features/inventory/ui/InventoryTable/InventoryTable.tsx:6-7`
- Modify: `src/infrastructure/database/sqlite-home-queries.ts:6`
- Modify: `src/renderer/app/router.tsx:4`

**Interfaces:**
- Consumes: нічого.
- Produces: нічого. Задача суто гігієнічна.

- [ ] **Step 1: Побачити поточний стан**

Run: `pnpm lint`
Expected: `✖ 10 problems (0 errors, 10 warnings)`

- [ ] **Step 2: Злити дубльовані імпорти у трьох компонентах майна**

У `InventoryAllocationTab.tsx` замінити два рядки

```tsx
import { formatQuantity } from '../../../../renderer/lib/utils';
import { formatHryvnia } from '../../../../renderer/lib/utils';
```

на один

```tsx
import { formatHryvnia, formatQuantity } from '../../../../renderer/lib/utils';
```

У `InventorySummary.tsx` — та сама пара рядків і та сама заміна. У `InventoryTable.tsx` пара стоїть у зворотному порядку (спершу `formatHryvnia`, потім `formatQuantity`) — результат той самий один рядок.

- [ ] **Step 3: Прибрати два невикористані імпорти**

У `src/infrastructure/database/sqlite-home-queries.ts` видалити рядок

```ts
import type { MovementPrimitive } from '../../domain/movement';
```

У `src/renderer/app/router.tsx` прибрати `createRoute,` з переліку імпорту `@tanstack/react-router`; решта імпорту лишається без змін.

- [ ] **Step 4: Перевірити гейт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: typecheck чистий; lint — `✖ 2 problems (0 errors, 2 warnings)`, обидва давні (`Flex`, `no-non-null-assertion`); тести — 326 із 326.

- [ ] **Step 5: Commit**

```bash
git add src/features/inventory/ui src/infrastructure/database/sqlite-home-queries.ts src/renderer/app/router.tsx
git commit -m "fix: clear lint warnings inherited from the home dashboard slice"
```

---

### Task 2: Спільний стан залишків — `BalanceHealthDto` і `resolveBalanceHealth`

`ViewHome` уже перетворює результат звірки журналу з проєкцією на тризначний стан; `CheckDataIntegrity` потребує рівно того самого, включно з гілкою `INCONSISTENT_JOURNAL`. Логіка переїжджає в один модуль, доступний обом.

**Files:**
- Create: `src/application/use-cases/operations/balance-health.ts`
- Create: `tests/unit/balance-health.test.ts`
- Modify: `src/application/use-cases/home/view-home.ts`
- Modify: `src/shared/contracts.ts:400-403,416`

**Interfaces:**
- Consumes: `BalanceCheckDto`, `AppError`, `BalanceConsistencyRepository` з `src/application/ports/operation-repository.ts`; `ok`, `err`, `Result` з `src/domain/result.ts`.
- Produces:
  - `BalanceHealthDto = { status: 'CONSISTENT' } | { status: 'MISMATCH' } | { status: 'UNREPLAYABLE'; message: string }` — застосункова форма з `use-cases/operations/balance-health`, серіалізовна форма з тією самою назвою з `shared/contracts`.
  - `resolveBalanceHealth(consistency: Result<BalanceCheckDto, AppError>): Result<BalanceHealthDto, AppError>`.

- [ ] **Step 1: Написати падаючий тест**

Створити `tests/unit/balance-health.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { resolveBalanceHealth } from '../../src/application/use-cases/operations/balance-health';

describe('resolveBalanceHealth', () => {
  it('reports a projection that matches the journal', () => {
    expect(
      resolveBalanceHealth({
        ok: true,
        value: { wasConsistent: true, operationCount: 2, balanceCount: 3 },
      }),
    ).toEqual({ ok: true, value: { status: 'CONSISTENT' } });
  });

  it('reports a projection that drifted from the journal', () => {
    expect(
      resolveBalanceHealth({
        ok: true,
        value: { wasConsistent: false, operationCount: 2, balanceCount: 3 },
      }),
    ).toEqual({ ok: true, value: { status: 'MISMATCH' } });
  });

  it('turns an unreplayable journal into a readable state instead of a failure', () => {
    expect(
      resolveBalanceHealth({
        ok: false,
        error: {
          code: 'INCONSISTENT_JOURNAL',
          message: 'Журнал операцій неможливо відтворити без відʼємного залишку',
          operationId: 'broken-operation',
        },
      }),
    ).toEqual({
      ok: true,
      value: {
        status: 'UNREPLAYABLE',
        message: 'Журнал операцій неможливо відтворити без відʼємного залишку',
      },
    });
  });

  it('passes every other failure through untouched', () => {
    const error = {
      code: 'STORAGE_FAILURE',
      message: 'Не вдалося виконати операцію з даними',
    } as const;

    expect(resolveBalanceHealth({ ok: false, error })).toEqual({ ok: false, error });
  });
});
```

- [ ] **Step 2: Переконатись, що тест падає**

Run: `pnpm vitest run tests/unit/balance-health.test.ts`
Expected: FAIL — модуля `balance-health` не існує.

- [ ] **Step 3: Написати модуль**

Створити `src/application/use-cases/operations/balance-health.ts`:

```ts
import { err, ok, type Result } from '../../../domain/result';
import type { AppError, BalanceCheckDto } from '../../ports/operation-repository';

/**
 * Стан проєкції `balances` відносно журналу. Живе поряд з операціями, бо
 * походить від `BalanceCheckDto` їхнього порту, і потрібен двом читальним
 * сценаріям: головній (§8.1) і звіту цілісності (§8.6).
 */
export type BalanceHealthDto =
  | { readonly status: 'CONSISTENT' }
  | { readonly status: 'MISMATCH' }
  | { readonly status: 'UNREPLAYABLE'; readonly message: string };

/**
 * Невідтворний журнал — це стан, який екран показує, а не відмова читання:
 * решта звіту лишається корисною. Будь-яка інша відмова проходить далі.
 */
export function resolveBalanceHealth(
  consistency: Result<BalanceCheckDto, AppError>,
): Result<BalanceHealthDto, AppError> {
  if (consistency.ok) {
    return ok(
      consistency.value.wasConsistent
        ? { status: 'CONSISTENT' }
        : { status: 'MISMATCH' },
    );
  }
  if (consistency.error.code === 'INCONSISTENT_JOURNAL') {
    return ok({ status: 'UNREPLAYABLE', message: consistency.error.message });
  }
  return err(consistency.error);
}
```

- [ ] **Step 4: Переконатись, що тест проходить**

Run: `pnpm vitest run tests/unit/balance-health.test.ts`
Expected: PASS, чотири тести.

- [ ] **Step 5: Перевести `ViewHome` на спільний модуль**

Замінити вміст `src/application/use-cases/home/view-home.ts` на:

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
import { ok, type Result } from '../../../domain/result';

export type HomeDashboardDto = HomeDashboardContentDto & {
  readonly balanceHealth: BalanceHealthDto;
};

export class ViewHome {
  public constructor(
    private readonly homeQueries: HomeQueryRepository,
    private readonly balanceConsistency: BalanceConsistencyRepository,
  ) {}

  public async execute(): Promise<Result<HomeDashboardDto, AppError>> {
    const content = await this.homeQueries.getDashboardContent();
    const health = resolveBalanceHealth(
      await this.balanceConsistency.checkBalances(),
    );
    if (!health.ok) {
      return health;
    }
    return ok({ ...content, balanceHealth: health.value });
  }
}
```

Тип `HomeBalanceHealthDto` більше не оголошується в цьому файлі. Перевірити, що на нього ніхто не посилається: `grep -rn "HomeBalanceHealthDto" src tests` має нічого не знайти після кроку 6.

- [ ] **Step 6: Перейменувати серіалізовний тип у контрактах**

У `src/shared/contracts.ts` перейменувати `HomeBalanceHealthDto` на `BalanceHealthDto` (декларація близько рядка 400) і оновити посилання в `HomeDashboardDto.balanceHealth`. Тип лишається на місці: `DataIntegrityReportDto` із задачі 7 стане його другим споживачем.

- [ ] **Step 7: Перевірити гейт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: усе чисте. Наявний `tests/unit/view-home.test.ts` проходить без правок — він перевіряє поведінку `ViewHome`, а не назву типу.

- [ ] **Step 8: Commit**

```bash
git add src/application/use-cases src/shared/contracts.ts tests/unit/balance-health.test.ts
git commit -m "refactor: share balance health between the home and data screens"
```

---

### Task 3: Кодек контейнера резервної копії

Формат §10: один переносний файл, що містить базу, версію формату й контрольну суму. Кодек пишеться в обидва боки одразу — інакше формат неможливо перевірити (рішення 77).

**Files:**
- Create: `src/infrastructure/backup/backup-container.ts`
- Create: `tests/unit/backup-container.test.ts`

**Interfaces:**
- Consumes: `ok`, `err`, `Result` з `src/domain/result.ts`; `zod`; `node:crypto`.
- Produces:
  - `BACKUP_FORMAT = 'property-accounting-backup'`, `BACKUP_FORMAT_VERSION = 1`, `BACKUP_FILE_EXTENSION = 'pabak'`;
  - `encodeBackupContainer(input: { schemaStamp: number; createdAt: string; body: Buffer }): Buffer`;
  - `decodeBackupContainer(container: Buffer, expected: { schemaStamp: number }): Result<{ header: BackupHeader; body: Buffer }, BackupDecodeFailure>`;
  - `type BackupHeader`, `type BackupDecodeFailure` з причинами `NOT_A_BACKUP`, `FORMAT_TOO_NEW`, `CHECKSUM_MISMATCH`, `SCHEMA_MISMATCH`.

- [ ] **Step 1: Написати падаючий тест**

Створити `tests/unit/backup-container.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT_VERSION,
  decodeBackupContainer,
  encodeBackupContainer,
} from '../../src/infrastructure/backup/backup-container';

const body = Buffer.from('SQLite format 3  payload', 'utf8');
const createdAt = '2026-09-07T09:00:00.000Z';

function container(): Buffer {
  return encodeBackupContainer({ schemaStamp: 2, createdAt, body });
}

describe('backup container', () => {
  it('round-trips the body and the header', () => {
    const decoded = decodeBackupContainer(container(), { schemaStamp: 2 });

    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.value.body.equals(body)).toBe(true);
    expect(decoded.value.header).toMatchObject({
      format: 'property-accounting-backup',
      formatVersion: BACKUP_FORMAT_VERSION,
      schemaStamp: 2,
      createdAt,
      byteLength: body.byteLength,
    });
  });

  it('refuses a file that is not a backup', () => {
    expect(
      decodeBackupContainer(Buffer.from('що завгодно', 'utf8'), { schemaStamp: 2 }),
    ).toEqual({ ok: false, error: { reason: 'NOT_A_BACKUP' } });
  });

  it('refuses a container whose format is newer than this application', () => {
    const original = container();
    const terminator = original.indexOf(0x0a);
    const header = JSON.parse(original.subarray(0, terminator).toString('utf8'));
    const newer = Buffer.concat([
      Buffer.from(
        `${JSON.stringify({ ...header, formatVersion: BACKUP_FORMAT_VERSION + 1 })}\n`,
        'utf8',
      ),
      body,
    ]);

    expect(decodeBackupContainer(newer, { schemaStamp: 2 })).toEqual({
      ok: false,
      error: { reason: 'FORMAT_TOO_NEW', formatVersion: BACKUP_FORMAT_VERSION + 1 },
    });
  });

  it('refuses a truncated body', () => {
    const whole = container();

    expect(
      decodeBackupContainer(whole.subarray(0, whole.byteLength - 4), { schemaStamp: 2 }),
    ).toEqual({ ok: false, error: { reason: 'CHECKSUM_MISMATCH' } });
  });

  it('refuses a body edited after the checksum was written', () => {
    const edited = Buffer.from(container());
    edited[edited.byteLength - 1] ^= 0xff;

    expect(decodeBackupContainer(edited, { schemaStamp: 2 })).toEqual({
      ok: false,
      error: { reason: 'CHECKSUM_MISMATCH' },
    });
  });

  it('refuses a backup made against another schema', () => {
    expect(decodeBackupContainer(container(), { schemaStamp: 3 })).toEqual({
      ok: false,
      error: { reason: 'SCHEMA_MISMATCH', schemaStamp: 2 },
    });
  });

  it('refuses a header longer than the bounded prefix', () => {
    const oversized = Buffer.concat([
      Buffer.from(' '.repeat(9 * 1024), 'utf8'),
      container(),
    ]);

    expect(decodeBackupContainer(oversized, { schemaStamp: 2 })).toEqual({
      ok: false,
      error: { reason: 'NOT_A_BACKUP' },
    });
  });
});
```

- [ ] **Step 2: Переконатись, що тести падають**

Run: `pnpm vitest run tests/unit/backup-container.test.ts`
Expected: FAIL — модуля `backup-container` не існує.

- [ ] **Step 3: Написати кодек**

Створити `src/infrastructure/backup/backup-container.ts`:

```ts
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { err, ok, type Result } from '../../domain/result';

export const BACKUP_FORMAT = 'property-accounting-backup';
export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_FILE_EXTENSION = 'pabak';

/**
 * Заголовок читається лише з обмеженого префікса: чужий файл без переводу
 * рядка не має змусити застосунок прочитати себе цілком.
 */
const MAXIMUM_HEADER_BYTES = 8 * 1024;
const HEADER_TERMINATOR = 0x0a;

const backupHeaderSchema = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.number().int().positive(),
  schemaStamp: z.number().int().nonnegative(),
  createdAt: z.string().min(1),
  byteLength: z.number().int().nonnegative(),
  checksum: z.strictObject({
    algorithm: z.literal('sha256'),
    value: z.string().regex(/^[0-9a-f]{64}$/),
  }),
});

export type BackupHeader = z.infer<typeof backupHeaderSchema>;

export type BackupDecodeFailure =
  | { readonly reason: 'NOT_A_BACKUP' }
  | { readonly reason: 'FORMAT_TOO_NEW'; readonly formatVersion: number }
  | { readonly reason: 'CHECKSUM_MISMATCH' }
  | { readonly reason: 'SCHEMA_MISMATCH'; readonly schemaStamp: number };

function checksumOf(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex');
}

function readHeader(candidate: Buffer): BackupHeader | null {
  try {
    const parsed = backupHeaderSchema.safeParse(JSON.parse(candidate.toString('utf8')));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function encodeBackupContainer(input: {
  readonly schemaStamp: number;
  readonly createdAt: string;
  readonly body: Buffer;
}): Buffer {
  const header: BackupHeader = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaStamp: input.schemaStamp,
    createdAt: input.createdAt,
    byteLength: input.body.byteLength,
    checksum: { algorithm: 'sha256', value: checksumOf(input.body) },
  };
  return Buffer.concat([
    Buffer.from(`${JSON.stringify(header)}\n`, 'utf8'),
    input.body,
  ]);
}

/**
 * Порядок перевірок навмисний: спершу «це взагалі наш файл», потім «чи вміє
 * ця версія застосунку його прочитати», потім цілість тіла, і лише тоді
 * сумісність схеми. Так відмова завжди називає першу справжню причину.
 */
export function decodeBackupContainer(
  container: Buffer,
  expected: { readonly schemaStamp: number },
): Result<{ readonly header: BackupHeader; readonly body: Buffer }, BackupDecodeFailure> {
  const terminator = container
    .subarray(0, Math.min(container.byteLength, MAXIMUM_HEADER_BYTES))
    .indexOf(HEADER_TERMINATOR);
  if (terminator < 0) {
    return err({ reason: 'NOT_A_BACKUP' });
  }

  const header = readHeader(container.subarray(0, terminator));
  if (header === null) {
    return err({ reason: 'NOT_A_BACKUP' });
  }
  if (header.formatVersion > BACKUP_FORMAT_VERSION) {
    return err({ reason: 'FORMAT_TOO_NEW', formatVersion: header.formatVersion });
  }

  const body = container.subarray(terminator + 1);
  if (body.byteLength !== header.byteLength || checksumOf(body) !== header.checksum.value) {
    return err({ reason: 'CHECKSUM_MISMATCH' });
  }
  if (header.schemaStamp !== expected.schemaStamp) {
    return err({ reason: 'SCHEMA_MISMATCH', schemaStamp: header.schemaStamp });
  }

  return ok({ header, body });
}
```

- [ ] **Step 4: Переконатись, що тести проходять**

Run: `pnpm vitest run tests/unit/backup-container.test.ts`
Expected: PASS, сім тестів.

- [ ] **Step 5: Перевірити гейт і закомітити**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/infrastructure/backup tests/unit/backup-container.test.ts
git commit -m "feat: add the backup container codec with checksum and version guards"
```

---

### Task 4: Порт обслуговування бази і use case `CreateBackup`

Порядок кроків копії — правило безпеки, тому він у `application` за портом, а не в адаптері (рішення 81). Тут порт і use case; справжній адаптер — наступна задача.

**Files:**
- Create: `src/application/ports/database-maintenance.ts`
- Create: `src/application/use-cases/data/create-backup.ts`
- Create: `tests/unit/create-backup.test.ts`

**Interfaces:**
- Consumes: `AppError` з `src/application/ports/operation-repository.ts`; `ok`, `err`, `Result` з `src/domain/result.ts`.
- Produces:
  - `ForeignKeyProblemDto = { table: string; rowId: number | null; parentTable: string; constraintIndex: number }`;
  - `StructureCheckDto` з полями `pages` (`OK` | `CORRUPT` + `problems: readonly string[]`) і `references` (`OK` | `VIOLATED` + `problems: readonly ForeignKeyProblemDto[]` + `hasMore: boolean`);
  - `DatabaseSnapshot = { path: string; directory: string; byteLength: number }`;
  - `BackupReceipt = { path: string; byteLength: number; createdAt: string; schemaStamp: number }`;
  - `BackupFailure` з кодами `BACKUP_SNAPSHOT_CORRUPT` (плюс `problems`) і `BACKUP_DESTINATION_UNWRITABLE`;
  - `MaintenanceError = AppError | BackupFailure`;
  - інтерфейси `DatabaseSnapshotGateway` (`createSnapshot`, `verifySnapshot`, `sealSnapshot`, `discardSnapshot`) і `DatabaseIntegrityChecks` (`checkStructure`);
  - клас `CreateBackup` з `execute({ destinationPath }): Promise<Result<BackupReceipt, MaintenanceError>>`.

- [ ] **Step 1: Написати порт**

Створити `src/application/ports/database-maintenance.ts`:

```ts
import type { Result } from '../../domain/result';
import type { AppError } from './operation-repository';

export type ForeignKeyProblemDto = {
  readonly table: string;
  readonly rowId: number | null;
  readonly parentTable: string;
  readonly constraintIndex: number;
};

/**
 * Структурний стан бази: сторінки й зовнішні ключі. Одна форма на дві
 * перевірки — знімка перед запечатуванням і робочої бази у звіті §8.6.
 */
export type StructureCheckDto = {
  readonly pages:
    | { readonly status: 'OK' }
    | { readonly status: 'CORRUPT'; readonly problems: readonly string[] };
  readonly references:
    | { readonly status: 'OK' }
    | {
        readonly status: 'VIOLATED';
        readonly problems: readonly ForeignKeyProblemDto[];
        readonly hasMore: boolean;
      };
};

/** Тимчасова копія робочої бази. Знімок володіє власною текою. */
export type DatabaseSnapshot = {
  readonly path: string;
  readonly directory: string;
  readonly byteLength: number;
};

export type BackupReceipt = {
  readonly path: string;
  readonly byteLength: number;
  readonly createdAt: string;
  readonly schemaStamp: number;
};

export type BackupFailure =
  | {
      readonly code: 'BACKUP_SNAPSHOT_CORRUPT';
      readonly message: string;
      readonly problems: readonly string[];
    }
  | {
      readonly code: 'BACKUP_DESTINATION_UNWRITABLE';
      readonly message: string;
    };

export type MaintenanceError = AppError | BackupFailure;

export interface DatabaseSnapshotGateway {
  createSnapshot(): Promise<Result<DatabaseSnapshot, MaintenanceError>>;
  verifySnapshot(
    snapshot: DatabaseSnapshot,
  ): Promise<Result<StructureCheckDto, MaintenanceError>>;
  sealSnapshot(input: {
    readonly snapshot: DatabaseSnapshot;
    readonly destinationPath: string;
  }): Promise<Result<BackupReceipt, MaintenanceError>>;
  discardSnapshot(snapshot: DatabaseSnapshot): Promise<void>;
}

export interface DatabaseIntegrityChecks {
  checkStructure(): Promise<Result<StructureCheckDto, MaintenanceError>>;
}
```

- [ ] **Step 2: Написати падаючий тест use case**

Створити `tests/unit/create-backup.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { CreateBackup } from '../../src/application/use-cases/data/create-backup';
import type {
  DatabaseSnapshot,
  DatabaseSnapshotGateway,
  StructureCheckDto,
} from '../../src/application/ports/database-maintenance';

const snapshot: DatabaseSnapshot = {
  path: '/tmp/snapshot/accounting.sqlite',
  directory: '/tmp/snapshot',
  byteLength: 4096,
};

const healthy: StructureCheckDto = {
  pages: { status: 'OK' },
  references: { status: 'OK' },
};

const receipt = {
  path: '/home/копія.pabak',
  byteLength: 4200,
  createdAt: '2026-09-07T09:00:00.000Z',
  schemaStamp: 2,
};

function gatewayWith(overrides: Partial<DatabaseSnapshotGateway> = {}) {
  const gateway: DatabaseSnapshotGateway = {
    createSnapshot: vi.fn(async () => ({ ok: true as const, value: snapshot })),
    verifySnapshot: vi.fn(async () => ({ ok: true as const, value: healthy })),
    sealSnapshot: vi.fn(async () => ({ ok: true as const, value: receipt })),
    discardSnapshot: vi.fn(async () => undefined),
    ...overrides,
  };
  return { gateway, backup: new CreateBackup(gateway) };
}

describe('CreateBackup', () => {
  it('seals a verified snapshot and always discards the temporary copy', async () => {
    const { gateway, backup } = gatewayWith();

    const result = await backup.execute({ destinationPath: '/home/копія.pabak' });

    expect(result).toEqual({ ok: true, value: receipt });
    expect(gateway.sealSnapshot).toHaveBeenCalledWith({
      snapshot,
      destinationPath: '/home/копія.pabak',
    });
    expect(gateway.discardSnapshot).toHaveBeenCalledWith(snapshot);
  });

  it('refuses to seal a snapshot with corrupt pages', async () => {
    const { gateway, backup } = gatewayWith({
      verifySnapshot: vi.fn(async () => ({
        ok: true as const,
        value: {
          pages: { status: 'CORRUPT' as const, problems: ['row 4 missing from index'] },
          references: { status: 'OK' as const },
        },
      })),
    });

    const result = await backup.execute({ destinationPath: '/home/копія.pabak' });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'BACKUP_SNAPSHOT_CORRUPT', problems: ['row 4 missing from index'] },
    });
    expect(gateway.sealSnapshot).not.toHaveBeenCalled();
    expect(gateway.discardSnapshot).toHaveBeenCalledWith(snapshot);
  });

  it('refuses to seal a snapshot with broken references', async () => {
    const { gateway, backup } = gatewayWith({
      verifySnapshot: vi.fn(async () => ({
        ok: true as const,
        value: {
          pages: { status: 'OK' as const },
          references: {
            status: 'VIOLATED' as const,
            problems: [
              { table: 'operation_lines', rowId: 7, parentTable: 'operations', constraintIndex: 0 },
            ],
            hasMore: false,
          },
        },
      })),
    });

    const result = await backup.execute({ destinationPath: '/home/копія.pabak' });

    expect(result).toMatchObject({ ok: false, error: { code: 'BACKUP_SNAPSHOT_CORRUPT' } });
    expect(gateway.sealSnapshot).not.toHaveBeenCalled();
  });

  it('passes a sealing failure through and still discards the snapshot', async () => {
    const failure = {
      ok: false as const,
      error: {
        code: 'BACKUP_DESTINATION_UNWRITABLE' as const,
        message: 'Не вдалося записати копію в обрану теку',
      },
    };
    const { gateway, backup } = gatewayWith({ sealSnapshot: vi.fn(async () => failure) });

    const result = await backup.execute({ destinationPath: '/readonly/копія.pabak' });

    expect(result).toEqual(failure);
    expect(gateway.discardSnapshot).toHaveBeenCalledWith(snapshot);
  });

  it('never discards a snapshot that was never created', async () => {
    const { gateway, backup } = gatewayWith({
      createSnapshot: vi.fn(async () => ({
        ok: false as const,
        error: { code: 'STORAGE_FAILURE' as const, message: 'Не вдалося виконати операцію з даними' },
      })),
    });

    const result = await backup.execute({ destinationPath: '/home/копія.pabak' });

    expect(result).toMatchObject({ ok: false, error: { code: 'STORAGE_FAILURE' } });
    expect(gateway.verifySnapshot).not.toHaveBeenCalled();
    expect(gateway.discardSnapshot).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Переконатись, що тести падають**

Run: `pnpm vitest run tests/unit/create-backup.test.ts`
Expected: FAIL — `CreateBackup` не існує.

- [ ] **Step 4: Написати use case**

Створити `src/application/use-cases/data/create-backup.ts`:

```ts
import { err, type Result } from '../../../domain/result';
import type {
  BackupReceipt,
  DatabaseSnapshotGateway,
  MaintenanceError,
  StructureCheckDto,
} from '../../ports/database-maintenance';

const SNAPSHOT_CORRUPT_MESSAGE =
  'Копію не створено: перевірка знімка бази виявила пошкодження даних';

function structureProblems(structure: StructureCheckDto): readonly string[] {
  const pages = structure.pages.status === 'CORRUPT' ? structure.pages.problems : [];
  const references =
    structure.references.status === 'VIOLATED'
      ? structure.references.problems.map(
          (problem) => `${problem.table} → ${problem.parentTable}`,
        )
      : [];
  return [...pages, ...references];
}

/**
 * Порядок кроків і є правилом: знімок → перевірка знімка → запечатування,
 * і тимчасовий знімок прибирається в кожній гілці. Завідомо пошкоджена копія
 * гірша за відсутню, бо створює хибну впевненість (§10, рішення 82).
 */
export class CreateBackup {
  public constructor(private readonly gateway: DatabaseSnapshotGateway) {}

  public async execute(input: {
    readonly destinationPath: string;
  }): Promise<Result<BackupReceipt, MaintenanceError>> {
    const snapshot = await this.gateway.createSnapshot();
    if (!snapshot.ok) {
      return snapshot;
    }

    try {
      const verified = await this.gateway.verifySnapshot(snapshot.value);
      if (!verified.ok) {
        return verified;
      }

      const problems = structureProblems(verified.value);
      if (problems.length > 0) {
        return err({
          code: 'BACKUP_SNAPSHOT_CORRUPT',
          message: SNAPSHOT_CORRUPT_MESSAGE,
          problems,
        });
      }

      return await this.gateway.sealSnapshot({
        snapshot: snapshot.value,
        destinationPath: input.destinationPath,
      });
    } finally {
      await this.gateway.discardSnapshot(snapshot.value);
    }
  }
}
```

- [ ] **Step 5: Переконатись, що тести проходять**

Run: `pnpm vitest run tests/unit/create-backup.test.ts`
Expected: PASS, пʼять тестів.

- [ ] **Step 6: Перевірити гейт і закомітити**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/application tests/unit/create-backup.test.ts
git commit -m "feat: add the create backup use case and its maintenance port"
```

---

### Task 5: Адаптер знімка на SQLite і структурна перевірка

Знімок робиться онлайн-механізмом `better-sqlite3`, а не копіюванням активного файла (§10). Перевірка структури виноситься в окремий модуль: її потрібно виконувати і над знімком (тут), і над робочою базою (задача 6).

**Files:**
- Create: `src/infrastructure/database/structure-check.ts`
- Create: `src/infrastructure/backup/sqlite-database-snapshot-gateway.ts`
- Create: `tests/integration/backup-and-integrity.test.ts`

**Interfaces:**
- Consumes: `StructureCheckDto`, `ForeignKeyProblemDto`, `DatabaseSnapshot`, `BackupReceipt`, `MaintenanceError`, `DatabaseSnapshotGateway` із задачі 4; `encodeBackupContainer` із задачі 3; `SCHEMA_STAMP` з `src/infrastructure/database/create-schema.ts`.
- Produces:
  - `readStructureCheck(sqlite: BetterSqlite3.Database): StructureCheckDto`;
  - `MAXIMUM_REPORTED_PROBLEMS = 20`;
  - `class SqliteDatabaseSnapshotGateway implements DatabaseSnapshotGateway` з конструктором `(sqlite, temporaryDirectory, schemaStamp, now = () => new Date())`.

- [ ] **Step 1: Написати структурну перевірку**

Створити `src/infrastructure/database/structure-check.ts`:

```ts
import type BetterSqlite3 from 'better-sqlite3';
import type {
  ForeignKeyProblemDto,
  StructureCheckDto,
} from '../../application/ports/database-maintenance';

/**
 * Межа переліку та сама, що в нагадуваннях головної: звіт має вміститись на
 * екран, а не вивалити тисячу однакових рядків (рішення 31).
 */
export const MAXIMUM_REPORTED_PROBLEMS = 20;

type IntegrityRow = { readonly integrity_check: string };
type ForeignKeyRow = {
  readonly table: string;
  readonly rowid: number | null;
  readonly parent: string;
  readonly fkid: number;
};

function toForeignKeyProblem(row: ForeignKeyRow): ForeignKeyProblemDto {
  return {
    table: row.table,
    rowId: row.rowid,
    parentTable: row.parent,
    constraintIndex: row.fkid,
  };
}

export function readStructureCheck(sqlite: BetterSqlite3.Database): StructureCheckDto {
  const integrity = sqlite.pragma(
    `integrity_check(${MAXIMUM_REPORTED_PROBLEMS})`,
  ) as IntegrityRow[];
  const pageProblems = integrity
    .map((row) => row.integrity_check)
    .filter((line) => line !== 'ok');

  const foreignKeys = sqlite.pragma('foreign_key_check') as ForeignKeyRow[];

  return {
    pages:
      pageProblems.length === 0
        ? { status: 'OK' }
        : { status: 'CORRUPT', problems: pageProblems },
    references:
      foreignKeys.length === 0
        ? { status: 'OK' }
        : {
            status: 'VIOLATED',
            problems: foreignKeys
              .slice(0, MAXIMUM_REPORTED_PROBLEMS)
              .map(toForeignKeyProblem),
            hasMore: foreignKeys.length > MAXIMUM_REPORTED_PROBLEMS,
          },
  };
}
```

- [ ] **Step 2: Написати падаючий інтеграційний тест**

Створити `tests/integration/backup-and-integrity.test.ts`:

```ts
import BetterSqlite3 from 'better-sqlite3';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CreateBackup } from '../../src/application/use-cases/data/create-backup';
import { decodeBackupContainer } from '../../src/infrastructure/backup/backup-container';
import { SqliteDatabaseSnapshotGateway } from '../../src/infrastructure/backup/sqlite-database-snapshot-gateway';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';

const contexts: DatabaseContext[] = [];
const directories: string[] = [];

function temporaryDirectory(purpose: string): string {
  const directory = mkdtempSync(join(tmpdir(), `property-accounting-${purpose}-`));
  directories.push(directory);
  return directory;
}

function openWorkingDatabase(): { context: DatabaseContext; path: string } {
  const path = join(temporaryDirectory('working'), 'accounting.sqlite');
  const context = openDatabase(path);
  contexts.push(context);
  context.sqlite
    .prepare('INSERT INTO locations (id, name) VALUES (?, ?)')
    .run('location-1', 'Склад №1');
  return { context, path };
}

function gatewayFor(context: DatabaseContext, snapshotRoot: string) {
  return new SqliteDatabaseSnapshotGateway(
    context.sqlite,
    snapshotRoot,
    SCHEMA_STAMP,
    () => new Date('2026-09-07T09:00:00.000Z'),
  );
}

afterEach(() => {
  for (const context of contexts.splice(0)) context.close();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe('backup creation', () => {
  it('writes a container that opens as the same database', async () => {
    const { context } = openWorkingDatabase();
    const snapshotRoot = temporaryDirectory('snapshots');
    const destination = join(temporaryDirectory('destination'), 'копія.pabak');

    const created = await new CreateBackup(gatewayFor(context, snapshotRoot)).execute({
      destinationPath: destination,
    });

    expect(created).toMatchObject({
      ok: true,
      value: { path: destination, createdAt: '2026-09-07T09:00:00.000Z', schemaStamp: SCHEMA_STAMP },
    });

    const decoded = decodeBackupContainer(readFileSync(destination), {
      schemaStamp: SCHEMA_STAMP,
    });
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const restoredPath = join(temporaryDirectory('restored'), 'restored.sqlite');
    writeFileSync(restoredPath, decoded.value.body);
    const restored = new BetterSqlite3(restoredPath, { readonly: true });
    try {
      expect(restored.prepare('SELECT name FROM locations WHERE id = ?').get('location-1'))
        .toEqual({ name: 'Склад №1' });
    } finally {
      restored.close();
    }
  });

  it('leaves no temporary snapshot behind', async () => {
    const { context } = openWorkingDatabase();
    const snapshotRoot = temporaryDirectory('snapshots');

    await new CreateBackup(gatewayFor(context, snapshotRoot)).execute({
      destinationPath: join(temporaryDirectory('destination'), 'копія.pabak'),
    });

    expect(readdirSync(snapshotRoot)).toEqual([]);
  });

  it('refuses an unwritable destination without leaving a partial file', async () => {
    const { context } = openWorkingDatabase();
    const snapshotRoot = temporaryDirectory('snapshots');
    const destination = join(temporaryDirectory('destination'), 'відсутня-тека', 'копія.pabak');

    const created = await new CreateBackup(gatewayFor(context, snapshotRoot)).execute({
      destinationPath: destination,
    });

    expect(created).toMatchObject({
      ok: false,
      error: { code: 'BACKUP_DESTINATION_UNWRITABLE' },
    });
    expect(existsSync(destination)).toBe(false);
    expect(existsSync(`${destination}.part`)).toBe(false);
    expect(readdirSync(snapshotRoot)).toEqual([]);
    expect(context.sqlite.prepare('SELECT COUNT(*) AS total FROM locations').get())
      .toEqual({ total: 1 });
  });
});
```

- [ ] **Step 3: Переконатись, що тести падають**

Run: `pnpm vitest run tests/integration/backup-and-integrity.test.ts`
Expected: FAIL — `SqliteDatabaseSnapshotGateway` не існує.

- [ ] **Step 4: Написати адаптер**

Створити `src/infrastructure/backup/sqlite-database-snapshot-gateway.ts`:

```ts
import BetterSqlite3 from 'better-sqlite3';
import {
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { err, ok, type Result } from '../../domain/result';
import type {
  BackupReceipt,
  DatabaseSnapshot,
  DatabaseSnapshotGateway,
  MaintenanceError,
  StructureCheckDto,
} from '../../application/ports/database-maintenance';
import { readStructureCheck } from '../database/structure-check';
import { encodeBackupContainer } from './backup-container';

const SNAPSHOT_DIRECTORY_PREFIX = 'property-accounting-backup-';
const SNAPSHOT_FILE_NAME = 'snapshot.sqlite';

function storageFailure(): MaintenanceError {
  return { code: 'STORAGE_FAILURE', message: 'Не вдалося виконати операцію з даними' };
}

function destinationUnwritable(): MaintenanceError {
  return {
    code: 'BACKUP_DESTINATION_UNWRITABLE',
    message: 'Не вдалося записати копію в обрану теку. Оберіть іншу теку або перевірте права доступу',
  };
}

/**
 * Знімок робиться онлайн-механізмом SQLite, а не копіюванням активного файла:
 * `.backup()` віддає один консолідований файл, тож `-wal` і `-shm` із копією
 * не подорожують (§10). Робоча база в цьому шляху лише читається.
 */
export class SqliteDatabaseSnapshotGateway implements DatabaseSnapshotGateway {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly temporaryDirectory: string,
    private readonly schemaStamp: number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  public async createSnapshot(): Promise<Result<DatabaseSnapshot, MaintenanceError>> {
    try {
      const directory = mkdtempSync(join(this.temporaryDirectory, SNAPSHOT_DIRECTORY_PREFIX));
      const path = join(directory, SNAPSHOT_FILE_NAME);
      await this.sqlite.backup(path);
      return ok({ path, directory, byteLength: statSync(path).size });
    } catch {
      return err(storageFailure());
    }
  }

  public async verifySnapshot(
    snapshot: DatabaseSnapshot,
  ): Promise<Result<StructureCheckDto, MaintenanceError>> {
    let connection: BetterSqlite3.Database | undefined;
    try {
      connection = new BetterSqlite3(snapshot.path, { readonly: true });
      return ok(readStructureCheck(connection));
    } catch {
      return err(storageFailure());
    } finally {
      connection?.close();
    }
  }

  /**
   * Тимчасовий файл лежить у теці призначення, а не в системній: `rename`
   * між томами не є атомарним і просто падає.
   */
  public async sealSnapshot(input: {
    readonly snapshot: DatabaseSnapshot;
    readonly destinationPath: string;
  }): Promise<Result<BackupReceipt, MaintenanceError>> {
    const partPath = `${input.destinationPath}.part`;
    const createdAt = this.now().toISOString();
    try {
      const body = readFileSync(input.snapshot.path);
      writeFileSync(
        partPath,
        encodeBackupContainer({ schemaStamp: this.schemaStamp, createdAt, body }),
      );
      renameSync(partPath, input.destinationPath);
      return ok({
        path: input.destinationPath,
        byteLength: statSync(input.destinationPath).size,
        createdAt,
        schemaStamp: this.schemaStamp,
      });
    } catch {
      rmSync(partPath, { force: true });
      return err(destinationUnwritable());
    }
  }

  public async discardSnapshot(snapshot: DatabaseSnapshot): Promise<void> {
    rmSync(snapshot.directory, { recursive: true, force: true });
  }
}
```

- [ ] **Step 5: Переконатись, що тести проходять**

Run: `pnpm vitest run tests/integration/backup-and-integrity.test.ts`
Expected: PASS, три тести.

- [ ] **Step 6: Перевірити гейт і закомітити**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/infrastructure tests/integration/backup-and-integrity.test.ts
git commit -m "feat: snapshot, verify and seal the working database into a backup file"
```

---

### Task 6: Звіт цілісності — адаптер і use case

Три рівні одним звітом (рішення 78): сторінки, звʼязки й стан проєкції залишків. Третій рівень перевикористовує наявний `BalanceConsistencyRepository`, а не другу реалізацію формули.

**Files:**
- Create: `src/infrastructure/database/sqlite-integrity-checks.ts`
- Create: `src/application/use-cases/data/check-data-integrity.ts`
- Create: `tests/unit/check-data-integrity.test.ts`
- Modify: `tests/integration/backup-and-integrity.test.ts` (додати блок `describe('data integrity report')`)

**Interfaces:**
- Consumes: `DatabaseIntegrityChecks`, `StructureCheckDto`, `MaintenanceError` із задачі 4; `readStructureCheck` із задачі 5; `resolveBalanceHealth`, `BalanceHealthDto` із задачі 2; `BalanceConsistencyRepository` з `src/application/ports/operation-repository.ts`.
- Produces:
  - `class SqliteIntegrityChecks implements DatabaseIntegrityChecks` з конструктором `(sqlite: BetterSqlite3.Database)`;
  - `type DataIntegrityReportDto = { checkedAt: string; pages: StructureCheckDto['pages']; references: StructureCheckDto['references']; balances: BalanceHealthDto }`;
  - `class CheckDataIntegrity` з конструктором `(checks, balanceConsistency, now = () => new Date())` і `execute(): Promise<Result<DataIntegrityReportDto, MaintenanceError>>`.

- [ ] **Step 1: Написати падаючий тест use case**

Створити `tests/unit/check-data-integrity.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { CheckDataIntegrity } from '../../src/application/use-cases/data/check-data-integrity';
import type { StructureCheckDto } from '../../src/application/ports/database-maintenance';

const healthy: StructureCheckDto = { pages: { status: 'OK' }, references: { status: 'OK' } };
const checkedAt = () => new Date('2026-09-07T09:00:00.000Z');

describe('CheckDataIntegrity', () => {
  it('reports a healthy database with a consistent projection', async () => {
    const report = await new CheckDataIntegrity(
      { checkStructure: async () => ({ ok: true, value: healthy }) },
      { checkBalances: async () => ({ ok: true, value: { wasConsistent: true, operationCount: 1, balanceCount: 1 } }) },
      checkedAt,
    ).execute();

    expect(report).toEqual({
      ok: true,
      value: {
        checkedAt: '2026-09-07T09:00:00.000Z',
        pages: { status: 'OK' },
        references: { status: 'OK' },
        balances: { status: 'CONSISTENT' },
      },
    });
  });

  it('reports structural problems and a drifted projection together', async () => {
    const report = await new CheckDataIntegrity(
      {
        checkStructure: async () => ({
          ok: true,
          value: {
            pages: { status: 'CORRUPT', problems: ['row 4 missing from index'] },
            references: {
              status: 'VIOLATED',
              problems: [
                { table: 'inventory_items', rowId: 1, parentTable: 'accounting_books', constraintIndex: 0 },
              ],
              hasMore: false,
            },
          },
        }),
      },
      { checkBalances: async () => ({ ok: true, value: { wasConsistent: false, operationCount: 1, balanceCount: 1 } }) },
      checkedAt,
    ).execute();

    expect(report).toMatchObject({
      ok: true,
      value: {
        pages: { status: 'CORRUPT' },
        references: { status: 'VIOLATED', hasMore: false },
        balances: { status: 'MISMATCH' },
      },
    });
  });

  it('shows an unreplayable journal as a state, not as a failed report', async () => {
    const report = await new CheckDataIntegrity(
      { checkStructure: async () => ({ ok: true, value: healthy }) },
      {
        checkBalances: async () => ({
          ok: false,
          error: {
            code: 'INCONSISTENT_JOURNAL',
            message: 'Журнал операцій неможливо відтворити без відʼємного залишку',
            operationId: 'broken-operation',
          },
        }),
      },
      checkedAt,
    ).execute();

    expect(report).toMatchObject({
      ok: true,
      value: { balances: { status: 'UNREPLAYABLE' } },
    });
  });

  it('fails the whole report when the structure cannot be read', async () => {
    const error = { code: 'STORAGE_FAILURE', message: 'Не вдалося виконати операцію з даними' } as const;

    const report = await new CheckDataIntegrity(
      { checkStructure: async () => ({ ok: false, error }) },
      { checkBalances: async () => ({ ok: true, value: { wasConsistent: true, operationCount: 0, balanceCount: 0 } }) },
      checkedAt,
    ).execute();

    expect(report).toEqual({ ok: false, error });
  });
});
```

- [ ] **Step 2: Переконатись, що тести падають**

Run: `pnpm vitest run tests/unit/check-data-integrity.test.ts`
Expected: FAIL — `CheckDataIntegrity` не існує.

- [ ] **Step 3: Написати use case**

Створити `src/application/use-cases/data/check-data-integrity.ts`:

```ts
import { ok, type Result } from '../../../domain/result';
import type {
  DatabaseIntegrityChecks,
  MaintenanceError,
  StructureCheckDto,
} from '../../ports/database-maintenance';
import type { BalanceConsistencyRepository } from '../../ports/operation-repository';
import {
  resolveBalanceHealth,
  type BalanceHealthDto,
} from '../operations/balance-health';

export type DataIntegrityReportDto = {
  readonly checkedAt: string;
  readonly pages: StructureCheckDto['pages'];
  readonly references: StructureCheckDto['references'];
  readonly balances: BalanceHealthDto;
};

/**
 * Три рівні одного питання «чи цілі дані»: файл і сторінки, звʼязки між
 * рядками, і головний інваріант системи — журнал проти проєкції залишків.
 * Третій рівень бере наявний порт звірки, а не другу реалізацію формули.
 */
export class CheckDataIntegrity {
  public constructor(
    private readonly checks: DatabaseIntegrityChecks,
    private readonly balanceConsistency: BalanceConsistencyRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  public async execute(): Promise<Result<DataIntegrityReportDto, MaintenanceError>> {
    const structure = await this.checks.checkStructure();
    if (!structure.ok) {
      return structure;
    }

    const balances = resolveBalanceHealth(
      await this.balanceConsistency.checkBalances(),
    );
    if (!balances.ok) {
      return balances;
    }

    return ok({
      checkedAt: this.now().toISOString(),
      pages: structure.value.pages,
      references: structure.value.references,
      balances: balances.value,
    });
  }
}
```

- [ ] **Step 4: Написати адаптер перевірок робочої бази**

Створити `src/infrastructure/database/sqlite-integrity-checks.ts`:

```ts
import type BetterSqlite3 from 'better-sqlite3';
import { err, ok, type Result } from '../../domain/result';
import type {
  DatabaseIntegrityChecks,
  MaintenanceError,
  StructureCheckDto,
} from '../../application/ports/database-maintenance';
import { readStructureCheck } from './structure-check';

/** Читання без запису: звіт ніколи нічого не виправляє сам. */
export class SqliteIntegrityChecks implements DatabaseIntegrityChecks {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public async checkStructure(): Promise<Result<StructureCheckDto, MaintenanceError>> {
    try {
      return ok(readStructureCheck(this.sqlite));
    } catch {
      return err({
        code: 'STORAGE_FAILURE',
        message: 'Не вдалося виконати операцію з даними',
      });
    }
  }
}
```

- [ ] **Step 5: Додати інтеграційний блок до наявного файла тестів**

Дописати в кінець `tests/integration/backup-and-integrity.test.ts` (імпорт `SqliteIntegrityChecks` додати до наявних імпортів угорі файла):

```ts
describe('data integrity report', () => {
  it('reports a healthy fresh database', async () => {
    const { context } = openWorkingDatabase();

    const structure = await new SqliteIntegrityChecks(context.sqlite).checkStructure();

    expect(structure).toEqual({
      ok: true,
      value: { pages: { status: 'OK' }, references: { status: 'OK' } },
    });
  });

  it('reports a broken reference written behind the foreign key check', async () => {
    const { context } = openWorkingDatabase();
    context.sqlite.pragma('foreign_keys = OFF');
    context.sqlite
      .prepare(
        `INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor, book_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run('inventory-1', '000123', 'Стіл', 'шт', 150000, 'missing-book');
    context.sqlite.pragma('foreign_keys = ON');

    const structure = await new SqliteIntegrityChecks(context.sqlite).checkStructure();

    expect(structure).toMatchObject({
      ok: true,
      value: {
        pages: { status: 'OK' },
        references: {
          status: 'VIOLATED',
          hasMore: false,
          problems: [
            {
              table: 'inventory_items',
              parentTable: 'accounting_books',
              constraintIndex: 0,
            },
          ],
        },
      },
    });
  });
});
```

- [ ] **Step 6: Переконатись, що все проходить**

Run: `pnpm vitest run tests/unit/check-data-integrity.test.ts tests/integration/backup-and-integrity.test.ts`
Expected: PASS — чотири unit-тести й пʼять інтеграційних.

- [ ] **Step 7: Перевірити гейт і закомітити**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/application/use-cases/data src/infrastructure/database tests
git commit -m "feat: report database integrity on three levels"
```

---

### Task 7: Канали IPC, контракти, preload, композиційний корінь

Чотири канали без входу. Нативний діалог і `shell` не заходять у use case: вони приходять у реєстратор як інжектовані можливості, тому `register-ipc.ts` лишається без Electron-коду, а тест може підставити стаб (рішення 81).

**Files:**
- Modify: `src/shared/ipc/channels.ts`
- Modify: `src/shared/contracts.ts`
- Modify: `src/infrastructure/backup/backup-container.ts` (додати `defaultBackupFileName`)
- Modify: `tests/unit/backup-container.test.ts` (тест назви файла)
- Modify: `src/preload/accounting-api.ts`
- Modify: `src/main/register-ipc.ts`
- Modify: `src/main/composition-root.ts`
- Modify: `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: `CreateBackup`, `CheckDataIntegrity`, `SqliteDatabaseSnapshotGateway`, `SqliteIntegrityChecks`, `BACKUP_FILE_EXTENSION`, `SCHEMA_STAMP`, `getDatabasePath`.
- Produces:
  - канали `dataGetLocation`, `dataRevealDatabase`, `dataCreateBackup`, `dataCheckIntegrity`;
  - DTO `DatabaseLocationDto`, `BackupOutcomeDto`, `ForeignKeyProblemDto`, `DataIntegrityReportDto` у `shared/contracts.ts`;
  - коди `BACKUP_SNAPSHOT_CORRUPT`, `BACKUP_DESTINATION_UNWRITABLE` у `PublicErrorCode`;
  - `AccountingApi['data']` з пʼятьма методами: `rebuildBalances`, `getLocation`, `revealDatabase`, `createBackup`, `checkIntegrity`;
  - `defaultBackupFileName(now: Date): string`;
  - нова сигнатура `createIpcServices({ sqlite, databasePath, temporaryDirectory })`;
  - `RegisterIpcHandlersInput` з полями `chooseBackupDestination: () => Promise<string | null>` і `revealDatabase: () => void`.

- [ ] **Step 1: Додати канали**

У `src/shared/ipc/channels.ts`, поряд із наявним `dataRebuildBalances`:

```ts
  dataGetLocation: 'accounting:data:get-location',
  dataRevealDatabase: 'accounting:data:reveal-database',
  dataCreateBackup: 'accounting:data:create-backup',
  dataCheckIntegrity: 'accounting:data:check-integrity',
```

- [ ] **Step 2: Додати контракти**

У `src/shared/contracts.ts` додати два коди до `PublicErrorCode`:

```ts
  | 'BACKUP_SNAPSHOT_CORRUPT'
  | 'BACKUP_DESTINATION_UNWRITABLE'
```

і DTO поряд із `BalanceHealthDto` (перейменованим у задачі 2):

```ts
export type DatabaseLocationDto = {
  readonly path: string;
};

export type BackupOutcomeDto =
  | { readonly status: 'CANCELLED' }
  | {
      readonly status: 'CREATED';
      readonly path: string;
      readonly byteLength: number;
      readonly createdAt: string;
      readonly schemaStamp: number;
    };

export type ForeignKeyProblemDto = {
  readonly table: string;
  readonly rowId: number | null;
  readonly parentTable: string;
  readonly constraintIndex: number;
};

export type DataIntegrityReportDto = {
  readonly checkedAt: string;
  readonly pages:
    | { readonly status: 'OK' }
    | { readonly status: 'CORRUPT'; readonly problems: readonly string[] };
  readonly references:
    | { readonly status: 'OK' }
    | {
        readonly status: 'VIOLATED';
        readonly problems: readonly ForeignKeyProblemDto[];
        readonly hasMore: boolean;
      };
  readonly balances: BalanceHealthDto;
};
```

Розширити `AccountingApi['data']`:

```ts
  data: Readonly<{
    rebuildBalances(): Promise<Result<BalanceCheckDto>>;
    getLocation(): Promise<Result<DatabaseLocationDto>>;
    revealDatabase(): Promise<Result<null>>;
    createBackup(): Promise<Result<BackupOutcomeDto>>;
    checkIntegrity(): Promise<Result<DataIntegrityReportDto>>;
  }>;
```

- [ ] **Step 3: Додати назву файла копії за замовчуванням**

У `src/infrastructure/backup/backup-container.ts` дописати:

```ts
/** Дата в назві — єдина памʼять про копію, яку веде застосунок (рішення 79). */
export function defaultBackupFileName(now: Date): string {
  return `property-accounting-${now.toISOString().slice(0, 10)}.${BACKUP_FILE_EXTENSION}`;
}
```

У `tests/unit/backup-container.test.ts` дописати тест (і додати `defaultBackupFileName` до імпорту):

```ts
describe('default backup file name', () => {
  it('carries the date of the copy', () => {
    expect(defaultBackupFileName(new Date('2026-09-07T21:30:00.000Z')))
      .toBe('property-accounting-2026-09-07.pabak');
  });
});
```

- [ ] **Step 4: Розширити preload**

У `src/preload/accounting-api.ts` замінити обʼєкт `data` на:

```ts
  const data: AccountingApi['data'] = Object.freeze({
    rebuildBalances: (): ReturnType<AccountingApi['data']['rebuildBalances']> =>
      call(ipcChannels.dataRebuildBalances),
    getLocation: (): ReturnType<AccountingApi['data']['getLocation']> =>
      call(ipcChannels.dataGetLocation),
    revealDatabase: (): ReturnType<AccountingApi['data']['revealDatabase']> =>
      call(ipcChannels.dataRevealDatabase),
    createBackup: (): ReturnType<AccountingApi['data']['createBackup']> =>
      call(ipcChannels.dataCreateBackup),
    checkIntegrity: (): ReturnType<AccountingApi['data']['checkIntegrity']> =>
      call(ipcChannels.dataCheckIntegrity),
  });
```

- [ ] **Step 5: Розширити реєстратор IPC**

У `src/main/register-ipc.ts`:

1. Замінити рядок `data: Pick<RebuildBalances, 'execute'>;` в `IpcServices` на

```ts
  data: {
    readonly rebuildBalances: RebuildBalances['execute'];
    readonly createBackup: CreateBackup['execute'];
    readonly checkIntegrity: CheckDataIntegrity['execute'];
    readonly databaseLocation: () => DatabaseLocationDto;
  };
```

додавши імпорти типів `CreateBackup`, `CheckDataIntegrity` і `DatabaseLocationDto`, `BackupOutcomeDto`.

2. Додати до `RegisterIpcHandlersInput` дві можливості:

```ts
  /** Нативний діалог живе в `main`: порт із однією реалізацією й без правила за ним був би шумом. */
  readonly chooseBackupDestination: () => Promise<string | null>;
  readonly revealDatabase: () => void;
```

3. Замінити наявну реєстрацію `dataRebuildBalances` і додати чотири нові:

```ts
  register(input, { channel: ipcChannels.dataRebuildBalances, schema: z.undefined(), invoke: () => data.rebuildBalances(), mapValue: command(ipcChannels.dataRebuildBalances) });
  register(input, { channel: ipcChannels.dataGetLocation, schema: z.undefined(), invoke: async () => data.databaseLocation() });
  register(input, {
    channel: ipcChannels.dataRevealDatabase,
    schema: z.undefined(),
    invoke: async () => {
      input.revealDatabase();
      return null;
    },
  });
  register(input, {
    channel: ipcChannels.dataCreateBackup,
    schema: z.undefined(),
    invoke: async (): Promise<ApplicationResult<BackupOutcomeDto>> => {
      const destinationPath = await input.chooseBackupDestination();
      if (destinationPath === null) {
        return { ok: true, value: { status: 'CANCELLED' } };
      }
      const created = await data.createBackup({ destinationPath });
      return created.ok
        ? { ok: true, value: { status: 'CREATED', ...created.value } }
        : created;
    },
    mapValue: command(ipcChannels.dataCreateBackup),
  });
  register(input, { channel: ipcChannels.dataCheckIntegrity, schema: z.undefined(), invoke: () => data.checkIntegrity(), mapValue: command(ipcChannels.dataCheckIntegrity) });
```

Скасування діалогу — не відмова: воно повертає успішний `Result` зі станом `CANCELLED`.

- [ ] **Step 6: Скласти адаптери в композиційному корені**

У `src/main/composition-root.ts`:

1. Змінити сигнатуру `createIpcServices` на параметр-обʼєкт:

```ts
export function createIpcServices(input: {
  readonly sqlite: BetterSqlite3.Database;
  readonly databasePath: string;
  readonly temporaryDirectory: string;
}): IpcServices {
```

і замінити всі внутрішні `sqlite` на `input.sqlite`.

2. Скласти нові учасники поряд із наявними репозиторіями:

```ts
  const rebuildBalances = new RebuildBalances(operationRepository);
  const snapshotGateway = new SqliteDatabaseSnapshotGateway(
    input.sqlite,
    input.temporaryDirectory,
    SCHEMA_STAMP,
  );
  const createBackup = new CreateBackup(snapshotGateway);
  const checkDataIntegrity = new CheckDataIntegrity(
    new SqliteIntegrityChecks(input.sqlite),
    operationRepository,
  );
```

3. Замінити поле `data` в поверненому обʼєкті:

```ts
    data: {
      rebuildBalances: rebuildBalances.execute.bind(rebuildBalances),
      createBackup: createBackup.execute.bind(createBackup),
      checkIntegrity: checkDataIntegrity.execute.bind(checkDataIntegrity),
      databaseLocation: () => ({ path: input.databasePath }),
    },
```

4. У `registerApplicationHandlers` передати нові можливості й нову форму сервісів:

```ts
  const databasePath = getDatabasePath(app.getPath('userData'));
  registerHandlers({
    registrar: ipcMain,
    services: createIpcServices({
      sqlite: context.sqlite,
      databasePath,
      temporaryDirectory: app.getPath('temp'),
    }),
    isTrustedSender: (event) =>
      mainWindow !== undefined &&
      applicationUrl !== undefined &&
      isTrustedIpcSender({ event, mainWindow, applicationUrl }),
    diagnostics: createDiagnosticsLogger({ directory: app.getPath('logs') }),
    chooseBackupDestination: async () => {
      if (mainWindow === undefined) {
        return null;
      }
      const chosen = await dialog.showSaveDialog(mainWindow, {
        title: 'Створити резервну копію',
        defaultPath: join(app.getPath('documents'), defaultBackupFileName(new Date())),
        filters: [
          { name: 'Резервна копія обліку майна', extensions: [BACKUP_FILE_EXTENSION] },
        ],
      });
      return chosen.canceled || !chosen.filePath ? null : chosen.filePath;
    },
    revealDatabase: () => shell.showItemInFolder(databasePath),
  });
```

Додати до імпорту з `electron` `dialog` і `shell`, а також `join` з `node:path` і нові модулі.

- [ ] **Step 7: Оновити інтеграційні тести IPC**

У `tests/integration/ipc-handlers.test.ts`:

1. Кожен виклик `createIpcServices(sqlite)` перевести на нову форму — `createIpcServices({ sqlite, databasePath: '/tmp/accounting.sqlite', temporaryDirectory: tmpdir() })`. TypeScript покаже всі місця.
2. Кожен виклик `registerHandlers({ ... })` доповнити двома можливостями — `chooseBackupDestination: vi.fn(async () => null)` і `revealDatabase: vi.fn()`; там, де тест перевіряє створення копії, підставити потрібний стаб.
3. Додати тести:

```ts
describe('data channels', () => {
  it('returns a cancelled outcome when the user closes the save dialog', async () => {
    const handlers = registerTestHandlers({
      services: servicesWithData({ createBackup: vi.fn() }),
      chooseBackupDestination: vi.fn(async () => null),
    });

    await expect(
      handlers.get(ipcChannels.dataCreateBackup)!(trustedEvent, undefined),
    ).resolves.toEqual({ ok: true, value: { status: 'CANCELLED' } });
  });

  it('returns the receipt when the user picks a destination', async () => {
    const receipt = {
      path: '/home/копія.pabak',
      byteLength: 4200,
      createdAt: '2026-09-07T09:00:00.000Z',
      schemaStamp: 2,
    };
    const createBackup = vi.fn(async () => ({ ok: true as const, value: receipt }));
    const handlers = registerTestHandlers({
      services: servicesWithData({ createBackup }),
      chooseBackupDestination: vi.fn(async () => '/home/копія.pabak'),
    });

    await expect(
      handlers.get(ipcChannels.dataCreateBackup)!(trustedEvent, undefined),
    ).resolves.toEqual({ ok: true, value: { status: 'CREATED', ...receipt } });
    expect(createBackup).toHaveBeenCalledWith({ destinationPath: '/home/копія.pabak' });
  });

  it('rejects a payload on every input-less data channel', async () => {
    const handlers = registerTestHandlers({ services: servicesWithData({}) });
    const channels = [
      ipcChannels.dataGetLocation,
      ipcChannels.dataRevealDatabase,
      ipcChannels.dataCreateBackup,
      ipcChannels.dataCheckIntegrity,
    ];

    for (const channel of channels) {
      await expect(handlers.get(channel)!(trustedEvent, { unexpected: true })).resolves.toEqual({
        ok: false,
        error: { code: 'INVALID_REQUEST', message: 'Некоректні дані запиту' },
      });
    }
  });

  it('rejects an untrusted sender on every data channel', async () => {
    const handlers = registerTestHandlers({
      services: servicesWithData({}),
      isTrustedSender: () => false,
    });

    await expect(
      handlers.get(ipcChannels.dataCheckIntegrity)!(untrustedEvent, undefined),
    ).resolves.toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED_IPC_SENDER' } });
  });
});
```

Помічники `registerTestHandlers`, `servicesWithData`, `trustedEvent` і `untrustedEvent` беруться з наявних у файлі — використати ті самі імена, які вже там є, а не заводити нові; якщо помічника для сервісів у файлі немає, написати `servicesWithData(overrides)`, що повертає наявний повний обʼєкт сервісів із заміненим полем `data`.

- [ ] **Step 8: Перевірити гейт і закомітити**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add src/shared src/preload src/main src/infrastructure/backup tests
git commit -m "feat: expose database location, backup and integrity over IPC"
```

---

### Task 8: Фіча `data` — маршрут, екран, три секції

Renderer не має автотестів (політика проєкту): перевірка — TypeScript, ESLint і ручний прохід. Перед першою правкою прочитати `docs/rules/renderer.md`.

**Files:**
- Create: `src/features/data/routes.tsx`
- Create: `src/features/data/pages/DataPage/DataPage.tsx` + `index.ts`
- Create: `src/features/data/ui/DatabaseLocationSection/DatabaseLocationSection.tsx` + `index.ts`
- Create: `src/features/data/ui/BackupSection/BackupSection.tsx` + `index.ts`
- Create: `src/features/data/ui/IntegrityReportSection/IntegrityReportSection.tsx` + `index.ts`
- Create: `src/features/data/api/data-api.ts`
- Modify: `src/features/data/index.ts`
- Modify: `src/renderer/app/router.tsx`
- Modify: `src/renderer/app/ApplicationShell/ApplicationShell.tsx`
- Modify: `src/renderer/app/BalanceRebuildProvider/BalanceRebuildProvider.tsx`

**Interfaces:**
- Consumes: `window.accountingApi.data.*` із задачі 7; `invokeAccountingApi`, `publicErrorOf` з `renderer/lib/invoke-accounting-api`; `PageTitle`, `AlertState`, `LoadingState` з `renderer/lib/components`; `useBalanceRebuild` з `renderer/lib/balance-rebuild`.
- Produces: `createDataRoutes(parentRoute)`, `dataNavigationItem`, наявний `useRebuildBalancesMutation`, новий `invalidateDataIntegrity(queryClient)`.

- [ ] **Step 1: Написати транспорт фічі**

Створити `src/features/data/api/data-api.ts`:

```tsx
import { queryOptions, useMutation, useQuery, type QueryClient } from '@tanstack/react-query';
import type {
  BackupOutcomeDto,
  DataIntegrityReportDto,
  DatabaseLocationDto,
} from '../../../shared/contracts';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

const dataKeys = {
  all: ['data'] as const,
  location: () => [...dataKeys.all, 'location'] as const,
  integrity: () => [...dataKeys.all, 'integrity'] as const,
};

export function useDatabaseLocationQuery() {
  return useQuery(
    queryOptions({
      queryKey: dataKeys.location(),
      queryFn: (): Promise<DatabaseLocationDto> =>
        invokeAccountingApi(
          () => window.accountingApi.data.getLocation(),
          'Не вдалося визначити розташування бази даних',
        ),
      staleTime: Number.POSITIVE_INFINITY,
      retry: false,
    }),
  );
}

export function useRevealDatabaseMutation() {
  return useMutation({
    mutationFn: () =>
      invokeAccountingApi(
        () => window.accountingApi.data.revealDatabase(),
        'Не вдалося показати файл бази в теці',
      ),
    retry: false,
  });
}

export function useCreateBackupMutation() {
  return useMutation({
    mutationFn: (): Promise<BackupOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.data.createBackup(),
        'Не вдалося створити резервну копію',
      ),
    retry: false,
  });
}

/**
 * Звіт читається лише після натискання: перевірка цілісності — дія
 * користувача, а не побічний ефект відкриття екрана. Щойно її запустили,
 * запит стає звичайним активним запитом, тож інвалідація після відновлення
 * залишків оновлює показаний звіт сама.
 */
export function useDataIntegrityQuery(options: { readonly enabled: boolean }) {
  return useQuery(
    queryOptions({
      queryKey: dataKeys.integrity(),
      queryFn: (): Promise<DataIntegrityReportDto> =>
        invokeAccountingApi(
          () => window.accountingApi.data.checkIntegrity(),
          'Не вдалося перевірити цілісність даних',
        ),
      enabled: options.enabled,
      retry: false,
    }),
  );
}

export async function invalidateDataIntegrity(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: dataKeys.integrity() });
}
```

- [ ] **Step 2: Написати секцію розташування бази**

Створити `src/features/data/ui/DatabaseLocationSection/DatabaseLocationSection.tsx`:

```tsx
import { useState } from 'react';
import { Button, Card, Flex, Typography } from 'antd';
import { AlertState } from '../../../../renderer/lib/components/AlertState';
import { LoadingState } from '../../../../renderer/lib/components/LoadingState';
import {
  useDatabaseLocationQuery,
  useRevealDatabaseMutation,
} from '../../api/data-api';

export function DatabaseLocationSection() {
  const location = useDatabaseLocationQuery();
  const reveal = useRevealDatabaseMutation();
  const [copied, setCopied] = useState(false);

  if (location.isPending) {
    return <LoadingState description="Визначаємо розташування бази…" />;
  }
  if (location.isError || !location.data) {
    return <AlertState description="Не вдалося визначити розташування бази даних" />;
  }

  const path = location.data.path;

  return (
    <Card id="database-location" title="Робоча база">
      <Flex vertical gap="small" align="flex-start">
        <Typography.Text code copyable={false}>
          {path}
        </Typography.Text>
        <Flex gap="small" wrap>
          <Button
            onClick={() => {
              void navigator.clipboard.writeText(path).then(() => setCopied(true));
            }}
          >
            Копіювати шлях
          </Button>
          <Button loading={reveal.isPending} onClick={() => reveal.mutate()}>
            Показати в теці
          </Button>
        </Flex>
        {copied && <Typography.Text type="success">Шлях скопійовано</Typography.Text>}
        {reveal.isError && (
          <Typography.Text type="danger">Не вдалося показати файл бази в теці</Typography.Text>
        )}
      </Flex>
    </Card>
  );
}
```

- [ ] **Step 3: Написати секцію резервної копії**

Створити `src/features/data/ui/BackupSection/BackupSection.tsx`:

```tsx
import { Alert, Button, Card, Flex, Typography } from 'antd';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useCreateBackupMutation } from '../../api/data-api';

function megabytes(byteLength: number): string {
  return `${(byteLength / (1024 * 1024)).toFixed(2)} МБ`;
}

export function BackupSection() {
  const backup = useCreateBackupMutation();
  const failure = publicErrorOf(backup.error, 'Не вдалося створити резервну копію');
  const created = backup.data?.status === 'CREATED' ? backup.data : null;

  return (
    <Card id="backup" title="Резервна копія">
      <Flex vertical gap="small" align="flex-start">
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          Копія містить і дані обліку, і всю конфігурацію: типи операцій, типи документів,
          статуси й довідники. Один файл, який відкривається на macOS і на Windows.
        </Typography.Paragraph>
        <Button
          type="primary"
          loading={backup.isPending}
          onClick={() => backup.mutate()}
        >
          Створити резервну копію
        </Button>
        {created && (
          <Alert
            type="success"
            showIcon
            message="Резервну копію створено"
            description={`${created.path} · ${megabytes(created.byteLength)}`}
          />
        )}
        {failure && (
          <Alert
            type="error"
            showIcon
            message={failure.message}
            description={
              failure.code === 'BACKUP_SNAPSHOT_CORRUPT'
                ? 'Поки цілісність бази порушена, копія не створюється: пошкоджена копія гірша за відсутню. Файл робочої бази можна зберегти вручну — його шлях і кнопка «Показати в теці» вище, у розділі «Робоча база».'
                : undefined
            }
          />
        )}
      </Flex>
    </Card>
  );
}
```

Скасований діалог не показує нічого: `status: 'CANCELLED'` — це успішний результат без наслідків.

- [ ] **Step 4: Написати секцію звіту цілісності**

Створити `src/features/data/ui/IntegrityReportSection/IntegrityReportSection.tsx`:

```tsx
import { Alert, Button, Card, Descriptions, Flex, Tag, Typography } from 'antd';
import type { DataIntegrityReportDto } from '../../../../shared/contracts';
import { useBalanceRebuild } from '../../../../renderer/lib/balance-rebuild';
import { useDataIntegrityQuery } from '../../api/data-api';

type IntegrityReportSectionProps = {
  readonly checkRequested: boolean;
  readonly onCheckRequested: () => void;
};

function pagesRow(report: DataIntegrityReportDto) {
  if (report.pages.status === 'OK') {
    return <Tag color="success">Пошкоджень не виявлено</Tag>;
  }
  return (
    <Flex vertical gap="small" align="flex-start">
      <Tag color="error">Виявлено пошкодження</Tag>
      {report.pages.problems.map((problem) => (
        <Typography.Text key={problem} type="secondary">
          {problem}
        </Typography.Text>
      ))}
    </Flex>
  );
}

function referencesRow(report: DataIntegrityReportDto) {
  if (report.references.status === 'OK') {
    return <Tag color="success">Усі звʼязки цілі</Tag>;
  }
  return (
    <Flex vertical gap="small" align="flex-start">
      <Tag color="error">Порушені звʼязки між записами</Tag>
      {report.references.problems.map((problem) => (
        <Typography.Text key={`${problem.table}-${problem.rowId}-${problem.constraintIndex}`} type="secondary">
          {problem.table} → {problem.parentTable}
        </Typography.Text>
      ))}
      {report.references.hasMore && (
        <Typography.Text type="secondary">Показано перші 20 порушень</Typography.Text>
      )}
    </Flex>
  );
}

export function IntegrityReportSection({
  checkRequested,
  onCheckRequested,
}: IntegrityReportSectionProps) {
  const report = useDataIntegrityQuery({ enabled: checkRequested });
  const rebuild = useBalanceRebuild();

  return (
    <Card id="integrity" title="Перевірка цілісності">
      <Flex vertical gap="middle" align="flex-start">
        <Button loading={report.isFetching} onClick={onCheckRequested}>
          Перевірити цілісність даних
        </Button>

        {report.isError && (
          <Alert type="error" showIcon message="Не вдалося перевірити цілісність даних" />
        )}

        {report.data && (
          <Descriptions column={1} bordered size="small" style={{ width: '100%' }}>
            <Descriptions.Item label="Файл бази">{pagesRow(report.data)}</Descriptions.Item>
            <Descriptions.Item label="Звʼязки між записами">
              {referencesRow(report.data)}
            </Descriptions.Item>
            <Descriptions.Item label="Залишки проти журналу">
              <Flex vertical gap="small" align="flex-start">
                {report.data.balances.status === 'CONSISTENT' && (
                  <Tag color="success">Залишки сходяться з журналом</Tag>
                )}
                {report.data.balances.status === 'MISMATCH' && (
                  <>
                    <Tag color="warning">Залишки розійшлися з журналом</Tag>
                    <Button
                      type="primary"
                      loading={rebuild.isPending}
                      onClick={() => {
                        void rebuild.rebuild();
                      }}
                    >
                      Відновити залишки з журналу
                    </Button>
                  </>
                )}
                {report.data.balances.status === 'UNREPLAYABLE' && (
                  <Alert type="warning" showIcon message={report.data.balances.message} />
                )}
              </Flex>
            </Descriptions.Item>
          </Descriptions>
        )}
      </Flex>
    </Card>
  );
}
```

Дія відновлення стоїть лише в рядку залишків і лише за `MISMATCH` — там, де вона щось лікує. Для пошкоджених сторінок і порушених звʼязків дії немає: їх виправляє відновлення з копії, якого в цьому зрізі ще немає, тому екран не пропонує кнопки, що нічого не робить.

- [ ] **Step 5: Написати сторінку, маршрут і публічний API**

`src/features/data/pages/DataPage/DataPage.tsx`:

```tsx
import { useState } from 'react';
import { Flex } from 'antd';
import { PageTitle } from '../../../../renderer/lib/components/PageTitle';
import { BackupSection } from '../../ui/BackupSection';
import { DatabaseLocationSection } from '../../ui/DatabaseLocationSection';
import { IntegrityReportSection } from '../../ui/IntegrityReportSection';

export function DataPage() {
  const [checkRequested, setCheckRequested] = useState(false);

  return (
    <Flex vertical gap="large">
      <PageTitle id="data-title">Дані й резервні копії</PageTitle>
      <DatabaseLocationSection />
      <BackupSection />
      <IntegrityReportSection
        checkRequested={checkRequested}
        onCheckRequested={() => setCheckRequested(true)}
      />
    </Flex>
  );
}
```

`src/features/data/routes.tsx`:

```tsx
import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { DataPage } from './pages/DataPage';

export const dataNavigationItem: NavigationItem = {
  key: 'data',
  label: 'Дані й резервні копії',
  path: '/data',
};

export function createDataRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const dataRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/data',
    component: DataPage,
  });

  return [dataRoute] as const;
}
```

`src/features/data/index.ts` — публічний API фічі рівно з чотирьох експортів:

```ts
export { createDataRoutes, dataNavigationItem } from './routes';
export { invalidateDataIntegrity } from './api/data-api';
export { useRebuildBalancesMutation } from './api/rebuild-balances-api';
```

`useRebuildBalancesMutation` лишається у власному наявному файлі `api/rebuild-balances-api.ts` — переносити його в `data-api.ts` не треба. Обидва останні експорти мають реального споживача в композиційному корені (`BalanceRebuildProvider`); ширшого фіча не відкриває.

У кожній теці компонента створити `index.ts` виду `export * from './DataPage';` — як у наявних компонентах.

- [ ] **Step 6: Підключити фічу до оболонки**

У `src/renderer/app/router.tsx` додати `import { createDataRoutes } from '../../features/data';` і `...createDataRoutes(rootRoute),` у кінець `addChildren` — після `createSettingsRoutes`.

У `src/renderer/app/ApplicationShell/ApplicationShell.tsx` додати `import { dataNavigationItem } from '../../../features/data';` і поставити `dataNavigationItem` останнім у масиві `navigationItems`, після `settingsNavigationItem`.

У `src/renderer/app/BalanceRebuildProvider/BalanceRebuildProvider.tsx` додати четвертий інвалідатор:

```tsx
import { invalidateDataIntegrity, useRebuildBalancesMutation } from '../../../features/data';
...
      await Promise.all([
        invalidateHome(queryClient),
        invalidateAllInventory(queryClient),
        invalidateAvailableBalances(queryClient),
        invalidateDataIntegrity(queryClient),
      ]);
```

- [ ] **Step 7: Перевірити гейт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: усе чисте, попереджень лишається два (давні).

- [ ] **Step 8: Ручний прохід**

Run: `pnpm start`

1. У навігації зʼявився пʼятий пункт «Дані й резервні копії»; він відкриває `/data`.
2. Розділ «Робоча база» показує шлях; «Копіювати шлях» дає повідомлення «Шлях скопійовано», і шлях вставляється з буфера; «Показати в теці» відкриває теку з виділеним файлом.
3. «Створити резервну копію» → діалог → **Скасувати**: екран не показує нічого. Повторити → зберегти: зʼявляється зелене повідомлення з назвою файла й розміром, файл існує на диску й важить приблизно як база.
4. «Перевірити цілісність даних» → три рядки: «Пошкоджень не виявлено», «Усі звʼязки цілі», «Залишки сходяться з журналом».
5. Кнопка перевірки під час запиту показує стан завантаження й не дублює запит подвійним натисканням.

- [ ] **Step 9: Commit**

```bash
git add src/features/data src/renderer/app
git commit -m "feat: add the data and backups screen"
```

---

### Task 9: Документи й закриття зрізу

План після виконання видаляється; чинні рішення переїжджають у `docs/architecture.md`, стан — у `docs/status.md` (`docs/superpowers/plans/README.md`).

**Files:**
- Modify: `docs/rules/backend.md` (§2, таблиця рівнів)
- Modify: `docs/architecture.md` (§5.1, нові підрозділи)
- Modify: `docs/status.md` (§2, §3, §4, §5, §6)
- Delete: `docs/superpowers/plans/2026-09-07-data-and-backups-11a.md`

**Interfaces:**
- Consumes: рішення 75–82 з `docs/superpowers/specs/2026-09-07-data-and-backups-design.md`.
- Produces: нічого в коді.

- [ ] **Step 1: Рівень строгості нової зони**

У `docs/rules/backend.md` §2, у рядку Tier 2, додати `application/use-cases/data/*` до переліку модулів. Під таблицею дописати одне речення: правила безпеки копії (порядок кроків, відмова запечатати непройдений знімок) — це правила, а не CRUD, тому вони мають use case, порт і типізований `Result`, але не потребують церемонії Tier 1, бо облікової арифметики не торкаються.

- [ ] **Step 2: Обґрунтування в архітектурі**

У `docs/architecture.md` §5.1 додати підрозділи під рішення 75–82, кожен — абзац у стилі наявних:

- «Пункт 11 ділиться по межі заміни бази» (75);
- «Дані — власний екран, не восьма вкладка налаштувань» (76);
- «Резервна копія — контейнер, і кодек пишеться в обидва боки» (77);
- «Стан залишків — один union на два екрани» (78);
- «Копія не має стану» (79);
- «Заміну робочої бази закінчує перезапуск» (80);
- «Порядок кроків копії — правило; нативний діалог — можливість `main`» (81);
- «Знімок перевіряється до запечатування» (82).

Текст брати зі spec, не переписуючи наново: spec після виконання лишається як історія проєктування, а `architecture.md` — як чинне обґрунтування.

- [ ] **Step 3: Стан реалізації**

У `docs/status.md`:

1. Шапка: оновити дату звірки, підсумок гейта (`pnpm lint` — два давні попередження; вісім попереджень пункту 10 прибрано задачею 1) і кількість тестів.
2. §2: рядок «§8.6, §10 Резервні копії, нова база, перевірка цілісності» перевести з «Немає» на «Частково: копія, розташування бази й перевірка цілісності — готово (11a); відновлення копії й нова база — 11b».
3. §3: додати рядок «§8.6 Дані й резервні копії — Готово в межах 11a» з описом трьох секцій; у переліку навігації виправити «чотири робочі пункти» на пʼять.
4. §4: критерій 18 лишається невиконаним — він вимагає ще й відновлення копії (11b). Записати це явно, а не мовчки.
5. §5: пункт 11 розділити на `- [x] 11a` (з описом зробленого й посиланнями на рішення 75–82) і `- [ ] 11b. Відновлення копії й нова база — §8.6, §10, §15: 18` з чотирма правилами, узгодженими наперед у spec.
6. §6: прибрати запис про вісім lint-попереджень пункту 10 — борг закрито задачею 1.

- [ ] **Step 4: Видалити план**

```bash
git rm docs/superpowers/plans/2026-09-07-data-and-backups-11a.md
```

- [ ] **Step 5: Перевірити гейт і закомітити**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add docs
git commit -m "docs: complete the data and backups slice"
```

---

## Порядок і залежності

1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9. Кожна задача спирається лише на попередні:

- 3 не залежить від 2, але дає `encodeBackupContainer` для 5;
- 4 дає порт і use case, які 5 реалізує, а 7 складає;
- 6 спирається на `readStructureCheck` із 5 і на `resolveBalanceHealth` із 2;
- 8 спирається на канали з 7;
- 9 закриває зріз і видаляє цей файл.

## Самоперевірка плану

- **Покриття spec.** Розташування бази — 7 (канал) і 8 (секція). Створення копії — 3, 4, 5, 7, 8. Перевірка цілісності — 5 (`readStructureCheck`), 6, 7, 8. Формат контейнера з версією й сумою — 3. Кодек в обидва боки — 3 (`decodeBackupContainer` плюс сім тестів). Глухий кут пошкодженої бази — 8, крок 3. Прибирання lint-боргу — 1. Наслідки для документів — 9. Позамежове (відновлення, нова база, заміна робочої бази) у плані відсутнє свідомо.
- **Плейсхолдерів немає:** кожен крок несе або точний код, або точну команду з очікуваним результатом.
- **Узгодженість типів:** `StructureCheckDto`, `DatabaseSnapshot`, `BackupReceipt`, `MaintenanceError` оголошені в задачі 4 і вживаються під тими самими іменами в 5, 6 і 7; `BalanceHealthDto` і `resolveBalanceHealth` — з 2; `encodeBackupContainer` / `decodeBackupContainer` / `BACKUP_FILE_EXTENSION` / `defaultBackupFileName` — з 3 і 7; `DataIntegrityReportDto` існує у двох формах (застосунковій із 6 і серіалізовній із 7) свідомо, бо `application` не імпортує `shared`.
