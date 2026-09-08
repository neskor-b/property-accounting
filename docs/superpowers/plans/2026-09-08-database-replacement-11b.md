# Відновлення копії й нова база (11b) — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** дати `/data` дві дії, що замінюють робочу базу — відновити резервну копію й почати з порожньої бази, — за порядком `docs/spec.md` §10, з аварійною копією перед заміною й перезапуском застосунку після неї.

**Architecture:** одна господарська операція `ReplaceWorkingDatabase` в `application` володіє порядком §10; джерело кандидата — типізований union (контейнер копії / порожня схема). Файлову роботу робить адаптер `SqliteWorkingDatabaseReplacement`, який дістає від композиційного кореня одну можливість — закрити зʼєднання. Аварійна копія проходить наявним `DatabaseSnapshotGateway` і наявним форматом контейнера, але без правила «пошкоджене не запечатуй». Три нові канали IPC; рендерер показує результат заміни блокувальною модалкою з кнопкою «Перезапустити».

**Tech Stack:** TypeScript, Electron, better-sqlite3, Zod, React 19 + Ant Design 6, TanStack Query, Vitest (backend only).

**Spec:** `docs/superpowers/specs/2026-09-08-database-replacement-11b-design.md` (рішення 83–91). Читати разом із планом.

## Global Constraints

- Правила зон обовʼязкові: `CLAUDE.md`, `docs/rules/backend.md` (для `domain`/`application`/`infrastructure`/`main`/`preload`), `docs/rules/renderer.md` (для `src/features`/`src/renderer`). Якщо крок плану суперечить правилам — перемагають правила.
- Кожен канал IPC: власний контракт, `z.undefined()` або `z.strictObject` на вході, перевірка відправника, типізована відмова зі стабільним кодом.
- Усі рядки, які бачить користувач, — українською, колокейтні з фічею-власницею.
- Тести — лише backend, у `tests/unit` і `tests/integration`; рендерер перевіряється `pnpm typecheck`, `pnpm lint` і ручним проходом.
- Гейт `pnpm typecheck && pnpm lint && pnpm test` має бути чистим перед кожним комітом. Базовий стан: `lint` показує рівно два давні попередження (невикористаний `Flex` у `InventoryDetailsFields.tsx`, `no-non-null-assertion` в `operation-api.ts`); нових попереджень зріз не додає.
- Формат контейнера копії не змінюється: `BACKUP_FORMAT_VERSION` лишається `1`, нових полів у заголовку немає.
- Робоча база ніколи не змінюється до того, як кандидат перевірений і аварійна копія запечатана.

---

### Task 1: Порт заміни, коди відмов і use case `ReplaceWorkingDatabase`

**Files:**
- Modify: `src/application/ports/database-maintenance.ts`
- Create: `src/application/use-cases/data/structure-problems.ts`
- Modify: `src/application/use-cases/data/create-backup.ts`
- Create: `src/application/use-cases/data/replace-working-database.ts`
- Modify: `src/shared/contracts.ts` (перелік `PublicErrorCode`)
- Test: `tests/unit/replace-working-database.test.ts`

**Interfaces:**
- Consumes: наявні `DatabaseSnapshotGateway`, `StructureCheckDto`, `MaintenanceError`, `Result`/`ok`/`err` з `src/domain/result`.
- Produces: `WorkingDatabaseReplacement`, `ReplacementSource`, `DatabaseCandidate`, `EmergencyCopyDto`, `ReplacementReceipt`, клас `ReplaceWorkingDatabase` із `execute(input: { source: ReplacementSource }): Promise<Result<ReplacementReceipt, MaintenanceError>>`, функція `structureProblems(structure: StructureCheckDto): readonly string[]`.

- [ ] **Step 1: Розширити порт**

У `src/application/ports/database-maintenance.ts` додати нижче наявних типів:

```ts
/** Готовий до підміни файл бази. Живе поруч із робочою базою (рішення 88). */
export type DatabaseCandidate = { readonly path: string };

export type ReplacementSource =
  | { readonly kind: 'BACKUP_CONTAINER'; readonly containerPath: string }
  | { readonly kind: 'EMPTY_DATABASE' };

/** Аварійна копія фіксує стан «до дії», тому її структура лише називається (рішення 83). */
export type EmergencyCopyDto = {
  readonly path: string;
  readonly structure: 'VERIFIED' | 'CORRUPT';
};

export type ReplacementReceipt = {
  readonly emergencyCopy: EmergencyCopyDto;
};

export type ReplacementFailure =
  | { readonly code: 'RESTORE_NOT_A_BACKUP'; readonly message: string }
  | { readonly code: 'RESTORE_FORMAT_TOO_NEW'; readonly message: string }
  | { readonly code: 'RESTORE_CHECKSUM_MISMATCH'; readonly message: string }
  | { readonly code: 'RESTORE_SCHEMA_MISMATCH'; readonly message: string }
  | {
      readonly code: 'REPLACEMENT_CANDIDATE_CORRUPT';
      readonly message: string;
      readonly problems: readonly string[];
    }
  | { readonly code: 'EMERGENCY_COPY_FAILED'; readonly message: string }
  | { readonly code: 'REPLACEMENT_INTERRUPTED'; readonly message: string };

export interface WorkingDatabaseReplacement {
  prepareCandidate(
    source: ReplacementSource,
  ): Promise<Result<DatabaseCandidate, MaintenanceError>>;
  verifyCandidate(
    candidate: DatabaseCandidate,
  ): Promise<Result<StructureCheckDto, MaintenanceError>>;
  /** Шлях аварійної копії знає адаптер: це знання про розташування робочої бази. */
  emergencyCopyPath(): string;
  swapWorkingDatabase(
    candidate: DatabaseCandidate,
  ): Promise<Result<null, MaintenanceError>>;
  discardCandidate(candidate: DatabaseCandidate): Promise<void>;
}
```

У тому ж файлі розширити `MaintenanceError`:

```ts
export type MaintenanceError = AppError | BackupFailure | ReplacementFailure;
```

- [ ] **Step 2: Винести спільний `structureProblems`**

Створити `src/application/use-cases/data/structure-problems.ts`:

```ts
import type { StructureCheckDto } from '../../ports/database-maintenance';

/**
 * Один перелік проблем структури для двох правил: запечатування копії
 * відмовляє за ним, заміна бази за ним же вирішує, чи придатний кандидат.
 */
export function structureProblems(structure: StructureCheckDto): readonly string[] {
  const pages = structure.pages.status === 'CORRUPT' ? structure.pages.problems : [];
  const references =
    structure.references.status === 'VIOLATED'
      ? structure.references.problems.map(
          (problem) => `${problem.table} → ${problem.parentTable}`,
        )
      : [];
  return [...pages, ...references];
}
```

У `src/application/use-cases/data/create-backup.ts` видалити локальну функцію `structureProblems` разом з імпортом типу `StructureCheckDto`, якщо він більше не використовується, і додати `import { structureProblems } from './structure-problems';`.

- [ ] **Step 3: Додати коди відмов на межу IPC**

У `src/shared/contracts.ts` до переліку `PublicErrorCode` після `'BACKUP_DESTINATION_UNWRITABLE'` додати:

```ts
  | 'RESTORE_NOT_A_BACKUP'
  | 'RESTORE_FORMAT_TOO_NEW'
  | 'RESTORE_CHECKSUM_MISMATCH'
  | 'RESTORE_SCHEMA_MISMATCH'
  | 'REPLACEMENT_CANDIDATE_CORRUPT'
  | 'EMERGENCY_COPY_FAILED'
  | 'REPLACEMENT_INTERRUPTED';
```

(крапку з комою перенести на останній рядок переліку).

- [ ] **Step 4: Написати падаючий тест use case**

Створити `tests/unit/replace-working-database.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { ReplaceWorkingDatabase } from '../../src/application/use-cases/data/replace-working-database';
import type {
  DatabaseCandidate,
  DatabaseSnapshot,
  DatabaseSnapshotGateway,
  StructureCheckDto,
  WorkingDatabaseReplacement,
} from '../../src/application/ports/database-maintenance';

const candidate: DatabaseCandidate = { path: '/data/property-accounting.candidate.sqlite' };
const snapshot: DatabaseSnapshot = {
  path: '/tmp/snapshot/accounting.sqlite',
  directory: '/tmp/snapshot',
  byteLength: 4096,
};
const healthy: StructureCheckDto = { pages: { status: 'OK' }, references: { status: 'OK' } };
const corrupt: StructureCheckDto = {
  pages: { status: 'CORRUPT', problems: ['page 7 is malformed'] },
  references: { status: 'OK' },
};
const emergencyPath = '/data/property-accounting-before-replacement-2026-09-08.pabak';

function replacementWith(
  replacementOverrides: Partial<WorkingDatabaseReplacement> = {},
  snapshotOverrides: Partial<DatabaseSnapshotGateway> = {},
) {
  const replacement: WorkingDatabaseReplacement = {
    prepareCandidate: vi.fn(async () => ({ ok: true as const, value: candidate })),
    verifyCandidate: vi.fn(async () => ({ ok: true as const, value: healthy })),
    emergencyCopyPath: vi.fn(() => emergencyPath),
    swapWorkingDatabase: vi.fn(async () => ({ ok: true as const, value: null })),
    discardCandidate: vi.fn(async () => undefined),
    ...replacementOverrides,
  };
  const snapshots: DatabaseSnapshotGateway = {
    createSnapshot: vi.fn(async () => ({ ok: true as const, value: snapshot })),
    verifySnapshot: vi.fn(async () => ({ ok: true as const, value: healthy })),
    sealSnapshot: vi.fn(async () => ({
      ok: true as const,
      value: {
        path: emergencyPath,
        byteLength: 4200,
        createdAt: '2026-09-08T09:00:00.000Z',
        schemaStamp: 2,
      },
    })),
    discardSnapshot: vi.fn(async () => undefined),
    ...snapshotOverrides,
  };
  return { replacement, snapshots, replace: new ReplaceWorkingDatabase(replacement, snapshots) };
}

describe('ReplaceWorkingDatabase', () => {
  it('replaces the working database from a backup container and reports the emergency copy', async () => {
    const { replacement, replace } = replacementWith();

    const result = await replace.execute({
      source: { kind: 'BACKUP_CONTAINER', containerPath: '/home/копія.pabak' },
    });

    expect(result).toEqual({
      ok: true,
      value: { emergencyCopy: { path: emergencyPath, structure: 'VERIFIED' } },
    });
    expect(replacement.prepareCandidate).toHaveBeenCalledWith({
      kind: 'BACKUP_CONTAINER',
      containerPath: '/home/копія.pabak',
    });
    expect(replacement.swapWorkingDatabase).toHaveBeenCalledWith(candidate);
    expect(replacement.discardCandidate).toHaveBeenCalledWith(candidate);
  });

  it('creates an empty database through the same order', async () => {
    const { replacement, replace } = replacementWith();

    const result = await replace.execute({ source: { kind: 'EMPTY_DATABASE' } });

    expect(result).toMatchObject({ ok: true });
    expect(replacement.prepareCandidate).toHaveBeenCalledWith({ kind: 'EMPTY_DATABASE' });
  });

  it('refuses a corrupt candidate and never touches the working database', async () => {
    const { replacement, snapshots, replace } = replacementWith({
      verifyCandidate: vi.fn(async () => ({ ok: true as const, value: corrupt })),
    });

    const result = await replace.execute({ source: { kind: 'EMPTY_DATABASE' } });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'REPLACEMENT_CANDIDATE_CORRUPT', problems: ['page 7 is malformed'] },
    });
    expect(snapshots.createSnapshot).not.toHaveBeenCalled();
    expect(replacement.swapWorkingDatabase).not.toHaveBeenCalled();
    expect(replacement.discardCandidate).toHaveBeenCalledWith(candidate);
  });

  it('seals the emergency copy even when the current database is corrupt', async () => {
    const { replacement, snapshots, replace } = replacementWith(
      {},
      { verifySnapshot: vi.fn(async () => ({ ok: true as const, value: corrupt })) },
    );

    const result = await replace.execute({ source: { kind: 'EMPTY_DATABASE' } });

    expect(result).toEqual({
      ok: true,
      value: { emergencyCopy: { path: emergencyPath, structure: 'CORRUPT' } },
    });
    expect(snapshots.sealSnapshot).toHaveBeenCalledWith({
      snapshot,
      destinationPath: emergencyPath,
    });
    expect(replacement.swapWorkingDatabase).toHaveBeenCalledWith(candidate);
  });

  it('stops before the swap when the emergency copy cannot be sealed', async () => {
    const { replacement, snapshots, replace } = replacementWith(
      {},
      {
        sealSnapshot: vi.fn(async () => ({
          ok: false as const,
          error: {
            code: 'BACKUP_DESTINATION_UNWRITABLE' as const,
            message: 'Не вдалося записати копію',
          },
        })),
      },
    );

    const result = await replace.execute({ source: { kind: 'EMPTY_DATABASE' } });

    expect(result).toMatchObject({ ok: false, error: { code: 'EMERGENCY_COPY_FAILED' } });
    expect(replacement.swapWorkingDatabase).not.toHaveBeenCalled();
    expect(snapshots.discardSnapshot).toHaveBeenCalledWith(snapshot);
  });

  it('passes an interrupted swap through and still discards the candidate', async () => {
    const failure = {
      ok: false as const,
      error: {
        code: 'REPLACEMENT_INTERRUPTED' as const,
        message: 'Заміну не виконано, дані лишились без змін',
      },
    };
    const { replacement, replace } = replacementWith({
      swapWorkingDatabase: vi.fn(async () => failure),
    });

    const result = await replace.execute({ source: { kind: 'EMPTY_DATABASE' } });

    expect(result).toEqual(failure);
    expect(replacement.discardCandidate).toHaveBeenCalledWith(candidate);
  });

  it('never discards a candidate that was never prepared', async () => {
    const { replacement, replace } = replacementWith({
      prepareCandidate: vi.fn(async () => ({
        ok: false as const,
        error: {
          code: 'RESTORE_NOT_A_BACKUP' as const,
          message: 'Це не файл резервної копії обліку майна',
        },
      })),
    });

    const result = await replace.execute({
      source: { kind: 'BACKUP_CONTAINER', containerPath: '/home/лист.pdf' },
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'RESTORE_NOT_A_BACKUP' } });
    expect(replacement.verifyCandidate).not.toHaveBeenCalled();
    expect(replacement.discardCandidate).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 5: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/unit/replace-working-database.test.ts`
Expected: FAIL — `Cannot find module '../../src/application/use-cases/data/replace-working-database'`.

- [ ] **Step 6: Написати use case**

Створити `src/application/use-cases/data/replace-working-database.ts`:

```ts
import { err, ok, type Result } from '../../../domain/result';
import type {
  DatabaseSnapshotGateway,
  EmergencyCopyDto,
  MaintenanceError,
  ReplacementReceipt,
  ReplacementSource,
  WorkingDatabaseReplacement,
} from '../../ports/database-maintenance';
import { structureProblems } from './structure-problems';

const CANDIDATE_CORRUPT_MESSAGE =
  'Заміну скасовано: файл, яким мали замінити базу, містить пошкодження. Робоча база лишилась без змін';
const EMERGENCY_COPY_FAILED_MESSAGE =
  'Заміну скасовано: не вдалося створити аварійну копію поточної бази. Робоча база лишилась без змін';

/**
 * Порядок кроків і є правилом §10: кандидат → перевірка кандидата → аварійна
 * копія → підміна. Робоча база не змінюється, доки перші три кроки не пройшли,
 * а кандидат прибирається в кожній гілці.
 */
export class ReplaceWorkingDatabase {
  public constructor(
    private readonly replacement: WorkingDatabaseReplacement,
    private readonly snapshots: DatabaseSnapshotGateway,
  ) {}

  public async execute(input: {
    readonly source: ReplacementSource;
  }): Promise<Result<ReplacementReceipt, MaintenanceError>> {
    const candidate = await this.replacement.prepareCandidate(input.source);
    if (!candidate.ok) {
      return candidate;
    }

    try {
      const verified = await this.replacement.verifyCandidate(candidate.value);
      if (!verified.ok) {
        return verified;
      }

      const problems = structureProblems(verified.value);
      if (problems.length > 0) {
        return err({
          code: 'REPLACEMENT_CANDIDATE_CORRUPT',
          message: CANDIDATE_CORRUPT_MESSAGE,
          problems,
        });
      }

      const emergencyCopy = await this.captureEmergencyCopy();
      if (!emergencyCopy.ok) {
        return emergencyCopy;
      }

      const swapped = await this.replacement.swapWorkingDatabase(candidate.value);
      if (!swapped.ok) {
        return swapped;
      }

      return ok({ emergencyCopy: emergencyCopy.value });
    } finally {
      await this.replacement.discardCandidate(candidate.value);
    }
  }

  /**
   * Аварійна копія запечатується навіть із пошкодженого знімка (рішення 83):
   * вона фіксує стан «до дії», а не претендує на здорову базу. Інакше саме той
   * випадок, заради якого існує відновлення, лишився б без відновлення.
   */
  private async captureEmergencyCopy(): Promise<Result<EmergencyCopyDto, MaintenanceError>> {
    const snapshot = await this.snapshots.createSnapshot();
    if (!snapshot.ok) {
      return err({ code: 'EMERGENCY_COPY_FAILED', message: EMERGENCY_COPY_FAILED_MESSAGE });
    }

    try {
      const verified = await this.snapshots.verifySnapshot(snapshot.value);
      const structure =
        verified.ok && structureProblems(verified.value).length === 0 ? 'VERIFIED' : 'CORRUPT';
      const sealed = await this.snapshots.sealSnapshot({
        snapshot: snapshot.value,
        destinationPath: this.replacement.emergencyCopyPath(),
      });
      if (!sealed.ok) {
        return err({ code: 'EMERGENCY_COPY_FAILED', message: EMERGENCY_COPY_FAILED_MESSAGE });
      }
      return ok({ path: sealed.value.path, structure });
    } finally {
      await this.snapshots.discardSnapshot(snapshot.value);
    }
  }
}
```

- [ ] **Step 7: Запустити тести**

Run: `pnpm vitest run tests/unit/replace-working-database.test.ts tests/unit/create-backup.test.ts`
Expected: PASS обидва файли — `create-backup` має лишитись зеленим після винесення `structureProblems`.

- [ ] **Step 8: Гейт і коміт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: типів без помилок, рівно два давні lint-попередження, усі тести зелені.

```bash
git add src/application src/shared/contracts.ts tests/unit/replace-working-database.test.ts
git commit -m "feat: own the working database replacement order in the application zone"
```

---

### Task 2: Адаптер `SqliteWorkingDatabaseReplacement`

**Files:**
- Create: `src/infrastructure/backup/sqlite-working-database-replacement.ts`
- Test: `tests/integration/working-database-replacement.test.ts`

**Interfaces:**
- Consumes: `WorkingDatabaseReplacement` і його типи з Task 1; `decodeBackupContainer`, `BACKUP_FILE_EXTENSION`, тип `BackupDecodeFailure` з `src/infrastructure/backup/backup-container`; `readStructureCheck` з `src/infrastructure/database/structure-check`; `openDatabase` з `src/infrastructure/database/connection`.
- Produces: `new SqliteWorkingDatabaseReplacement(databasePath: string, schemaStamp: number, closeWorkingDatabase: () => void, now?: () => Date)`.

- [ ] **Step 1: Написати падаючий інтеграційний тест**

Створити `tests/integration/working-database-replacement.test.ts`:

```ts
import BetterSqlite3 from 'better-sqlite3';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreateBackup } from '../../src/application/use-cases/data/create-backup';
import { ReplaceWorkingDatabase } from '../../src/application/use-cases/data/replace-working-database';
import { SqliteDatabaseSnapshotGateway } from '../../src/infrastructure/backup/sqlite-database-snapshot-gateway';
import { SqliteWorkingDatabaseReplacement } from '../../src/infrastructure/backup/sqlite-working-database-replacement';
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
  const path = join(temporaryDirectory('working'), 'property-accounting.sqlite');
  const context = openDatabase(path);
  contexts.push(context);
  context.sqlite
    .prepare('INSERT INTO locations (id, name) VALUES (?, ?)')
    .run('location-1', 'Склад №1');
  return { context, path };
}

function snapshotsFor(context: DatabaseContext) {
  return new SqliteDatabaseSnapshotGateway(
    context.sqlite,
    temporaryDirectory('snapshots'),
    SCHEMA_STAMP,
    () => new Date('2026-09-08T09:00:00.000Z'),
  );
}

function replacementFor(input: { readonly context: DatabaseContext; readonly path: string }) {
  const closeWorkingDatabase = vi.fn(() => input.context.close());
  const replacement = new SqliteWorkingDatabaseReplacement(
    input.path,
    SCHEMA_STAMP,
    closeWorkingDatabase,
    () => new Date('2026-09-08T09:00:00.000Z'),
  );
  return { replacement, closeWorkingDatabase };
}

function backupOf(context: DatabaseContext, destination: string) {
  return new CreateBackup(snapshotsFor(context)).execute({ destinationPath: destination });
}

afterEach(() => {
  for (const context of contexts.splice(0)) context.close();
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe('working database replacement', () => {
  it('restores a container over the working database and leaves no sidecar files', async () => {
    const source = openWorkingDatabase();
    const container = join(temporaryDirectory('destination'), 'копія.pabak');
    expect(await backupOf(source.context, container)).toMatchObject({ ok: true });

    const target = openWorkingDatabase();
    target.context.sqlite.prepare('DELETE FROM locations').run();
    const { replacement, closeWorkingDatabase } = replacementFor(target);

    const result = await new ReplaceWorkingDatabase(
      replacement,
      snapshotsFor(target.context),
    ).execute({ source: { kind: 'BACKUP_CONTAINER', containerPath: container } });

    expect(result).toMatchObject({ ok: true });
    expect(closeWorkingDatabase).toHaveBeenCalledOnce();
    expect(existsSync(`${target.path}-wal`)).toBe(false);
    expect(existsSync(`${target.path}-shm`)).toBe(false);

    const restored = new BetterSqlite3(target.path, { readonly: true });
    try {
      expect(restored.prepare('SELECT name FROM locations').all()).toEqual([{ name: 'Склад №1' }]);
    } finally {
      restored.close();
    }
  });

  it('writes the emergency copy beside the working database as a readable container', async () => {
    const target = openWorkingDatabase();
    const { replacement } = replacementFor(target);

    const result = await new ReplaceWorkingDatabase(
      replacement,
      snapshotsFor(target.context),
    ).execute({ source: { kind: 'EMPTY_DATABASE' } });

    expect(result).toMatchObject({
      ok: true,
      value: { emergencyCopy: { structure: 'VERIFIED' } },
    });
    const emergencyPath = result.ok ? result.value.emergencyCopy.path : '';
    expect(existsSync(emergencyPath)).toBe(true);
    expect(readFileSync(emergencyPath).subarray(0, 1).toString()).toBe('{');
  });

  it('starts an empty database with the current schema and no accounting rows', async () => {
    const target = openWorkingDatabase();
    const { replacement } = replacementFor(target);

    await new ReplaceWorkingDatabase(replacement, snapshotsFor(target.context)).execute({
      source: { kind: 'EMPTY_DATABASE' },
    });

    const fresh = new BetterSqlite3(target.path, { readonly: true });
    try {
      expect(fresh.prepare('SELECT COUNT(*) AS total FROM locations').get()).toEqual({ total: 0 });
      expect(fresh.prepare('SELECT COUNT(*) AS total FROM app_metadata').get()).toEqual({
        total: 1,
      });
    } finally {
      fresh.close();
    }
  });

  it('refuses a file that is not a backup container', async () => {
    const target = openWorkingDatabase();
    const foreign = join(temporaryDirectory('foreign'), 'лист.pdf');
    writeFileSync(foreign, Buffer.from('%PDF-1.7 not a backup'));
    const { replacement, closeWorkingDatabase } = replacementFor(target);

    const result = await new ReplaceWorkingDatabase(
      replacement,
      snapshotsFor(target.context),
    ).execute({ source: { kind: 'BACKUP_CONTAINER', containerPath: foreign } });

    expect(result).toMatchObject({ ok: false, error: { code: 'RESTORE_NOT_A_BACKUP' } });
    expect(closeWorkingDatabase).not.toHaveBeenCalled();
  });

  it('refuses a container whose body was tampered with', async () => {
    const source = openWorkingDatabase();
    const container = join(temporaryDirectory('destination'), 'копія.pabak');
    await backupOf(source.context, container);
    const bytes = readFileSync(container);
    bytes[bytes.byteLength - 1] ^= 0xff;
    writeFileSync(container, bytes);

    const target = openWorkingDatabase();
    const { replacement } = replacementFor(target);

    const result = await new ReplaceWorkingDatabase(
      replacement,
      snapshotsFor(target.context),
    ).execute({ source: { kind: 'BACKUP_CONTAINER', containerPath: container } });

    expect(result).toMatchObject({ ok: false, error: { code: 'RESTORE_CHECKSUM_MISMATCH' } });
  });

  it('refuses a container stamped with another schema version', async () => {
    const source = openWorkingDatabase();
    const container = join(temporaryDirectory('destination'), 'копія.pabak');
    await backupOf(source.context, container);

    const target = openWorkingDatabase();
    const replacement = new SqliteWorkingDatabaseReplacement(
      target.path,
      SCHEMA_STAMP + 1,
      () => target.context.close(),
      () => new Date('2026-09-08T09:00:00.000Z'),
    );

    const result = await new ReplaceWorkingDatabase(
      replacement,
      snapshotsFor(target.context),
    ).execute({ source: { kind: 'BACKUP_CONTAINER', containerPath: container } });

    expect(result).toMatchObject({ ok: false, error: { code: 'RESTORE_SCHEMA_MISMATCH' } });
  });
});
```

- [ ] **Step 2: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/integration/working-database-replacement.test.ts`
Expected: FAIL — `Cannot find module '../../src/infrastructure/backup/sqlite-working-database-replacement'`.

- [ ] **Step 3: Написати адаптер**

Створити `src/infrastructure/backup/sqlite-working-database-replacement.ts`:

```ts
import BetterSqlite3 from 'better-sqlite3';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { err, ok, type Result } from '../../domain/result';
import type {
  DatabaseCandidate,
  MaintenanceError,
  ReplacementSource,
  StructureCheckDto,
  WorkingDatabaseReplacement,
} from '../../application/ports/database-maintenance';
import { openDatabase } from '../database/connection';
import { readStructureCheck } from '../database/structure-check';
import {
  BACKUP_FILE_EXTENSION,
  decodeBackupContainer,
  type BackupDecodeFailure,
} from './backup-container';

const CANDIDATE_FILE_NAME = 'property-accounting.candidate.sqlite';
const REPLACED_FILE_NAME = 'property-accounting.replaced.sqlite';
const SIDECAR_SUFFIXES = ['-wal', '-shm'] as const;

function storageFailure(): MaintenanceError {
  return { code: 'STORAGE_FAILURE', message: 'Не вдалося виконати операцію з даними' };
}

function interrupted(): MaintenanceError {
  return {
    code: 'REPLACEMENT_INTERRUPTED',
    message:
      'Заміну не виконано: файл бази не вдалося підмінити. Дані лишились без змін, застосунок треба перезапустити',
  };
}

/** Кожна причина відмови кодека має власне речення: користувач має знати, що робити далі. */
function decodeFailure(failure: BackupDecodeFailure): MaintenanceError {
  switch (failure.reason) {
    case 'NOT_A_BACKUP':
      return {
        code: 'RESTORE_NOT_A_BACKUP',
        message: `Це не файл резервної копії обліку майна. Оберіть файл із розширенням .${BACKUP_FILE_EXTENSION}`,
      };
    case 'FORMAT_TOO_NEW':
      return {
        code: 'RESTORE_FORMAT_TOO_NEW',
        message: 'Копію створено новішою версією застосунку. Оновіть застосунок, щоб її відновити',
      };
    case 'CHECKSUM_MISMATCH':
      return {
        code: 'RESTORE_CHECKSUM_MISMATCH',
        message: 'Файл копії пошкоджено: контрольна сума не збігається з умістом',
      };
    case 'SCHEMA_MISMATCH':
      return {
        code: 'RESTORE_SCHEMA_MISMATCH',
        message:
          'Копія несумісна з цією версією застосунку. Її не можна відновити — можна почати з нової бази',
      };
  }
}

/**
 * Файлова частина заміни. Кандидат і зсунутий убік старий файл лежать поруч із
 * робочою базою: `rename` між томами не атомарний (рішення 88). Зʼєднання
 * закривається лише перед підміною, а невдала підміна відкочується (рішення 85).
 */
export class SqliteWorkingDatabaseReplacement implements WorkingDatabaseReplacement {
  public constructor(
    private readonly databasePath: string,
    private readonly schemaStamp: number,
    private readonly closeWorkingDatabase: () => void,
    private readonly now: () => Date = () => new Date(),
  ) {}

  public async prepareCandidate(
    source: ReplacementSource,
  ): Promise<Result<DatabaseCandidate, MaintenanceError>> {
    const path = this.pathBeside(CANDIDATE_FILE_NAME);
    this.removeWithSidecars(path);

    if (source.kind === 'EMPTY_DATABASE') {
      try {
        openDatabase(path).close();
        this.removeSidecars(path);
        return ok({ path });
      } catch {
        return err(storageFailure());
      }
    }

    let container: Buffer;
    try {
      container = readFileSync(source.containerPath);
    } catch {
      return err(storageFailure());
    }

    const decoded = decodeBackupContainer(container, { schemaStamp: this.schemaStamp });
    if (!decoded.ok) {
      return err(decodeFailure(decoded.error));
    }

    try {
      writeFileSync(path, decoded.value.body);
      return ok({ path });
    } catch {
      return err(storageFailure());
    }
  }

  public async verifyCandidate(
    candidate: DatabaseCandidate,
  ): Promise<Result<StructureCheckDto, MaintenanceError>> {
    let connection: BetterSqlite3.Database | undefined;
    try {
      connection = new BetterSqlite3(candidate.path, { readonly: true });
      return ok(readStructureCheck(connection));
    } catch {
      return err(storageFailure());
    } finally {
      connection?.close();
    }
  }

  public emergencyCopyPath(): string {
    const stamp = this.now().toISOString().replace(/[:.]/g, '-');
    return this.pathBeside(
      `property-accounting-before-replacement-${stamp}.${BACKUP_FILE_EXTENSION}`,
    );
  }

  public async swapWorkingDatabase(
    candidate: DatabaseCandidate,
  ): Promise<Result<null, MaintenanceError>> {
    const replacedPath = this.pathBeside(REPLACED_FILE_NAME);
    this.closeWorkingDatabase();

    try {
      rmSync(replacedPath, { force: true });
      if (existsSync(this.databasePath)) {
        renameSync(this.databasePath, replacedPath);
      }
    } catch {
      return err(interrupted());
    }

    try {
      renameSync(candidate.path, this.databasePath);
    } catch {
      if (existsSync(replacedPath)) {
        renameSync(replacedPath, this.databasePath);
      }
      return err(interrupted());
    }

    this.removeSidecars(this.databasePath);
    rmSync(replacedPath, { force: true });
    return ok(null);
  }

  public async discardCandidate(candidate: DatabaseCandidate): Promise<void> {
    this.removeWithSidecars(candidate.path);
  }

  private pathBeside(fileName: string): string {
    return join(dirname(this.databasePath), fileName);
  }

  private removeSidecars(path: string): void {
    for (const suffix of SIDECAR_SUFFIXES) {
      rmSync(`${path}${suffix}`, { force: true });
    }
  }

  private removeWithSidecars(path: string): void {
    rmSync(path, { force: true });
    this.removeSidecars(path);
  }
}
```

- [ ] **Step 4: Запустити тест**

Run: `pnpm vitest run tests/integration/working-database-replacement.test.ts`
Expected: PASS усі шість перевірок.

- [ ] **Step 5: Гейт і коміт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: чисто.

```bash
git add src/infrastructure/backup/sqlite-working-database-replacement.ts tests/integration/working-database-replacement.test.ts
git commit -m "feat: swap the working database file with rollback and sidecar cleanup"
```

---

### Task 3: Канали IPC, preload і композиційний корінь

**Files:**
- Modify: `src/shared/ipc/channels.ts`
- Modify: `src/shared/contracts.ts` (`DatabaseReplacementOutcomeDto`, `AccountingApi.data`)
- Modify: `src/main/register-ipc.ts`
- Modify: `src/preload/accounting-api.ts`
- Modify: `src/main/composition-root.ts`
- Test: `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: `ReplaceWorkingDatabase` (Task 1), `SqliteWorkingDatabaseReplacement` (Task 2).
- Produces: канали `dataRestoreBackup`, `dataCreateDatabase`, `dataRelaunch`; `DatabaseReplacementOutcomeDto`; методи `window.accountingApi.data.restoreBackup()`, `createDatabase()`, `relaunch()`; поля `RegisterIpcHandlersInput.chooseBackupSource` і `.relaunchApplication`; поле `IpcServices['data'].replaceWorkingDatabase`; параметр `createIpcServices({ closeWorkingDatabase })`.

- [ ] **Step 1: Оголосити канали й контракт**

У `src/shared/ipc/channels.ts` після `dataCheckIntegrity` додати:

```ts
  dataRestoreBackup: 'accounting:data:restore-backup',
  dataCreateDatabase: 'accounting:data:create-database',
  dataRelaunch: 'accounting:data:relaunch',
```

У `src/shared/contracts.ts` після `BackupOutcomeDto` додати:

```ts
export type DatabaseReplacementOutcomeDto =
  | { readonly status: 'CANCELLED' }
  | {
      readonly status: 'REPLACED';
      readonly emergencyCopy: {
        readonly path: string;
        readonly structure: 'VERIFIED' | 'CORRUPT';
      };
    };
```

і в `AccountingApi['data']` після `checkIntegrity`:

```ts
    restoreBackup(): Promise<Result<DatabaseReplacementOutcomeDto>>;
    createDatabase(): Promise<Result<DatabaseReplacementOutcomeDto>>;
    relaunch(): Promise<Result<null>>;
```

- [ ] **Step 2: Розширити падаючий тест хендлерів**

У `tests/integration/ipc-handlers.test.ts`:

1. У допоміжній `registerForTest` додати до виклику `registerHandlers` два поля поряд із наявними можливостями та розширити тип `capabilities` тими самими полями (`chooseBackupSource?: () => Promise<string | null>`, `relaunchApplication?: () => void`):

```ts
    chooseBackupSource: capabilities.chooseBackupSource ?? (async () => null),
    relaunchApplication: capabilities.relaunchApplication ?? vi.fn(),
```

Ті самі два поля додати до двох прямих викликів `registerHandlers` у тестах діагностики (там, де `read-only log directory`).

2. У заглушку сервісів (`createStubIpcServices`) до `data` додати:

```ts
      replaceWorkingDatabase: async () => ({
        ok: true as const,
        value: {
          emergencyCopy: { path: '/data/аварійна.pabak', structure: 'VERIFIED' as const },
        },
      }),
```

3. Додати три перевірки в `describe('main-process IPC handlers')`:

```ts
  it('reports a cancelled restore dialog as a successful cancellation', async () => {
    const { handlers } = registerForTest(createStubIpcServices(), {
      chooseBackupSource: async () => null,
    });

    await expect(
      handlers.get(ipcChannels.dataRestoreBackup)?.({} as never, undefined),
    ).resolves.toEqual({ ok: true, value: { status: 'CANCELLED' } });
  });

  it('restores the chosen container and returns the emergency copy', async () => {
    const replaceWorkingDatabase = vi.fn(async () => ({
      ok: true as const,
      value: { emergencyCopy: { path: '/data/аварійна.pabak', structure: 'VERIFIED' as const } },
    }));
    const { handlers } = registerForTest(servicesWithData({ replaceWorkingDatabase }), {
      chooseBackupSource: async () => '/home/копія.pabak',
    });

    await expect(
      handlers.get(ipcChannels.dataRestoreBackup)?.({} as never, undefined),
    ).resolves.toEqual({
      ok: true,
      value: {
        status: 'REPLACED',
        emergencyCopy: { path: '/data/аварійна.pabak', structure: 'VERIFIED' },
      },
    });
    expect(replaceWorkingDatabase).toHaveBeenCalledWith({
      source: { kind: 'BACKUP_CONTAINER', containerPath: '/home/копія.pabak' },
    });
  });

  it('creates an empty database without a dialog and relaunches on demand', async () => {
    const replaceWorkingDatabase = vi.fn(async () => ({
      ok: true as const,
      value: { emergencyCopy: { path: '/data/аварійна.pabak', structure: 'CORRUPT' as const } },
    }));
    const relaunchApplication = vi.fn();
    const { handlers } = registerForTest(servicesWithData({ replaceWorkingDatabase }), {
      relaunchApplication,
    });

    await expect(
      handlers.get(ipcChannels.dataCreateDatabase)?.({} as never, undefined),
    ).resolves.toMatchObject({ ok: true, value: { status: 'REPLACED' } });
    expect(replaceWorkingDatabase).toHaveBeenCalledWith({ source: { kind: 'EMPTY_DATABASE' } });

    await expect(
      handlers.get(ipcChannels.dataRelaunch)?.({} as never, undefined),
    ).resolves.toEqual({ ok: true, value: null });
    expect(relaunchApplication).toHaveBeenCalledOnce();
  });
```

- [ ] **Step 3: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts`
Expected: FAIL — перевірка переліку каналів (`registers exactly the typed channel allowlist`) і три нові перевірки не проходять, бо канали ще не зареєстровані.

- [ ] **Step 4: Зареєструвати хендлери**

У `src/main/register-ipc.ts`:

1. Додати імпорт типу `import type { ReplaceWorkingDatabase } from '../application/use-cases/data/replace-working-database';` і `DatabaseReplacementOutcomeDto` до наявного імпорту з `../shared/contracts`.

2. У `IpcServices['data']` додати:

```ts
    readonly replaceWorkingDatabase: ReplaceWorkingDatabase['execute'];
```

3. У `RegisterIpcHandlersInput` після `revealDatabase` додати:

```ts
  /** Нативний діалог відкриття, дзеркально до `chooseBackupDestination` (рішення 89). */
  readonly chooseBackupSource: () => Promise<string | null>;
  readonly relaunchApplication: () => void;
```

4. Після реєстрації `dataCheckIntegrity` додати:

```ts
  register(input, {
    channel: ipcChannels.dataRestoreBackup,
    schema: z.undefined(),
    invoke: async (): Promise<ApplicationResult<DatabaseReplacementOutcomeDto>> => {
      const containerPath = await input.chooseBackupSource();
      if (containerPath === null) {
        return { ok: true, value: { status: 'CANCELLED' } };
      }
      const replaced = await data.replaceWorkingDatabase({
        source: { kind: 'BACKUP_CONTAINER', containerPath },
      });
      return replaced.ok
        ? { ok: true, value: { status: 'REPLACED', emergencyCopy: replaced.value.emergencyCopy } }
        : replaced;
    },
    mapValue: command(ipcChannels.dataRestoreBackup),
  });
  register(input, {
    channel: ipcChannels.dataCreateDatabase,
    schema: z.undefined(),
    invoke: async (): Promise<ApplicationResult<DatabaseReplacementOutcomeDto>> => {
      const replaced = await data.replaceWorkingDatabase({ source: { kind: 'EMPTY_DATABASE' } });
      return replaced.ok
        ? { ok: true, value: { status: 'REPLACED', emergencyCopy: replaced.value.emergencyCopy } }
        : replaced;
    },
    mapValue: command(ipcChannels.dataCreateDatabase),
  });
  register(input, {
    channel: ipcChannels.dataRelaunch,
    schema: z.undefined(),
    invoke: async () => {
      input.relaunchApplication();
      return null;
    },
  });
```

- [ ] **Step 5: Прокинути методи через preload**

У `src/preload/accounting-api.ts` в обʼєкт `data` додати:

```ts
    restoreBackup: (): ReturnType<AccountingApi['data']['restoreBackup']> =>
      call(ipcChannels.dataRestoreBackup),
    createDatabase: (): ReturnType<AccountingApi['data']['createDatabase']> =>
      call(ipcChannels.dataCreateDatabase),
    relaunch: (): ReturnType<AccountingApi['data']['relaunch']> =>
      call(ipcChannels.dataRelaunch),
```

- [ ] **Step 6: Зібрати залежності в композиційному корені**

У `src/main/composition-root.ts`:

1. Додати імпорти:

```ts
import { ReplaceWorkingDatabase } from '../application/use-cases/data/replace-working-database';
import { SqliteWorkingDatabaseReplacement } from '../infrastructure/backup/sqlite-working-database-replacement';
```

2. Розширити вхід `createIpcServices` полем `readonly closeWorkingDatabase: () => void;` і зібрати use case поряд із `createBackup`:

```ts
  const replaceWorkingDatabase = new ReplaceWorkingDatabase(
    new SqliteWorkingDatabaseReplacement(
      input.databasePath,
      SCHEMA_STAMP,
      input.closeWorkingDatabase,
    ),
    snapshotGateway,
  );
```

3. У поверненому обʼєкті `data` додати:

```ts
      replaceWorkingDatabase: replaceWorkingDatabase.execute.bind(replaceWorkingDatabase),
```

4. У `registerApplicationHandlers` передати в `createIpcServices` нове поле:

```ts
      closeWorkingDatabase: () => {
        databaseContext?.close();
        databaseContext = undefined;
      },
```

і додати дві можливості поряд із `revealDatabase`:

```ts
    chooseBackupSource: async () => {
      if (mainWindow === undefined) {
        return null;
      }
      const chosen = await dialog.showOpenDialog(mainWindow, {
        title: 'Відновити з резервної копії',
        properties: ['openFile'],
        filters: [
          { name: 'Резервна копія обліку майна', extensions: [BACKUP_FILE_EXTENSION] },
        ],
      });
      return chosen.canceled || chosen.filePaths.length === 0 ? null : chosen.filePaths[0];
    },
    relaunchApplication: () => {
      app.relaunch();
      app.quit();
    },
```

- [ ] **Step 7: Запустити тести**

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts`
Expected: PASS, включно з перевіркою переліку каналів — вона порівнює відсортований перелік і тепер бачить три нові.

- [ ] **Step 8: Гейт і коміт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: чисто.

```bash
git add src/shared src/main src/preload tests/integration/ipc-handlers.test.ts
git commit -m "feat: expose database restore, fresh database and relaunch over IPC"
```

---

### Task 4: Зрозуміла відмова старту на несумісній базі

**Files:**
- Create: `src/main/database-open-failure.ts`
- Modify: `src/main/composition-root.ts`
- Test: `tests/unit/database-open-failure.test.ts`

**Interfaces:**
- Consumes: помилку, яку кидає `createSchema` на чужому штампі схеми.
- Produces: `databaseOpenFailureMessage(error: unknown, databasePath: string): string`; `startApplication(): BrowserWindow | undefined`.

- [ ] **Step 1: Написати падаючий тест**

Створити `tests/unit/database-open-failure.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { databaseOpenFailureMessage } from '../../src/main/database-open-failure';

describe('databaseOpenFailureMessage', () => {
  it('keeps the reason and names the file that could not be opened', () => {
    const message = databaseOpenFailureMessage(
      new Error('База даних несумісна з цією версією застосунку. Створіть нову базу.'),
      '/Users/bohdan/Library/property-accounting.sqlite',
    );

    expect(message).toContain('несумісна з цією версією застосунку');
    expect(message).toContain('/Users/bohdan/Library/property-accounting.sqlite');
  });

  it('names the file even when the failure is not an Error', () => {
    const message = databaseOpenFailureMessage('SQLITE_CANTOPEN', '/data/база.sqlite');

    expect(message).toContain('/data/база.sqlite');
    expect(message).toContain('Створіть нову базу');
  });
});
```

- [ ] **Step 2: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/unit/database-open-failure.test.ts`
Expected: FAIL — `Cannot find module '../../src/main/database-open-failure'`.

- [ ] **Step 3: Написати модуль**

Створити `src/main/database-open-failure.ts`:

```ts
const UNKNOWN_REASON =
  'Файл бази не вдалося відкрити. Створіть нову базу або відновіть резервну копію.';

/**
 * §10: несумісна база пояснює себе, а не вбиває процес мовчки. Причину дає
 * `createSchema`; шлях дописується, бо без нього користувач не знає, який
 * файл прибрати чи замінити.
 */
export function databaseOpenFailureMessage(error: unknown, databasePath: string): string {
  const reason = error instanceof Error && error.message ? error.message : UNKNOWN_REASON;
  return `${reason}\n\nФайл бази: ${databasePath}`;
}
```

- [ ] **Step 4: Показати відмову на старті**

У `src/main/composition-root.ts` додати `import { databaseOpenFailureMessage } from './database-open-failure';` і замінити тіло `startApplication`:

```ts
export function startApplication(): BrowserWindow | undefined {
  const databasePath = getDatabasePath(app.getPath('userData'));
  if (databaseContext === undefined) {
    try {
      databaseContext = openDatabase(databasePath);
    } catch (error) {
      dialog.showErrorBox(
        'Не вдалося відкрити базу даних',
        databaseOpenFailureMessage(error, databasePath),
      );
      app.quit();
      return undefined;
    }
  }
  applicationUrl = resolveApplicationUrl();
  mainWindow = createMainWindow(applicationUrl);
  registerApplicationHandlers(databaseContext);
  return mainWindow;
}
```

- [ ] **Step 5: Запустити тести**

Run: `pnpm vitest run tests/unit/database-open-failure.test.ts`
Expected: PASS обидві перевірки.

- [ ] **Step 6: Гейт і коміт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: чисто.

```bash
git add src/main tests/unit/database-open-failure.test.ts
git commit -m "feat: explain an incompatible database at startup instead of crashing"
```

---

### Task 5: Відновлення копії на екрані `/data`

**Files:**
- Modify: `src/features/data/api/data-api.ts`
- Create: `src/features/data/model/replacement-outcome.ts`
- Create: `src/features/data/ui/ReplacementCompleteModal/ReplacementCompleteModal.tsx`
- Create: `src/features/data/ui/ReplacementCompleteModal/index.ts`
- Modify: `src/features/data/ui/BackupSection/BackupSection.tsx`
- Modify: `src/features/data/pages/DataPage/DataPage.tsx`

**Interfaces:**
- Consumes: `DatabaseReplacementOutcomeDto` (Task 3), `invokeAccountingApi`/`publicErrorOf` з `src/renderer/lib/invoke-accounting-api`.
- Produces: `useRestoreBackupMutation()`, `useCreateDatabaseMutation()`, `useRelaunchMutation()`; тип `ReplacementOutcome` і `replacementOutcomeOf({ value, error })`; компонент `ReplacementCompleteModal`; проп `onReplacementFinished: (outcome: ReplacementOutcome) => void` у `BackupSection`.

- [ ] **Step 1: Додати мутації**

У `src/features/data/api/data-api.ts` додати `DatabaseReplacementOutcomeDto` до імпорту типів і після `useCreateBackupMutation`:

```ts
export function useRestoreBackupMutation() {
  return useMutation({
    mutationFn: (): Promise<DatabaseReplacementOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.data.restoreBackup(),
        'Не вдалося відновити резервну копію',
      ),
    retry: false,
  });
}

export function useCreateDatabaseMutation() {
  return useMutation({
    mutationFn: (): Promise<DatabaseReplacementOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.data.createDatabase(),
        'Не вдалося створити нову базу',
      ),
    retry: false,
  });
}

export function useRelaunchMutation() {
  return useMutation({
    mutationFn: () =>
      invokeAccountingApi(
        () => window.accountingApi.data.relaunch(),
        'Не вдалося перезапустити застосунок',
      ),
    retry: false,
  });
}
```

- [ ] **Step 2: Описати результат заміни однією моделлю**

Створити `src/features/data/model/replacement-outcome.ts`:

```ts
import type { DatabaseReplacementOutcomeDto, PublicError } from '../../../shared/contracts';

/**
 * Два стани, після яких застосунок непрацездатний до перезапуску: базу
 * замінено, або підміна обірвалась із уже закритим зʼєднанням (рішення 85).
 * Решта відмов лишається звичайним `Alert` у своїй секції.
 */
export type ReplacementOutcome =
  | {
      readonly kind: 'REPLACED';
      readonly emergencyCopyPath: string;
      readonly emergencyCopyStructure: 'VERIFIED' | 'CORRUPT';
    }
  | { readonly kind: 'INTERRUPTED'; readonly message: string };

export function replacementOutcomeOf(input: {
  readonly value: DatabaseReplacementOutcomeDto | undefined;
  readonly error: PublicError | null;
}): ReplacementOutcome | null {
  if (input.error?.code === 'REPLACEMENT_INTERRUPTED') {
    return { kind: 'INTERRUPTED', message: input.error.message };
  }
  if (input.value?.status === 'REPLACED') {
    return {
      kind: 'REPLACED',
      emergencyCopyPath: input.value.emergencyCopy.path,
      emergencyCopyStructure: input.value.emergencyCopy.structure,
    };
  }
  return null;
}
```

- [ ] **Step 3: Написати блокувальну модалку**

Створити `src/features/data/ui/ReplacementCompleteModal/ReplacementCompleteModal.tsx`:

```tsx
import { Alert, Button, Flex, Modal, Typography } from 'antd';
import { useRelaunchMutation } from '../../api/data-api';
import type { ReplacementOutcome } from '../../model/replacement-outcome';

type ReplacementCompleteModalProps = {
  readonly outcome: ReplacementOutcome;
};

/**
 * Після заміни зʼєднання з базою закрите, тож будь-який інший екран показав би
 * технічну відмову. Вікно не закривається й лишає рівно один вихід — перезапуск.
 */
export function ReplacementCompleteModal({ outcome }: ReplacementCompleteModalProps) {
  const relaunch = useRelaunchMutation();

  return (
    <Modal
      open
      closable={false}
      maskClosable={false}
      keyboard={false}
      title={outcome.kind === 'REPLACED' ? 'Робочу базу замінено' : 'Заміну не виконано'}
      footer={
        <Button type="primary" loading={relaunch.isPending} onClick={() => relaunch.mutate()}>
          Перезапустити
        </Button>
      }
    >
      <Flex vertical gap="small">
        {outcome.kind === 'REPLACED' ? (
          <>
            <Typography.Paragraph style={{ marginBottom: 0 }}>
              Застосунок працюватиме з новою базою після перезапуску. До того часу дані на
              екранах застарілі.
            </Typography.Paragraph>
            <Typography.Paragraph style={{ marginBottom: 0 }}>
              Аварійна копія попередньої бази:{' '}
              <Typography.Text code>{outcome.emergencyCopyPath}</Typography.Text>
            </Typography.Paragraph>
            {outcome.emergencyCopyStructure === 'CORRUPT' && (
              <Alert
                type="warning"
                showIcon
                title="Аварійну копію створено з пошкодженої бази"
                description="Копія зберігає стан, який був до заміни, разом із виявленими пошкодженнями."
              />
            )}
          </>
        ) : (
          <Typography.Paragraph style={{ marginBottom: 0 }}>
            {outcome.message}
          </Typography.Paragraph>
        )}
      </Flex>
    </Modal>
  );
}
```

Створити `src/features/data/ui/ReplacementCompleteModal/index.ts`:

```ts
export { ReplacementCompleteModal } from './ReplacementCompleteModal';
```

- [ ] **Step 4: Додати дію відновлення в секцію копії**

У `src/features/data/ui/BackupSection/BackupSection.tsx`:

1. Розширити імпорти: `useEffect` з `react`; `Popconfirm` з `antd`; `useRestoreBackupMutation` з `../../api/data-api`; `replacementOutcomeOf` і тип `ReplacementOutcome` з `../../model/replacement-outcome`.

2. Оголосити проп і прийняти його:

```tsx
type BackupSectionProps = {
  readonly onReplacementFinished: (outcome: ReplacementOutcome) => void;
};

export function BackupSection({ onReplacementFinished }: BackupSectionProps) {
```

3. Усередині компонента, поряд із наявною мутацією створення:

```tsx
  const restore = useRestoreBackupMutation();
  const restoreFailure = publicErrorOf(restore.error, 'Не вдалося відновити резервну копію');
  const restoreOutcome = replacementOutcomeOf({ value: restore.data, error: restoreFailure });

  useEffect(() => {
    if (restoreOutcome) {
      onReplacementFinished(restoreOutcome);
    }
  }, [restoreOutcome, onReplacementFinished]);
```

4. Наявну кнопку «Створити резервну копію» і нову дію загорнути в `<Flex gap="small">`:

```tsx
        <Popconfirm
          title="Відновити базу з резервної копії?"
          description="Поточні дані буде замінено вмістом копії. Перед заміною застосунок збереже аварійну копію поточної бази поруч із робочою."
          okText="Відновити"
          cancelText="Скасувати"
          onConfirm={() => restore.mutate()}
        >
          <Button loading={restore.isPending}>Відновити з копії</Button>
        </Popconfirm>
```

5. Показати відмови відновлення, які не ведуть до модалки:

```tsx
        {restoreFailure && restoreFailure.code !== 'REPLACEMENT_INTERRUPTED' && (
          <Alert
            type="error"
            showIcon
            title={restoreFailure.message}
            description={
              restoreFailure.code === 'RESTORE_SCHEMA_MISMATCH'
                ? 'Почати з порожньої бази можна в розділі «Нова база» нижче.'
                : undefined
            }
          />
        )}
```

- [ ] **Step 5: Показати модалку зі сторінки**

У `src/features/data/pages/DataPage/DataPage.tsx` додати стан і модалку:

```tsx
  const [replacementOutcome, setReplacementOutcome] = useState<ReplacementOutcome | null>(null);
```

передати `onReplacementFinished={setReplacementOutcome}` у `<BackupSection />` і після секцій відрендерити:

```tsx
      {replacementOutcome && <ReplacementCompleteModal outcome={replacementOutcome} />}
```

- [ ] **Step 6: Гейт і ручний прохід**

Run: `pnpm typecheck && pnpm lint`
Expected: чисто, без нових попереджень.

Run: `pnpm start`. Перевірити: створити копію → «Відновити з копії» → обрати створений файл → підтвердити → зʼявляється блокувальна модалка зі шляхом аварійної копії → «Перезапустити» → застосунок піднімається з відновленими даними. Окремо: обрати сторонній файл — секція показує «Це не файл резервної копії обліку майна», модалки немає, застосунок працює далі.

- [ ] **Step 7: Коміт**

```bash
git add src/features/data
git commit -m "feat: restore a backup from the data screen behind a blocking restart"
```

---

### Task 6: Секція «Нова база» і порядок секцій

**Files:**
- Create: `src/features/data/ui/FreshDatabaseSection/FreshDatabaseSection.tsx`
- Create: `src/features/data/ui/FreshDatabaseSection/index.ts`
- Modify: `src/features/data/pages/DataPage/DataPage.tsx`

**Interfaces:**
- Consumes: `useCreateDatabaseMutation`, `replacementOutcomeOf`, тип `ReplacementOutcome` (Task 5).
- Produces: компонент `FreshDatabaseSection` із пропом `onReplacementFinished: (outcome: ReplacementOutcome) => void`.

- [ ] **Step 1: Написати секцію**

Створити `src/features/data/ui/FreshDatabaseSection/FreshDatabaseSection.tsx`:

```tsx
import { useEffect } from 'react';
import { Alert, Button, Card, Flex, Popconfirm, Typography } from 'antd';
import { publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useCreateDatabaseMutation } from '../../api/data-api';
import { replacementOutcomeOf, type ReplacementOutcome } from '../../model/replacement-outcome';

type FreshDatabaseSectionProps = {
  readonly onReplacementFinished: (outcome: ReplacementOutcome) => void;
};

export function FreshDatabaseSection({ onReplacementFinished }: FreshDatabaseSectionProps) {
  const createDatabase = useCreateDatabaseMutation();
  const failure = publicErrorOf(createDatabase.error, 'Не вдалося створити нову базу');
  const outcome = replacementOutcomeOf({ value: createDatabase.data, error: failure });

  useEffect(() => {
    if (outcome) {
      onReplacementFinished(outcome);
    }
  }, [outcome, onReplacementFinished]);

  return (
    <Card id="fresh-database" title="Нова база">
      <Flex vertical gap="small" align="flex-start">
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          Нова база починається порожньою: без майна, документів і операцій. Перед заміною
          застосунок збереже аварійну копію поточної бази поруч із робочою.
        </Typography.Paragraph>
        <Popconfirm
          title="Почати з нової бази?"
          description="Поточні дані буде замінено порожньою базою. Повернутись до них можна лише відновленням аварійної копії."
          okText="Створити нову базу"
          cancelText="Скасувати"
          onConfirm={() => createDatabase.mutate()}
        >
          <Button danger loading={createDatabase.isPending}>
            Створити нову базу
          </Button>
        </Popconfirm>
        {failure && failure.code !== 'REPLACEMENT_INTERRUPTED' && (
          <Alert type="error" showIcon title={failure.message} />
        )}
      </Flex>
    </Card>
  );
}
```

Створити `src/features/data/ui/FreshDatabaseSection/index.ts`:

```ts
export { FreshDatabaseSection } from './FreshDatabaseSection';
```

- [ ] **Step 2: Поставити секцію останньою**

У `src/features/data/pages/DataPage/DataPage.tsx` порядок має бути рівно таким (рішення 91):

```tsx
      <DatabaseLocationSection />
      <BackupSection onReplacementFinished={setReplacementOutcome} />
      <IntegrityReportSection
        checkRequested={checkRequested}
        onCheckRequested={() => setCheckRequested(true)}
      />
      <FreshDatabaseSection onReplacementFinished={setReplacementOutcome} />
      {replacementOutcome && <ReplacementCompleteModal outcome={replacementOutcome} />}
```

- [ ] **Step 3: Гейт і ручний прохід**

Run: `pnpm typecheck && pnpm lint`
Expected: чисто.

Run: `pnpm start`. Перевірити: «Створити нову базу» → підтвердження називає наслідок → модалка показує шлях аварійної копії → «Перезапустити» → застосунок піднімається з порожньою базою, екрани показують порожні стани. Потім відновити аварійну копію з розділу «Резервна копія» і переконатись, що дані повернулись.

- [ ] **Step 4: Коміт**

```bash
git add src/features/data
git commit -m "feat: start from an empty database from the data screen"
```

---

### Task 7: Гейт зрізу, документація й прибирання плану

**Files:**
- Modify: `docs/status.md`
- Modify: `docs/architecture.md`
- Delete: `docs/superpowers/plans/2026-09-08-database-replacement-11b.md`

**Interfaces:**
- Consumes: усе, що зробили задачі 1–6.
- Produces: оновлені документи; активних планів у теці не лишається.

- [ ] **Step 1: Прогнати повний гейт**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: типів без помилок; рівно два давні lint-попередження; усі тести зелені, включно з трьома новими файлами.

- [ ] **Step 2: Пройти приймальні сценарії руками**

Run: `pnpm start`. Пройти послідовно:

1. Створити резервну копію → відновити її → дані на місці, аварійна копія лежить поруч із базою.
2. Відновити сторонній файл (наприклад PDF) → повідомлення «Це не файл резервної копії обліку майна», база без змін.
3. Зіпсувати байт у копії → відновлення відмовляє за контрольною сумою.
4. Створити нову базу → порожні стани на всіх екранах → відновити аварійну копію → дані повернулись.
5. Підкласти в теку бази файл із чужим штампом схеми й запустити застосунок → нативне вікно з причиною й шляхом, застосунок закривається без падіння.

- [ ] **Step 3: Оновити `docs/status.md`**

- у §1 дописати речення про заміну робочої бази й перезапуск;
- у таблиці §2 рядок «§8.6, §10 Резервні копії, нова база, перевірка цілісності» перевести з «Частково» у «Готово»;
- у таблиці §3 рядок «§8.6 Дані й резервні копії» доповнити відновленням, новою базою й блокувальною модалкою;
- у §4 перенести критерій 18 із «Частково» у «Виконано»;
- у §5 позначити пункт 11b виконаним за зразком інших виконаних пунктів: що зроблено, посилання на рішення 83–91 і на підрозділи `docs/architecture.md`;
- у §6 нічого не додавати: зріз не лишає техборгу.

- [ ] **Step 4: Оновити `docs/architecture.md`**

У §5.1 додати підрозділи за рішеннями 83–91, у стилі підрозділів 11a: «Аварійна копія фіксує стан, а не здоровʼя», «Перезапуск запускає користувач», «Невдала підміна відкочується, зʼєднання не відкривається знову», «Одна операція заміни, два джерела кандидата», «Вибір файла копії — можливість `main`, не порт», «Несумісна база на старті пояснює себе».

- [ ] **Step 5: Видалити план і закомітити документацію**

```bash
git rm docs/superpowers/plans/2026-09-08-database-replacement-11b.md
git add docs/status.md docs/architecture.md
git commit -m "docs: complete the database replacement slice"
```
