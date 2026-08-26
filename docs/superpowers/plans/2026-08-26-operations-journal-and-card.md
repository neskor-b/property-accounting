# Журнал і картка операції (пункт 7a) — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** відкрити читальну частину операцій — журнал із фільтрами, картку операції, видалення чернетки й проведеної з показом наслідків для залишків.

**Architecture:** читання операцій живе в окремому порту `operation-queries.ts` і окремому use case `ViewOperations`; записувальний `PostOperation`/`OperationRepository` не змінюється. У рендерері з'являється фіча `operations` з двома екранами на наявному патерні списків (`FilterDrawer`/`FilterChips`), а шість дослівних копій `RendererError`/`invokeXApi` і три копії `publicErrorOf` виносяться в `renderer/lib`.

**Tech Stack:** TypeScript, Electron, better-sqlite3 (сирий SQL), React 19, Ant Design 6, TanStack Query + Router, Zod, Vitest + Testing Library.

**Spec:** `docs/spec.md` — §8.3 (журнал, картка, майстер), §7.2 (позначка «редаговано»), §7.3 (видалення), §8 (наскрізні посилання, кнопка «Назад»), §8.7 (порожні стани), §9 (повідомлення), §4.5–4.6 (правила руху, дата), критерії §15.11. Окремого файла дизайну немає навмисно: `CLAUDE.md` забороняє документ, що уточнює `spec.md`/`architecture.md`/`status.md`, тому узгоджені рішення живуть у розділі «Ухвалені рішення» нижче й переїжджають у `docs/architecture.md` §5.1 останньою задачею.

## Global Constraints

- **Ціла арифметика.** Кількість — ціле × 1000, гроші — копійки. Жодної плаваючої коми в `domain`, `application`, `infrastructure`. Перетворення — на межі UI, і воно протестоване.
- **Журнал — істина, `balances` — проєкція.** Цей план не пише в `balances` жодного разу.
- **Транзакцію відкриває use case.** Цей план не відкриває жодної: він лише читає й викликає наявні записувальні канали.
- **Кожен канал IPC** має власний контракт, `z.strictObject` на вході й перевірку відправника в `main`.
- **Рендерер не має привілейованого доступу** — лише типізований preload API.
- **Очікувані відмови типізовані** `Result` зі сталим кодом.
- **Українська для кожного рядка, який бачить користувач**, колокейтно з фічею, що ним володіє. Жодного глобального файла рядків.
- **Правила зони перед кодом:** `src/features/**`, `src/renderer/**` → `docs/rules/renderer.md`; `src/domain/**`, `src/application/**`, `src/infrastructure/**`, `src/main/**`, `src/preload/**` → `docs/rules/backend.md`.
- **Тести не колокейтні,** попри загальне формулювання `CLAUDE.md`: фактична конвенція репозиторію — `tests/unit`, `tests/integration`, `tests/renderer`, `tests/e2e`. Цей план її дотримує.
- **Гейт:** `pnpm typecheck && pnpm lint && pnpm test` — усі три чисті перед кожним комітом.

## Ухвалені рішення (брейншторм 26.08.2026)

- **37.** Пункт 7 розбито на 7a (цей план) і 7b («Майстер операції»: створення на три примітиви, редагування проведеної §7.2, проведення чернетки, перенесення `REFERENCE_INACTIVE` у застосункову зону).
- **38.** Читання операцій — окремий порт + `ViewOperations` + окремий SQLite-адаптер. Записувальний шлях не чіпається (`docs/rules/backend.md` §5: «a write use case never serves a screen query»).
- **39.** Читання отримує власні DTO; наявний `OperationDto` перейменовується на `PostedOperationDto` і перестає позичати типи в `OperationPostRequest`.
- **40.** Наслідки видалення: поточний залишок приходить у рядках картки, різниця рахується в тестованому модулі `model`, авторитетна відмова лишається за бекендом.
- **41.** Вихідні наскрізні посилання (журнал → картка операції, картка операції → майно й документ) робить 7a. Вхідні посилання **в** операції — пункт 8.
- **42.** Кнопки «Створити операцію» в 7a немає; порожній журнал веде на `/inventory/new` із поясненням.
- **43.** Рядок журналу не несе рядків майна — лише кількість позицій. §8 забороняє посилання всередині рядка, який сам є посиланням.
- **Фільтри журналу:** тип операції, діапазон дат, стан (за замовчуванням «усі»), «лише редаговані». Пошукового рядка немає (§8.3).
- **Перецілений техборг:** `InventorySummary.tsx/` → пункт 8; `formatInventoryHryvnia` → пункт 10.

## Карта файлів

**Створюються**
- `src/application/ports/operation-queries.ts` — читальний порт і його DTO.
- `src/application/use-cases/operations/view-operations.ts` — `ViewOperations`.
- `src/infrastructure/database/sqlite-operation-queries.ts` — `SqliteOperationQueries`.
- `src/renderer/lib/invoke-accounting-api.ts` — `RendererError`, `invokeAccountingApi`, `publicErrorOf`.
- `src/features/operations/model/operation-search-params.ts`
- `src/features/operations/model/operation-list-filters.ts`
- `src/features/operations/model/deletion-consequences.ts`
- `src/features/operations/model/useOperationJournal.ts`
- `src/features/operations/ui/OperationFilterDrawer.tsx`
- `src/features/operations/ui/OperationFilterChips.tsx`
- `src/features/operations/ui/OperationTable.tsx`
- `src/features/operations/ui/OperationLinesTable.tsx`
- `src/features/operations/ui/DeletePostedOperationModal.tsx`
- `src/features/operations/pages/OperationsPage.tsx`
- `src/features/operations/pages/OperationCardPage.tsx`
- `src/features/operations/routes.tsx`
- тести: `tests/unit/view-operations.test.ts`, `tests/unit/operation-list-filters.test.ts`, `tests/unit/operation-search-params.test.ts`, `tests/unit/deletion-consequences.test.ts`, `tests/integration/operation-queries.test.ts`, `tests/renderer/operations-page.test.tsx`, `tests/renderer/operation-card-page.test.tsx`, `tests/renderer/operation-filter-drawer.test.tsx`

**Змінюються**
- `src/shared/contracts.ts` — читальні DTO, `PostedOperationDto`, розширення `AccountingApi.operations`.
- `src/shared/schemas.ts` — `operationJournalRequestSchema`.
- `src/shared/ipc/channels.ts` — два канали.
- `src/preload/accounting-api.ts`, `src/main/register-ipc.ts`, `src/main/composition-root.ts`.
- `src/features/operations/api/operation-api.ts`, `src/features/operations/index.ts`.
- `src/features/documents/index.ts`, `src/features/inventory/index.ts` — експорт інвалідаторів.
- шість `*/api/*-api.ts` і дев'ять їхніх споживачів — перехід на спільний `RendererError`.
- `src/renderer/app/router.tsx`, `src/renderer/app/ApplicationShell.tsx`.
- `docs/status.md`, `docs/architecture.md`.

---

## Task 1: `PostedOperationDto` — записувальний DTO перестає позичати типи запиту

Запис техборгу `docs/status.md` §6: «`OperationDto.lines` типізований як `OperationPostRequest['lines']`». Чиста заміна типів; поведінка не змінюється, гарантія — компілятор і наявні тести.

**Files:**
- Modify: `src/shared/contracts.ts`
- Modify: `src/features/operations/api/operation-api.ts`
- Modify: `src/features/operations/index.ts`
- Test: `tests/renderer/operation-api.test.tsx` (наявний, має лишитись зеленим)

**Interfaces:**
- Consumes: нічого з попередніх задач.
- Produces: `PostedOperationDto`, `OperationStateDto`, `HolderDto`, `OperationLineDto` з `src/shared/contracts.ts`; `AccountingApi['operations']` повертає `PostedOperationDto` у `post`, `update`, `setBasisDocument`.

- [ ] **Step 1: Прочитати наявні визначення**

Прочитати `src/shared/contracts.ts` рядки навколо `export type OperationDto` і `export type InventoryOperationDto`, а також `AccountingApi['operations']`.

- [ ] **Step 2: Замінити тип у `src/shared/contracts.ts`**

Видалити `export type OperationDto = { … }` і додати на його місце:

```ts
export type OperationStateDto = 'DRAFT' | 'POSTED';

export type HolderDto = {
  readonly locationId: string;
  readonly personId: string | null;
};

export type OperationLineDto = {
  readonly inventoryItemId: string;
  readonly quantityMilli: number;
};

/**
 * Те, що повертає запис — post, update, setBasisDocument. Це не читальний DTO:
 * рядки несуть ідентифікатор і кількість, і більше нічого, бо саме це потрібно
 * проведенню. Екран читає `OperationCardDto` (docs/rules/backend.md §5).
 */
export type PostedOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly note: string | null;
  readonly documentId: string | null;
  readonly source: HolderDto | null;
  readonly destination: HolderDto | null;
  readonly lines: readonly OperationLineDto[];
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};
```

У `InventoryOperationDto` замінити `readonly state: OperationPostRequest['state'];` на `readonly state: OperationStateDto;`.

У `AccountingApi['operations']` замінити три згадки `OperationDto` на `PostedOperationDto`.

- [ ] **Step 3: Оновити фічу операцій**

У `src/features/operations/api/operation-api.ts` замінити імпорт `OperationDto` на `PostedOperationDto` і тип повернення `usePostOperationMutation`:

```ts
import type { PostedOperationDto, PublicError, Result } from '../../../shared/contracts';
```

```ts
    mutationFn: (request: OperationPostRequest): Promise<PostedOperationDto> =>
```

- [ ] **Step 4: Перевірити, що імпорт `OperationPostRequest` у контрактах ще потрібен**

Run: `./node_modules/.bin/tsc --noEmit`
Expected: PASS. Якщо `OperationPostRequest` більше не використовується в `contracts.ts`, прибрати його з блоку імпорту й перезапустити.

- [ ] **Step 5: Прогнати лінт і наявні тести**

Run: `./node_modules/.bin/eslint --ext .ts,.tsx .`
Expected: без нових попереджень.

Run: `pnpm vitest run tests/renderer/operation-api.test.tsx tests/integration/operation-service.test.ts`
Expected: PASS без змін у самих тестах.

- [ ] **Step 6: Коміт**

```bash
git add src/shared/contracts.ts src/features/operations
git commit -m "refactor(contracts): rename OperationDto to PostedOperationDto and stop borrowing request types"
```

---

## Task 2: читальний порт і use case `ViewOperations`

**Files:**
- Create: `src/application/ports/operation-queries.ts`
- Create: `src/application/use-cases/operations/view-operations.ts`
- Modify: `src/shared/contracts.ts` (дзеркальні DTO для межі IPC)
- Test: `tests/unit/view-operations.test.ts`

**Interfaces:**
- Consumes: `Page<T>` з `src/application/ports/catalog-repositories.ts`; `MovementPrimitive` з `src/domain/movement.ts`; `OperationState` з `src/domain/operations.ts`.
- Produces: `OperationJournalQuery`, `OperationStateFilter`, `OperationJournalRowDto`, `OperationCardDto`, `OperationCardLineDto`, `OperationQueryRepository` (порт); клас `ViewOperations` із `list(query): Promise<Page<OperationJournalRowDto>>` і `getCard(operationId): Promise<OperationCardDto | null>`.

- [ ] **Step 1: Написати падаючий тест**

Створити `tests/unit/view-operations.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type {
  OperationCardDto,
  OperationJournalQuery,
  OperationJournalRowDto,
  OperationQueryRepository,
} from '../../src/application/ports/operation-queries';
import type { Page } from '../../src/application/ports/catalog-repositories';
import { ViewOperations } from '../../src/application/use-cases/operations/view-operations';

function recordingRepository() {
  const received: OperationJournalQuery[] = [];
  const repository: OperationQueryRepository = {
    list: async (query): Promise<Page<OperationJournalRowDto>> => {
      received.push(query);
      return { items: [], total: 0, limit: query.limit ?? 0, offset: query.offset ?? 0 };
    },
    getCard: async (): Promise<OperationCardDto | null> => null,
  };
  return { received, repository };
}

describe('ViewOperations.list', () => {
  it('стан за замовчуванням — усі: журнал є єдиним місцем, де видно чернетку', async () => {
    const { received, repository } = recordingRepository();
    await new ViewOperations(repository).list({});
    expect(received[0].state).toBe('ALL');
  });

  it('обмежує сторінку та відкидає від’ємний зсув', async () => {
    const { received, repository } = recordingRepository();
    await new ViewOperations(repository).list({ limit: 5000, offset: -3 });
    expect(received[0].limit).toBe(200);
    expect(received[0].offset).toBe(0);
  });

  it('підставляє типовий розмір сторінки, коли ліміт не заданий', async () => {
    const { received, repository } = recordingRepository();
    await new ViewOperations(repository).list({});
    expect(received[0].limit).toBe(50);
    expect(received[0].offset).toBe(0);
  });

  it('порожній діапазон дат не є фільтром', async () => {
    const { received, repository } = recordingRepository();
    await new ViewOperations(repository).list({ dateFrom: '   ', dateTo: '2026-08-01' });
    expect(received[0].dateFrom).toBeUndefined();
    expect(received[0].dateTo).toBe('2026-08-01');
  });

  it('editedOnly=false не є фільтром', async () => {
    const { received, repository } = recordingRepository();
    await new ViewOperations(repository).list({ editedOnly: false });
    expect(received[0].editedOnly).toBeUndefined();
  });
});

describe('ViewOperations.getCard', () => {
  it('віддає null для відсутньої операції', async () => {
    const { repository } = recordingRepository();
    await expect(new ViewOperations(repository).getCard('missing')).resolves.toBeNull();
  });
});
```

- [ ] **Step 2: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/unit/view-operations.test.ts`
Expected: FAIL — `Failed to resolve import ".../operation-queries"`.

- [ ] **Step 3: Створити порт**

`src/application/ports/operation-queries.ts`:

```ts
import type { MovementPrimitive } from '../../domain/movement';
import type { OperationState } from '../../domain/operations';
import type { Page } from './catalog-repositories';

/** Тризначний стан: журнал є єдиним місцем, де видно чернетку (§8.3). */
export type OperationStateFilter = 'DRAFT' | 'POSTED' | 'ALL';

export type OperationJournalQuery = {
  readonly operationTypeId?: string;
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly state?: OperationStateFilter;
  readonly editedOnly?: boolean;
  readonly limit?: number;
  readonly offset?: number;
};

/**
 * Рядок журналу. Рядків майна не несе навмисно (рішення 43): §8 забороняє
 * посилання всередині рядка, який сам є посиланням на картку операції.
 */
export type OperationJournalRowDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationState;
  readonly operationDate: string;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonName: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonName: string | null;
  readonly lineCount: number;
  readonly editedAt: string | null;
};

/**
 * Рядок картки. Ідентифікатор поруч із назвою — вимога §8: кожна згадка майна
 * є посиланням. Залишки — поточні, за комбінацією «номер + місце + особа»;
 * `null` там, де примітив цього боку не має (docs/rules/backend.md §5).
 */
export type OperationCardLineDto = {
  readonly inventoryItemId: string;
  readonly inventoryNumber: string;
  readonly inventoryName: string;
  readonly unit: string;
  readonly quantityMilli: number;
  readonly sourceBalanceMilli: number | null;
  readonly destinationBalanceMilli: number | null;
};

export type OperationCardDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationState;
  readonly operationDate: string;
  readonly note: string | null;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonName: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonName: string | null;
  readonly lines: readonly OperationCardLineDto[];
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

/** Лише читання. Записувальний бік — `OperationRepository`, і вони не змішуються. */
export interface OperationQueryRepository {
  list(query: OperationJournalQuery): Promise<Page<OperationJournalRowDto>>;
  getCard(operationId: string): Promise<OperationCardDto | null>;
}
```

- [ ] **Step 4: Створити use case**

`src/application/use-cases/operations/view-operations.ts`:

```ts
import type { Page } from '../../ports/catalog-repositories';
import type {
  OperationCardDto,
  OperationJournalQuery,
  OperationJournalRowDto,
  OperationQueryRepository,
} from '../../ports/operation-queries';

const DEFAULT_PAGE_LIMIT = 50;
const MAXIMUM_PAGE_LIMIT = 200;

function optionalText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function normalizeQuery(query: OperationJournalQuery): OperationJournalQuery {
  const requestedLimit = Number.isFinite(query.limit)
    ? query.limit ?? DEFAULT_PAGE_LIMIT
    : DEFAULT_PAGE_LIMIT;
  const requestedOffset = Number.isFinite(query.offset) ? query.offset ?? 0 : 0;
  return {
    ...query,
    operationTypeId: optionalText(query.operationTypeId),
    dateFrom: optionalText(query.dateFrom),
    dateTo: optionalText(query.dateTo),
    // Дефолт «усі», не «проведені»: §15.11 вимагає знайти чернетку, і
    // журнал — єдине місце, де вона видима взагалі (§8.3).
    state: query.state ?? 'ALL',
    editedOnly: query.editedOnly === true ? true : undefined,
    limit: Math.min(Math.max(Math.trunc(requestedLimit), 1), MAXIMUM_PAGE_LIMIT),
    offset: Math.max(Math.trunc(requestedOffset), 0),
  };
}

/** Tier 3: екранні читання журналу й картки операції. Нічого не пише. */
export class ViewOperations {
  public constructor(private readonly repository: OperationQueryRepository) {}

  public list(query: OperationJournalQuery): Promise<Page<OperationJournalRowDto>> {
    return this.repository.list(normalizeQuery(query));
  }

  public getCard(operationId: string): Promise<OperationCardDto | null> {
    return this.repository.getCard(operationId);
  }
}
```

- [ ] **Step 5: Запустити тест — має пройти**

Run: `pnpm vitest run tests/unit/view-operations.test.ts`
Expected: PASS (6 тестів).

- [ ] **Step 6: Віддзеркалити DTO на межі IPC**

У `src/shared/contracts.ts` додати після `PostedOperationDto`:

```ts
export type OperationStateFilterDto = 'DRAFT' | 'POSTED' | 'ALL';

export type OperationJournalRowDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonName: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonName: string | null;
  readonly lineCount: number;
  readonly editedAt: string | null;
};

export type OperationCardLineDto = {
  readonly inventoryItemId: string;
  readonly inventoryNumber: string;
  readonly inventoryName: string;
  readonly unit: string;
  readonly quantityMilli: number;
  readonly sourceBalanceMilli: number | null;
  readonly destinationBalanceMilli: number | null;
};

export type OperationCardDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly note: string | null;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonName: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonName: string | null;
  readonly lines: readonly OperationCardLineDto[];
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};
```

- [ ] **Step 7: Гейт і коміт**

Run: `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .`
Expected: чисто.

```bash
git add src/application/ports/operation-queries.ts src/application/use-cases/operations/view-operations.ts src/shared/contracts.ts tests/unit/view-operations.test.ts
git commit -m "feat(operations): add read-only operation query port and ViewOperations use case"
```

---

## Task 3: `SqliteOperationQueries.list` — журнал із фільтрами

**Files:**
- Create: `src/infrastructure/database/sqlite-operation-queries.ts`
- Test: `tests/integration/operation-queries.test.ts`

**Interfaces:**
- Consumes: `OperationQueryRepository`, `OperationJournalQuery`, `OperationJournalRowDto` (Task 2); `CatalogQueryError` з `src/application/ports/catalog-repositories.ts`; `openDatabase` з `src/infrastructure/database/connection.ts`.
- Produces: `class SqliteOperationQueries implements OperationQueryRepository`, конструктор `(sqlite: BetterSqlite3.Database)`.

- [ ] **Step 1: Написати падаючий тест**

Створити `tests/integration/operation-queries.test.ts`. Підготовка бази копіює `tests/integration/catalog-services.test.ts`: тимчасова тека, `openDatabase`, наявні сервіси для засівання даних.

```ts
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ManageInventory } from '../../src/application/use-cases/inventory/manage-inventory';
import { ManageReferences } from '../../src/application/use-cases/references/manage-references';
import { PostOperation } from '../../src/application/use-cases/operations/post-operation';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import {
  SqliteInventoryRepository,
  SqliteReferenceRepository,
} from '../../src/infrastructure/database/sqlite-catalog-repositories';
import { SqliteDocumentTypeRepository } from '../../src/infrastructure/database/sqlite-document-type-repository';
import { SqliteOperationRepository } from '../../src/infrastructure/database/sqlite-operation-repository';
import { SqliteOperationTypeRepository } from '../../src/infrastructure/database/sqlite-operation-type-repository';
import { SqliteOperationQueries } from '../../src/infrastructure/database/sqlite-operation-queries';

const contexts: DatabaseContext[] = [];
const directories = new Set<string>();

function openTestDatabase(): DatabaseContext {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-operations-'));
  directories.add(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  contexts.push(context);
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

async function seed(context: DatabaseContext) {
  const sqlite = context.sqlite;
  const inventory = new ManageInventory(
    new SqliteInventoryRepository(sqlite),
    new SqliteReferenceRepository(sqlite),
  );
  const references = new ManageReferences(new SqliteReferenceRepository(sqlite));
  const operations = new PostOperation(
    new SqliteOperationRepository(sqlite),
    new SqliteOperationTypeRepository(sqlite),
    new SqliteDocumentTypeRepository(sqlite),
  );

  const location = await references.create('LOCATION', 'Основний склад');
  const person = await references.create('RESPONSIBLE_PERSON', 'Іваненко І. І.');
  if (!location.ok || !person.ok) throw new Error('seed: reference');

  const item = await inventory.create({
    inventoryNumber: '10-000-001', name: 'Ноутбук', unit: 'шт',
    unitPriceMinor: 2_500_00, bookId: null, sheet: null,
  });
  if (!item.ok) throw new Error('seed: inventory');

  const incomingTypeId = 'initial-balance';
  const destination = { locationId: location.value.id, personId: person.value.id };

  const posted = await operations.execute({
    operationTypeId: incomingTypeId, state: 'POSTED', operationDate: '2026-08-10',
    note: 'надходження', documentId: null, source: null, destination,
    lines: [{ inventoryItemId: item.value.id, quantityMilli: 5_000 }],
  });
  if (!posted.ok) throw new Error(`seed: post ${posted.error.code}`);

  const draft = await operations.execute({
    operationTypeId: incomingTypeId, state: 'DRAFT', operationDate: '2026-08-12',
    note: null, documentId: null, source: null, destination,
    lines: [{ inventoryItemId: item.value.id, quantityMilli: 1_000 }],
  });
  if (!draft.ok) throw new Error('seed: draft');

  return {
    queries: new SqliteOperationQueries(sqlite),
    itemId: item.value.id,
    locationName: location.value.name,
    personName: person.value.name,
    postedId: posted.value.id,
    draftId: draft.value.id,
    incomingTypeId,
  };
}

describe('SqliteOperationQueries.list', () => {
  it('віддає обидві операції, найновіша дата першою', async () => {
    const { queries } = await seed(openTestDatabase());
    const page = await queries.list({ state: 'ALL', limit: 50, offset: 0 });
    expect(page.total).toBe(2);
    expect(page.items.map((row) => row.operationDate)).toEqual(['2026-08-12', '2026-08-10']);
  });

  it('несе кількість позицій і назву типу, але не рядки майна', async () => {
    const { queries } = await seed(openTestDatabase());
    const page = await queries.list({ state: 'POSTED', limit: 50, offset: 0 });
    expect(page.items).toHaveLength(1);
    expect(page.items[0].lineCount).toBe(1);
    expect(page.items[0].operationTypeName).toBe('Початковий залишок');
    expect(page.items[0]).not.toHaveProperty('lines');
  });

  it('фільтрує за станом', async () => {
    const { queries, draftId } = await seed(openTestDatabase());
    const page = await queries.list({ state: 'DRAFT', limit: 50, offset: 0 });
    expect(page.items.map((row) => row.id)).toEqual([draftId]);
  });

  it('фільтрує за діапазоном дат включно', async () => {
    const { queries, postedId } = await seed(openTestDatabase());
    const page = await queries.list({ state: 'ALL', dateFrom: '2026-08-10', dateTo: '2026-08-10', limit: 50, offset: 0 });
    expect(page.items.map((row) => row.id)).toEqual([postedId]);
  });

  it('фільтрує за типом операції', async () => {
    const { queries, incomingTypeId } = await seed(openTestDatabase());
    const matching = await queries.list({ state: 'ALL', operationTypeId: incomingTypeId, limit: 50, offset: 0 });
    const other = await queries.list({ state: 'ALL', operationTypeId: 'write-off', limit: 50, offset: 0 });
    expect(matching.total).toBe(2);
    expect(other.total).toBe(0);
  });

  it('editedOnly відбирає лише операції з датою редагування', async () => {
    const { queries } = await seed(openTestDatabase());
    const page = await queries.list({ state: 'ALL', editedOnly: true, limit: 50, offset: 0 });
    expect(page.total).toBe(0);
  });

  it('несе назви місця й особи отримувача', async () => {
    const { queries, locationName, personName } = await seed(openTestDatabase());
    const page = await queries.list({ state: 'POSTED', limit: 50, offset: 0 });
    expect(page.items[0].destinationLocationName).toBe(locationName);
    expect(page.items[0].destinationPersonName).toBe(personName);
    expect(page.items[0].sourceLocationName).toBeNull();
  });
});
```

Перед запуском звірити з `src/infrastructure/database/create-schema.ts`, що початковий тип операції справді має `id = 'initial-balance'` і назву «Початковий залишок»; якщо ні — виправити константи в тесті на фактичні.

- [ ] **Step 2: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/integration/operation-queries.test.ts`
Expected: FAIL — `Failed to resolve import ".../sqlite-operation-queries"`.

- [ ] **Step 3: Реалізувати `list`**

Створити `src/infrastructure/database/sqlite-operation-queries.ts`:

```ts
import type BetterSqlite3 from 'better-sqlite3';
import { CatalogQueryError, type Page } from '../../application/ports/catalog-repositories';
import type {
  OperationCardDto,
  OperationJournalQuery,
  OperationJournalRowDto,
  OperationQueryRepository,
} from '../../application/ports/operation-queries';

const journalSelect = `
  SELECT
    operations.id,
    operations.operation_type_id AS operationTypeId,
    operation_types.name AS operationTypeName,
    operation_types.primitive,
    operations.state,
    operations.operation_date AS operationDate,
    operations.document_id AS documentId,
    documents.number AS documentNumber,
    document_types.name AS documentTypeName,
    source_location.name AS sourceLocationName,
    source_person.name AS sourcePersonName,
    destination_location.name AS destinationLocationName,
    destination_person.name AS destinationPersonName,
    operations.edited_at AS editedAt,
    (SELECT COUNT(*) FROM operation_lines WHERE operation_lines.operation_id = operations.id) AS lineCount
  FROM operations
  JOIN operation_types ON operation_types.id = operations.operation_type_id
  LEFT JOIN documents ON documents.id = operations.document_id
  LEFT JOIN document_types ON document_types.id = documents.document_type_id
  LEFT JOIN locations AS source_location ON source_location.id = operations.source_location_id
  LEFT JOIN responsible_people AS source_person ON source_person.id = operations.source_person_id
  LEFT JOIN locations AS destination_location ON destination_location.id = operations.destination_location_id
  LEFT JOIN responsible_people AS destination_person ON destination_person.id = operations.destination_person_id
`;

/** Лише читання: жодного INSERT, UPDATE чи транзакції в цьому файлі. */
export class SqliteOperationQueries implements OperationQueryRepository {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public async list(
    query: OperationJournalQuery,
  ): Promise<Page<OperationJournalRowDto>> {
    try {
      const parameters: unknown[] = [];
      const clauses: string[] = [];
      if (query.state === 'DRAFT' || query.state === 'POSTED') {
        clauses.push('operations.state = ?');
        parameters.push(query.state);
      }
      if (query.operationTypeId) {
        clauses.push('operations.operation_type_id = ?');
        parameters.push(query.operationTypeId);
      }
      if (query.dateFrom) {
        clauses.push('operations.operation_date >= ?');
        parameters.push(query.dateFrom);
      }
      if (query.dateTo) {
        clauses.push('operations.operation_date <= ?');
        parameters.push(query.dateTo);
      }
      if (query.editedOnly) {
        clauses.push('operations.edited_at IS NOT NULL');
      }
      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const total = this.sqlite
        .prepare(`SELECT COUNT(*) AS count FROM operations ${where}`)
        .get(...parameters) as { count: number };
      const rows = this.sqlite
        .prepare(
          `${journalSelect}
           ${where}
           ORDER BY operations.operation_date DESC, operations.created_at DESC, operations.id
           LIMIT ? OFFSET ?`,
        )
        .all(...parameters, query.limit, query.offset) as OperationJournalRowDto[];
      return {
        items: rows,
        total: total.count,
        limit: query.limit ?? 50,
        offset: query.offset ?? 0,
      };
    } catch {
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати журнал операцій',
      );
    }
  }

  public async getCard(operationId: string): Promise<OperationCardDto | null> {
    void operationId;
    throw new Error('not implemented');
  }
}
```

Примітка про `${where}` у `COUNT`: він посилається лише на стовпці `operations`, тому приєднання в підрахунку не потрібні — на відміну від списку документів, де фільтр завершеності живе в приєднаній таблиці.

- [ ] **Step 4: Запустити тести журналу — мають пройти**

Run: `pnpm vitest run tests/integration/operation-queries.test.ts -t "SqliteOperationQueries.list"`
Expected: PASS (7 тестів).

- [ ] **Step 5: Коміт**

```bash
git add src/infrastructure/database/sqlite-operation-queries.ts tests/integration/operation-queries.test.ts
git commit -m "feat(operations): read the operation journal with filters in one query"
```

---

## Task 4: `SqliteOperationQueries.getCard` — картка з поточними залишками

**Files:**
- Modify: `src/infrastructure/database/sqlite-operation-queries.ts`
- Test: `tests/integration/operation-queries.test.ts` (додати блок)

**Interfaces:**
- Consumes: `OperationCardDto`, `OperationCardLineDto` (Task 2); `journalSelect` (Task 3).
- Produces: `SqliteOperationQueries.getCard(operationId): Promise<OperationCardDto | null>`.

- [ ] **Step 1: Написати падаючий тест**

Додати в кінець `tests/integration/operation-queries.test.ts`:

```ts
describe('SqliteOperationQueries.getCard', () => {
  it('віддає null для невідомої операції', async () => {
    const { queries } = await seed(openTestDatabase());
    await expect(queries.getCard('missing')).resolves.toBeNull();
  });

  it('несе рядки з номером, найменуванням і одиницею', async () => {
    const { queries, postedId, itemId } = await seed(openTestDatabase());
    const card = await queries.getCard(postedId);
    expect(card?.lines).toEqual([
      expect.objectContaining({
        inventoryItemId: itemId,
        inventoryNumber: '10-000-001',
        inventoryName: 'Ноутбук',
        unit: 'шт',
        quantityMilli: 5_000,
      }),
    ]);
  });

  it('НАДХОДЖЕННЯ: залишок отримувача поточний, залишок джерела — null', async () => {
    const { queries, postedId } = await seed(openTestDatabase());
    const card = await queries.getCard(postedId);
    expect(card?.lines[0].destinationBalanceMilli).toBe(5_000);
    expect(card?.lines[0].sourceBalanceMilli).toBeNull();
  });

  it('чернетка не має впливу на залишок, але залишок отримувача все одно поточний', async () => {
    const { queries, draftId } = await seed(openTestDatabase());
    const card = await queries.getCard(draftId);
    expect(card?.state).toBe('DRAFT');
    expect(card?.lines[0].destinationBalanceMilli).toBe(5_000);
  });

  it('відсутній рядок залишку читається як нуль, не як null', async () => {
    const context = openTestDatabase();
    const { queries, postedId } = await seed(context);
    context.sqlite.prepare('DELETE FROM balances').run();
    const card = await queries.getCard(postedId);
    expect(card?.lines[0].destinationBalanceMilli).toBe(0);
  });
});
```

- [ ] **Step 2: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/integration/operation-queries.test.ts -t "getCard"`
Expected: FAIL — `not implemented`.

- [ ] **Step 3: Реалізувати `getCard`**

Замінити тіло `getCard` у `src/infrastructure/database/sqlite-operation-queries.ts`:

```ts
  public async getCard(operationId: string): Promise<OperationCardDto | null> {
    try {
      const header = this.sqlite
        .prepare(
          `${journalSelect}
           WHERE operations.id = ?`,
        )
        .get(operationId) as (OperationJournalRowDto & {
          readonly note: string | null;
          readonly createdAt: string;
          readonly updatedAt: string;
        }) | undefined;
      if (!header) {
        return null;
      }
      const detail = this.sqlite
        .prepare(
          `SELECT operations.note,
                  operations.source_location_id AS sourceLocationId,
                  operations.source_person_id AS sourcePersonId,
                  operations.destination_location_id AS destinationLocationId,
                  operations.destination_person_id AS destinationPersonId,
                  operations.created_at AS createdAt,
                  operations.updated_at AS updatedAt
           FROM operations
           WHERE operations.id = ?`,
        )
        .get(operationId) as {
          readonly note: string | null;
          readonly sourceLocationId: string | null;
          readonly sourcePersonId: string | null;
          readonly destinationLocationId: string | null;
          readonly destinationPersonId: string | null;
          readonly createdAt: string;
          readonly updatedAt: string;
        };
      return {
        id: header.id,
        operationTypeId: header.operationTypeId,
        operationTypeName: header.operationTypeName,
        primitive: header.primitive,
        state: header.state,
        operationDate: header.operationDate,
        note: detail.note,
        documentId: header.documentId,
        documentNumber: header.documentNumber,
        documentTypeName: header.documentTypeName,
        sourceLocationName: header.sourceLocationName,
        sourcePersonName: header.sourcePersonName,
        destinationLocationName: header.destinationLocationName,
        destinationPersonName: header.destinationPersonName,
        lines: this.readCardLines(operationId, detail),
        editedAt: header.editedAt,
        createdAt: detail.createdAt,
        updatedAt: detail.updatedAt,
      };
    } catch (error) {
      if (error instanceof CatalogQueryError) {
        throw error;
      }
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати картку операції',
      );
    }
  }

  /**
   * Поточний залишок за комбінацією «номер + місце + особа» — те саме, що
   * бачить проєкція. `COALESCE` дає нуль там, де рядка залишку немає: нуль і
   * «немає рядка» — це той самий стан обліку.
   */
  private readCardLines(
    operationId: string,
    holders: {
      readonly sourceLocationId: string | null;
      readonly sourcePersonId: string | null;
      readonly destinationLocationId: string | null;
      readonly destinationPersonId: string | null;
    },
  ): readonly OperationCardLineDto[] {
    const rows = this.sqlite
      .prepare(
        `SELECT operation_lines.inventory_item_id AS inventoryItemId,
                inventory_items.inventory_number AS inventoryNumber,
                inventory_items.name AS inventoryName,
                inventory_items.unit,
                operation_lines.quantity_milli AS quantityMilli
         FROM operation_lines
         JOIN inventory_items ON inventory_items.id = operation_lines.inventory_item_id
         WHERE operation_lines.operation_id = ?
         ORDER BY operation_lines.created_at, operation_lines.id`,
      )
      .all(operationId) as {
        readonly inventoryItemId: string;
        readonly inventoryNumber: string;
        readonly inventoryName: string;
        readonly unit: string;
        readonly quantityMilli: number;
      }[];

    return rows.map((row) => ({
      ...row,
      sourceBalanceMilli: this.readBalance(
        row.inventoryItemId,
        holders.sourceLocationId,
        holders.sourcePersonId,
      ),
      destinationBalanceMilli: this.readBalance(
        row.inventoryItemId,
        holders.destinationLocationId,
        holders.destinationPersonId,
      ),
    }));
  }

  private readBalance(
    inventoryItemId: string,
    locationId: string | null,
    personId: string | null,
  ): number | null {
    if (locationId === null) {
      return null;
    }
    const row = this.sqlite
      .prepare(
        `SELECT COALESCE(SUM(quantity_milli), 0) AS quantityMilli
         FROM balances
         WHERE inventory_item_id = ?
           AND location_id = ?
           AND responsible_person_id IS ?`,
      )
      .get(inventoryItemId, locationId, personId) as { quantityMilli: number };
    return row.quantityMilli;
  }
```

`IS ?` замість `= ?` — навмисно: `responsible_person_id` буває `NULL` (§4.4 дозволяє порожню особу), і `= NULL` у SQLite не дає збігу ніколи.

- [ ] **Step 4: Запустити тести картки — мають пройти**

Run: `pnpm vitest run tests/integration/operation-queries.test.ts`
Expected: PASS (12 тестів).

- [ ] **Step 5: Коміт**

```bash
git add src/infrastructure/database/sqlite-operation-queries.ts tests/integration/operation-queries.test.ts
git commit -m "feat(operations): read an operation card with current holder balances"
```

---

## Task 5: два канали IPC

**Files:**
- Modify: `src/shared/schemas.ts`
- Modify: `src/shared/ipc/channels.ts`
- Modify: `src/shared/contracts.ts` (`AccountingApi.operations`)
- Modify: `src/preload/accounting-api.ts`
- Modify: `src/main/register-ipc.ts`
- Modify: `src/main/composition-root.ts`
- Test: `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: `ViewOperations` (Task 2), `SqliteOperationQueries` (Task 3–4), `OperationJournalRowDto`/`OperationCardDto` з контрактів (Task 2).
- Produces: канали `accounting:operations:list` і `accounting:operations:get-card`; `operationJournalRequestSchema` і тип `OperationJournalRequest`; методи `window.accountingApi.operations.list(request)` та `.getCard(id)`.

- [ ] **Step 1: Написати падаючий тест**

Прочитати `tests/integration/ipc-handlers.test.ts`, знайти, як там будуються `services`, `registrar` і перевірка недовіреного відправника, і додати за тим самим зразком:

```ts
  it('журнал операцій відхиляє недовіреного відправника', async () => {
    const handler = handlerFor(ipcChannels.operationList);
    const result = await handler(untrustedEvent, { state: 'ALL' });
    expect(result).toEqual({ ok: false, error: { code: 'UNAUTHORIZED_IPC_SENDER', message: 'Запит надійшов із недозволеного контексту' } });
  });

  it('журнал операцій відхиляє невідоме поле запиту', async () => {
    const handler = handlerFor(ipcChannels.operationList);
    const result = await handler(trustedEvent, { state: 'ALL', query: 'щось' });
    expect(result).toEqual({ ok: false, error: { code: 'INVALID_REQUEST', message: 'Некоректні дані запиту' } });
  });

  it('журнал операцій віддає сторінку', async () => {
    const handler = handlerFor(ipcChannels.operationList);
    const result = await handler(trustedEvent, { state: 'ALL', limit: 20, offset: 0 });
    expect(result).toEqual({ ok: true, value: { items: [], total: 0, limit: 20, offset: 0 } });
  });

  it('картка операції віддає null для невідомого ідентифікатора', async () => {
    const handler = handlerFor(ipcChannels.operationGetCard);
    const result = await handler(trustedEvent, { id: 'missing' });
    expect(result).toEqual({ ok: true, value: null });
  });
```

У фейкові `services` цього тесту додати `operationQueries: { list: async () => ({ items: [], total: 0, limit: 20, offset: 0 }), getCard: async () => null }`.

- [ ] **Step 2: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts`
Expected: FAIL — `ipcChannels.operationList` не існує.

- [ ] **Step 3: Схема запиту**

У `src/shared/schemas.ts` після `operationBasisDocumentRequestSchema` додати:

```ts
// Пошукового рядка немає навмисно: операція не має власного номера чи назви,
// за якими її шукають (§8.3). Стан тризначний — журнал є єдиним місцем, де
// видно чернетку, тож «усі» є дефолтом, а не «проведені».
export const operationJournalRequestSchema = z.strictObject({
  operationTypeId: identifierSchema.optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  state: z.enum(['DRAFT', 'POSTED', 'ALL']).optional(),
  editedOnly: z.boolean().optional(),
  limit: pageLimitSchema,
  offset: pageOffsetSchema,
});
```

Знайти в кінці файла блок експортованих типів запитів (`export type OperationPostRequest = z.infer<…>` тощо) і додати поруч:

```ts
export type OperationJournalRequest = z.infer<typeof operationJournalRequestSchema>;
```

- [ ] **Step 4: Канали**

У `src/shared/ipc/channels.ts` після `operationSetBasisDocument` додати:

```ts
  operationList: 'accounting:operations:list',
  operationGetCard: 'accounting:operations:get-card',
```

- [ ] **Step 5: Контракт preload**

У `src/shared/contracts.ts`, у `AccountingApi['operations']`, додати два рядки й імпорт `OperationJournalRequest` зі `./schemas`:

```ts
    list(request: OperationJournalRequest): Promise<Result<PageDto<OperationJournalRowDto>>>;
    getCard(id: string): Promise<Result<OperationCardDto | null>>;
```

У `src/preload/accounting-api.ts`, у `operationCapabilities`, додати:

```ts
    list: (request) => call(ipcChannels.operationList, request),
    getCard: (id) => call(ipcChannels.operationGetCard, { id }),
```

- [ ] **Step 6: Обробники в main**

У `src/main/register-ipc.ts`:

- додати імпорт `import type { ViewOperations } from '../application/use-cases/operations/view-operations';`
- додати `operationJournalRequestSchema` у список імпортів зі `../shared/schemas`
- додати в `IpcServices`:

```ts
  operationQueries: Pick<ViewOperations, 'list' | 'getCard'>;
```

- у `registerHandlers` додати `operationQueries` у деструктуризацію `input.services` і зареєструвати два канали поруч із рештою операційних:

```ts
  register(input, { channel: ipcChannels.operationList, schema: operationJournalRequestSchema, invoke: (request) => operationQueries.list(request) });
  register(input, { channel: ipcChannels.operationGetCard, schema: identifierRequestSchema, invoke: ({ id }) => operationQueries.getCard(id) });
```

`mapValue` тут немає навмисно: читання не повертає `Result` застосункового рівня, а кидає `CatalogQueryError`, який `secureHandler` уже перетворює на публічну відмову — рівно як `inventorySearch` і `documentList`.

- [ ] **Step 7: Композиційний корінь**

У `src/main/composition-root.ts`:

```ts
import { ViewOperations } from '../application/use-cases/operations/view-operations';
import { SqliteOperationQueries } from '../infrastructure/database/sqlite-operation-queries';
```

і всередині `createIpcServices`, у поверненому об'єкті, поруч із `operations`:

```ts
    operationQueries: new ViewOperations(new SqliteOperationQueries(sqlite)),
```

- [ ] **Step 8: Запустити тести й гейт**

Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts`
Expected: PASS.

Run: `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .`
Expected: чисто.

- [ ] **Step 9: Коміт**

```bash
git add src/shared src/preload src/main tests/integration/ipc-handlers.test.ts
git commit -m "feat(ipc): add validated operations list and get-card channels"
```

---

## Task 6: спільний `invoke-accounting-api` у `renderer/lib`

Запис техборгу `docs/status.md` §6: `RendererError`/`invokeXApi` дублюється в шести `api/` фіч, `publicErrorOf` — у трьох модулях. Ця задача створює спільний модуль і покриває його тестом; задачі 7 і 8 переводять на нього наявні фічі.

**Files:**
- Create: `src/renderer/lib/invoke-accounting-api.ts`
- Test: `tests/renderer/invoke-accounting-api.test.ts`

**Interfaces:**
- Consumes: `PublicError`, `Result` з `src/shared/contracts.ts`.
- Produces: `class RendererError extends Error` з полем `publicError: PublicError`; `invokeAccountingApi<Value>(operation: () => Promise<Result<Value>>, failureMessage: string): Promise<Value>`; `publicErrorOf(error: Error | null, failureMessage: string): PublicError | null`.

Модуль лежить у корені `renderer/lib` поруч із `navigation-item.ts`, а не в теці `api/`: це один файл з однією відповідальністю, і `CLAUDE.md` вимагає імені за призначенням, а не збірної теки.

- [ ] **Step 1: Написати падаючий тест**

Створити `tests/renderer/invoke-accounting-api.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { PublicError, Result } from '../../src/shared/contracts';
import {
  invokeAccountingApi,
  publicErrorOf,
  RendererError,
} from '../../src/renderer/lib/invoke-accounting-api';

const refusal: PublicError = { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' };

describe('invokeAccountingApi', () => {
  it('розгортає успішний результат', async () => {
    const value = await invokeAccountingApi(
      async (): Promise<Result<number>> => ({ ok: true, value: 42 }),
      'запасне повідомлення',
    );
    expect(value).toBe(42);
  });

  it('кидає RendererError із публічною відмовою', async () => {
    await expect(
      invokeAccountingApi(
        async (): Promise<Result<number>> => ({ ok: false, error: refusal }),
        'запасне повідомлення',
      ),
    ).rejects.toMatchObject({ publicError: refusal, message: 'Сховище недоступне' });
  });

  it('перетворює несподіваний виняток на INTERNAL_ERROR із запасним повідомленням', async () => {
    await expect(
      invokeAccountingApi(async () => {
        throw new TypeError('bridge is gone');
      }, 'Не вдалося завантажити журнал'),
    ).rejects.toMatchObject({
      publicError: { code: 'INTERNAL_ERROR', message: 'Не вдалося завантажити журнал' },
    });
  });

  it('не загортає повторно власну помилку', async () => {
    const thrown = new RendererError(refusal);
    await expect(
      invokeAccountingApi(async () => {
        throw thrown;
      }, 'запасне повідомлення'),
    ).rejects.toBe(thrown);
  });
});

describe('publicErrorOf', () => {
  it('null для відсутньої помилки', () => {
    expect(publicErrorOf(null, 'запасне повідомлення')).toBeNull();
  });

  it('віддає публічну відмову RendererError як є', () => {
    expect(publicErrorOf(new RendererError(refusal), 'запасне повідомлення')).toEqual(refusal);
  });

  it('чужа помилка стає INTERNAL_ERROR із запасним повідомленням', () => {
    expect(publicErrorOf(new Error('boom'), 'Не вдалося зберегти')).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'Не вдалося зберегти',
    });
  });
});
```

- [ ] **Step 2: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/renderer/invoke-accounting-api.test.ts`
Expected: FAIL — `Failed to resolve import ".../invoke-accounting-api"`.

- [ ] **Step 3: Реалізувати модуль**

`src/renderer/lib/invoke-accounting-api.ts`:

```ts
import type { PublicError, Result } from '../../shared/contracts';

/**
 * Типізована помилка виклику `window.accountingApi`. Одна на весь рендерер:
 * шість фіч мали дослівну копію цього класу, і жодна не залежала від того,
 * чия саме копія прилетіла — вони читали лише `publicError`.
 */
export class RendererError extends Error {
  public constructor(readonly publicError: PublicError) {
    super(publicError.message);
    this.name = 'RendererError';
  }
}

/**
 * Перетворює `Result` межі IPC на значення або кинуту `RendererError`, щоб
 * TanStack Query бачила звичайну відмову проміса. `failureMessage` описує сам
 * виклик і показується лише тоді, коли до нас дійшов виняток без публічної
 * відмови — тобто збій самого мосту, а не відмова застосунку.
 */
export async function invokeAccountingApi<Value>(
  operation: () => Promise<Result<Value>>,
  failureMessage: string,
): Promise<Value> {
  try {
    const result = await operation();
    if (!result.ok) {
      throw new RendererError(result.error);
    }
    return result.value;
  } catch (error) {
    if (error instanceof RendererError) {
      throw error;
    }
    throw new RendererError({ code: 'INTERNAL_ERROR', message: failureMessage });
  }
}

/**
 * Дістає з помилки мутації публічну відмову, щоб екран поставив її біля поля,
 * яке її виправляє (§9). Чужа помилка отримує стабільний код і запасне
 * повідомлення виклику.
 */
export function publicErrorOf(
  error: Error | null,
  failureMessage: string,
): PublicError | null {
  if (!error) {
    return null;
  }
  return error instanceof RendererError
    ? error.publicError
    : { code: 'INTERNAL_ERROR', message: failureMessage };
}
```

- [ ] **Step 4: Запустити тест — має пройти**

Run: `pnpm vitest run tests/renderer/invoke-accounting-api.test.ts`
Expected: PASS (7 тестів).

- [ ] **Step 5: Коміт**

```bash
git add src/renderer/lib/invoke-accounting-api.ts tests/renderer/invoke-accounting-api.test.ts
git commit -m "feat(renderer): add shared RendererError, invokeAccountingApi and publicErrorOf"
```

---

## Task 7: перевести фічі документів і майна на спільний хелпер

Механічна заміна: жодної зміни поведінки, гарантія — наявні тести цих двох фіч.

**Files:**
- Modify: `src/features/documents/api/document-api.ts`
- Modify: `src/features/documents/model/useDocumentCreation.ts`
- Modify: `src/features/documents/ui/BasisDocumentSelect.tsx`
- Modify: `src/features/documents/ui/DocumentForm.tsx`
- Modify: `src/features/documents/pages/DocumentsPage.tsx`
- Modify: `src/features/documents/pages/DocumentCardPage.tsx`
- Modify: `src/features/inventory/api/inventory-api.ts`
- Modify: `src/features/inventory/model/useInventoryCreation.ts`
- Modify: `src/features/inventory/ui/InventoryForm.tsx`
- Modify: `src/features/inventory/pages/InventoryPage.tsx`
- Modify: `src/features/inventory/pages/InventoryCardPage.tsx`
- Test: наявні `tests/renderer/document-*.test.tsx`, `tests/renderer/documents-page.test.tsx`, `tests/renderer/inventory-*.test.tsx`, `tests/renderer/basis-document-select.test.tsx`

**Interfaces:**
- Consumes: `RendererError`, `invokeAccountingApi`, `publicErrorOf` (Task 6).
- Produces: `DocumentsRendererError` та `InventoryRendererError` більше не існують; усі споживачі звужують на `RendererError`.

- [ ] **Step 1: Зафіксувати вихідний стан тестів**

Run: `pnpm vitest run tests/renderer`
Expected: PASS. Записати кількість тестів — після задачі вона має бути такою самою.

- [ ] **Step 2: Замінити хелпери в обох `api/` модулях**

У `src/features/documents/api/document-api.ts`: видалити `export class DocumentsRendererError` і `async function invokeDocumentApi`, додати імпорт

```ts
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';
```

і замінити всі виклики `invokeDocumentApi(` на `invokeAccountingApi(`.

Те саме в `src/features/inventory/api/inventory-api.ts`: видалити `InventoryRendererError`, `unwrapInventoryResult`, `invokeInventoryApi`; замінити виклики на `invokeAccountingApi(`.

- [ ] **Step 3: Замінити споживачів**

У кожному з дев'яти файлів-споживачів замінити імпорт класу помилки на

```ts
import { RendererError } from '../../../renderer/lib/invoke-accounting-api';
```

(глибина `../` — за фактичним розташуванням файла) і кожне `error instanceof DocumentsRendererError` / `error instanceof InventoryRendererError` на `error instanceof RendererError`.

У `src/features/documents/model/useDocumentCreation.ts` і `src/features/documents/ui/BasisDocumentSelect.tsx` видалити локальні `function publicErrorOf` і імпортувати спільну, передавши повідомлення явно:

```ts
import { publicErrorOf } from '../../../renderer/lib/invoke-accounting-api';
```

```ts
    saveFailure: publicErrorOf(create.error, 'Не вдалося створити документ'),
```

```ts
  const saveFailure = publicErrorOf(creation.error, 'Не вдалося створити документ');
```

У `src/features/inventory/model/useInventoryCreation.ts` видалити локальну `publicErrorOf` (її параметризований варіант уже збігається зі спільною сигнатурою) і прибрати імпорт `OperationsRendererError` з `../../operations`: обидві помилки тепер одного класу, тож перевірка `instanceof RendererError` покриває і мутацію картки, і мутацію проведення. Виклики лишаються як були:

```ts
    cardFailure: publicErrorOf(createInventory.error, 'Не вдалося створити картку майна'),
    postingFailure: publicErrorOf(postOperation.error, 'Не вдалося зберегти операцію'),
```

- [ ] **Step 4: Прогнати гейт і всі тести рендерера**

Run: `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .`
Expected: чисто. Будь-яка згадка видалених класів дасть помилку компіляції — це і є перевірка повноти заміни.

Run: `pnpm vitest run tests/renderer`
Expected: PASS, та сама кількість тестів, що й у кроці 1.

- [ ] **Step 5: Коміт**

```bash
git add src/features/documents src/features/inventory
git commit -m "refactor(renderer): move documents and inventory onto the shared RendererError helper"
```

---

## Task 8: перевести решту фіч на спільний хелпер

**Files:**
- Modify: `src/features/references/api/reference-api.ts`, `src/features/references/ui/ReferenceSelect.tsx`, `src/features/references/index.ts`
- Modify: `src/features/document-types/api/document-type-api.ts`, `src/features/document-types/index.ts`
- Modify: `src/features/operation-types/api/operation-type-api.ts`
- Modify: `src/features/operations/api/operation-api.ts`, `src/features/operations/index.ts`
- Test: наявні `tests/renderer/reference-*.test.tsx`, `tests/renderer/document-type-api.test.tsx`, `tests/renderer/operation-type-api.test.tsx`, `tests/renderer/operation-api.test.tsx`

**Interfaces:**
- Consumes: `RendererError`, `invokeAccountingApi` (Task 6).
- Produces: `ReferencesRendererError`, `DocumentTypesRendererError`, `OperationTypesRendererError`, `OperationsRendererError` більше не існують; `src/features/operations/index.ts` більше не експортує клас помилки; `src/features/references/index.ts` і `src/features/document-types/index.ts` теж.

- [ ] **Step 1: Замінити чотири копії**

У кожному з чотирьох `api/` модулів видалити локальний клас помилки й локальну обгортку, додати

```ts
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';
```

і замінити виклики обгортки на `invokeAccountingApi(`.

- [ ] **Step 2: Почистити публічні API фіч**

Прибрати експорти видалених класів із `src/features/references/index.ts`, `src/features/document-types/index.ts` і `src/features/operations/index.ts`. У `src/features/operations/index.ts` лишається:

```ts
// Фіча ще не має власного екрана (пункт 7a додає журнал і картку). Публічний API —
// мутація проведення, яку викликає майстер створення майна.
export { usePostOperationMutation } from './api/operation-api';
```

- [ ] **Step 3: Замінити споживачів**

`src/features/references/ui/ReferenceSelect.tsx` — єдиний споживач поза `api/`: замінити `instanceof ReferencesRendererError` на `instanceof RendererError` з відповідним імпортом.

- [ ] **Step 4: Гейт і тести**

Run: `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .`
Expected: чисто. Жодного `RendererError` з префіксом фічі в `src/` не лишилось:

Run: `grep -rn "class .*RendererError" src/`
Expected: єдиний збіг — `src/renderer/lib/invoke-accounting-api.ts`.

Run: `pnpm vitest run tests/renderer`
Expected: PASS.

- [ ] **Step 5: Коміт**

```bash
git add src/features
git commit -m "refactor(renderer): finish moving every feature onto the shared RendererError helper"
```

---

## Task 9: читальний API фічі операцій і експорт інвалідаторів

**Files:**
- Modify: `src/features/operations/api/operation-api.ts`
- Modify: `src/features/documents/index.ts`
- Modify: `src/features/inventory/index.ts`
- Test: `tests/renderer/operation-api.test.tsx`

**Interfaces:**
- Consumes: `invokeAccountingApi` (Task 6); `OperationJournalRowDto`, `OperationCardDto`, `PageDto` з контрактів (Task 2); `OperationJournalRequest` зі схем (Task 5).
- Produces: `useOperationJournalQuery(parameters: OperationJournalRequest)`, `useOperationCardQuery(operationId: string)`, `invalidateOperations(queryClient, operationId?)`, `useDeleteDraftOperationMutation(operationId)`, `useDeletePostedOperationMutation(operationId)`; `invalidateDocument` з `src/features/documents/index.ts`; `invalidateInventory` з `src/features/inventory/index.ts`.

- [ ] **Step 1: Написати падаючий тест**

Додати в `tests/renderer/operation-api.test.tsx` (структуру моку `window.accountingApi` і обгортку `QueryClientProvider` узяти з наявних тестів того самого файла):

```ts
  it('журнал повертає сторінку рядків', async () => {
    const list = vi.fn(async () => ok({ items: [journalRow], total: 1, limit: 20, offset: 0 }));
    installApi({ operations: { list } });
    const { result } = renderHook(() => useOperationJournalQuery({ state: 'ALL', limit: 20, offset: 0 }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.items).toEqual([journalRow]);
    expect(list).toHaveBeenCalledWith({ state: 'ALL', limit: 20, offset: 0 });
  });

  it('відмова журналу приходить як RendererError з публічним кодом', async () => {
    installApi({
      operations: {
        list: vi.fn(async () => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' } })),
      },
    });
    const { result } = renderHook(() => useOperationJournalQuery({ state: 'ALL', limit: 20, offset: 0 }), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(RendererError);
    expect(result.current.error?.message).toBe('Сховище недоступне');
  });

  it('картка операції повертає null для невідомого ідентифікатора', async () => {
    installApi({ operations: { getCard: vi.fn(async () => ok(null)) } });
    const { result } = renderHook(() => useOperationCardQuery('missing'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it('видалення чернетки викликає свій канал', async () => {
    const deleteDraft = vi.fn(async () => ok(undefined));
    installApi({ operations: { deleteDraft } });
    const { result } = renderHook(() => useDeleteDraftOperationMutation('operation-1'), { wrapper });
    await result.current.mutateAsync();
    expect(deleteDraft).toHaveBeenCalledWith('operation-1');
  });

  it('видалення проведеної викликає свій канал', async () => {
    const deletePosted = vi.fn(async () => ok(undefined));
    installApi({ operations: { deletePosted } });
    const { result } = renderHook(() => useDeletePostedOperationMutation('operation-1'), { wrapper });
    await result.current.mutateAsync();
    expect(deletePosted).toHaveBeenCalledWith('operation-1');
  });
```

Фікстура `journalRow` — повний `OperationJournalRowDto`:

```ts
const journalRow: OperationJournalRowDto = {
  id: 'operation-1', operationTypeId: 'initial-balance', operationTypeName: 'Початковий залишок',
  primitive: 'INCOMING', state: 'POSTED', operationDate: '2026-08-10',
  documentId: null, documentNumber: null, documentTypeName: null,
  sourceLocationName: null, sourcePersonName: null,
  destinationLocationName: 'Основний склад', destinationPersonName: 'Іваненко І. І.',
  lineCount: 2, editedAt: null,
};
```

- [ ] **Step 2: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/renderer/operation-api.test.tsx`
Expected: FAIL — `useOperationJournalQuery is not exported`.

- [ ] **Step 3: Розширити `src/features/operations/api/operation-api.ts`**

Додати до наявного файла (після переходу на спільний хелпер у задачі 8):

```ts
import {
  type QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  OperationCardDto,
  OperationJournalRowDto,
  PageDto,
  PostedOperationDto,
} from '../../../shared/contracts';
import type { OperationJournalRequest, OperationPostRequest } from '../../../shared/schemas';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

// Ієрархічні ключі, щоб інвалідація била в рівень: усі списки незалежно від
// фільтрів, або одна картка.
const operationKeys = {
  all: ['operations'] as const,
  lists: () => [...operationKeys.all, 'list'] as const,
  list: (parameters: OperationJournalRequest) => [...operationKeys.lists(), parameters] as const,
  details: () => [...operationKeys.all, 'detail'] as const,
  detail: (operationId: string) => [...operationKeys.details(), operationId] as const,
};

export function useOperationJournalQuery(parameters: OperationJournalRequest) {
  return useQuery(queryOptions({
    queryKey: operationKeys.list(parameters),
    queryFn: (): Promise<PageDto<OperationJournalRowDto>> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.list(parameters),
        'Не вдалося завантажити журнал операцій',
      ),
    retry: false,
  }));
}

export function useOperationCardQuery(operationId: string) {
  return useQuery(queryOptions({
    queryKey: operationKeys.detail(operationId),
    queryFn: (): Promise<OperationCardDto | null> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.getCard(operationId),
        'Не вдалося завантажити картку операції',
      ),
    retry: false,
  }));
}

export async function invalidateOperations(
  queryClient: QueryClient,
  operationId?: string,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: operationKeys.lists() }),
    ...(operationId
      ? [queryClient.invalidateQueries({ queryKey: operationKeys.detail(operationId) })]
      : []),
  ]);
}

export function useDeleteDraftOperationMutation(operationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.deleteDraft(operationId),
        'Не вдалося видалити чернетку операції',
      ),
    onSuccess: async () => invalidateOperations(queryClient, operationId),
    retry: false,
  });
}

export function useDeletePostedOperationMutation(operationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.deletePosted(operationId),
        'Не вдалося видалити проведену операцію',
      ),
    // Залишки й пов'язані документи належать іншим фічам; їхню інвалідацію
    // викликає екран, який знає, які саме картки зачепило (Task 15).
    onSuccess: async () => invalidateOperations(queryClient, operationId),
    retry: false,
  });
}
```

Коментар над `usePostOperationMutation` про «фіча ще не має власного запиту» більше не відповідає дійсності — замінити його на посилання на `invalidateOperations`.

- [ ] **Step 4: Відкрити інвалідатори чужих фіч**

У `src/features/documents/index.ts` додати:

```ts
// Видалення операції змінює перелік пов'язаних операцій на картці документа.
// Ключами документів володіє ця фіча, тож інвалідатор експортує саме вона
// (docs/rules/renderer.md §3a) — перший міжфічевий викликач з'явився в пункті 7a.
export { invalidateDocument } from './api/document-api';
```

У `src/features/inventory/index.ts` додати:

```ts
// Видалення проведеної операції змінює залишки й історію карток її рядків.
export { invalidateInventory } from './api/inventory-api';
```

У `document-api.ts` прибрати з коментаря над `documentKeys` фразу про відсутність міжфічевого викликача.

- [ ] **Step 5: Запустити тести — мають пройти**

Run: `pnpm vitest run tests/renderer/operation-api.test.tsx`
Expected: PASS.

- [ ] **Step 6: Коміт**

```bash
git add src/features/operations src/features/documents/index.ts src/features/documents/api/document-api.ts src/features/inventory/index.ts tests/renderer/operation-api.test.tsx
git commit -m "feat(operations): add journal and card queries plus delete mutations"
```

---

## Task 10: стан маршруту й нормалізація фільтрів журналу

**Files:**
- Create: `src/features/operations/model/operation-search-params.ts`
- Create: `src/features/operations/model/operation-list-filters.ts`
- Test: `tests/unit/operation-search-params.test.ts`
- Test: `tests/unit/operation-list-filters.test.ts`

**Interfaces:**
- Consumes: `OperationJournalRequest` зі схем (Task 5).
- Produces: `operationSearchParamsSchema`, тип `OperationSearchParams`; `OperationFilterValues`, `OperationFilterPatch`, `OperationFilterChip`, `OperationFilterChipNames`; функції `operationFiltersFromParams`, `operationJournalRequestFrom(params, offset)`, `operationFilterPatch(draft)`, `operationFilterChips(filters, names)`; константа `operationsPageSize = 20`.

- [ ] **Step 1: Написати падаючі тести**

`tests/unit/operation-search-params.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { operationSearchParamsSchema } from '../../src/features/operations/model/operation-search-params';

describe('operationSearchParamsSchema', () => {
  it('порожній маршрут дає першу сторінку без жодного фільтра', () => {
    expect(operationSearchParamsSchema.parse({})).toEqual({ page: 1 });
  });

  it('сміття у фільтрі стану ігнорується, а не ламає маршрут', () => {
    expect(operationSearchParamsSchema.parse({ state: 'МАЙЖЕ' }).state).toBeUndefined();
  });

  it('стан ALL у маршруті не зберігається: відсутність і є «усі»', () => {
    expect(operationSearchParamsSchema.parse({ state: 'ALL' }).state).toBeUndefined();
  });

  it('порожній рядок дати не є фільтром', () => {
    expect(operationSearchParamsSchema.parse({ dateFrom: '   ' }).dateFrom).toBeUndefined();
  });

  it('сторінка нижче одиниці повертається до першої', () => {
    expect(operationSearchParamsSchema.parse({ page: 0 }).page).toBe(1);
  });

  it('editedOnly читається з маршруту', () => {
    expect(operationSearchParamsSchema.parse({ editedOnly: true }).editedOnly).toBe(true);
  });
});
```

`tests/unit/operation-list-filters.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  operationFilterChips,
  operationFilterPatch,
  operationFiltersFromParams,
  operationJournalRequestFrom,
  type OperationFilterValues,
} from '../../src/features/operations/model/operation-list-filters';
import type { OperationSearchParams } from '../../src/features/operations/model/operation-search-params';

const emptyRoute: OperationSearchParams = { page: 1 };

const noNames = { operationTypeName: () => undefined };
const names = {
  operationTypeName: (id: string) => (id === 'initial-balance' ? 'Початковий залишок' : undefined),
};

const unset: OperationFilterValues = {
  operationTypeId: null,
  dateFrom: '',
  dateTo: '',
  state: null,
  editedOnly: false,
};

describe('operationFiltersFromParams', () => {
  it('порожній маршрут дає повністю незадану чернетку', () => {
    expect(operationFiltersFromParams(emptyRoute)).toEqual(unset);
  });
});

describe('operationJournalRequestFrom', () => {
  it('відсутній стан у маршруті стає ALL у запиті', () => {
    expect(operationJournalRequestFrom(emptyRoute, 0).state).toBe('ALL');
  });

  it('незаданий фільтр не потрапляє в запит як порожній рядок', () => {
    const request = operationJournalRequestFrom(emptyRoute, 0);
    expect(request).not.toHaveProperty('operationTypeId');
    expect(request).not.toHaveProperty('dateFrom');
    expect(request).not.toHaveProperty('editedOnly');
  });

  it('несе розмір сторінки й зсув', () => {
    const request = operationJournalRequestFrom(emptyRoute, 40);
    expect(request.limit).toBe(20);
    expect(request.offset).toBe(40);
  });

  it('задані фільтри доїжджають без змін', () => {
    const request = operationJournalRequestFrom(
      { page: 1, operationTypeId: 'initial-balance', dateFrom: '2026-08-01', state: 'DRAFT', editedOnly: true },
      0,
    );
    expect(request).toMatchObject({
      operationTypeId: 'initial-balance',
      dateFrom: '2026-08-01',
      state: 'DRAFT',
      editedOnly: true,
    });
  });
});

describe('operationFilterPatch', () => {
  it('порожні значення чернетки стають undefined, а не порожнім рядком', () => {
    expect(operationFilterPatch(unset)).toEqual({
      operationTypeId: undefined,
      dateFrom: undefined,
      dateTo: undefined,
      state: undefined,
      editedOnly: undefined,
    });
  });

  it('editedOnly=false не записується в маршрут', () => {
    expect(operationFilterPatch({ ...unset, editedOnly: false }).editedOnly).toBeUndefined();
    expect(operationFilterPatch({ ...unset, editedOnly: true }).editedOnly).toBe(true);
  });
});

describe('operationFilterChips', () => {
  it('без застосованих фільтрів чіпів немає', () => {
    expect(operationFilterChips(unset, names)).toEqual([]);
  });

  it('тип операції без відомої назви чіпа не дає', () => {
    expect(operationFilterChips({ ...unset, operationTypeId: 'initial-balance' }, noNames)).toEqual([]);
  });

  it('називає тип, стан, діапазон дат і ознаку редагування у сталому порядку', () => {
    const chips = operationFilterChips(
      {
        operationTypeId: 'initial-balance',
        dateFrom: '2026-08-01',
        dateTo: '2026-08-31',
        state: 'DRAFT',
        editedOnly: true,
      },
      names,
    );
    expect(chips.map((chip) => chip.label)).toEqual([
      'Тип: Початковий залишок',
      'Стан: Чернетки',
      'Дата: 01.08.2026 – 31.08.2026',
      'Лише редаговані',
    ]);
    expect(chips.map((chip) => chip.key)).toEqual([
      'operationTypeId',
      'state',
      'dateRange',
      'editedOnly',
    ]);
  });

  it('однобічний діапазон дат показує многокрапку', () => {
    expect(operationFilterChips({ ...unset, dateFrom: '2026-08-01' }, names)[0].label)
      .toBe('Дата: 01.08.2026 – …');
  });
});
```

- [ ] **Step 2: Запустити тести й переконатись, що вони падають**

Run: `pnpm vitest run tests/unit/operation-search-params.test.ts tests/unit/operation-list-filters.test.ts`
Expected: FAIL — обидва модулі не існують.

- [ ] **Step 3: Створити `src/features/operations/model/operation-search-params.ts`**

```ts
import { z } from 'zod';

function optionalFilterText() {
  return z.string().trim().min(1).optional().catch(undefined);
}

/**
 * Стан «усі» в маршруті не зберігається: відсутність фільтра і є «усі», тож
 * URL лишається коротким, а дефолт не доводиться повторювати у двох місцях.
 * `catch` скрізь — маршрут із зіпсованим параметром має відкритись, а не впасти.
 */
export const operationSearchParamsSchema = z.object({
  operationTypeId: optionalFilterText(),
  dateFrom: optionalFilterText(),
  dateTo: optionalFilterText(),
  state: z.enum(['DRAFT', 'POSTED']).optional().catch(undefined),
  editedOnly: z.boolean().optional().catch(undefined),
  page: z.coerce.number().int().positive().catch(1).default(1),
});

export type OperationSearchParams = z.infer<typeof operationSearchParamsSchema>;
```

- [ ] **Step 4: Створити `src/features/operations/model/operation-list-filters.ts`**

```ts
import type { OperationJournalRequest } from '../../../shared/schemas';
import type { OperationSearchParams } from './operation-search-params';

export const operationsPageSize = 20;

/**
 * Типізоване дзеркало полів фільтра з маршруту. Незаданий id — `null`, а не
 * `undefined`, щоб контрольований `Select` завжди мав визначене значення;
 * незадана дата — `''`, як того потребує `DatePicker.RangePicker`.
 */
export type OperationFilterValues = {
  readonly operationTypeId: string | null;
  readonly dateFrom: string;
  readonly dateTo: string;
  readonly state: 'DRAFT' | 'POSTED' | null;
  readonly editedOnly: boolean;
};

export type OperationFilterPatch = Pick<
  OperationSearchParams,
  'operationTypeId' | 'dateFrom' | 'dateTo' | 'state' | 'editedOnly'
>;

export type OperationFilterChip = {
  readonly key: string;
  readonly label: string;
};

/** `undefined` означає «назва ще невідома» — чіпа не буде, замість сирого id. */
export type OperationFilterChipNames = {
  readonly operationTypeName: (operationTypeId: string) => string | undefined;
};

const stateLabels = {
  DRAFT: 'Чернетки',
  POSTED: 'Проведені',
} as const satisfies Record<NonNullable<OperationFilterValues['state']>, string>;

export function operationFiltersFromParams(
  params: OperationSearchParams,
): OperationFilterValues {
  return {
    operationTypeId: params.operationTypeId ?? null,
    dateFrom: params.dateFrom ?? '',
    dateTo: params.dateTo ?? '',
    state: params.state ?? null,
    editedOnly: params.editedOnly === true,
  };
}

/** Розріджений запит: незаданий фільтр не їде на межу як `''` чи `null`. */
export function operationJournalRequestFrom(
  params: OperationSearchParams,
  offset: number,
): OperationJournalRequest {
  return {
    ...(params.operationTypeId ? { operationTypeId: params.operationTypeId } : {}),
    ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
    ...(params.dateTo ? { dateTo: params.dateTo } : {}),
    ...(params.editedOnly ? { editedOnly: true } : {}),
    // Відсутній стан у маршруті означає «усі» — єдине місце, де цей дефолт живе.
    state: params.state ?? 'ALL',
    limit: operationsPageSize,
    offset,
  };
}

function normalizedFilterValue(value: string | null): string | undefined {
  return value === null || value === '' ? undefined : value;
}

/** Перетворює чернетку шухляди на патч, який одна навігація вливає в маршрут. */
export function operationFilterPatch(draft: OperationFilterValues): OperationFilterPatch {
  return {
    operationTypeId: normalizedFilterValue(draft.operationTypeId),
    dateFrom: normalizedFilterValue(draft.dateFrom),
    dateTo: normalizedFilterValue(draft.dateTo),
    state: draft.state ?? undefined,
    editedOnly: draft.editedOnly ? true : undefined,
  };
}

function toDisplayDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}.${month}.${year}`;
}

/** По чіпу на застосований фільтр, у сталому порядку. */
export function operationFilterChips(
  filters: OperationFilterValues,
  names: OperationFilterChipNames,
): readonly OperationFilterChip[] {
  const chips: OperationFilterChip[] = [];

  if (filters.operationTypeId !== null) {
    const name = names.operationTypeName(filters.operationTypeId);
    if (name !== undefined) {
      chips.push({ key: 'operationTypeId', label: `Тип: ${name}` });
    }
  }

  if (filters.state !== null) {
    chips.push({ key: 'state', label: `Стан: ${stateLabels[filters.state]}` });
  }

  if (filters.dateFrom !== '' || filters.dateTo !== '') {
    const from = filters.dateFrom === '' ? '…' : toDisplayDate(filters.dateFrom);
    const to = filters.dateTo === '' ? '…' : toDisplayDate(filters.dateTo);
    chips.push({ key: 'dateRange', label: `Дата: ${from} – ${to}` });
  }

  if (filters.editedOnly) {
    chips.push({ key: 'editedOnly', label: 'Лише редаговані' });
  }

  return chips;
}
```

- [ ] **Step 5: Запустити тести — мають пройти**

Run: `pnpm vitest run tests/unit/operation-search-params.test.ts tests/unit/operation-list-filters.test.ts`
Expected: PASS.

- [ ] **Step 6: Коміт**

```bash
git add src/features/operations/model tests/unit/operation-search-params.test.ts tests/unit/operation-list-filters.test.ts
git commit -m "feat(operations): add journal route params and filter normalization"
```

---

## Task 11: наслідки видалення проведеної операції

Рішення 40: різниця «зараз → стане» рахується тут, у чистому модулі з тестами, а не в JSX. Авторитетна відмова при від'ємному залишку лишається за бекендом; це число існує, щоб користувач побачив наслідок **перед** підтвердженням (§7.3).

**Files:**
- Create: `src/features/operations/model/deletion-consequences.ts`
- Test: `tests/unit/deletion-consequences.test.ts`

**Interfaces:**
- Consumes: `OperationCardDto` з контрактів (Task 2).
- Produces: тип `BalanceConsequence`; функції `deletionConsequences(card): readonly BalanceConsequence[]` і `holderLabel(locationName, personName): string`.

- [ ] **Step 1: Написати падаючий тест**

`tests/unit/deletion-consequences.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { OperationCardDto } from '../../src/shared/contracts';
import { deletionConsequences, holderLabel } from '../../src/features/operations/model/deletion-consequences';

function card(overrides: Partial<OperationCardDto> = {}): OperationCardDto {
  return {
    id: 'operation-1',
    operationTypeId: 'initial-balance',
    operationTypeName: 'Початковий залишок',
    primitive: 'INCOMING',
    state: 'POSTED',
    operationDate: '2026-08-10',
    note: null,
    documentId: null,
    documentNumber: null,
    documentTypeName: null,
    sourceLocationName: null,
    sourcePersonName: null,
    destinationLocationName: 'Основний склад',
    destinationPersonName: 'Іваненко І. І.',
    lines: [
      {
        inventoryItemId: 'item-1',
        inventoryNumber: '10-000-001',
        inventoryName: 'Ноутбук',
        unit: 'шт',
        quantityMilli: 5_000,
        sourceBalanceMilli: null,
        destinationBalanceMilli: 12_000,
      },
    ],
    editedAt: null,
    createdAt: '2026-08-10T09:00:00.000Z',
    updatedAt: '2026-08-10T09:00:00.000Z',
    ...overrides,
  };
}

describe('holderLabel', () => {
  it('без особи показує саме місце', () => {
    expect(holderLabel('Основний склад', null)).toBe('Основний склад');
  });

  it('з особою показує обох', () => {
    expect(holderLabel('Основний склад', 'Іваненко І. І.')).toBe('Основний склад (Іваненко І. І.)');
  });

  it('відсутнє місце — прочерк, не порожнє', () => {
    expect(holderLabel(null, null)).toBe('—');
  });
});

describe('deletionConsequences', () => {
  it('чернетка не має наслідків для залишків', () => {
    expect(deletionConsequences(card({ state: 'DRAFT' }))).toEqual([]);
  });

  it('НАДХОДЖЕННЯ: видалення знімає кількість з отримувача', () => {
    const [consequence] = deletionConsequences(card());
    expect(consequence).toMatchObject({
      holder: 'DESTINATION',
      holderName: 'Основний склад (Іваненко І. І.)',
      currentMilli: 12_000,
      afterMilli: 7_000,
    });
  });

  it('ВИБУТТЯ: видалення повертає кількість джерелу', () => {
    const consequences = deletionConsequences(card({
      primitive: 'OUTGOING',
      sourceLocationName: 'Основний склад',
      sourcePersonName: null,
      destinationLocationName: null,
      destinationPersonName: null,
      lines: [{
        inventoryItemId: 'item-1', inventoryNumber: '10-000-001', inventoryName: 'Ноутбук',
        unit: 'шт', quantityMilli: 2_000, sourceBalanceMilli: 3_000, destinationBalanceMilli: null,
      }],
    }));
    expect(consequences).toEqual([expect.objectContaining({
      holder: 'SOURCE', holderName: 'Основний склад', currentMilli: 3_000, afterMilli: 5_000,
    })]);
  });

  it('ПЕРЕМІЩЕННЯ: два наслідки на рядок — джерелу повертається, отримувача зменшує', () => {
    const consequences = deletionConsequences(card({
      primitive: 'TRANSFER',
      sourceLocationName: 'Склад А',
      sourcePersonName: null,
      destinationLocationName: 'Склад Б',
      destinationPersonName: 'Петренко П. П.',
      lines: [{
        inventoryItemId: 'item-1', inventoryNumber: '10-000-001', inventoryName: 'Ноутбук',
        unit: 'шт', quantityMilli: 1_000, sourceBalanceMilli: 4_000, destinationBalanceMilli: 6_000,
      }],
    }));
    expect(consequences).toEqual([
      expect.objectContaining({ holder: 'SOURCE', holderName: 'Склад А', currentMilli: 4_000, afterMilli: 5_000 }),
      expect.objectContaining({ holder: 'DESTINATION', holderName: 'Склад Б (Петренко П. П.)', currentMilli: 6_000, afterMilli: 5_000 }),
    ]);
  });

  it('багаторядкова операція дає наслідок на кожен рядок', () => {
    const consequences = deletionConsequences(card({
      lines: [
        { inventoryItemId: 'item-1', inventoryNumber: '10-000-001', inventoryName: 'Ноутбук', unit: 'шт', quantityMilli: 1_000, sourceBalanceMilli: null, destinationBalanceMilli: 4_000 },
        { inventoryItemId: 'item-2', inventoryNumber: '10-000-002', inventoryName: 'Кабель', unit: 'м', quantityMilli: 2_500, sourceBalanceMilli: null, destinationBalanceMilli: 10_000 },
      ],
    }));
    expect(consequences.map((consequence) => consequence.afterMilli)).toEqual([3_000, 7_500]);
    expect(new Set(consequences.map((consequence) => consequence.key)).size).toBe(2);
  });

  it('від’ємний результат не ховається: його показують, і бекенд відмовить', () => {
    const [consequence] = deletionConsequences(card({
      lines: [{
        inventoryItemId: 'item-1', inventoryNumber: '10-000-001', inventoryName: 'Ноутбук',
        unit: 'шт', quantityMilli: 5_000, sourceBalanceMilli: null, destinationBalanceMilli: 2_000,
      }],
    }));
    expect(consequence.afterMilli).toBe(-3_000);
  });
});
```

- [ ] **Step 2: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/unit/deletion-consequences.test.ts`
Expected: FAIL — модуль не існує.

- [ ] **Step 3: Реалізувати `src/features/operations/model/deletion-consequences.ts`**

```ts
import type { OperationCardDto } from '../../../shared/contracts';

export type BalanceConsequence = {
  readonly key: string;
  readonly inventoryItemId: string;
  readonly inventoryNumber: string;
  readonly inventoryName: string;
  readonly unit: string;
  readonly holder: 'SOURCE' | 'DESTINATION';
  readonly holderName: string;
  readonly currentMilli: number;
  readonly afterMilli: number;
};

/** Місце й особа не мають власного екрана (§8), тому лишаються текстом. */
export function holderLabel(
  locationName: string | null,
  personName: string | null,
): string {
  if (locationName === null) {
    return '—';
  }
  return personName === null ? locationName : `${locationName} (${personName})`;
}

/**
 * §7.3: видалення проведеної операції прибирає її вплив на залишки. Вплив —
 * рівно зворотний до примітиву: НАДХОДЖЕННЯ додало отримувачу, тож видалення
 * віднімає; ВИБУТТЯ зняло з джерела, тож видалення повертає; ПЕРЕМІЩЕННЯ
 * зробило і те, і те. Бік, якого примітив не має, приходить у DTO як `null`,
 * тому вибір боків не потребує окремої гілки на кожен примітив.
 *
 * Арифметика цілочислена й повторює доменне правило заради швидкого зворотного
 * зв'язку (CLAUDE.md). Авторитетну перевірку від'ємного залишку виконує бекенд,
 * і від'ємний результат тут навмисно не ховається: саме він пояснює майбутню
 * відмову наперед, замість показати її після натискання.
 *
 * Чернетка не впливає на залишки (§6.2), тож наслідків не має взагалі.
 */
export function deletionConsequences(
  card: OperationCardDto,
): readonly BalanceConsequence[] {
  if (card.state !== 'POSTED') {
    return [];
  }

  const sourceName = holderLabel(card.sourceLocationName, card.sourcePersonName);
  const destinationName = holderLabel(
    card.destinationLocationName,
    card.destinationPersonName,
  );

  return card.lines.flatMap((line) => {
    const consequences: BalanceConsequence[] = [];
    const shared = {
      inventoryItemId: line.inventoryItemId,
      inventoryNumber: line.inventoryNumber,
      inventoryName: line.inventoryName,
      unit: line.unit,
    };

    if (line.sourceBalanceMilli !== null) {
      consequences.push({
        ...shared,
        key: `${line.inventoryItemId}:source`,
        holder: 'SOURCE',
        holderName: sourceName,
        currentMilli: line.sourceBalanceMilli,
        afterMilli: line.sourceBalanceMilli + line.quantityMilli,
      });
    }

    if (line.destinationBalanceMilli !== null) {
      consequences.push({
        ...shared,
        key: `${line.inventoryItemId}:destination`,
        holder: 'DESTINATION',
        holderName: destinationName,
        currentMilli: line.destinationBalanceMilli,
        afterMilli: line.destinationBalanceMilli - line.quantityMilli,
      });
    }

    return consequences;
  });
}
```

- [ ] **Step 4: Запустити тест — має пройти**

Run: `pnpm vitest run tests/unit/deletion-consequences.test.ts`
Expected: PASS (10 тестів).

- [ ] **Step 5: Коміт**

```bash
git add src/features/operations/model/deletion-consequences.ts tests/unit/deletion-consequences.test.ts
git commit -m "feat(operations): compute balance consequences of deleting a posted operation"
```

---

## Task 12: шухляда фільтрів і чіпи журналу

Третій споживач `FilterDrawer`/`FilterChips` — саме той, який передбачав брейншторм пункту 6.

**Files:**
- Create: `src/features/operations/ui/OperationFilterDrawer.tsx`
- Create: `src/features/operations/ui/OperationFilterChips.tsx`
- Test: `tests/renderer/operation-filter-drawer.test.tsx`

**Interfaces:**
- Consumes: `FilterDrawer`, `FilterChips` з `src/renderer/lib/components`; хук переліку типів операцій із `src/features/operation-types`; `OperationFilterValues`, `operationFilterChips` (Task 10).
- Produces: `OperationFilterDrawer({ filters, onApply })`, `OperationFilterChips({ filters, clearFilter, clearFilters })`.

Перед кодом прочитати `src/features/operation-types/index.ts` і звірити фактичне ім'я хука, що віддає перелік типів операцій (нижче він названий `useOperationTypes`); якщо воно інше — використати фактичне і в шухляді, і в чіпах.

- [ ] **Step 1: Написати падаючий тест**

`tests/renderer/operation-filter-drawer.test.tsx` — за зразком `tests/renderer/document-filter-drawer.test.tsx`: той самий пролог із `matchMedia`, `ResizeObserver` і `getComputedStyle`, той самий спосіб підставити `window.accountingApi` і обгорнути в `QueryClientProvider`.

```tsx
const unset = {
  operationTypeId: null,
  dateFrom: '',
  dateTo: '',
  state: null,
  editedOnly: false,
} as const;

it('засіває чернетку із застосованих фільтрів при відкритті, а не ефектом', async () => {
  render(<OperationFilterDrawer filters={{ ...unset, state: 'DRAFT' }} onApply={vi.fn()} />, { wrapper });
  await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));
  expect(await screen.findByLabelText('Стан')).toHaveTextContent('Чернетки');
});

it('«Застосувати» віддає цілу чернетку одним викликом', async () => {
  const onApply = vi.fn();
  render(<OperationFilterDrawer filters={unset} onApply={onApply} />, { wrapper });
  await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));
  await userEvent.click(await screen.findByLabelText('Лише редаговані'));
  await userEvent.click(screen.getByRole('button', { name: 'Застосувати' }));
  expect(onApply).toHaveBeenCalledTimes(1);
  expect(onApply).toHaveBeenCalledWith({ ...unset, editedOnly: true });
});

it('«Скасувати» не застосовує нічого', async () => {
  const onApply = vi.fn();
  render(<OperationFilterDrawer filters={unset} onApply={onApply} />, { wrapper });
  await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));
  await userEvent.click(await screen.findByLabelText('Лише редаговані'));
  await userEvent.click(screen.getByRole('button', { name: 'Скасувати' }));
  expect(onApply).not.toHaveBeenCalled();
});

it('деактивований тип операції лишається в переліку: його історію треба бачити', async () => {
  render(<OperationFilterDrawer filters={unset} onApply={vi.fn()} />, { wrapper });
  await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));
  await userEvent.click(await screen.findByLabelText('Тип операції'));
  expect(await screen.findByText('Списання (архівний)')).toBeVisible();
});
```

В останньому тесті фікстура типів містить один активний і один деактивований запис; підпис «(архівний)» додає сама шухляда, тож перевірка одночасно ловить і присутність запису, і його позначення. Точні підписи кнопок шухляди («Фільтри», «Застосувати», «Скасувати») звірити з `src/renderer/lib/components/FilterDrawer/FilterDrawer.tsx` і виправити тест під фактичні, якщо вони інші.

- [ ] **Step 2: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/renderer/operation-filter-drawer.test.tsx`
Expected: FAIL — компонента не існує.

- [ ] **Step 3: Створити `src/features/operations/ui/OperationFilterDrawer.tsx`**

```tsx
import { Alert, DatePicker, Select, Space, Switch, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { FilterDrawer } from '../../../renderer/lib/components';
import { useOperationTypes } from '../../operation-types';
import type { OperationFilterValues } from '../model/operation-list-filters';

const filterDateFormat = 'YYYY-MM-DD';
const fieldWidth = { width: '100%' };

function toDateValue(value: string): Dayjs | null {
  return value === '' ? null : dayjs(value, filterDateFormat);
}

function toFilterDate(value: Dayjs | null): string {
  return value === null ? '' : value.format(filterDateFormat);
}

// Застосовані фільтри — стан маршруту, яким володіє `useOperationJournal`.
// Шухляда редагує лише власну чернетку й віддає її нагору однією подією
// (docs/rules/renderer.md §2, §6b), а не навігує полем за полем.
type OperationFilterDrawerProps = {
  readonly filters: OperationFilterValues;
  readonly onApply: (next: OperationFilterValues) => void;
};

export function OperationFilterDrawer({ filters, onApply }: OperationFilterDrawerProps) {
  const [draft, setDraft] = useState<OperationFilterValues>(filters);
  const operationTypes = useOperationTypes();

  function handleOpen(): void {
    // Синхронне засівання при відкритті — саме те, заради чого чернетка існує.
    // Ефект-синхронізатор зробив би шухляду другим власником застосованих фільтрів.
    setDraft(filters);
  }

  return (
    <FilterDrawer
      title="Фільтри"
      onOpen={handleOpen}
      onApply={() => onApply(draft)}
      onCancel={() => undefined}
    >
      <Space orientation="vertical" size="middle" style={fieldWidth}>
        {operationTypes.isError ? (
          <Alert
            type="error"
            showIcon
            title={operationTypes.error?.message ?? 'Не вдалося завантажити типи операцій'}
          />
        ) : null}
        <Select
          aria-label="Тип операції"
          allowClear
          placeholder="Тип операції"
          style={fieldWidth}
          loading={operationTypes.isLoading}
          disabled={operationTypes.isError}
          // Деактивований тип теж обирається: він перестає пропонуватись у майстрі
          // (§5.1), але його історія лишається й має бути знайденною. Це та сама
          // навмисна відмінність фільтра від форми, що й у журналів реєстрації.
          options={(operationTypes.data ?? []).map((type) => ({
            value: type.id,
            label: type.isActive ? type.name : `${type.name} (архівний)`,
          }))}
          value={draft.operationTypeId}
          onChange={(value) => setDraft({ ...draft, operationTypeId: value ?? null })}
        />
        <Select
          aria-label="Стан"
          allowClear
          placeholder="Стан: усі"
          style={fieldWidth}
          value={draft.state}
          options={[
            { value: 'DRAFT', label: 'Чернетки' },
            { value: 'POSTED', label: 'Проведені' },
          ]}
          onChange={(value) => setDraft({ ...draft, state: value ?? null })}
        />
        <DatePicker.RangePicker
          style={fieldWidth}
          placeholder={['Дата з', 'Дата до']}
          format={filterDateFormat}
          value={[toDateValue(draft.dateFrom), toDateValue(draft.dateTo)]}
          onChange={(dates) =>
            setDraft({
              ...draft,
              dateFrom: toFilterDate(dates?.[0] ?? null),
              dateTo: toFilterDate(dates?.[1] ?? null),
            })
          }
        />
        <Space size="small">
          {/* Перемикач, а не тризначний вибір: «лише не редаговані» не має вжитку. */}
          <Switch
            aria-label="Лише редаговані"
            checked={draft.editedOnly}
            onChange={(checked) => setDraft({ ...draft, editedOnly: checked })}
          />
          <Typography.Text>Лише редаговані</Typography.Text>
        </Space>
      </Space>
    </FilterDrawer>
  );
}
```

Хук типів операцій має віддавати і деактивовані записи (`includeInactive: true`) — інакше фільтр не покаже архівний тип. Якщо наявний `useOperationTypes` цього не вміє, розширити його в фічі `operation-types` параметром, а не читати канал звідси.

- [ ] **Step 4: Створити `src/features/operations/ui/OperationFilterChips.tsx`**

```tsx
import { FilterChips } from '../../../renderer/lib/components';
import { useOperationTypes } from '../../operation-types';
import {
  operationFilterChips,
  type OperationFilterValues,
} from '../model/operation-list-filters';

// Чіпи читають маршрут, ніколи не чернетку шухляди (docs/rules/renderer.md §6b).
type OperationFilterChipsProps = {
  readonly filters: OperationFilterValues;
  readonly clearFilter: (key: keyof OperationFilterValues | 'dateRange') => void;
  readonly clearFilters: () => void;
};

export function OperationFilterChips({
  filters,
  clearFilter,
  clearFilters,
}: OperationFilterChipsProps) {
  const operationTypes = useOperationTypes();

  const chips = operationFilterChips(filters, {
    operationTypeName: (operationTypeId) =>
      operationTypes.data?.find((type) => type.id === operationTypeId)?.name,
  });

  return (
    <FilterChips
      chips={chips.map((chip) => ({
        ...chip,
        // `operationFilterChips` кеює чіпи рівно так, як їх чекає `clearFilter`;
        // приведення лише повертає той вужчий тип із навмисно простого `string`.
        onRemove: () => clearFilter(chip.key as keyof OperationFilterValues | 'dateRange'),
      }))}
      onClearAll={clearFilters}
    />
  );
}
```

- [ ] **Step 5: Запустити тест — має пройти**

Run: `pnpm vitest run tests/renderer/operation-filter-drawer.test.tsx`
Expected: PASS.

- [ ] **Step 6: Коміт**

```bash
git add src/features/operations/ui tests/renderer/operation-filter-drawer.test.tsx
git commit -m "feat(operations): add journal filter drawer and chips"
```

---

## Task 13: екран журналу

**Files:**
- Create: `src/features/operations/model/useOperationJournal.ts`
- Create: `src/features/operations/ui/OperationTable.tsx`
- Create: `src/features/operations/pages/OperationsPage.tsx`
- Create: `src/features/operations/routes.tsx`
- Modify: `src/features/operations/index.ts`
- Modify: `src/renderer/app/router.tsx`
- Modify: `src/renderer/app/ApplicationShell.tsx`
- Test: `tests/renderer/operations-page.test.tsx`

**Interfaces:**
- Consumes: `useOperationJournalQuery` (Task 9); `operationFiltersFromParams`, `operationJournalRequestFrom`, `operationFilterPatch`, `operationsPageSize` (Task 10); `OperationFilterDrawer`, `OperationFilterChips` (Task 12); `holderLabel` (Task 11); `PageTitle` з `renderer/lib/components`; `NavigationItem` з `renderer/lib/navigation-item`.
- Produces: `useOperationJournal()` (повертає `filters`, `applyFilters`, `clearFilter`, `clearFilters`, `hasAppliedFilters`, `page`, `setPage`, `pageSize`, `journal`); `OperationTable`; `OperationsPage`; `createOperationRoutes(parentRoute)`; `operationsNavigationItem`.

- [ ] **Step 1: Написати падаючий тест**

`tests/renderer/operations-page.test.tsx` — пролог і спосіб монтування `App` з `createMemoryHistory` узяти з `tests/renderer/documents-page.test.tsx`.

```tsx
it('показує рядки журналу з кількістю позицій і позначкою «редаговано»', async () => {
  installApi({ operations: { list: vi.fn(async () => ok({ items: [postedRow, editedRow], total: 2, limit: 20, offset: 0 })) } });
  renderAt('/operations');
  expect(await screen.findByText('Початковий залишок')).toBeVisible();
  expect(screen.getByText('2 позиції')).toBeVisible();
  expect(screen.getByLabelText('Операцію редаговано')).toBeVisible();
});

it('рядок журналу не містить інвентарних номерів (§8, рішення 43)', async () => {
  installApi({ operations: { list: vi.fn(async () => ok({ items: [postedRow], total: 1, limit: 20, offset: 0 })) } });
  renderAt('/operations');
  await screen.findByText('Початковий залишок');
  expect(screen.queryByText('10-000-001')).toBeNull();
});

it('пошукового поля немає взагалі (§8.3)', async () => {
  installApi({ operations: { list: vi.fn(async () => ok({ items: [postedRow], total: 1, limit: 20, offset: 0 })) } });
  renderAt('/operations');
  await screen.findByText('Початковий залишок');
  expect(screen.queryByRole('searchbox')).toBeNull();
});

it('за замовчуванням просить усі стани: чернетка має бути видимою', async () => {
  const list = vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 }));
  installApi({ operations: { list } });
  renderAt('/operations');
  await waitFor(() => expect(list).toHaveBeenCalled());
  expect(list.mock.calls[0][0]).toMatchObject({ state: 'ALL', limit: 20, offset: 0 });
});

it('застосований фільтр їде в маршрут і повертається чіпом', async () => {
  const list = vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 }));
  installApi({ operations: { list } });
  renderAt('/operations');
  await userEvent.click(await screen.findByRole('button', { name: 'Фільтри' }));
  await userEvent.click(await screen.findByLabelText('Лише редаговані'));
  await userEvent.click(screen.getByRole('button', { name: 'Застосувати' }));
  expect(await screen.findByText('Лише редаговані')).toBeVisible();
  await waitFor(() => expect(list.mock.calls.at(-1)?.[0]).toMatchObject({ editedOnly: true, offset: 0 }));
});

it('«Скинути все» знімає фільтри й повертає на першу сторінку', async () => {
  const list = vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 }));
  installApi({ operations: { list } });
  renderAt('/operations?editedOnly=true&page=2');
  await userEvent.click(await screen.findByRole('button', { name: 'Скинути все' }));
  await waitFor(() => expect(list.mock.calls.at(-1)?.[0]).toMatchObject({ state: 'ALL', offset: 0 }));
  expect(list.mock.calls.at(-1)?.[0]).not.toHaveProperty('editedOnly');
});

it('порожній журнал без фільтрів веде на створення майна: іншого шляху ще немає', async () => {
  installApi({ operations: { list: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })) } });
  renderAt('/operations');
  expect(await screen.findByText('Операцій ще немає')).toBeVisible();
  expect(screen.getByRole('link', { name: /разом із карткою майна/ })).toHaveAttribute('href', expect.stringContaining('/inventory/new'));
});

it('порожній журнал під фільтрами каже саме це й пропонує їх скинути', async () => {
  installApi({ operations: { list: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })) } });
  renderAt('/operations?state=DRAFT');
  expect(await screen.findByText('За застосованими фільтрами операцій немає')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Скинути фільтри' })).toBeVisible();
});

it('кнопки «Створити операцію» в 7a немає (рішення 42)', async () => {
  installApi({ operations: { list: vi.fn(async () => ok({ items: [postedRow], total: 1, limit: 20, offset: 0 })) } });
  renderAt('/operations');
  await screen.findByText('Початковий залишок');
  expect(screen.queryByRole('button', { name: /Створити операцію/ })).toBeNull();
});

it('відмова журналу показує повідомлення бекенду', async () => {
  installApi({ operations: { list: vi.fn(async () => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' } })) } });
  renderAt('/operations');
  expect(await screen.findByText('Сховище недоступне')).toBeVisible();
});

it('клік по рядку відкриває картку операції', async () => {
  installApi({ operations: {
    list: vi.fn(async () => ok({ items: [postedRow], total: 1, limit: 20, offset: 0 })),
    getCard: vi.fn(async () => ok(cardFor(postedRow))),
  } });
  renderAt('/operations');
  await userEvent.click(await screen.findByText('Початковий залишок'));
  expect(await screen.findByRole('heading', { name: /Початковий залишок/ })).toBeVisible();
});

it('пункт навігації «Операції» веде на журнал', async () => {
  installApi({ operations: { list: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })) } });
  renderAt('/');
  await userEvent.click(screen.getByRole('menuitem', { name: 'Операції' }));
  expect(await screen.findByRole('heading', { name: 'Журнал операцій' })).toBeVisible();
});
```

Фікстури: `postedRow` — `OperationJournalRowDto` із `lineCount: 2`, `editedAt: null`; `editedRow` — те саме з `editedAt: '2026-08-20T10:00:00.000Z'` та іншим `id`. `cardFor` будує мінімальний `OperationCardDto` під той самий рядок.

- [ ] **Step 2: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/renderer/operations-page.test.tsx`
Expected: FAIL — маршрут `/operations` не існує, `App` віддає `WelcomePage`.

- [ ] **Step 3: Створити `src/features/operations/model/useOperationJournal.ts`**

```ts
import { getRouteApi } from '@tanstack/react-router';
import { useOperationJournalQuery } from '../api/operation-api';
import {
  operationFilterPatch,
  operationFiltersFromParams,
  operationJournalRequestFrom,
  operationsPageSize,
  type OperationFilterValues,
} from './operation-list-filters';

const operationsRoute = getRouteApi('/operations');

const unsetFilterValues: OperationFilterValues = {
  operationTypeId: null,
  dateFrom: '',
  dateTo: '',
  state: null,
  editedOnly: false,
};

function withField<Key extends keyof OperationFilterValues>(
  base: OperationFilterValues,
  key: Key,
  value: OperationFilterValues[Key],
): OperationFilterValues {
  return { ...base, [key]: value };
}

/**
 * Маршрут — єдиний власник застосованих фільтрів і сторінки. Пошукового рядка
 * тут немає взагалі (§8.3), тому й дебаунсу, який мають два інші списки, теж:
 * кожна зміна фільтра — одна навігація на «Застосувати».
 */
export function useOperationJournal() {
  const params = operationsRoute.useSearch();
  const navigate = operationsRoute.useNavigate();
  const filters = operationFiltersFromParams(params);

  function applyFilters(next: OperationFilterValues): void {
    const patch = operationFilterPatch(next);
    navigate({ search: (current) => ({ ...current, ...patch, page: 1 }) });
  }

  function clearFilter(key: keyof OperationFilterValues | 'dateRange'): void {
    if (key === 'dateRange') {
      applyFilters({ ...filters, dateFrom: '', dateTo: '' });
      return;
    }
    applyFilters(withField(filters, key, unsetFilterValues[key]));
  }

  function clearFilters(): void {
    applyFilters(unsetFilterValues);
  }

  const offset = (params.page - 1) * operationsPageSize;

  return {
    filters,
    applyFilters,
    clearFilter,
    clearFilters,
    hasAppliedFilters: Boolean(
      params.operationTypeId || params.dateFrom || params.dateTo || params.state || params.editedOnly,
    ),
    page: params.page,
    setPage: (nextPage: number) =>
      navigate({ search: (current) => ({ ...current, page: nextPage }) }),
    pageSize: operationsPageSize,
    journal: useOperationJournalQuery(operationJournalRequestFrom(params, offset)),
  };
}
```

- [ ] **Step 4: Створити `src/features/operations/ui/OperationTable.tsx`**

```tsx
import type { KeyboardEvent, ReactNode } from 'react';
import { Button, Empty, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useNavigate } from '@tanstack/react-router';
import type { OperationJournalRowDto } from '../../../shared/contracts';
import { holderLabel } from '../model/deletion-consequences';

type OperationTableProps = {
  readonly operations: readonly OperationJournalRowDto[];
  readonly loading: boolean;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly onPageChange: (page: number) => void;
  readonly hasAppliedFilters: boolean;
  readonly onClearFilters: () => void;
  readonly emptyAction?: ReactNode;
};

// «2 позиції», не перелік номерів: §8 забороняє посилання всередині рядка,
// який сам відкриває свою сутність (рішення 43).
const positionForms = new Intl.PluralRules('uk-UA');
const positionLabels: Record<string, string> = {
  one: 'позиція',
  few: 'позиції',
  many: 'позицій',
  other: 'позиції',
};

function positionCount(lineCount: number): string {
  return `${lineCount} ${positionLabels[positionForms.select(lineCount)] ?? 'позицій'}`;
}

function documentLabel(operation: OperationJournalRowDto): string {
  if (operation.documentId === null) {
    return '—';
  }
  return `${operation.documentTypeName ?? 'Документ'} ${operation.documentNumber ?? 'без номера'}`;
}

function movementLabel(operation: OperationJournalRowDto): string {
  const source = holderLabel(operation.sourceLocationName, operation.sourcePersonName);
  const destination = holderLabel(
    operation.destinationLocationName,
    operation.destinationPersonName,
  );
  if (operation.primitive === 'INCOMING') {
    return `→ ${destination}`;
  }
  if (operation.primitive === 'OUTGOING') {
    return `${source} →`;
  }
  return `${source} → ${destination}`;
}

const columns: ColumnsType<OperationJournalRowDto> = [
  { title: 'Дата', dataIndex: 'operationDate' },
  { title: 'Тип операції', dataIndex: 'operationTypeName' },
  {
    title: 'Стан',
    render: (_: unknown, operation) =>
      operation.state === 'POSTED'
        ? <Tag color="green" aria-label="Операцію проведено">Проведено</Tag>
        : <Tag color="orange" aria-label="Чернетка операції">Чернетка</Tag>,
  },
  { title: 'Документ-підстава', render: (_: unknown, operation) => documentLabel(operation) },
  { title: 'Рух', render: (_: unknown, operation) => movementLabel(operation) },
  { title: 'Позиції', render: (_: unknown, operation) => positionCount(operation.lineCount) },
  {
    title: 'Редаговано',
    render: (_: unknown, operation) =>
      operation.editedAt === null
        ? '—'
        : <Tag color="blue" aria-label="Операцію редаговано">{operation.editedAt.slice(0, 10)}</Tag>,
  },
];

export function OperationTable({
  operations,
  loading,
  page,
  pageSize,
  total,
  onPageChange,
  hasAppliedFilters,
  onClearFilters,
  emptyAction,
}: OperationTableProps) {
  // Відкриття картки — навігація на інший екран, а не стан цього списку, тож
  // таблиця виконує її сама (docs/rules/renderer.md §2), а не приймає колбек.
  const navigate = useNavigate();

  function openOperationCard(operationId: string): void {
    navigate({ to: '/operations/$operationId', params: { operationId } });
  }

  function onRow(operation: OperationJournalRowDto) {
    return {
      tabIndex: 0,
      'aria-label': `Відкрити картку операції ${operation.operationTypeName} від ${operation.operationDate}; натисніть Enter або Пробіл`,
      onClick: () => openOperationCard(operation.id),
      onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
        if (
          event.target instanceof Element
          && event.target.closest('button, a, input, select, textarea, [role="button"], [role="link"]')
        ) {
          return;
        }
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openOperationCard(operation.id);
        }
      },
    };
  }

  // Дві причини порожньої таблиці, не три: пошукового рядка журнал не має,
  // тож «нічого не знайдено» тут не існує як стан.
  const emptyDescription = hasAppliedFilters
    ? 'За застосованими фільтрами операцій немає'
    : 'Операцій ще немає';

  return (
    <Table
      rowKey="id"
      columns={columns}
      dataSource={operations}
      loading={{ spinning: loading, description: 'Завантаження журналу операцій…' }}
      locale={{
        emptyText: (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyDescription}>
            {hasAppliedFilters ? (
              <Button onClick={onClearFilters}>Скинути фільтри</Button>
            ) : (emptyAction ?? null)}
          </Empty>
        ),
      }}
      onRow={onRow}
      pagination={{
        current: page,
        pageSize,
        total,
        showSizeChanger: false,
        onChange: onPageChange,
      }}
    />
  );
}
```

- [ ] **Step 5: Створити `src/features/operations/pages/OperationsPage.tsx`**

```tsx
import { Alert, Flex, Space } from 'antd';
import { Link } from '@tanstack/react-router';
import { PageTitle } from '../../../renderer/lib/components';
import { RendererError } from '../../../renderer/lib/invoke-accounting-api';
import { useOperationJournal } from '../model/useOperationJournal';
import { OperationFilterChips } from '../ui/OperationFilterChips';
import { OperationFilterDrawer } from '../ui/OperationFilterDrawer';
import { OperationTable } from '../ui/OperationTable';

function journalErrorMessage(error: Error | null): string {
  return error instanceof RendererError
    ? error.message
    : 'Не вдалося завантажити журнал операцій';
}

export function OperationsPage() {
  const {
    applyFilters,
    clearFilter,
    clearFilters,
    filters,
    hasAppliedFilters,
    journal,
    page,
    pageSize,
    setPage,
  } = useOperationJournal();

  return (
    <section aria-labelledby="operations-page-title">
      <PageTitle id="operations-page-title">Журнал операцій</PageTitle>
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        {/*
          Кнопки «Створити операцію» тут немає навмисно (рішення 42): майстер
          з'являється в пункті 7b, а кнопка в нікуди — той самий глухий кут,
          який §8.7 забороняє, лише гірше замаскований. Порожній стан нижче
          натомість веде туди, де операцію справді можна завести сьогодні.
        */}
        <Flex justify="flex-end">
          <OperationFilterDrawer filters={filters} onApply={applyFilters} />
        </Flex>

        <OperationFilterChips
          filters={filters}
          clearFilter={clearFilter}
          clearFilters={clearFilters}
        />

        {journal.isError ? (
          <Alert type="error" showIcon title={journalErrorMessage(journal.error)} />
        ) : (
          <OperationTable
            operations={journal.data?.items ?? []}
            loading={journal.isLoading}
            page={page}
            pageSize={pageSize}
            total={journal.data?.total ?? 0}
            onPageChange={setPage}
            hasAppliedFilters={hasAppliedFilters}
            onClearFilters={clearFilters}
            emptyAction={
              <Link to="/inventory/new">
                Операції поки заводяться разом із карткою майна — створити картку
              </Link>
            }
          />
        )}
      </Space>
    </section>
  );
}
```

- [ ] **Step 6: Створити `src/features/operations/routes.tsx`**

```tsx
import { type AnyRoute, createRoute } from '@tanstack/react-router';
import type { NavigationItem } from '../../renderer/lib/navigation-item';
import { operationSearchParamsSchema } from './model/operation-search-params';
import { OperationCardPage } from './pages/OperationCardPage';
import { OperationsPage } from './pages/OperationsPage';

export const operationsNavigationItem: NavigationItem = {
  key: 'operations',
  label: 'Операції',
  path: '/operations',
};

export function createOperationRoutes<TParent extends AnyRoute>(parentRoute: TParent) {
  const journalRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/operations',
    validateSearch: operationSearchParamsSchema,
    component: OperationsPage,
  });

  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/operations/$operationId',
    component: OperationCardPage,
  });

  return [journalRoute, cardRoute] as const;
}
```

`OperationCardPage` створюється в задачі 14. Щоб ця задача лишалась самостійно тестованою, створити файл-заготовку `src/features/operations/pages/OperationCardPage.tsx` із мінімальним вмістом і замінити його в задачі 14:

```tsx
import { PageTitle } from '../../../renderer/lib/components';

export function OperationCardPage() {
  return <PageTitle id="operation-card-title" fallbackTo="/operations">Операція</PageTitle>;
}
```

- [ ] **Step 7: Оновити публічний API фічі, маршрутизатор і оболонку**

`src/features/operations/index.ts`:

```ts
export { createOperationRoutes, operationsNavigationItem } from './routes';
// Мутація проведення, яку викликає майстер створення майна (§8.2.1).
export { usePostOperationMutation } from './api/operation-api';
```

`src/renderer/app/router.tsx` — імпортувати `createOperationRoutes` і додати в дерево між майном і документами:

```ts
    ...createOperationRoutes(rootRoute),
```

`src/renderer/app/ApplicationShell.tsx` — замінити заглушку `{ key: 'operations', label: 'Операції', path: null }` на `operationsNavigationItem` з відповідним імпортом.

- [ ] **Step 8: Запустити тести — мають пройти**

Run: `pnpm vitest run tests/renderer/operations-page.test.tsx tests/renderer/application-shell.test.tsx`
Expected: PASS. Тест оболонки міг перевіряти, що «Операції» — інертний пункт: якщо так, оновити його під новий стан.

- [ ] **Step 9: Гейт і коміт**

Run: `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .`
Expected: чисто.

```bash
git add src/features/operations src/renderer/app tests/renderer
git commit -m "feat(operations): add the journal screen with filters and navigation entry"
```

---

## Task 14: картка операції

**Files:**
- Create: `src/features/operations/ui/OperationLinesTable.tsx`
- Modify: `src/features/operations/pages/OperationCardPage.tsx` (замінити заготовку з задачі 13)
- Test: `tests/renderer/operation-card-page.test.tsx`

**Interfaces:**
- Consumes: `useOperationCardQuery` (Task 9); `holderLabel` (Task 11); `formatQuantity` з `src/renderer/lib/utils`; `PageTitle` з `renderer/lib/components`.
- Produces: `OperationLinesTable({ lines, primitive })`; повний `OperationCardPage`.

- [ ] **Step 1: Написати падаючий тест**

`tests/renderer/operation-card-page.test.tsx`:

```tsx
it('показує дату, тип, стан, підставу й рух', async () => {
  installApi({ operations: { getCard: vi.fn(async () => ok(postedCard)) } });
  renderAt('/operations/operation-1');
  expect(await screen.findByRole('heading', { name: /Початковий залишок/ })).toBeVisible();
  expect(screen.getByText('2026-08-10')).toBeVisible();
  expect(screen.getByLabelText('Операцію проведено')).toBeVisible();
  expect(screen.getByText('Основний склад (Іваненко І. І.)')).toBeVisible();
});

it('інвентарний номер рядка є посиланням на картку майна (§8)', async () => {
  installApi({ operations: { getCard: vi.fn(async () => ok(postedCard)) } });
  renderAt('/operations/operation-1');
  const link = await screen.findByRole('link', { name: '10-000-001' });
  expect(link).toHaveAttribute('href', expect.stringContaining('/inventory/item-1'));
});

it('документ-підстава є посиланням на картку документа', async () => {
  installApi({ operations: { getCard: vi.fn(async () => ok({ ...postedCard, documentId: 'document-1', documentNumber: 'НК-42', documentTypeName: 'Накладна' })) } });
  renderAt('/operations/operation-1');
  const link = await screen.findByRole('link', { name: /НК-42/ });
  expect(link).toHaveAttribute('href', expect.stringContaining('/documents/document-1'));
});

it('без підстави показує прочерк, а не порожнє посилання', async () => {
  installApi({ operations: { getCard: vi.fn(async () => ok(postedCard)) } });
  renderAt('/operations/operation-1');
  await screen.findByRole('heading', { name: /Початковий залишок/ });
  expect(screen.queryByRole('link', { name: /Накладна/ })).toBeNull();
});

it('редаговану операцію позначено датою останньої зміни (§7.2)', async () => {
  installApi({ operations: { getCard: vi.fn(async () => ok({ ...postedCard, editedAt: '2026-08-20T10:00:00.000Z' })) } });
  renderAt('/operations/operation-1');
  expect(await screen.findByLabelText('Операцію редаговано')).toHaveTextContent('2026-08-20');
});

it('показує кількість рядка й поточний залишок у того боку, який має примітив', async () => {
  installApi({ operations: { getCard: vi.fn(async () => ok(postedCard)) } });
  renderAt('/operations/operation-1');
  expect(await screen.findByText('5 шт')).toBeVisible();
  expect(screen.getByText('12 шт')).toBeVisible();
});

it('кнопка «Назад» веде до журналу', async () => {
  installApi({ operations: { getCard: vi.fn(async () => ok(postedCard)) } });
  renderAt('/operations/operation-1');
  await userEvent.click(await screen.findByRole('button', { name: /Назад/ }));
  expect(await screen.findByRole('heading', { name: 'Журнал операцій' })).toBeVisible();
});

it('невідома операція пояснює себе, а не показує порожню картку', async () => {
  installApi({ operations: { getCard: vi.fn(async () => ok(null)) } });
  renderAt('/operations/missing');
  expect(await screen.findByText('Операцію не знайдено')).toBeVisible();
});

it('відмова читання показує повідомлення бекенду', async () => {
  installApi({ operations: { getCard: vi.fn(async () => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' } })) } });
  renderAt('/operations/operation-1');
  expect(await screen.findByText('Не вдалося завантажити картку операції')).toBeVisible();
});
```

- [ ] **Step 2: Запустити тест і переконатись, що він падає**

Run: `pnpm vitest run tests/renderer/operation-card-page.test.tsx`
Expected: FAIL — заготовка з задачі 13 показує лише заголовок «Операція».

- [ ] **Step 3: Створити `src/features/operations/ui/OperationLinesTable.tsx`**

```tsx
import { Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link } from '@tanstack/react-router';
import type { MovementPrimitive, OperationCardLineDto } from '../../../shared/contracts';
import { formatQuantity } from '../../../renderer/lib/utils';

type OperationLinesTableProps = {
  readonly lines: readonly OperationCardLineDto[];
  readonly primitive: MovementPrimitive;
};

function balanceCell(quantityMilli: number | null, unit: string): string {
  return quantityMilli === null ? '—' : formatQuantity(quantityMilli, unit);
}

export function OperationLinesTable({ lines, primitive }: OperationLinesTableProps) {
  const columns: ColumnsType<OperationCardLineDto> = [
    {
      title: 'Інвентарний номер',
      // §8: кожна згадка майна на екрані — посилання на його картку, і саме
      // тому читальний DTO несе `inventoryItemId` поруч із номером.
      render: (_: unknown, line) => (
        <Link to="/inventory/$inventoryId" params={{ inventoryId: line.inventoryItemId }}>
          {line.inventoryNumber}
        </Link>
      ),
    },
    { title: 'Найменування', dataIndex: 'inventoryName' },
    {
      title: 'Кількість',
      render: (_: unknown, line) => formatQuantity(line.quantityMilli, line.unit),
    },
    ...(primitive === 'INCOMING'
      ? []
      : [{
          title: 'Залишок у джерела',
          render: (_: unknown, line: OperationCardLineDto) =>
            balanceCell(line.sourceBalanceMilli, line.unit),
        }]),
    ...(primitive === 'OUTGOING'
      ? []
      : [{
          title: 'Залишок в отримувача',
          render: (_: unknown, line: OperationCardLineDto) =>
            balanceCell(line.destinationBalanceMilli, line.unit),
        }]),
  ];

  return (
    <>
      <Table
        rowKey="inventoryItemId"
        columns={columns}
        dataSource={[...lines]}
        pagination={false}
        size="small"
      />
      <Typography.Text type="secondary">
        Залишок показано поточний, без урахування дати операції (§4.6).
      </Typography.Text>
    </>
  );
}
```

Перед кодом звірити фактичне ім'я параметра маршруту картки майна в `src/features/inventory/routes.tsx` (нижче — `$inventoryId`) і виправити, якщо воно інше.

- [ ] **Step 4: Замінити `src/features/operations/pages/OperationCardPage.tsx`**

```tsx
import { getRouteApi, Link } from '@tanstack/react-router';
import { Alert, Descriptions, Empty, Space, Spin, Tag } from 'antd';
import { PageTitle } from '../../../renderer/lib/components';
import { useOperationCardQuery } from '../api/operation-api';
import { holderLabel } from '../model/deletion-consequences';
import { OperationLinesTable } from '../ui/OperationLinesTable';

const operationCardRoute = getRouteApi('/operations/$operationId');

export function OperationCardPage() {
  const { operationId } = operationCardRoute.useParams();
  const card = useOperationCardQuery(operationId);

  if (card.isLoading) {
    return <Spin description="Завантаження картки операції…" />;
  }
  if (card.isError) {
    return <Alert type="error" showIcon title="Не вдалося завантажити картку операції" />;
  }
  if (!card.data) {
    return <Empty description="Операцію не знайдено" />;
  }

  const operation = card.data;

  return (
    <section aria-labelledby="operation-card-title">
      <PageTitle id="operation-card-title" fallbackTo="/operations">
        {`${operation.operationTypeName} від ${operation.operationDate}`}
      </PageTitle>

      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Descriptions bordered column={2} size="small">
          <Descriptions.Item label="Дата операції">{operation.operationDate}</Descriptions.Item>
          <Descriptions.Item label="Тип операції">{operation.operationTypeName}</Descriptions.Item>
          <Descriptions.Item label="Стан">
            {operation.state === 'POSTED'
              ? <Tag color="green" aria-label="Операцію проведено">Проведено</Tag>
              : <Tag color="orange" aria-label="Чернетка операції">Чернетка</Tag>}
          </Descriptions.Item>
          <Descriptions.Item label="Редаговано">
            {operation.editedAt === null
              ? '—'
              : (
                <Tag color="blue" aria-label="Операцію редаговано">
                  {operation.editedAt.slice(0, 10)}
                </Tag>
              )}
          </Descriptions.Item>
          <Descriptions.Item label="Документ-підстава">
            {operation.documentId === null ? '—' : (
              <Link to="/documents/$documentId" params={{ documentId: operation.documentId }}>
                {`${operation.documentTypeName ?? 'Документ'} ${operation.documentNumber ?? 'без номера'}`}
              </Link>
            )}
          </Descriptions.Item>
          <Descriptions.Item label="Примітка">{operation.note ?? '—'}</Descriptions.Item>
          {/* Місце й особа власного екрана не мають (§8), тому лишаються текстом. */}
          <Descriptions.Item label="Джерело">
            {holderLabel(operation.sourceLocationName, operation.sourcePersonName)}
          </Descriptions.Item>
          <Descriptions.Item label="Отримувач">
            {holderLabel(operation.destinationLocationName, operation.destinationPersonName)}
          </Descriptions.Item>
        </Descriptions>

        <OperationLinesTable lines={operation.lines} primitive={operation.primitive} />
      </Space>
    </section>
  );
}
```

- [ ] **Step 5: Запустити тест — має пройти**

Run: `pnpm vitest run tests/renderer/operation-card-page.test.tsx`
Expected: PASS.

- [ ] **Step 6: Коміт**

```bash
git add src/features/operations tests/renderer/operation-card-page.test.tsx
git commit -m "feat(operations): render the operation card with links and line balances"
```

---

## Task 15: видалення чернетки й проведеної операції

§7.3: чернетка видаляється звичайною підтверджувальною дією; проведена — окремою небезпечною, з показом наслідків для залишків і повторним підтвердженням.

**Files:**
- Create: `src/features/operations/ui/DeletePostedOperationModal.tsx`
- Modify: `src/features/operations/pages/OperationCardPage.tsx`
- Test: `tests/renderer/operation-card-page.test.tsx` (додати блок)

**Interfaces:**
- Consumes: `useDeleteDraftOperationMutation`, `useDeletePostedOperationMutation`, `invalidateOperations` (Task 9); `invalidateInventory` з `src/features/inventory`, `invalidateDocument` з `src/features/documents` (Task 9); `deletionConsequences` (Task 11); `publicErrorOf` (Task 6).
- Produces: `DeletePostedOperationModal({ consequences, open, confirming, failureMessage, onConfirm, onCancel })`.

- [ ] **Step 1: Написати падаючий тест**

Додати в `tests/renderer/operation-card-page.test.tsx`:

```tsx
it('чернетку видаляє звичайне підтвердження', async () => {
  const deleteDraft = vi.fn(async () => ok(undefined));
  installApi({ operations: { getCard: vi.fn(async () => ok({ ...postedCard, state: 'DRAFT' })), deleteDraft } });
  renderAt('/operations/operation-1');
  await userEvent.click(await screen.findByRole('button', { name: 'Видалити чернетку' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Так' }));
  await waitFor(() => expect(deleteDraft).toHaveBeenCalledWith('operation-1'));
});

it('проведена операція не пропонує дії видалення чернетки', async () => {
  installApi({ operations: { getCard: vi.fn(async () => ok(postedCard)) } });
  renderAt('/operations/operation-1');
  await screen.findByRole('heading', { name: /Початковий залишок/ });
  expect(screen.queryByRole('button', { name: 'Видалити чернетку' })).toBeNull();
});

it('видалення проведеної показує наслідки для залишків перед підтвердженням', async () => {
  installApi({ operations: { getCard: vi.fn(async () => ok(postedCard)), deletePosted: vi.fn(async () => ok(undefined)) } });
  renderAt('/operations/operation-1');
  await userEvent.click(await screen.findByRole('button', { name: 'Видалити проведену операцію' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('12 шт')).toBeVisible();
  expect(within(dialog).getByText('7 шт')).toBeVisible();
});

it('видалення проведеної відбувається лише після повторного підтвердження', async () => {
  const deletePosted = vi.fn(async () => ok(undefined));
  installApi({ operations: { getCard: vi.fn(async () => ok(postedCard)), deletePosted } });
  renderAt('/operations/operation-1');
  await userEvent.click(await screen.findByRole('button', { name: 'Видалити проведену операцію' }));
  expect(deletePosted).not.toHaveBeenCalled();
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Видалити назавжди' }));
  await waitFor(() => expect(deletePosted).toHaveBeenCalledWith('operation-1'));
});

it('відмова бекенду лишає користувача в діалозі й називає причину', async () => {
  installApi({
    operations: {
      getCard: vi.fn(async () => ok(postedCard)),
      deletePosted: vi.fn(async () => ({ ok: false, error: { code: 'INSUFFICIENT_BALANCE', message: 'Недостатній залишок у рядку 1' } })),
    },
  });
  renderAt('/operations/operation-1');
  await userEvent.click(await screen.findByRole('button', { name: 'Видалити проведену операцію' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Видалити назавжди' }));
  expect(await within(dialog).findByText('Недостатній залишок у рядку 1')).toBeVisible();
});

it('успішне видалення повертає в журнал і інвалідує зачеплені картки майна й документ', async () => {
  const inventoryGetCard = vi.fn(async () => ok(null));
  const documentGetCard = vi.fn(async () => ok(null));
  installApi({
    operations: {
      getCard: vi.fn(async () => ok({ ...postedCard, documentId: 'document-1', documentNumber: 'НК-42', documentTypeName: 'Накладна' })),
      deletePosted: vi.fn(async () => ok(undefined)),
      list: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })),
    },
    inventory: { getCard: inventoryGetCard },
    documents: { getCard: documentGetCard },
  });
  renderAt('/operations/operation-1');
  await userEvent.click(await screen.findByRole('button', { name: 'Видалити проведену операцію' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Видалити назавжди' }));
  expect(await screen.findByRole('heading', { name: 'Журнал операцій' })).toBeVisible();
});
```

Останній тест перевіряє видимий наслідок — повернення в журнал. Інвалідацію чужих ключів прямо перевіряє окремий тест у `tests/renderer/operation-api.test.tsx`, якщо він там доречний; дублювати її через мок `QueryClient` тут не потрібно.

- [ ] **Step 2: Запустити тести й переконатись, що вони падають**

Run: `pnpm vitest run tests/renderer/operation-card-page.test.tsx`
Expected: FAIL — кнопок видалення немає.

- [ ] **Step 3: Створити `src/features/operations/ui/DeletePostedOperationModal.tsx`**

```tsx
import { Alert, Modal, Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { formatQuantity } from '../../../renderer/lib/utils';
import type { BalanceConsequence } from '../model/deletion-consequences';

type DeletePostedOperationModalProps = {
  readonly consequences: readonly BalanceConsequence[];
  readonly open: boolean;
  readonly confirming: boolean;
  readonly failureMessage: string | null;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
};

const columns: ColumnsType<BalanceConsequence> = [
  { title: 'Інвентарний номер', dataIndex: 'inventoryNumber' },
  { title: 'Де', dataIndex: 'holderName' },
  {
    title: 'Зараз',
    render: (_: unknown, row) => formatQuantity(row.currentMilli, row.unit),
  },
  {
    title: 'Стане',
    render: (_: unknown, row) => (
      <Typography.Text type={row.afterMilli < 0 ? 'danger' : undefined}>
        {formatQuantity(row.afterMilli, row.unit)}
      </Typography.Text>
    ),
  },
];

/**
 * §7.3: небезпечна дія з показом наслідків і повторним підтвердженням. Числа
 * «стане» обчислює `deletionConsequences`; від'ємне значення показується
 * червоним, бо саме воно пояснює наперед відмову, яку поверне бекенд.
 */
export function DeletePostedOperationModal({
  consequences,
  open,
  confirming,
  failureMessage,
  onConfirm,
  onCancel,
}: DeletePostedOperationModalProps) {
  return (
    <Modal
      open={open}
      title="Видалити проведену операцію?"
      okText="Видалити назавжди"
      okButtonProps={{ danger: true, loading: confirming }}
      cancelText="Скасувати"
      onOk={onConfirm}
      onCancel={onCancel}
      width={720}
    >
      <Typography.Paragraph>
        Операція зникне з журналу, а її вплив на залишки буде прибрано. Сторно-запису
        не створюється, і дію не можна скасувати.
      </Typography.Paragraph>
      <Table
        rowKey="key"
        columns={columns}
        dataSource={[...consequences]}
        pagination={false}
        size="small"
      />
      {failureMessage ? (
        <Alert type="error" showIcon title={failureMessage} style={{ marginTop: 16 }} />
      ) : null}
    </Modal>
  );
}
```

- [ ] **Step 4: Підключити дії на картці**

У `src/features/operations/pages/OperationCardPage.tsx` додати імпорти:

```tsx
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { Button, Flex, Popconfirm } from 'antd';
import { invalidateDocument } from '../../documents';
import { invalidateInventory } from '../../inventory';
import { publicErrorOf } from '../../../renderer/lib/invoke-accounting-api';
import {
  useDeleteDraftOperationMutation,
  useDeletePostedOperationMutation,
} from '../api/operation-api';
import { deletionConsequences } from '../model/deletion-consequences';
import { DeletePostedOperationModal } from '../ui/DeletePostedOperationModal';
```

Усередині компонента, після `const card = useOperationCardQuery(operationId);`:

```tsx
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const deleteDraft = useDeleteDraftOperationMutation(operationId);
  const deletePosted = useDeletePostedOperationMutation(operationId);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
```

Хуки стоять до ранніх повернень — інакше їхній порядок змінювався б між рендерами.

Після успішного видалення екран, який ініціював зміну, інвалідує ключі фіч-власників і повертається в журнал:

```tsx
  /**
   * Видалення проведеної операції змінює залишки карток її рядків та перелік
   * пов'язаних операцій документа-підстави. Ключами тих даних володіють інші
   * фічі, тож цей екран викликає їхні експортовані інвалідатори замість того,
   * щоб чіпати чужі ключі напряму.
   */
  async function invalidateAffectedCards(): Promise<void> {
    const operation = card.data;
    if (!operation) {
      return;
    }
    await Promise.all([
      ...operation.lines.map((line) => invalidateInventory(queryClient, line.inventoryItemId)),
      ...(operation.documentId ? [invalidateDocument(queryClient, operation.documentId)] : []),
    ]);
  }

  async function confirmDeletePosted(): Promise<void> {
    await deletePosted.mutateAsync();
    await invalidateAffectedCards();
    setIsDeleteDialogOpen(false);
    navigate({ to: '/operations' });
  }

  async function confirmDeleteDraft(): Promise<void> {
    await deleteDraft.mutateAsync();
    navigate({ to: '/operations' });
  }
```

`mutateAsync` кидає при відмові, тож ані інвалідація, ані навігація не станеться після невдачі — діалог лишається відкритим і показує причину. Обидва виклики потребують обгортки, яка ковтає відхилення проміса після того, як мутація вже записала помилку у свій стан:

```tsx
  function runDeletion(deletion: () => Promise<void>): void {
    void deletion().catch(() => undefined);
  }
```

Під `<OperationLinesTable …/>` додати дії:

```tsx
        <Flex gap="small">
          {operation.state === 'DRAFT' ? (
            <Popconfirm
              title="Видалити чернетку операції?"
              description="Чернетка не впливає на залишки, тож видалення нічого не змінює в обліку."
              okText="Так"
              cancelText="Ні"
              onConfirm={() => runDeletion(confirmDeleteDraft)}
            >
              <Button danger loading={deleteDraft.isPending}>Видалити чернетку</Button>
            </Popconfirm>
          ) : (
            <Button danger onClick={() => setIsDeleteDialogOpen(true)}>
              Видалити проведену операцію
            </Button>
          )}
        </Flex>

        {operation.state === 'POSTED' ? (
          <DeletePostedOperationModal
            open={isDeleteDialogOpen}
            confirming={deletePosted.isPending}
            consequences={deletionConsequences(operation)}
            failureMessage={publicErrorOf(deletePosted.error, 'Не вдалося видалити проведену операцію')?.message ?? null}
            onConfirm={() => runDeletion(confirmDeletePosted)}
            onCancel={() => setIsDeleteDialogOpen(false)}
          />
        ) : null}
```

Редагування операції тут не з'являється: §7.2 — задача пункту 7b.

- [ ] **Step 5: Запустити тести — мають пройти**

Run: `pnpm vitest run tests/renderer/operation-card-page.test.tsx`
Expected: PASS.

- [ ] **Step 6: Гейт і коміт**

Run: `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .`
Expected: чисто.

```bash
git add src/features/operations tests/renderer/operation-card-page.test.tsx
git commit -m "feat(operations): delete a draft, and a posted operation behind a consequences dialog"
```

---

## Task 16: документація й закриття плану

**Files:**
- Modify: `docs/status.md`
- Modify: `docs/architecture.md`
- Delete: `docs/superpowers/plans/2026-08-26-operations-journal-and-card.md`

**Interfaces:**
- Consumes: усі попередні задачі.
- Produces: `docs/status.md` описує стан після 7a; `docs/architecture.md` §5.1 несе обґрунтування рішень 37–43.

- [ ] **Step 1: Повний гейт перед документацією**

Run: `pnpm typecheck && pnpm lint && pnpm test`
Expected: усі три чисті. Кількість тестів має зрости приблизно на 60 порівняно з початком плану.

- [ ] **Step 2: Оновити `docs/status.md`**

- Рядок звірки вгорі: нова дата й фактичний результат гейта.
- §1: журнал і картка операції існують; провести операцію окремо від майстра створення майна все ще не можна — це пункт 7b.
- §2: рядок «§8.3 Читання операцій» переходить у «Готово» з описом `ViewOperations`, двох каналів і DTO.
- §3: додати два рядки — «§8.3 Операції — журнал» і «§8.3 Операції — картка», обидва «Готово» з переліком фільтрів і дій; рядок «§8 Наскрізні посилання» переходить у «Частково»: вихідні посилання з екранів операцій зроблено, вхідні лишаються пункту 8.
- §4: критерій 11 переходить у «частково» з поясненням, що «завершити» приходить із 7b.
- §5: пункт 7 розділити на два рядки — `[x] 7a` з описом зробленого й `[ ] 7b` з переліком того, що лишилось (майстер, §7.2, проведення чернетки, `REFERENCE_INACTIVE` у застосункову зону, розведення `PublicError`).
- §6: видалити закриті записи (`OperationDto.lines`, `RendererError`/`invokeXApi`, `publicErrorOf`, `invalidateDocument`); перецілити `InventorySummary.tsx/` на пункт 8 і `formatInventoryHryvnia` на пункт 10 із поясненням, чому їхні тригери не спрацювали в 7a; лишити прив'язані до 7b записи про `REFERENCE_INACTIVE` і `PublicError`.

- [ ] **Step 3: Оновити `docs/architecture.md` §5.1**

Додати сім підрозділів з обґрунтуванням — по одному на рішення 37–43, у тому самому стилі, що й підрозділи пункту 6: що вирішено, яку альтернативу відхилено і чому.

- [ ] **Step 4: Видалити план**

```bash
git rm docs/superpowers/plans/2026-08-26-operations-journal-and-card.md
```

Життєвий цикл із `docs/superpowers/plans/README.md`: виконаний план видаляється, а не архівується. Чинні рішення вже переїхали в `docs/architecture.md`, історія кроків лишається в git.

- [ ] **Step 5: Коміт**

```bash
git add docs
git commit -m "docs: record the operations journal and card, and close plan 7a"
```

---

## Самоперевірка плану

- **Покриття спеки.** §8.3 журнал — задачі 3, 10, 12, 13; §8.3 картка — задачі 4, 14; §7.3 видалення — задачі 11, 15; §7.2 позначка «редаговано» — задачі 13, 14 (саме редагування — 7b); §8 вихідні посилання — задача 14; §8 кнопка «Назад» — задача 14; §8.7 порожні стани — задача 13; §9 повідомлення — задачі 6, 13, 15; §15.11 — задачі 13 і 15 частково. Майстер §8.3 і §7.2 свідомо поза обсягом і названі в шапці.
- **Заглушок немає.** Кожен крок із кодом несе код; єдине навмисне «звірити з фактичним» — три місця, де план просить підтвердити наявні імена (`useOperationTypes`, підписи кнопок `FilterDrawer`, параметр маршруту картки майна), і кожне має вказаний файл для звірки.
- **Узгодженість типів.** `OperationJournalRowDto`, `OperationCardDto`, `OperationCardLineDto`, `OperationJournalQuery`/`OperationJournalRequest`, `OperationFilterValues`, `BalanceConsequence`, `RendererError`/`invokeAccountingApi`/`publicErrorOf` вживаються в задачах 2–15 під одними іменами; `PostedOperationDto` замінює `OperationDto` в задачі 1 і більше ніде не з'являється під старим ім'ям.
