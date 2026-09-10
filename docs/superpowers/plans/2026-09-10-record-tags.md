# Позначки документів і операцій — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Дати документу й операції перелік коротких видимих позначок вільним текстом, які читаються прямо з таблиці й ставляться на картці, включно з проведеною операцією.

**Architecture:** Домен нормалізує й перевіряє перелік позначок; дві таблиці з реальними зовнішніми ключами й каскадом зберігають їх; один use case замінює перелік запису цілком в одній транзакції; два вузькі канали IPC дзеркалять наявний `documents:set-signed`. Читання не додає жодного каналу — `tags` їдуть у вже наявних DTO списку й картки. Рендерер дістає три листові модулі в `renderer/lib`, а мутації лишаються у фіч-власниць.

**Tech Stack:** TypeScript, Electron, better-sqlite3 (сирий SQL), Zod на межі IPC, React 19 + Ant Design 6, TanStack Query, Vitest (лише бекенд).

**Spec:** `docs/superpowers/specs/2026-09-10-record-tags-design.md`

## Global Constraints

- **Цілі числа.** Позначки не несуть ні кількості, ні грошей; жодної арифметики цей зріз не додає.
- **Українська для кожного рядка, видимого користувачеві**, колокейтно з фічею-власницею.
- **Межа IPC перевіряється в `main`:** кожен канал має власний контракт, `z.strictObject` і перевірку відправника. Перевірка в рендерері ніколи не достатня.
- **Рендерер не має привілейованого доступу:** тільки типізований preload API.
- **Очікувані відмови типізовані** — `Result` зі стабільним кодом; ніколи `null` як сигнал помилки й ніколи проковтнутий виняток.
- **Залежності дивляться всередину:** `domain` не імпортує жодної іншої зони (у нього власний `Result` із двох параметрів у `src/domain/result.ts`); `features/**` не імпортує `domain` і `infrastructure`.
- **Ліцензії:** MIT і Unlicense. Нових пакетів цей план не додає — жодного.
- **Пороги:** `MAX_TAG_LABEL_LENGTH = 24`, `MAX_TAGS_PER_RECORD = 6`. Авторитетні значення живуть у `src/domain/tags.ts`; `TagEditor` тримає власну копію (див. задачу 10) — це свідоме повторення за прецедентом `quantityScale = 1000`.
- **Палітра позначок:** `magenta, gold, cyan, blue, geekblue, purple`. `green`, `orange`, `red`, `volcano`, `lime` не використовуються ніколи.
- **`SCHEMA_STAMP` лишається `2`.** Жодна задача цього плану його не змінює.

## Як запускати перевірки

`pnpm` немає на PATH у середовищі, з якого писався план; бінарники викликаються прямо:

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
./node_modules/.bin/vitest run tests/unit/tags.test.ts
```

Повний гейт перед кожним коммітом — `pnpm typecheck && pnpm lint && pnpm test`; усі три мають бути чистими.

## Структура файлів

**Створити:**

| Файл | Відповідальність |
| --- | --- |
| `src/domain/tags.ts` | Пороги, `TagLabel`, `foldTagLabel`, `normalizeTagLabels`. Чиста зона, без I/O |
| `src/application/ports/record-tag-repository.ts` | Порт запису позначок і його типізована відмова |
| `src/application/use-cases/tags/manage-record-tags.ts` | Tier 2 use case: нормалізація + заміна переліку |
| `src/infrastructure/database/sqlite-record-tag-repository.ts` | Запис: заміна переліку однією транзакцією |
| `src/infrastructure/database/sqlite-record-tag-queries.ts` | Читання: пакетний `readTagsByRecord` для списків і карток |
| `src/renderer/lib/utils/tag-color.ts` | Чиста функція «текст → preset-колір» |
| `src/renderer/lib/components/TagChips/` | Показ переліку позначок зі згортанням «+N» |
| `src/renderer/lib/components/TagEditor/` | Керований редактор переліку, без знання про IPC |
| `tests/unit/tags.test.ts` | Правила домену |
| `tests/unit/manage-record-tags.test.ts` | Правила use case на фальшивому порті |
| `tests/unit/tag-color.test.ts` | Стабільність і межі палітри |
| `tests/integration/record-tags.test.ts` | Схема, каскад, унікальність, наскрізний прохід каналом |

**Змінити:**

| Файл | Що саме |
| --- | --- |
| `src/infrastructure/database/create-schema.ts` | Дві таблиці в `baseline` і в зворотно сумісній гілці |
| `src/shared/contracts.ts` | `tags` у трьох DTO; `setTags` у двох розділах `AccountingApi`; чотири коди помилок |
| `src/shared/schemas.ts` | `recordTagsRequestSchema` і його тип |
| `src/shared/ipc/channels.ts` | Два канали |
| `src/preload/accounting-api.ts` | Два методи |
| `src/main/register-ipc.ts` | Служба `recordTags`, дві реєстрації |
| `src/main/composition-root.ts` | Складання `ManageRecordTags` |
| `src/infrastructure/database/sqlite-catalog-repositories.ts` | `tags` у `DocumentDto` на трьох шляхах читання |
| `src/infrastructure/database/sqlite-operation-queries.ts` | `tags` у журналі й картці операції |
| `src/renderer/lib/components/index.ts` | Реекспорт двох компонентів |
| `src/features/documents/api/document-api.ts` | `useDocumentTagsMutation` |
| `src/features/documents/ui/DocumentTable/DocumentTable.tsx` | Колонка «Позначки» |
| `src/features/documents/pages/DocumentCardPage/DocumentCardPage.tsx` | Редактор під заголовком |
| `src/features/operations/api/operation-api.ts` | `useOperationTagsMutation` |
| `src/features/operations/ui/OperationTable/OperationTable.tsx` | Колонка «Позначки» |
| `src/features/operations/pages/OperationCardPage/OperationCardPage.tsx` | Редактор під заголовком |
| `docs/rules/backend.md` | Рядок Tier 2 отримує `application/use-cases/tags/*` |
| `docs/spec.md`, `docs/status.md`, `docs/architecture.md` | Опис поведінки, статус, обґрунтування |

---

### Задача 1: Домен — правила позначки

**Files:**
- Create: `src/domain/tags.ts`
- Test: `tests/unit/tags.test.ts`

**Interfaces:**
- Consumes: `err`, `ok`, `Result` з `src/domain/result.ts` (`Result<Value, Failure>` — два параметри).
- Produces: `MAX_TAG_LABEL_LENGTH: 24`, `MAX_TAGS_PER_RECORD: 6`, `type TagLabel` (брендований `string`), `type TagLabelError = { code: 'TAG_LABEL_REQUIRED' | 'TAG_LABEL_TOO_LONG' | 'TOO_MANY_TAGS' | 'DUPLICATE_TAG_LABEL'; message: string }`, `foldTagLabel(label: string): string`, `normalizeTagLabels(raw: readonly string[]): Result<readonly TagLabel[], TagLabelError>`.

- [ ] **Крок 1: Написати падаючий тест**

Створити `tests/unit/tags.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  MAX_TAGS_PER_RECORD,
  MAX_TAG_LABEL_LENGTH,
  foldTagLabel,
  normalizeTagLabels,
} from '../../src/domain/tags';

describe('позначки запису', () => {
  it('зводить пробіли й обрізає краї, зберігаючи порядок введення', () => {
    const result = normalizeTagLabels(['  на  підпис ', 'звірити']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual(['на підпис', 'звірити']);
  });

  it('зводить перенос рядка до пробілу, а не відхиляє його', () => {
    const result = normalizeTagLabels(['чекаємо\nнакладну']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual(['чекаємо накладну']);
  });

  it('відхиляє позначку, порожню після обрізання', () => {
    const result = normalizeTagLabels(['   ']);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('TAG_LABEL_REQUIRED');
  });

  it('відхиляє позначку, довшу за межу', () => {
    const result = normalizeTagLabels(['я'.repeat(MAX_TAG_LABEL_LENGTH + 1)]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('TAG_LABEL_TOO_LONG');
  });

  it('приймає позначку рівно на межі довжини', () => {
    const result = normalizeTagLabels(['я'.repeat(MAX_TAG_LABEL_LENGTH)]);
    expect(result.ok).toBe(true);
  });

  it('відхиляє перелік, довший за межу кількості', () => {
    const labels = Array.from({ length: MAX_TAGS_PER_RECORD + 1 }, (_, index) => `тег ${index}`);
    const result = normalizeTagLabels(labels);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('TOO_MANY_TAGS');
  });

  it('відхиляє повтор без урахування регістру', () => {
    const result = normalizeTagLabels(['Терміново', 'терміново']);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('DUPLICATE_TAG_LABEL');
  });

  it('приймає порожній перелік як зняття всіх позначок', () => {
    const result = normalizeTagLabels([]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual([]);
  });

  it('згортає регістр українською', () => {
    expect(foldTagLabel('Терміново')).toBe('терміново');
  });
});
```

- [ ] **Крок 2: Запустити тест і переконатися, що він падає**

Виконати: `./node_modules/.bin/vitest run tests/unit/tags.test.ts`
Очікувано: FAIL — `Failed to resolve import "../../src/domain/tags"`.

- [ ] **Крок 3: Написати мінімальну реалізацію**

Створити `src/domain/tags.ts`:

```ts
import { err, ok, type Result } from './result';

/**
 * Позначка — коротка робоча нотатка діловода, а не реквізит господарського
 * факту. Межа довжини не косметична: позначка має вміщатись у комірку таблиці
 * поруч зі станом, а довше — це вже примітка, яка в документа й операції є.
 */
export const MAX_TAG_LABEL_LENGTH = 24;
export const MAX_TAGS_PER_RECORD = 6;

declare const tagLabelBrand: unique symbol;

export type TagLabel = string & { readonly [tagLabelBrand]: true };

export type TagLabelError = {
  readonly code:
    | 'TAG_LABEL_REQUIRED'
    | 'TAG_LABEL_TOO_LONG'
    | 'TOO_MANY_TAGS'
    | 'DUPLICATE_TAG_LABEL';
  readonly message: string;
};

export function foldTagLabel(label: string): string {
  return label.toLocaleLowerCase('uk-UA');
}

function clean(candidate: string): string {
  return candidate.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ').trim();
}

export function normalizeTagLabels(
  raw: readonly string[],
): Result<readonly TagLabel[], TagLabelError> {
  if (raw.length > MAX_TAGS_PER_RECORD) {
    return err({
      code: 'TOO_MANY_TAGS',
      message: `Позначок не може бути більше ніж ${MAX_TAGS_PER_RECORD}`,
    });
  }
  const labels: TagLabel[] = [];
  const seen = new Set<string>();
  for (const candidate of raw) {
    const label = clean(candidate);
    if (label.length === 0) {
      return err({
        code: 'TAG_LABEL_REQUIRED',
        message: 'Позначка не може бути порожньою',
      });
    }
    if (label.length > MAX_TAG_LABEL_LENGTH) {
      return err({
        code: 'TAG_LABEL_TOO_LONG',
        message: `Позначка не може бути довшою за ${MAX_TAG_LABEL_LENGTH} символів`,
      });
    }
    const folded = foldTagLabel(label);
    if (seen.has(folded)) {
      return err({
        code: 'DUPLICATE_TAG_LABEL',
        message: 'Така позначка вже є на цьому записі',
      });
    }
    seen.add(folded);
    labels.push(label as TagLabel);
  }
  return ok(labels);
}
```

- [ ] **Крок 4: Запустити тест і переконатися, що він проходить**

Виконати: `./node_modules/.bin/vitest run tests/unit/tags.test.ts`
Очікувано: PASS, 9 тестів.

- [ ] **Крок 5: Комміт**

```bash
git add src/domain/tags.ts tests/unit/tags.test.ts
git commit -m "feat: add tag label rules to the domain"
```

---

### Задача 2: Схема — дві таблиці позначок

**Files:**
- Modify: `src/infrastructure/database/create-schema.ts`
- Test: `tests/integration/record-tags.test.ts` (створюється тут, доповнюється задачами 3 і 5)

**Interfaces:**
- Consumes: `openDatabase` з `src/infrastructure/database/connection.ts`, `seedConfiguration` з `tests/support/seed-configuration.ts`.
- Produces: таблиці `document_tags` і `operation_tags` зі стовпцями `label`, `label_folded`, `sort_order`, каскадом на власника й `UNIQUE (<owner>_id, label_folded)`. `SCHEMA_STAMP` **не змінюється**.

- [ ] **Крок 1: Написати падаючий тест**

Створити `tests/integration/record-tags.test.ts`:

```ts
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  openDatabase,
  type DatabaseContext,
} from '../../src/infrastructure/database/connection';
import { SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
const directories = new Set<string>();

function openTestDatabase(): DatabaseContext {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-tags-'));
  directories.add(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  contexts.push(context);
  seedConfiguration(context.sqlite);
  return context;
}

afterEach(() => {
  while (contexts.length > 0) {
    contexts.pop()?.close();
  }
  for (const directory of directories) {
    rmSync(directory, { recursive: true, force: true });
  }
  directories.clear();
});

describe('схема позначок', () => {
  it('лишає штамп схеми незмінним', () => {
    expect(SCHEMA_STAMP).toBe(2);
  });

  it('створює обидві таблиці позначок', () => {
    const context = openTestDatabase();
    const tables = context.sqlite
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'table' AND name IN ('document_tags', 'operation_tags')
         ORDER BY name`,
      )
      .all() as { readonly name: string }[];
    expect(tables.map((table) => table.name)).toEqual(['document_tags', 'operation_tags']);
  });

  it('не пускає дві позначки з однаковим згорнутим написанням', () => {
    const context = openTestDatabase();
    context.sqlite
      .prepare(
        `INSERT INTO documents (id, document_type_id, number, document_date, status_id, is_signed, created_at, updated_at)
         VALUES ('doc-1', 'demand-invoice', '17', '2026-09-10', 'drafted', 0, '2026-09-10T09:00:00.000Z', '2026-09-10T09:00:00.000Z')`,
      )
      .run();
    const insert = context.sqlite.prepare(
      `INSERT INTO document_tags (document_id, label, label_folded, sort_order) VALUES (?, ?, ?, ?)`,
    );
    insert.run('doc-1', 'Терміново', 'терміново', 0);
    expect(() => insert.run('doc-1', 'терміново', 'терміново', 1)).toThrow();
  });
});
```

Перевірено проти `create-schema.ts`: стовпці збігаються, а пара `('demand-invoice', 'drafted')` існує в `document_type_statuses` після `seedConfiguration` — складений зовнішній ключ документа задовольняється.

- [ ] **Крок 2: Запустити тест і переконатися, що він падає**

Виконати: `./node_modules/.bin/vitest run tests/integration/record-tags.test.ts`
Очікувано: FAIL — «створює обидві таблиці позначок» повертає порожній перелік.

- [ ] **Крок 3: Написати мінімальну реалізацію**

У `src/infrastructure/database/create-schema.ts` додати перед `const baseline`:

```ts
/**
 * Зворотно сумісний доважок, як і `operationHistoryIndexes`: порожня таблиця
 * не змінює жодного наявного запиту, тому штамп схеми лишається `2`, а наявна
 * робоча база й раніше зроблені копії доганяють схему на відкритті.
 */
const recordTagTables = `
  CREATE TABLE IF NOT EXISTS document_tags (
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    label_folded TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    PRIMARY KEY (document_id, sort_order),
    UNIQUE (document_id, label_folded)
  );

  CREATE TABLE IF NOT EXISTS operation_tags (
    operation_id TEXT NOT NULL REFERENCES operations(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    label_folded TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    PRIMARY KEY (operation_id, sort_order),
    UNIQUE (operation_id, label_folded)
  );
`;
```

У кінець шаблона `baseline`, одразу перед закривальним `` ` ``, після індексів `balances`, додати рядок:

```
  ${recordTagTables}
```

У `createSchema` замінити гілку сумісності:

```ts
  if (stamp === SCHEMA_STAMP) {
    // Backward-compatible additions only: indexes and empty tables. An older build
    // ignores them, so the stamp stays a compatibility marker rather than a version.
    sqlite.exec(`${operationHistoryIndexes}${recordTagTables}`);
    return;
  }
```

- [ ] **Крок 4: Запустити тест і переконатися, що він проходить**

Виконати: `./node_modules/.bin/vitest run tests/integration/record-tags.test.ts`
Очікувано: PASS, 3 тести.

- [ ] **Крок 5: Переконатися, що наявна база доганяє схему**

Виконати: `./node_modules/.bin/vitest run tests/integration/database-schema.test.ts`
Очікувано: PASS — жодна наявна перевірка схеми не зламана.

- [ ] **Крок 6: Комміт**

```bash
git add src/infrastructure/database/create-schema.ts tests/integration/record-tags.test.ts
git commit -m "feat: add record tag tables as a backward-compatible schema addition"
```

---

### Задача 3: Порт і адаптери позначок

**Files:**
- Create: `src/application/ports/record-tag-repository.ts`
- Create: `src/infrastructure/database/sqlite-record-tag-repository.ts`
- Create: `src/infrastructure/database/sqlite-record-tag-queries.ts`
- Modify: `tests/integration/record-tags.test.ts`

**Interfaces:**
- Consumes: `TagLabel`, `foldTagLabel` із задачі 1; `Result`, `err`, `ok` з `src/domain/result.ts`.
- Produces: `type RecordTagTarget = { kind: 'DOCUMENT' | 'OPERATION'; recordId: string }`, `type RecordTagError = { code: 'DOCUMENT_NOT_FOUND' | 'OPERATION_NOT_FOUND' | 'STORAGE_FAILURE'; message: string }`, `interface RecordTagRepository { replaceTags(target, labels): Promise<Result<readonly string[], RecordTagError>> }`, клас `SqliteRecordTagRepository`, функція `readTagsByRecord(sqlite, kind, recordIds): Map<string, readonly string[]>`.

- [ ] **Крок 1: Написати падаючий тест**

Дописати в `tests/integration/record-tags.test.ts` (імпорти додати до наявних угорі файлу):

```ts
import { SqliteRecordTagRepository } from '../../src/infrastructure/database/sqlite-record-tag-repository';
import { readTagsByRecord } from '../../src/infrastructure/database/sqlite-record-tag-queries';
import type { TagLabel } from '../../src/domain/tags';

function labels(...values: string[]): readonly TagLabel[] {
  return values as readonly TagLabel[];
}

function insertDocument(context: DatabaseContext, id: string): void {
  context.sqlite
    .prepare(
      `INSERT INTO documents (id, document_type_id, number, document_date, status_id, is_signed, created_at, updated_at)
       VALUES (?, 'demand-invoice', '17', '2026-09-10', 'drafted', 0, '2026-09-10T09:00:00.000Z', '2026-09-10T09:00:00.000Z')`,
    )
    .run(id);
}

describe('сховище позначок', () => {
  it('замінює перелік цілком і зберігає порядок', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');
    const repository = new SqliteRecordTagRepository(context.sqlite);

    await repository.replaceTags(
      { kind: 'DOCUMENT', recordId: 'doc-1' },
      labels('чекаємо накладну', 'звірити'),
    );
    const replaced = await repository.replaceTags(
      { kind: 'DOCUMENT', recordId: 'doc-1' },
      labels('на підпис'),
    );

    expect(replaced.ok).toBe(true);
    if (!replaced.ok) return;
    expect(replaced.value).toEqual(['на підпис']);
    expect(readTagsByRecord(context.sqlite, 'DOCUMENT', ['doc-1']).get('doc-1')).toEqual([
      'на підпис',
    ]);
  });

  it('порожній перелік знімає всі позначки', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');
    const repository = new SqliteRecordTagRepository(context.sqlite);
    await repository.replaceTags({ kind: 'DOCUMENT', recordId: 'doc-1' }, labels('звірити'));

    await repository.replaceTags({ kind: 'DOCUMENT', recordId: 'doc-1' }, labels());

    expect(readTagsByRecord(context.sqlite, 'DOCUMENT', ['doc-1']).get('doc-1')).toBeUndefined();
  });

  it('відмовляє на неіснуючому документі стабільним кодом', async () => {
    const context = openTestDatabase();
    const repository = new SqliteRecordTagRepository(context.sqlite);

    const result = await repository.replaceTags(
      { kind: 'DOCUMENT', recordId: 'відсутній' },
      labels('звірити'),
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('DOCUMENT_NOT_FOUND');
  });

  it('читає позначки кількох записів одним запитом', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');
    insertDocument(context, 'doc-2');
    const repository = new SqliteRecordTagRepository(context.sqlite);
    await repository.replaceTags({ kind: 'DOCUMENT', recordId: 'doc-1' }, labels('а', 'б'));
    await repository.replaceTags({ kind: 'DOCUMENT', recordId: 'doc-2' }, labels('в'));

    const byRecord = readTagsByRecord(context.sqlite, 'DOCUMENT', ['doc-1', 'doc-2']);

    expect(byRecord.get('doc-1')).toEqual(['а', 'б']);
    expect(byRecord.get('doc-2')).toEqual(['в']);
  });

  it('видалення документа забирає його позначки каскадом', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');
    const repository = new SqliteRecordTagRepository(context.sqlite);
    await repository.replaceTags({ kind: 'DOCUMENT', recordId: 'doc-1' }, labels('звірити'));

    context.sqlite.prepare('DELETE FROM documents WHERE id = ?').run('doc-1');

    const orphans = context.sqlite
      .prepare('SELECT COUNT(*) AS count FROM document_tags')
      .get() as { readonly count: number };
    expect(orphans.count).toBe(0);
    expect(context.sqlite.pragma('foreign_key_check')).toEqual([]);
  });
});
```

- [ ] **Крок 2: Запустити тест і переконатися, що він падає**

Виконати: `./node_modules/.bin/vitest run tests/integration/record-tags.test.ts`
Очікувано: FAIL — `Failed to resolve import ".../sqlite-record-tag-repository"`.

- [ ] **Крок 3: Написати порт**

Створити `src/application/ports/record-tag-repository.ts`:

```ts
import type { TagLabel } from '../../domain/tags';
import type { Result } from '../../domain/result';

export type RecordTagKind = 'DOCUMENT' | 'OPERATION';

export type RecordTagTarget = {
  readonly kind: RecordTagKind;
  readonly recordId: string;
};

export type RecordTagError = {
  readonly code: 'DOCUMENT_NOT_FOUND' | 'OPERATION_NOT_FOUND' | 'STORAGE_FAILURE';
  readonly message: string;
};

export interface RecordTagRepository {
  /** Одна господарська дія: «ось теперішній перелік позначок цього запису». */
  replaceTags(
    target: RecordTagTarget,
    labels: readonly TagLabel[],
  ): Promise<Result<readonly string[], RecordTagError>>;
}
```

- [ ] **Крок 4: Написати читальний модуль**

Створити `src/infrastructure/database/sqlite-record-tag-queries.ts`:

```ts
import type BetterSqlite3 from 'better-sqlite3';
import type { RecordTagKind } from '../../application/ports/record-tag-repository';

/**
 * Читання відокремлене від запису (`docs/rules/backend.md` §5). Назви таблиці
 * й стовпця беруться із закритого переліку, а не з введення користувача.
 */
export function recordTagTable(kind: RecordTagKind): {
  readonly table: 'document_tags' | 'operation_tags';
  readonly ownerColumn: 'document_id' | 'operation_id';
  readonly ownerTable: 'documents' | 'operations';
} {
  return kind === 'DOCUMENT'
    ? { table: 'document_tags', ownerColumn: 'document_id', ownerTable: 'documents' }
    : { table: 'operation_tags', ownerColumn: 'operation_id', ownerTable: 'operations' };
}

export function readTagsByRecord(
  sqlite: BetterSqlite3.Database,
  kind: RecordTagKind,
  recordIds: readonly string[],
): Map<string, readonly string[]> {
  const byRecord = new Map<string, string[]>();
  if (recordIds.length === 0) {
    return byRecord;
  }
  const { table, ownerColumn } = recordTagTable(kind);
  const rows = sqlite
    .prepare(
      `SELECT ${ownerColumn} AS recordId, label
       FROM ${table}
       WHERE ${ownerColumn} IN (${recordIds.map(() => '?').join(', ')})
       ORDER BY ${ownerColumn}, sort_order`,
    )
    .all(...recordIds) as { readonly recordId: string; readonly label: string }[];
  for (const row of rows) {
    const existing = byRecord.get(row.recordId);
    if (existing) {
      existing.push(row.label);
      continue;
    }
    byRecord.set(row.recordId, [row.label]);
  }
  return byRecord;
}

export function readTagsForRecord(
  sqlite: BetterSqlite3.Database,
  kind: RecordTagKind,
  recordId: string,
): readonly string[] {
  return readTagsByRecord(sqlite, kind, [recordId]).get(recordId) ?? [];
}
```

- [ ] **Крок 5: Написати записувальний адаптер**

Створити `src/infrastructure/database/sqlite-record-tag-repository.ts`:

```ts
import type BetterSqlite3 from 'better-sqlite3';
import { foldTagLabel, type TagLabel } from '../../domain/tags';
import { err, ok, type Result } from '../../domain/result';
import type {
  RecordTagError,
  RecordTagRepository,
  RecordTagTarget,
} from '../../application/ports/record-tag-repository';
import { recordTagTable } from './sqlite-record-tag-queries';

function notFound(target: RecordTagTarget): RecordTagError {
  return target.kind === 'DOCUMENT'
    ? { code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' }
    : { code: 'OPERATION_NOT_FOUND', message: 'Операцію не знайдено' };
}

const storageFailure: RecordTagError = {
  code: 'STORAGE_FAILURE',
  message: 'Не вдалося зберегти позначки',
};

export class SqliteRecordTagRepository implements RecordTagRepository {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public async replaceTags(
    target: RecordTagTarget,
    labels: readonly TagLabel[],
  ): Promise<Result<readonly string[], RecordTagError>> {
    const { table, ownerColumn, ownerTable } = recordTagTable(target.kind);
    try {
      let missing = false;
      const replace = this.sqlite.transaction(() => {
        const owner = this.sqlite
          .prepare(`SELECT 1 FROM ${ownerTable} WHERE id = ?`)
          .get(target.recordId);
        if (!owner) {
          missing = true;
          return;
        }
        this.sqlite
          .prepare(`DELETE FROM ${table} WHERE ${ownerColumn} = ?`)
          .run(target.recordId);
        const insert = this.sqlite.prepare(
          `INSERT INTO ${table} (${ownerColumn}, label, label_folded, sort_order)
           VALUES (?, ?, ?, ?)`,
        );
        labels.forEach((label, index) => {
          insert.run(target.recordId, label, foldTagLabel(label), index);
        });
      });
      replace();
      if (missing) {
        return err(notFound(target));
      }
      return ok(labels.map((label) => String(label)));
    } catch {
      return err(storageFailure);
    }
  }
}
```

- [ ] **Крок 6: Запустити тест і переконатися, що він проходить**

Виконати: `./node_modules/.bin/vitest run tests/integration/record-tags.test.ts`
Очікувано: PASS, 8 тестів.

- [ ] **Крок 7: Комміт**

```bash
git add src/application/ports/record-tag-repository.ts src/infrastructure/database/sqlite-record-tag-repository.ts src/infrastructure/database/sqlite-record-tag-queries.ts tests/integration/record-tags.test.ts
git commit -m "feat: store record tags behind a port with a real cascade"
```

---

### Задача 4: Use case — заміна переліку позначок

**Files:**
- Create: `src/application/use-cases/tags/manage-record-tags.ts`
- Test: `tests/unit/manage-record-tags.test.ts`

**Interfaces:**
- Consumes: `normalizeTagLabels`, `TagLabel`, `TagLabelError` із задачі 1; `RecordTagRepository`, `RecordTagError`, `RecordTagTarget` із задачі 3.
- Produces: клас `ManageRecordTags` із конструктором `(repository: RecordTagRepository)` і двома методами: `setDocumentTags(documentId: string, labels: readonly string[]): Promise<Result<readonly string[], RecordTagError | TagLabelError>>`, `setOperationTags(operationId: string, labels: readonly string[])` тієї самої форми.

- [ ] **Крок 1: Написати падаючий тест**

Створити `tests/unit/manage-record-tags.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { ok, type Result } from '../../src/domain/result';
import type { TagLabel } from '../../src/domain/tags';
import type {
  RecordTagError,
  RecordTagRepository,
  RecordTagTarget,
} from '../../src/application/ports/record-tag-repository';
import { ManageRecordTags } from '../../src/application/use-cases/tags/manage-record-tags';

type Call = { readonly target: RecordTagTarget; readonly labels: readonly string[] };

function repositoryStub(): RecordTagRepository & { readonly calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    replaceTags(
      target: RecordTagTarget,
      labels: readonly TagLabel[],
    ): Promise<Result<readonly string[], RecordTagError>> {
      calls.push({ target, labels: labels.map((label) => String(label)) });
      return Promise.resolve(ok(labels.map((label) => String(label))));
    },
  };
}

describe('керування позначками запису', () => {
  it('передає у сховище нормалізований перелік', async () => {
    const repository = repositoryStub();
    const service = new ManageRecordTags(repository);

    await service.setDocumentTags('doc-1', ['  на  підпис ', 'звірити']);

    expect(repository.calls).toEqual([
      {
        target: { kind: 'DOCUMENT', recordId: 'doc-1' },
        labels: ['на підпис', 'звірити'],
      },
    ]);
  });

  it('адресує операцію власним видом цілі', async () => {
    const repository = repositoryStub();
    const service = new ManageRecordTags(repository);

    await service.setOperationTags('op-1', ['звірити']);

    expect(repository.calls[0]?.target).toEqual({ kind: 'OPERATION', recordId: 'op-1' });
  });

  it('не звертається до сховища, коли перелік порушує правило', async () => {
    const repository = repositoryStub();
    const service = new ManageRecordTags(repository);

    const result = await service.setDocumentTags('doc-1', ['Терміново', 'терміново']);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('DUPLICATE_TAG_LABEL');
    expect(repository.calls).toEqual([]);
  });

  it('пропускає порожній перелік як зняття всіх позначок', async () => {
    const repository = repositoryStub();
    const service = new ManageRecordTags(repository);

    const result = await service.setDocumentTags('doc-1', []);

    expect(result.ok).toBe(true);
    expect(repository.calls[0]?.labels).toEqual([]);
  });
});
```

- [ ] **Крок 2: Запустити тест і переконатися, що він падає**

Виконати: `./node_modules/.bin/vitest run tests/unit/manage-record-tags.test.ts`
Очікувано: FAIL — `Failed to resolve import ".../manage-record-tags"`.

- [ ] **Крок 3: Написати мінімальну реалізацію**

Створити `src/application/use-cases/tags/manage-record-tags.ts`:

```ts
import { normalizeTagLabels, type TagLabelError } from '../../../domain/tags';
import type { Result } from '../../../domain/result';
import type {
  RecordTagError,
  RecordTagRepository,
  RecordTagTarget,
} from '../../ports/record-tag-repository';

export type RecordTagFailure = RecordTagError | TagLabelError;

/**
 * Tier 2. Позначка не є реквізитом господарського факту: стан операції тут не
 * перевіряється свідомо — проведену операцію можна позначити, і це не проходить
 * через `PostOperation`, тому не вмикає позначку «редаговано».
 */
export class ManageRecordTags {
  public constructor(private readonly repository: RecordTagRepository) {}

  public setDocumentTags(
    documentId: string,
    labels: readonly string[],
  ): Promise<Result<readonly string[], RecordTagFailure>> {
    return this.setTags({ kind: 'DOCUMENT', recordId: documentId }, labels);
  }

  public setOperationTags(
    operationId: string,
    labels: readonly string[],
  ): Promise<Result<readonly string[], RecordTagFailure>> {
    return this.setTags({ kind: 'OPERATION', recordId: operationId }, labels);
  }

  private setTags(
    target: RecordTagTarget,
    labels: readonly string[],
  ): Promise<Result<readonly string[], RecordTagFailure>> {
    const normalized = normalizeTagLabels(labels);
    if (!normalized.ok) {
      return Promise.resolve(normalized);
    }
    return this.repository.replaceTags(target, normalized.value);
  }
}
```

- [ ] **Крок 4: Запустити тест і переконатися, що він проходить**

Виконати: `./node_modules/.bin/vitest run tests/unit/manage-record-tags.test.ts`
Очікувано: PASS, 4 тести.

- [ ] **Крок 5: Записати рівень модуля в правила**

У `docs/rules/backend.md` §2, у рядку **Tier 2**, у стовпці `Modules` додати `application/use-cases/tags/*` після `application/use-cases/data/*`. Рівень призначається явним переліком модулів, тому без цього рядка новий модуль лишається без рівня.

- [ ] **Крок 6: Комміт**

```bash
git add src/application/use-cases/tags/manage-record-tags.ts tests/unit/manage-record-tags.test.ts docs/rules/backend.md
git commit -m "feat: add the record tags use case at tier 2"
```

---

### Задача 5: Межа — контракти, схема, канали, preload, реєстрація

**Files:**
- Modify: `src/shared/contracts.ts`
- Modify: `src/shared/schemas.ts`
- Modify: `src/shared/ipc/channels.ts`
- Modify: `src/preload/accounting-api.ts`
- Modify: `src/main/register-ipc.ts`
- Modify: `src/main/composition-root.ts`
- Modify: `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: `ManageRecordTags` із задачі 4; `SqliteRecordTagRepository` із задачі 3.
- Produces: канали `documentSetTags: 'accounting:documents:set-tags'` і `operationSetTags: 'accounting:operations:set-tags'`; `recordTagsRequestSchema` із типом `RecordTagsRequest = { id: string; labels: string[] }`; `AccountingApi['documents']['setTags']` і `AccountingApi['operations']['setTags']`, обидва `(request: RecordTagsRequest) => Promise<Result<readonly string[]>>`; чотири нові значення `PublicErrorCode`.

- [ ] **Крок 1: Написати падаючий тест**

У `tests/integration/ipc-handlers.test.ts` додати тест за взірцем наявних у файлі — реєстрація каналу, перевірка відправника й відмова на некоректному запиті:

```ts
it('відхиляє позначки з недозволеного контексту', async () => {
  const handler = handlerFor(ipcChannels.documentSetTags);
  const result = await handler(untrustedEvent, { id: 'doc-1', labels: ['звірити'] });
  expect(result).toEqual({
    ok: false,
    error: { code: 'UNAUTHORIZED_IPC_SENDER', message: 'Запит надійшов із недозволеного контексту' },
  });
});

it('відхиляє позначки з полем поза контрактом', async () => {
  const handler = handlerFor(ipcChannels.operationSetTags);
  const result = await handler(trustedEvent, { id: 'op-1', labels: [], kind: 'DOCUMENT' });
  expect(result).toEqual({
    ok: false,
    error: { code: 'INVALID_REQUEST', message: 'Некоректні дані запиту' },
  });
});
```

Назви `handlerFor`, `trustedEvent`, `untrustedEvent` узяти ті, що вже вживає файл; якщо вони називаються інакше — використати наявні, а не заводити нові.

- [ ] **Крок 2: Запустити тест і переконатися, що він падає**

Виконати: `./node_modules/.bin/vitest run tests/integration/ipc-handlers.test.ts`
Очікувано: FAIL — `ipcChannels.documentSetTags` не існує.

- [ ] **Крок 3: Додати канали**

У `src/shared/ipc/channels.ts`, поруч із `documentSetSigned` і `operationSetBasisDocument`:

```ts
  documentSetTags: 'accounting:documents:set-tags',
  operationSetTags: 'accounting:operations:set-tags',
```

- [ ] **Крок 4: Додати схему запиту**

У `src/shared/schemas.ts`, поруч із `documentSignedRequestSchema`:

```ts
/**
 * Груба огорожа проти абсурдного payload, а не бізнес-правило: авторитетні межі
 * 24 і 6 живуть у домені й повертаються типізованими кодами.
 */
export const recordTagsRequestSchema = z.strictObject({
  id: identifierSchema,
  labels: z.array(z.string().max(200)).max(64),
});
```

І в переліку експортованих типів наприкінці файлу:

```ts
export type RecordTagsRequest = z.infer<typeof recordTagsRequestSchema>;
```

- [ ] **Крок 5: Розширити контракти**

У `src/shared/contracts.ts`:

1. У `PublicErrorCode` додати чотири значення після `'DOCUMENT_NOT_FOUND'`:

```ts
  | 'TAG_LABEL_REQUIRED'
  | 'TAG_LABEL_TOO_LONG'
  | 'TOO_MANY_TAGS'
  | 'DUPLICATE_TAG_LABEL'
```

2. `OPERATION_NOT_FOUND` уже є в переліку — додавати не треба.

3. У розділ `documents` інтерфейсу `AccountingApi`:

```ts
    setTags(request: RecordTagsRequest): Promise<Result<readonly string[]>>;
```

4. У розділ `operations` — той самий рядок. Імпорт `RecordTagsRequest` додати до наявного імпорту зі `./schemas`.

Поле `tags` у DTO ця задача **не** додає: обов'язкове поле зламало б збірку до того, як адаптери навчаться його наповнювати. Його додають задачі 6 і 7 разом із читанням.

- [ ] **Крок 6: Розширити preload**

У `src/preload/accounting-api.ts`, у `documents`:

```ts
    setTags: (request) => call(ipcChannels.documentSetTags, request),
```

У `operationCapabilities`:

```ts
    setTags: (request) => call(ipcChannels.operationSetTags, request),
```

- [ ] **Крок 7: Зареєструвати канали**

У `src/main/register-ipc.ts`:

1. Імпортувати тип `ManageRecordTags` і схему `recordTagsRequestSchema`.
2. У `IpcServices` додати:

```ts
  recordTags: Pick<ManageRecordTags, 'setDocumentTags' | 'setOperationTags'>;
```

3. У деструктуризації `input.services` додати `recordTags`.
4. Поруч із реєстрацією `documentSetSigned`:

```ts
  register(input, { channel: ipcChannels.documentSetTags, schema: recordTagsRequestSchema, invoke: ({ id, labels }) => recordTags.setDocumentTags(id, labels), mapValue: command(ipcChannels.documentSetTags) });
```

5. Поруч із реєстрацією `operationSetBasisDocument`:

```ts
  register(input, { channel: ipcChannels.operationSetTags, schema: recordTagsRequestSchema, invoke: ({ id, labels }) => recordTags.setOperationTags(id, labels), mapValue: command(ipcChannels.operationSetTags) });
```

- [ ] **Крок 8: Скласти службу в композиційному корені**

У `src/main/composition-root.ts` створити `new ManageRecordTags(new SqliteRecordTagRepository(context.sqlite))` поруч із рештою служб і передати як `recordTags` у `registerHandlers`. Точні імена змінних узяти з наявного коду файлу.

- [ ] **Крок 9: Запустити тест і переконатися, що він проходить**

Виконати: `./node_modules/.bin/vitest run tests/integration/ipc-handlers.test.ts`
Очікувано: PASS.

- [ ] **Крок 10: Комміт**

```bash
git add src/shared src/preload/accounting-api.ts src/main/register-ipc.ts src/main/composition-root.ts tests/integration/ipc-handlers.test.ts
git commit -m "feat: expose record tags over two narrow validated channels"
```

---

### Задача 6: Читання — позначки в `DocumentDto`

**Files:**
- Modify: `src/shared/contracts.ts`
- Modify: `src/infrastructure/database/sqlite-catalog-repositories.ts`
- Modify: `tests/integration/record-tags.test.ts`

**Interfaces:**
- Consumes: `readTagsByRecord` із задачі 3; `SqliteRecordTagRepository` із задачі 3.
- Produces: `DocumentDto.tags: readonly string[]` — наповнене на всіх трьох шляхах читання документа (`list`, `readDocument`, `readLinkedDocuments`), тому й `DocumentCardDto`, який успадковує `DocumentDto`, і сторінка списку несуть позначки без нового каналу.

- [ ] **Крок 1: Написати падаючий тест**

Дописати в `tests/integration/record-tags.test.ts` (додати імпорти `ManageDocuments`, `SqliteDocumentRepository`, `SqliteDocumentTypeRepository`, `SqliteReferenceRepository` за взірцем `tests/integration/catalog-services.test.ts`):

```ts
describe('позначки в читанні документів', () => {
  it('віддає позначки і в списку, і в картці', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');
    await new SqliteRecordTagRepository(context.sqlite).replaceTags(
      { kind: 'DOCUMENT', recordId: 'doc-1' },
      labels('чекаємо накладну', 'звірити'),
    );
    const documents = new SqliteDocumentRepository(context.sqlite);

    const page = await documents.list({ query: '', limit: 50, offset: 0 });
    const card = await documents.getCard('doc-1');

    expect(page.items[0]?.tags).toEqual(['чекаємо накладну', 'звірити']);
    expect(card?.tags).toEqual(['чекаємо накладну', 'звірити']);
  });

  it('віддає порожній перелік для документа без позначок', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');
    const documents = new SqliteDocumentRepository(context.sqlite);

    const card = await documents.getCard('doc-1');

    expect(card?.tags).toEqual([]);
  });
});
```

Форму аргументу `documents.list(...)` звірити з типом `DocumentSearch` у `src/application/ports/catalog-repositories.ts` і виправити виклик під нього, якщо поля називаються інакше.

- [ ] **Крок 2: Запустити тест і переконатися, що він падає**

Виконати: `./node_modules/.bin/vitest run tests/integration/record-tags.test.ts`
Очікувано: FAIL — `page.items[0].tags` є `undefined`.

- [ ] **Крок 3: Додати поле в контракт**

У `src/shared/contracts.ts`, у `DocumentDto`, останнім полем:

```ts
  /** Короткі робочі позначки діловода; порядок — порядок введення. */
  readonly tags: readonly string[];
```

- [ ] **Крок 4: Наповнити поле в адаптері**

У `src/infrastructure/database/sqlite-catalog-repositories.ts`:

1. Додати імпорт:

```ts
import { readTagsByRecord } from './sqlite-record-tag-queries';
```

2. Змінити підпис `toDocumentDto` так, щоб позначки приходили ззовні:

```ts
  private toDocumentDto(row: DocumentRow, tags: readonly string[]): DocumentDto {
    return { ...row, isSigned: row.isSigned === 1, tags };
  }
```

3. У `list`, замість `items: rows.map((row) => this.toDocumentDto(row))`:

```ts
      const tagsByDocument = readTagsByRecord(
        this.sqlite,
        'DOCUMENT',
        rows.map((row) => row.id),
      );
      return {
        items: rows.map((row) => this.toDocumentDto(row, tagsByDocument.get(row.id) ?? [])),
        total: total.count,
        limit: query.limit ?? 50,
        offset: query.offset ?? 0,
      };
```

4. У `readDocument`:

```ts
  private readDocument(id: string): DocumentDto | undefined {
    const row = this.sqlite
      .prepare(`${this.documentSelect()} WHERE documents.id = ?`)
      .get(id) as DocumentRow | undefined;
    if (!row) {
      return undefined;
    }
    return this.toDocumentDto(row, readTagsByRecord(this.sqlite, 'DOCUMENT', [id]).get(id) ?? []);
  }
```

5. У `readLinkedDocuments`, після отримання `rows`:

```ts
    const tagsByDocument = readTagsByRecord(
      this.sqlite,
      'DOCUMENT',
      rows.map((row) => row.id),
    );
    return rows.map((row) => this.toDocumentDto(row, tagsByDocument.get(row.id) ?? []));
```

Один запит на перелік, ніколи запит на рядок (`docs/rules/backend.md` §5: жодного N+1).

- [ ] **Крок 5: Запустити тест і переконатися, що він проходить**

Виконати: `./node_modules/.bin/vitest run tests/integration/record-tags.test.ts`
Очікувано: PASS.

- [ ] **Крок 6: Полагодити решту місць, де будується `DocumentDto`**

Виконати: `./node_modules/.bin/tsc --noEmit`
Очікувано: помилки в тестах і фікстурах, що конструюють `DocumentDto` без `tags`. У кожному додати `tags: []`. Продакшн-код мав бути покритий кроком 4 — якщо `tsc` показує ще одне місце в `src/`, наповнити його так само через `readTagsByRecord`, а не заглушкою.

- [ ] **Крок 7: Комміт**

```bash
git add src/shared/contracts.ts src/infrastructure/database/sqlite-catalog-repositories.ts tests/
git commit -m "feat: carry record tags in the document read model"
```

---

### Задача 7: Читання — позначки в журналі й картці операції

**Files:**
- Modify: `src/shared/contracts.ts`
- Modify: `src/infrastructure/database/sqlite-operation-queries.ts`
- Modify: `tests/integration/record-tags.test.ts`

**Interfaces:**
- Consumes: `readTagsByRecord`, `readTagsForRecord` із задачі 3.
- Produces: `OperationJournalRowDto.tags` і `OperationCardDto.tags`, обидва `readonly string[]`.

- [ ] **Крок 1: Написати падаючий тест**

Дописати в `tests/integration/record-tags.test.ts`. Операцію-чернетку створити прямим `INSERT` (тригер `operation_posted_at_insert_valid` вимагає `posted_at IS NULL` для `DRAFT`):

```ts
function insertDraftOperation(context: DatabaseContext, id: string): void {
  context.sqlite
    .prepare(
      `INSERT INTO operations (id, operation_type_id, state, operation_date, created_at, updated_at)
       VALUES (?, 'opening', 'DRAFT', '2026-09-10', '2026-09-10T09:00:00.000Z', '2026-09-10T09:00:00.000Z')`,
    )
    .run(id);
}

describe('позначки в читанні операцій', () => {
  it('віддає позначки і в журналі, і в картці', async () => {
    const context = openTestDatabase();
    insertDraftOperation(context, 'op-1');
    await new SqliteRecordTagRepository(context.sqlite).replaceTags(
      { kind: 'OPERATION', recordId: 'op-1' },
      labels('звірити з папером'),
    );
    const queries = new SqliteOperationQueries(context.sqlite);

    const page = await queries.list({ state: 'ALL', limit: 50, offset: 0 });
    const card = await queries.getCard('op-1');

    expect(page.items[0]?.tags).toEqual(['звірити з папером']);
    expect(card?.tags).toEqual(['звірити з папером']);
  });

  it('віддає порожній перелік для операції без позначок', async () => {
    const context = openTestDatabase();
    insertDraftOperation(context, 'op-1');
    const queries = new SqliteOperationQueries(context.sqlite);

    const card = await queries.getCard('op-1');

    expect(card?.tags).toEqual([]);
  });
});
```

Форму аргументу `queries.list(...)` звірити з типом `OperationJournalRequest` у `src/shared/schemas.ts` і виправити виклик під нього.

- [ ] **Крок 2: Запустити тест і переконатися, що він падає**

Виконати: `./node_modules/.bin/vitest run tests/integration/record-tags.test.ts`
Очікувано: FAIL — `card.tags` є `undefined`.

- [ ] **Крок 3: Додати поля в контракт**

У `src/shared/contracts.ts` додати останнім полем і в `OperationJournalRowDto`, і в `OperationCardDto`:

```ts
  readonly tags: readonly string[];
```

- [ ] **Крок 4: Наповнити поля в читальному модулі**

У `src/infrastructure/database/sqlite-operation-queries.ts`:

1. Додати імпорт:

```ts
import { readTagsByRecord, readTagsForRecord } from './sqlite-record-tag-queries';
```

2. У `list` рядки більше не можна віддавати як `OperationJournalRowDto` без домішування позначок. Замінити тип зчитаних рядків і збірку результату:

```ts
        .all(...parameters, query.limit, query.offset) as Omit<OperationJournalRowDto, 'tags'>[];
      const tagsByOperation = readTagsByRecord(
        this.sqlite,
        'OPERATION',
        rows.map((row) => row.id),
      );
      return {
        items: rows.map((row) => ({ ...row, tags: tagsByOperation.get(row.id) ?? [] })),
        total: total.count,
        limit: query.limit ?? 50,
        offset: query.offset ?? 0,
      };
```

3. У `getCard` тип `header` змінити на `Omit<OperationJournalRowDto, 'tags'> & { readonly documentTypeId: string | null }`, а в об'єкт, що повертається, додати останнім полем:

```ts
        tags: readTagsForRecord(this.sqlite, 'OPERATION', operationId),
```

- [ ] **Крок 5: Запустити тест і переконатися, що він проходить**

Виконати: `./node_modules/.bin/vitest run tests/integration/record-tags.test.ts`
Очікувано: PASS.

- [ ] **Крок 6: Полагодити решту місць, де будуються ці DTO**

Виконати: `./node_modules/.bin/tsc --noEmit`
Очікувано: помилки в тестах і фікстурах — додати `tags: []`. У продакшн-коді заглушок не лишати.

- [ ] **Крок 7: Комміт**

```bash
git add src/shared/contracts.ts src/infrastructure/database/sqlite-operation-queries.ts tests/
git commit -m "feat: carry record tags in the operation read model"
```

---

### Задача 8: Колір позначки

**Files:**
- Create: `src/renderer/lib/utils/tag-color.ts`
- Test: `tests/unit/tag-color.test.ts`

**Interfaces:**
- Consumes: нічого.
- Produces: `type TagColor = 'magenta' | 'gold' | 'cyan' | 'blue' | 'geekblue' | 'purple'`, `tagColor(label: string): TagColor`.

- [ ] **Крок 1: Написати падаючий тест**

Створити `tests/unit/tag-color.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { tagColor } from '../../src/renderer/lib/utils/tag-color';

const semanticColours = ['green', 'orange', 'red', 'volcano', 'lime'];

describe('колір позначки', () => {
  it('дає той самий колір на той самий текст', () => {
    expect(tagColor('чекаємо накладну')).toBe(tagColor('чекаємо накладну'));
  });

  it('не залежить від регістру', () => {
    expect(tagColor('Терміново')).toBe(tagColor('терміново'));
  });

  it('ніколи не бере колір, який уже щось означає', () => {
    const labels = Array.from({ length: 200 }, (_, index) => `позначка ${index}`);
    for (const label of labels) {
      expect(semanticColours).not.toContain(tagColor(label));
    }
  });

  it('розводить різні тексти по палітрі', () => {
    const labels = Array.from({ length: 60 }, (_, index) => `тег ${index}`);
    const used = new Set(labels.map((label) => tagColor(label)));
    expect(used.size).toBeGreaterThan(1);
  });

  it('не падає на порожньому рядку', () => {
    expect(typeof tagColor('')).toBe('string');
  });
});
```

- [ ] **Крок 2: Запустити тест і переконатися, що він падає**

Виконати: `./node_modules/.bin/vitest run tests/unit/tag-color.test.ts`
Очікувано: FAIL — `Failed to resolve import ".../tag-color"`.

- [ ] **Крок 3: Написати мінімальну реалізацію**

Створити `src/renderer/lib/utils/tag-color.ts`:

```ts
/**
 * `green` і `orange` уже означають «Проведено» і «Чернетка», `red` читається як
 * помилка, а `volcano` і `lime` з розгону читаються за orange і green — тому їх
 * у палітрі немає. Збіг кольору в двох різних позначок допустимий: колір
 * допомагає впізнавати, а не кодує значення.
 */
const palette = ['magenta', 'gold', 'cyan', 'blue', 'geekblue', 'purple'] as const;

export type TagColor = (typeof palette)[number];

export function tagColor(label: string): TagColor {
  let hash = 0;
  for (const character of label.toLocaleLowerCase('uk-UA')) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 1_000_000_007;
  }
  return palette[hash % palette.length] ?? palette[0];
}
```

- [ ] **Крок 4: Запустити тест і переконатися, що він проходить**

Виконати: `./node_modules/.bin/vitest run tests/unit/tag-color.test.ts`
Очікувано: PASS, 5 тестів.

- [ ] **Крок 5: Комміт**

```bash
git add src/renderer/lib/utils/tag-color.ts tests/unit/tag-color.test.ts
git commit -m "feat: derive tag colour from its text"
```

---

### Задача 9: `TagChips` — показ позначок

**Files:**
- Create: `src/renderer/lib/components/TagChips/TagChips.tsx`
- Create: `src/renderer/lib/components/TagChips/TagChips.module.css`
- Create: `src/renderer/lib/components/TagChips/index.ts`
- Modify: `src/renderer/lib/components/index.ts`

**Interfaces:**
- Consumes: `tagColor` із задачі 8.
- Produces: `TagChips` із пропами `{ labels: readonly string[]; maxVisible?: number }`. За замовчуванням `maxVisible` дорівнює `3`; передане `Infinity` показує всі. Порожній перелік рендерить `—`.

- [ ] **Крок 1: Написати компонент**

`src/renderer/lib/components/TagChips/TagChips.tsx`:

```tsx
import { Popover, Tag } from 'antd';
import { tagColor } from '../../utils/tag-color';
import styles from './TagChips.module.css';

type TagChipsProps = {
  readonly labels: readonly string[];
  /** Скільки чіпів показати до згортання. `Infinity` — показати всі. */
  readonly maxVisible?: number;
};

function chip(label: string) {
  return (
    <Tag key={label} color={tagColor(label)} className={styles.chip}>
      {label}
    </Tag>
  );
}

export function TagChips({ labels, maxVisible = 3 }: TagChipsProps) {
  if (labels.length === 0) {
    return <span aria-label="Позначок немає">—</span>;
  }
  const visible = labels.slice(0, maxVisible);
  const hidden = labels.slice(maxVisible);
  return (
    <span className={styles.chips} aria-label="Позначки">
      {visible.map((label) => chip(label))}
      {hidden.length > 0 ? (
        <Popover
          content={<span className={styles.chips}>{hidden.map((label) => chip(label))}</span>}
          trigger={['hover', 'focus']}
        >
          <Tag className={styles.chip} tabIndex={0} aria-label={`Ще позначок: ${hidden.length}`}>
            +{hidden.length}
          </Tag>
        </Popover>
      ) : null}
    </span>
  );
}
```

`src/renderer/lib/components/TagChips/TagChips.module.css`:

```css
.chips {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
}

.chip {
  margin-inline-end: 0;
}
```

`src/renderer/lib/components/TagChips/index.ts`:

```ts
export * from './TagChips';
```

- [ ] **Крок 2: Реекспортувати компонент**

У `src/renderer/lib/components/index.ts` додати рядок після `FilterChips`:

```ts
export * from './TagChips';
```

- [ ] **Крок 3: Перевірити типи й стиль**

Виконати: `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .`
Очікувано: чисто. Зокрема має пройти `tests/unit/style-colocation.test.ts` — колокейтний CSS-модуль, жодного селектора на `.ant-*`, жодного кольору повз токен.

- [ ] **Крок 4: Комміт**

```bash
git add src/renderer/lib/components/TagChips src/renderer/lib/components/index.ts
git commit -m "feat: add the TagChips presentation component"
```

---

### Задача 10: `TagEditor` — керований редактор позначок

**Files:**
- Create: `src/renderer/lib/components/TagEditor/TagEditor.tsx`
- Create: `src/renderer/lib/components/TagEditor/TagEditor.module.css`
- Create: `src/renderer/lib/components/TagEditor/index.ts`
- Modify: `src/renderer/lib/components/index.ts`

**Interfaces:**
- Consumes: `tagColor` із задачі 8.
- Produces: `TagEditor` із пропами `{ value: readonly string[]; onChange: (next: readonly string[]) => void; disabled?: boolean }`. Компонент нічого не знає про IPC, TanStack Query і маршрути: він лише повідомляє новий перелік.

- [ ] **Крок 1: Написати компонент**

`src/renderer/lib/components/TagEditor/TagEditor.tsx`:

```tsx
import { useState, type KeyboardEvent } from 'react';
import { PlusOutlined } from '@ant-design/icons';
import { Input, Tag, Typography } from 'antd';
import { tagColor } from '../../utils/tag-color';
import styles from './TagEditor.module.css';

/**
 * Дзеркало доменних порогів `MAX_TAG_LABEL_LENGTH` і `MAX_TAGS_PER_RECORD`.
 * Фічі рендерера доменну зону не імпортують, тому число повторене свідомо — так
 * само, як `quantityScale = 1000` повторений у `format-quantity.ts`. Це швидкий
 * відгук; авторитетну перевірку однаково робить домен.
 */
const maxLabelLength = 24;
const maxTags = 6;

type TagEditorProps = {
  readonly value: readonly string[];
  readonly onChange: (next: readonly string[]) => void;
  readonly disabled?: boolean;
};

function fold(label: string): string {
  return label.toLocaleLowerCase('uk-UA');
}

export function TagEditor({ value, onChange, disabled = false }: TagEditorProps) {
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);

  const candidate = draft.replace(/\s+/gu, ' ').trim();
  const duplicate = candidate.length > 0 && value.some((label) => fold(label) === fold(candidate));

  const stopEditing = () => {
    setDraft('');
    setEditing(false);
  };

  const commit = () => {
    if (candidate.length === 0 || duplicate) {
      stopEditing();
      return;
    }
    onChange([...value, candidate]);
    stopEditing();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      stopEditing();
    }
  };

  return (
    <div className={styles.editor}>
      <span className={styles.chips} aria-label="Позначки">
        {value.map((label) => (
          <Tag
            key={label}
            color={tagColor(label)}
            className={styles.chip}
            closable={!disabled}
            closeIcon={<span aria-label={`Прибрати позначку «${label}»`}>×</span>}
            onClose={(event) => {
              event.preventDefault();
              onChange(value.filter((existing) => existing !== label));
            }}
          >
            {label}
          </Tag>
        ))}
        {editing ? (
          <Input
            autoFocus
            size="small"
            className={styles.input}
            maxLength={maxLabelLength}
            value={draft}
            disabled={disabled}
            aria-label="Текст нової позначки"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            onBlur={commit}
          />
        ) : null}
        {!editing && !disabled && value.length < maxTags ? (
          <Tag className={styles.add} onClick={() => setEditing(true)}>
            <PlusOutlined /> Позначка
          </Tag>
        ) : null}
      </span>
      {duplicate ? (
        <Typography.Text type="secondary">Така позначка вже є на цьому записі</Typography.Text>
      ) : null}
    </div>
  );
}
```

`src/renderer/lib/components/TagEditor/TagEditor.module.css`:

```css
.editor {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.chips {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
}

.chip {
  margin-inline-end: 0;
}

.add {
  margin-inline-end: 0;
  cursor: pointer;
  border-style: dashed;
}

.input {
  width: 160px;
}
```

`src/renderer/lib/components/TagEditor/index.ts`:

```ts
export * from './TagEditor';
```

- [ ] **Крок 2: Реекспортувати компонент**

У `src/renderer/lib/components/index.ts` додати:

```ts
export * from './TagEditor';
```

- [ ] **Крок 3: Перевірити типи й стиль**

Виконати: `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .`
Очікувано: чисто.

- [ ] **Крок 4: Комміт**

```bash
git add src/renderer/lib/components/TagEditor src/renderer/lib/components/index.ts
git commit -m "feat: add the controlled TagEditor component"
```

---

### Задача 11: Документи — мутація, колонка, редактор на картці

**Files:**
- Modify: `src/features/documents/api/document-api.ts`
- Modify: `src/features/documents/ui/DocumentTable/DocumentTable.tsx`
- Modify: `src/features/documents/pages/DocumentCardPage/DocumentCardPage.tsx`

**Interfaces:**
- Consumes: `AccountingApi['documents']['setTags']` із задачі 5; `DocumentDto.tags` із задачі 6; `TagChips`, `TagEditor` із задач 9 і 10.
- Produces: `useDocumentTagsMutation(documentId: string)` — мутація з `mutationFn: (labels: readonly string[]) => Promise<readonly string[]>`, що інвалідує документ і головну тим самим `invalidateDocumentAndHome`, яким уже користуються `useDocumentStatusMutation` і `useDocumentSignedMutation`.

- [ ] **Крок 1: Додати мутацію**

У `src/features/documents/api/document-api.ts`, одразу після `useDocumentSignedMutation`:

```ts
export function useDocumentTagsMutation(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (labels: readonly string[]): Promise<readonly string[]> =>
      invokeAccountingApi(
        () => window.accountingApi.documents.setTags({ id: documentId, labels: [...labels] }),
        'Не вдалося зберегти позначки',
      ),
    onSuccess: async () => invalidateDocumentAndHome(queryClient, documentId),
    retry: false,
  });
}
```

- [ ] **Крок 2: Додати колонку в таблицю**

У `src/features/documents/ui/DocumentTable/DocumentTable.tsx` додати імпорт `TagChips` із `'../../../../renderer/lib/components'` і колонку **після** «Підписано», перед «Оновлено»:

```tsx
  {
    title: 'Позначки',
    render: (_: unknown, document: DocumentDto) => <TagChips labels={document.tags} />,
  },
```

- [ ] **Крок 3: Додати редактор на картку**

У `src/features/documents/pages/DocumentCardPage/DocumentCardPage.tsx`:

1. Додати `TagEditor` до імпорту з `'../../../../renderer/lib/components'` і `useDocumentTagsMutation` до імпорту з `'../../api/document-api'`.
2. Перед `if (card.isLoading …)` оголосити мутацію:

```tsx
  const setTags = useDocumentTagsMutation(documentId);
```

3. Усередині `<Flex vertical gap="large">`, **першим** елементом, перед `<DocumentSummary …>`:

```tsx
        <TagEditor
          value={document.tags}
          disabled={setTags.isPending}
          onChange={(next) => setTags.mutate(next)}
        />
```

Редактор стоїть під заголовком `Page` і над вкладками свідомо: позначка не належить жодній вкладці окремо.

- [ ] **Крок 4: Перевірити типи й стиль**

Виконати: `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .`
Очікувано: чисто.

- [ ] **Крок 5: Комміт**

```bash
git add src/features/documents
git commit -m "feat: show and edit tags on documents"
```

---

### Задача 12: Операції — мутація, колонка, редактор на картці

**Files:**
- Modify: `src/features/operations/api/operation-api.ts`
- Modify: `src/features/operations/ui/OperationTable/OperationTable.tsx`
- Modify: `src/features/operations/pages/OperationCardPage/OperationCardPage.tsx`

**Interfaces:**
- Consumes: `AccountingApi['operations']['setTags']` із задачі 5; `OperationJournalRowDto.tags` і `OperationCardDto.tags` із задачі 7; `TagChips`, `TagEditor` із задач 9 і 10.
- Produces: `useOperationTagsMutation(operationId: string)` — мутація з `mutationFn: (labels: readonly string[]) => Promise<readonly string[]>`, що інвалідує операції наявним `invalidateOperations(queryClient, operationId)`.

- [ ] **Крок 1: Додати мутацію**

У `src/features/operations/api/operation-api.ts`, поруч із рештою мутацій:

```ts
export function useOperationTagsMutation(operationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (labels: readonly string[]): Promise<readonly string[]> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.setTags({ id: operationId, labels: [...labels] }),
        'Не вдалося зберегти позначки',
      ),
    onSuccess: async () => invalidateOperations(queryClient, operationId),
    retry: false,
  });
}
```

- [ ] **Крок 2: Додати колонку в журнал**

У `src/features/operations/ui/OperationTable/OperationTable.tsx` додати імпорт `TagChips` і колонку **після** колонки стану:

```tsx
  {
    title: 'Позначки',
    render: (_: unknown, operation: OperationJournalRowDto) => (
      <TagChips labels={operation.tags} />
    ),
  },
```

Тип рядка взяти той, який уже вживає файл у решті колонок.

- [ ] **Крок 3: Додати редактор на картку**

У `src/features/operations/pages/OperationCardPage/OperationCardPage.tsx`:

1. Додати `TagEditor` до імпорту компонентів і `useOperationTagsMutation` до імпорту з api.
2. Оголосити мутацію поруч із рештою:

```tsx
  const setTags = useOperationTagsMutation(operationId);
```

Ім'я змінної з ідентифікатором операції взяти те, яке вже вживає файл.

3. Першим елементом тіла `Page`, перед наявним вмістом:

```tsx
      <TagEditor
        value={operation.tags}
        disabled={setTags.isPending}
        onChange={(next) => setTags.mutate(next)}
      />
```

**Редактор рендериться і для проведеної операції.** Це не помилка й не виняток із правила «змінити можна лише чернетку»: позначка не є реквізитом операції, не змінює залишків і не проходить через `PostOperation`. Не ставити його під `isPosted ? … : …`.

- [ ] **Крок 4: Перевірити типи й стиль**

Виконати: `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .`
Очікувано: чисто.

- [ ] **Крок 5: Комміт**

```bash
git add src/features/operations
git commit -m "feat: show and edit tags on operations, posted ones included"
```

---

### Задача 13: Документи проєкту й повний гейт

**Files:**
- Modify: `docs/spec.md`
- Modify: `docs/status.md`
- Modify: `docs/architecture.md`

**Interfaces:**
- Consumes: усе попереднє.
- Produces: узгоджені документи; жодного коду.

- [ ] **Крок 1: Спека — §5.6**

У `docs/spec.md` §5.6, після абзацу «**Текстом лишаються аркуш і одиниця виміру.**», додати:

```
**Позначки документа й операції також лишаються текстом.** Критерій той самий: за позначкою не відбирають записи. Вона не має ані фільтра, ані пошуку — це коротка робоча нотатка, яку видно в рядку таблиці, а не ознака, за якою будують вибірку. Якщо фільтр за позначками колись знадобиться, довідник стає обов'язковим тим самим правилом, яке зробило довідниками книгу обліку й журнал реєстрації.
```

- [ ] **Крок 2: Спека — §6.1 і §6.2**

У таблицю реквізитів §6.1 додати рядок перед «дати створення й редагування»:

```
| позначки                     | ні                   | до шести коротких текстових позначок               |
```

У перелік §6.2 додати пункт після «примітку;»:

```
- позначки;
```

- [ ] **Крок 3: Спека — §8.3 і §8.4**

У §8.3, в опис журналу, після переліку фільтрів додати речення: «Колонка позначок показує короткі текстові нотатки операції; фільтра за ними немає.» У §8.4, в опис списку документів, додати таке саме речення про колонку позначок.

- [ ] **Крок 4: Спека — §12 і §14**

У таблицю §12 додати рядок 34:

```
| 34  | Позначки документів і операцій                     | Вільний текст, кілька на запис, без фільтра й пошуку                                        | Критерій §5.6 вимагає довідника лише для значень, за якими відбирають; позначку лише видно. Колір виводиться з тексту, тому одруківка себе викриває |
```

У §14 додати пункт до переліку розширень:

```
- фільтр і пошук за позначками, а з ними — довідник позначок або підказка вже вживаних значень;
```

- [ ] **Крок 5: Статус**

У `docs/status.md` додати пункт чек-листа **перед** пунктом 13 і оновити таблицю готовності відповідних розділів. Текст пункту:

```
- [x] **12c. Позначки документів і операцій** — §5.6, §6.1, §6.2, §8.3, §8.4, рішення 34 спеки й 104–108. Документ і операція несуть до шести коротких текстових позначок; за ними не фільтрують і не шукають, тому §5.6 лишає їх текстом, як аркуш і одиницю виміру. Дві таблиці `document_tags` / `operation_tags` зі справжніми зовнішніми ключами, каскадом і `UNIQUE (<власник>_id, label_folded)`; `label_folded` окремою колонкою, бо SQLite не приймає в індексному виразі функцію застосунку. `SCHEMA_STAMP` лишився `2`: дві порожні таблиці додано в ту саму зворотно сумісну гілку `createSchema`, де вже живуть індекси історії операцій, тому наявна база й раніше зроблені копії доганяють схему на відкритті. Один use case `ManageRecordTags` (Tier 2) замінює перелік запису цілком однією транзакцією; два вузькі канали `documents:set-tags` і `operations:set-tags` дзеркалять `set-signed`. Читання не додало каналу — `tags` їдуть у `DocumentDto`, `OperationJournalRowDto` і `OperationCardDto`, один запит `IN (…)` на сторінку. Рендерер: `TagChips` і `TagEditor` у `renderer/lib/components`, `tag-color.ts` у `renderer/lib/utils`; мутації лишились у фіч-власниць. Позначку можна ставити й на проведеній операції — вона не є реквізитом операції, не змінює залишків і не вмикає позначку «редаговано». У формах створення позначок немає — дзеркало ознаки «підписано», якою володіє картка.
```

- [ ] **Крок 6: Архітектура**

У `docs/architecture.md` §5.1 додати підрозділи з нумерацією рішень від 104: «Позначка лишається текстом, бо за нею не відбирають», «Дві таблиці замість однієї поліморфної», «Штамп схеми не піднімається заради порожньої таблиці», «Позначка на проведеній операції не ламає незмінності», «Спільна лише презентація, мутації — у фіч-власниць». Кожен підрозділ називає відхилений варіант і причину відхилення, як решта підрозділів файлу.

- [ ] **Крок 7: Повний гейт**

Виконати: `pnpm typecheck && pnpm lint && pnpm test`
Очікувано: усі три чисті. З середовища, де немає `pnpm`, запустити `./node_modules/.bin/tsc --noEmit` і `./node_modules/.bin/eslint --ext .ts,.tsx .`, а `pnpm test` попросити виконати на машині власника — `vitest` через міст не запускається (`@rollup/rollup-linux-arm64-gnu`).

- [ ] **Крок 8: Ручний прохід**

Запустити `pnpm start` і пройти сценарії:

1. поставити дві позначки на чернетці операції, провести її — позначки лишились, позначка «редаговано» **не** з'явилась;
2. поставити позначку на вже проведеній операції — форма редагування при цьому недоступна, а позначка ставиться;
3. ввести дублікат наявної позначки — з'являється пояснення, позначка не додається;
4. довести кількість до шести — кнопка «＋ Позначка» зникає;
5. перевірити колонку в списку документів і в журналі операцій при трьох і при шести позначках — рядок не розповзається, «+N» розкривається наведенням і фокусом;
6. зняти всі позначки — у комірці лишається «—».

- [ ] **Крок 9: Комміт**

```bash
git add docs
git commit -m "docs: record the record tags slice"
```

---

## Самоперевірка плану

**Покриття спеки.** Домен — задача 1; схема й штамп — 2; порт, адаптери, каскад, унікальність — 3; use case і рівень Tier 2 — 4; канали, схема запиту, preload, реєстрація, коди помилок — 5; читання документів — 6; читання операцій — 7; колір — 8; показ — 9; редагування — 10; документи — 11; операції, включно з проведеною — 12; правки документів і гейт — 13. Свідомі межі спеки (майно, фільтр, нагадування головної, довідник, вибір кольору, перейменування, підказка) задач не мають — і не повинні.

**Заглушки.** У плані немає «TBD», «додати обробку помилок» чи «тести за взірцем вище» без коду. Три місця свідомо кажуть «узяти ім'я з наявного файлу» — `handlerFor` у тестах IPC, ім'я змінної операції на картці, тип рядка в колонках таблиці: це імена, які вже існують у коді, і вигадувати їм заміну було б гірше.

**Узгодженість типів.** `normalizeTagLabels` повертає `Result<readonly TagLabel[], TagLabelError>` (задача 1) — саме це споживає `ManageRecordTags` (задача 4). `replaceTags(target, labels)` повертає `Result<readonly string[], RecordTagError>` (задача 3) — і саме `readonly string[]` віддають обидва канали (задача 5) та обидві мутації (задачі 11, 12). `readTagsByRecord` повертає `Map<string, readonly string[]>` (задача 3) — так її і читають задачі 6 і 7. `tagColor` повертає `TagColor` (задача 8) — його приймає проп `color` у `TagChips` і `TagEditor`. Поле DTO всюди зветься `tags`, ніде `labels`; поле запиту всюди зветься `labels`, ніде `tags`.
