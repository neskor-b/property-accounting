# Картка місця зберігання — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Місце зберігання має картку з таблицею закріплених за ним осіб; з картки можна закріпити наявну активну особу й відкріпити закріплену.

**Architecture:** Два вузькі канали IPC `assign-to-location` / `unassign-from-location` над новим `ManageLocationAssignments` (модуль `responsible-people`, рівень 2), що пише в наявну таблицю `location_person_assignments` в одній транзакції. Читального каналу немає: закріплені особи виводяться з `responsiblePeople.list` за `locationIds`. Картка живе у фічі `responsible-people` (`/settings/locations/$locationId`); `ReferenceSection` лише відображає посилання на неї, адресу дає `settings`.

**Tech Stack:** Electron, TypeScript, better-sqlite3, Zod, Vitest; React 19, Ant Design 6, TanStack Query/Router, React Hook Form.

**Spec:** `docs/spec.md` §4.4 (редагування з обох боків), §8 (рядок про посилання), §8.5 (картка місця); обґрунтування — `docs/architecture.md`, «Закріплення осіб за місцями (рішення 56)».

## Global Constraints

- Закріплення — **підказка**: не входить до ключа залишку, не пишеться в `balances`, не змінює наявних операцій і документів.
- Нове закріплення — лише за **активним місцем** і **активною особою**; повторне закріплення тієї самої пари нічого не змінює й не є помилкою; відкріпити можна й за деактивованим місцем, і для деактивованої особи; відкріплення неіснуючої пари — не помилка.
- Схему не чіпати: таблиця `location_person_assignments` уже є, `SCHEMA_STAMP` лишається `3`.
- IPC: кожен канал має власну `z.strictObject` `{ locationId: identifierSchema, personId: identifierSchema }` і sender check через наявний `register`; результат — `Result` зі стабільним кодом.
- Відмови: `PERSON_LOCATION_NOT_FOUND` («Місце зберігання не знайдено»), `PERSON_LOCATION_INACTIVE` («Місце зберігання деактивовано») — вже існують; `CATALOG_RECORD_NOT_FOUND` з `recordType: 'RESPONSIBLE_PERSON'` для невідомої особи (так само, як у `update`); новий `PERSON_INACTIVE` («Особу деактивовано»). Усі перевірки — до першого запису.
- Тексти (українською, поруч із фічею): заголовок картки — назва місця; підзаголовок «Картка місця зберігання»; стани «Активне» / «Неактивне» для місця, «Активна» / «Неактивна» для особи; дії «Закріпити особу», «Відкріпити»; порожня таблиця «За цим місцем ще не закріплено осіб»; пояснення в модалці, коли кандидатів немає: «Немає активних осіб, які ще не закріплені за цим місцем.» з посиланням «Створити особу»; невідоме місце «Місце зберігання не знайдено».
- Перед кодом у зоні прочитати `docs/rules/backend.md` (Task 1–2) або `docs/rules/renderer.md` (Task 3).
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test`. Коміти завершувати рядком `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Файли `docs/spec.md` і `docs/architecture.md` мають незакомічені зміни автора — не додавати їх до комітів коду.

## Review Focus

1. **Два вікна закріплюють ту саму пару** — друге не падає на первинному ключі (Task 1 тест 2).
2. **Особу деактивовано після закріплення** — вона лишається в таблиці картки з позначкою «Неактивна» і її можна відкріпити (Task 1 тест 5; Task 3 ручна перевірка).
3. **Місце деактивовано** — на картці немає дії «Закріпити особу», а відкріпити можна (Task 1 тест 4; Task 3 ручна перевірка).
4. **Адреса картки з неіснуючим або застарілим ідентифікатором** — «Місце зберігання не знайдено», а не порожня картка (Task 3 ручна перевірка).
5. **Пошук у вкладці «Місця зберігання»** — продовжує працювати, коли назва стала посиланням (Task 3 ручна перевірка).

---

### Task 1: Домен, порт і use case закріплень

**Files:**
- Modify: `src/domain/responsible-people.ts`
- Modify: `src/application/ports/responsible-person-repository.ts`
- Create: `src/application/use-cases/responsible-people/manage-location-assignments.ts`
- Modify: `src/infrastructure/database/sqlite-responsible-person-repository.ts`
- Modify: `src/shared/contracts.ts` (перелік кодів помилок, поруч із `PERSON_LOCATION_INACTIVE`)
- Test: `tests/integration/location-assignments-flow.test.ts` (створити)

**Interfaces:**
- Produces (domain): `type LocationAssignmentFailure = PersonLocationFailure | { code: 'PERSON_INACTIVE'; message: 'Особу деактивовано' } | { code: 'CATALOG_RECORD_NOT_FOUND'; message: 'Відповідальну особу не знайдено'; recordType: 'RESPONSIBLE_PERSON'; recordId: string }`; `planLocationAssignment(input: { location: { id: string; isActive: boolean } | null; person: { id: string; isActive: boolean } | null; personId: string }): Result<void, LocationAssignmentFailure>` — порядок перевірок: місце відсутнє → `PERSON_LOCATION_NOT_FOUND`; місце неактивне → `PERSON_LOCATION_INACTIVE`; особа відсутня → `CATALOG_RECORD_NOT_FOUND`; особа неактивна → `PERSON_INACTIVE`.
- Produces (port, додається до `ResponsiblePersonRepository`): `findPersonState(input: { transaction; id: string }): { id: string; isActive: boolean } | null`; `addLocationAssignment(input: { transaction; locationId: string; personId: string }): void` (ідемпотентно); `removeLocationAssignment(input: { transaction; locationId: string; personId: string }): void` (ідемпотентно). `listLocationStates` уже є.
- Produces (use case): `class ManageLocationAssignments<Transaction = unknown>` з конструктором `(transactions: TransactionRunner<Transaction>, repository: ResponsiblePersonRepository<Transaction>)`; `assign(input: { locationId: string; personId: string }): Promise<Result<void, LocationAssignmentsFailure>>`; `unassign(input: { locationId: string; personId: string }): Promise<Result<void, LocationAssignmentsFailure>>`; `type LocationAssignmentsFailure = LocationAssignmentFailure | { code: 'STORAGE_FAILURE'; message: string }`.
- Produces (contracts): код `'PERSON_INACTIVE'` у переліку кодів публічних помилок.

- [ ] **Step 1: Failing tests.** Створити `tests/integration/location-assignments-flow.test.ts`:

```ts
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { ManageLocationAssignments } from '../../src/application/use-cases/responsible-people/manage-location-assignments';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteResponsiblePersonRepository } from '../../src/infrastructure/database/sqlite-responsible-person-repository';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';

const databases: BetterSqlite3.Database[] = [];
afterEach(() => { for (const sqlite of databases.splice(0)) sqlite.close(); });

function flow() {
  const sqlite = new BetterSqlite3(':memory:');
  sqlite.pragma('foreign_keys = ON');
  createSchema(sqlite);
  databases.push(sqlite);
  sqlite.prepare("INSERT INTO locations (id, name) VALUES ('loc-a', 'Склад'), ('loc-b', 'Підрозділ')").run();
  sqlite.prepare(`INSERT INTO responsible_people (id, name, created_at, updated_at)
    VALUES ('p-1', 'Іваненко', '2026-10-01', '2026-10-01'), ('p-2', 'Петренко', '2026-10-01', '2026-10-01')`).run();
  const assignments = new ManageLocationAssignments(new SqliteTransactionRunner(sqlite), new SqliteResponsiblePersonRepository());
  const rows = () => sqlite
    .prepare('SELECT location_id AS locationId, person_id AS personId FROM location_person_assignments ORDER BY location_id, person_id')
    .all();
  return { sqlite, assignments, rows };
}

describe('location assignments flow', () => {
  it('assigns an active person to an active location', async () => {
    const f = flow();
    expect(await f.assignments.assign({ locationId: 'loc-a', personId: 'p-1' })).toEqual({ ok: true, value: undefined });
    expect(f.rows()).toEqual([{ locationId: 'loc-a', personId: 'p-1' }]);
  });

  it('treats a repeated assignment of the same pair as success with one row', async () => {
    const f = flow();
    await f.assignments.assign({ locationId: 'loc-a', personId: 'p-1' });
    expect(await f.assignments.assign({ locationId: 'loc-a', personId: 'p-1' })).toEqual({ ok: true, value: undefined });
    expect(f.rows()).toEqual([{ locationId: 'loc-a', personId: 'p-1' }]);
  });

  it('rejects an unknown location, an unknown person and writes nothing', async () => {
    const f = flow();
    expect(await f.assignments.assign({ locationId: 'missing', personId: 'p-1' }))
      .toMatchObject({ ok: false, error: { code: 'PERSON_LOCATION_NOT_FOUND' } });
    expect(await f.assignments.assign({ locationId: 'loc-a', personId: 'missing' }))
      .toMatchObject({ ok: false, error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'RESPONSIBLE_PERSON', recordId: 'missing' } });
    expect(f.rows()).toEqual([]);
  });

  it('rejects a new assignment to a deactivated location but lets the existing one be removed', async () => {
    const f = flow();
    await f.assignments.assign({ locationId: 'loc-a', personId: 'p-1' });
    f.sqlite.prepare("UPDATE locations SET is_active = 0 WHERE id IN ('loc-a', 'loc-b')").run();
    expect(await f.assignments.assign({ locationId: 'loc-b', personId: 'p-1' }))
      .toMatchObject({ ok: false, error: { code: 'PERSON_LOCATION_INACTIVE' } });
    expect(await f.assignments.unassign({ locationId: 'loc-a', personId: 'p-1' })).toEqual({ ok: true, value: undefined });
    expect(f.rows()).toEqual([]);
  });

  it('rejects a deactivated person for a new assignment but lets an existing one be removed', async () => {
    const f = flow();
    await f.assignments.assign({ locationId: 'loc-a', personId: 'p-1' });
    f.sqlite.prepare("UPDATE responsible_people SET is_active = 0 WHERE id = 'p-1'").run();
    expect(await f.assignments.assign({ locationId: 'loc-b', personId: 'p-1' }))
      .toMatchObject({ ok: false, error: { code: 'PERSON_INACTIVE' } });
    expect(await f.assignments.unassign({ locationId: 'loc-a', personId: 'p-1' })).toEqual({ ok: true, value: undefined });
    expect(f.rows()).toEqual([]);
  });

  it('removes only the requested pair and treats a missing pair as success', async () => {
    const f = flow();
    await f.assignments.assign({ locationId: 'loc-a', personId: 'p-1' });
    await f.assignments.assign({ locationId: 'loc-a', personId: 'p-2' });
    await f.assignments.assign({ locationId: 'loc-b', personId: 'p-1' });
    expect(await f.assignments.unassign({ locationId: 'loc-a', personId: 'p-1' })).toEqual({ ok: true, value: undefined });
    expect(await f.assignments.unassign({ locationId: 'loc-a', personId: 'p-1' })).toEqual({ ok: true, value: undefined });
    expect(f.rows()).toEqual([
      { locationId: 'loc-a', personId: 'p-2' },
      { locationId: 'loc-b', personId: 'p-1' },
    ]);
  });
});
```

- [ ] **Step 2:** `pnpm vitest run tests/integration/location-assignments-flow.test.ts` — FAIL (модуль `manage-location-assignments` не існує).
- [ ] **Step 3:** Додати в кінець `src/domain/responsible-people.ts`:

```ts
export type LocationAssignmentFailure =
  | PersonLocationFailure
  | { code: 'PERSON_INACTIVE'; message: 'Особу деактивовано' }
  | { code: 'CATALOG_RECORD_NOT_FOUND'; message: 'Відповідальну особу не знайдено'; recordType: 'RESPONSIBLE_PERSON'; recordId: string };

/** A new assignment needs an active location and an active person; removing one needs neither. */
export function planLocationAssignment(input: {
  location: { id: string; isActive: boolean } | null;
  person: { id: string; isActive: boolean } | null;
  personId: string;
}): Result<void, LocationAssignmentFailure> {
  if (!input.location) return err({ code: 'PERSON_LOCATION_NOT_FOUND', message: 'Місце зберігання не знайдено' });
  if (!input.location.isActive) return err({ code: 'PERSON_LOCATION_INACTIVE', message: 'Місце зберігання деактивовано' });
  if (!input.person) {
    return err({ code: 'CATALOG_RECORD_NOT_FOUND', message: 'Відповідальну особу не знайдено', recordType: 'RESPONSIBLE_PERSON', recordId: input.personId });
  }
  if (!input.person.isActive) return err({ code: 'PERSON_INACTIVE', message: 'Особу деактивовано' });
  return ok(undefined);
}
```

У `ResponsiblePersonRepository` додати (перед `saveAttributeValues`):

```ts
  findPersonState(input: { transaction: Transaction; id: string }): { id: string; isActive: boolean } | null;
  /** Idempotent: an existing pair is left as it is. */
  addLocationAssignment(input: { transaction: Transaction; locationId: string; personId: string }): void;
  /** Idempotent: a missing pair is not an error. */
  removeLocationAssignment(input: { transaction: Transaction; locationId: string; personId: string }): void;
```

У `SqliteResponsiblePersonRepository` додати:

```ts
  public findPersonState(input: { transaction: Database; id: string }): { id: string; isActive: boolean } | null {
    const row = input.transaction.prepare('SELECT id, is_active AS isActive FROM responsible_people WHERE id = ?')
      .get(input.id) as { id: string; isActive: number } | undefined;
    return row ? { id: row.id, isActive: row.isActive === 1 } : null;
  }

  public addLocationAssignment(input: { transaction: Database; locationId: string; personId: string }): void {
    input.transaction.prepare('INSERT OR IGNORE INTO location_person_assignments (location_id, person_id) VALUES (?, ?)')
      .run(input.locationId, input.personId);
  }

  public removeLocationAssignment(input: { transaction: Database; locationId: string; personId: string }): void {
    input.transaction.prepare('DELETE FROM location_person_assignments WHERE location_id = ? AND person_id = ?')
      .run(input.locationId, input.personId);
  }
```

Створити `src/application/use-cases/responsible-people/manage-location-assignments.ts`:

```ts
import { planLocationAssignment, type LocationAssignmentFailure } from '../../../domain/responsible-people';
import { ok, type Result } from '../../../domain/result';
import type { ResponsiblePersonRepository } from '../../ports/responsible-person-repository';
import type { TransactionRunner } from '../../ports/transaction-runner';

export type LocationAssignmentsFailure = LocationAssignmentFailure | { code: 'STORAGE_FAILURE'; message: string };

type Assignment = { locationId: string; personId: string };

const storageFailure: LocationAssignmentsFailure = { code: 'STORAGE_FAILURE', message: 'Не вдалося змінити закріплення особи' };

/** Edits one «місце — особа» pair from the location's side; the person card edits the same pairs (decision 56). */
export class ManageLocationAssignments<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly repository: ResponsiblePersonRepository<Transaction>,
  ) {}

  public assign(input: Assignment): Promise<Result<void, LocationAssignmentsFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const plan = planLocationAssignment({
          location: this.repository.listLocationStates({ transaction, ids: [input.locationId] })[0] ?? null,
          person: this.repository.findPersonState({ transaction, id: input.personId }),
          personId: input.personId,
        });
        if (!plan.ok) return plan;
        this.repository.addLocationAssignment({ transaction, ...input });
        return ok(undefined);
      },
    });
  }

  public unassign(input: Assignment): Promise<Result<void, LocationAssignmentsFailure>> {
    return this.transactions.run({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        this.repository.removeLocationAssignment({ transaction, ...input });
        return ok(undefined);
      },
    });
  }
}
```

У `src/shared/contracts.ts` додати `| 'PERSON_INACTIVE'` після `| 'PERSON_LOCATION_INACTIVE'`.

- [ ] **Step 4:** тест — PASS (6/6); `pnpm typecheck && pnpm lint && pnpm test`.
- [ ] **Step 5:** Commit `feat(responsible-people): assign and unassign people from a location` (додати лише файли коду й тесту).

### Task 2: IPC — канали закріплення

**Files:**
- Modify: `src/shared/ipc/channels.ts`, `src/shared/schemas.ts`, `src/shared/contracts.ts` (`AccountingApi['responsiblePeople']`)
- Modify: `src/main/register-ipc.ts` (`IpcServices`), `src/main/register-responsible-people-ipc.ts`, `src/main/composition-root.ts`
- Modify: `src/preload/accounting-api.ts`
- Test: `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes (Task 1): `ManageLocationAssignments.assign/unassign`.
- Produces: канали `responsiblePersonAssignToLocation: 'accounting:responsible-people:assign-to-location'`, `responsiblePersonUnassignFromLocation: 'accounting:responsible-people:unassign-from-location'`; схеми `responsiblePersonAssignToLocationRequestSchema` і `responsiblePersonUnassignFromLocationRequestSchema` (обидві `z.strictObject({ locationId: identifierSchema, personId: identifierSchema })`); тип `LocationAssignmentRequest = { readonly locationId: string; readonly personId: string }` (у `schemas.ts`, виведений зі схеми); `IpcServices.locationAssignments: Pick<ManageLocationAssignments, 'assign' | 'unassign'>`; `window.accountingApi.responsiblePeople.assignToLocation(request): Promise<Result<void>>` і `unassignFromLocation(request): Promise<Result<void>>`.

- [ ] **Step 1: Failing tests** у `ipc-handlers.test.ts` (за зразком тестів `responsiblePersonCreate`):
  1. У таблицю маршрутизації preload→канал (поруч із записами `api.responsiblePeople.*`, ~рядок 1066) додати два записи: `api.responsiblePeople.assignToLocation({ locationId: 'l1', personId: 'p1' })` → `ipcChannels.responsiblePersonAssignToLocation`, `request: { locationId: 'l1', personId: 'p1' }` і так само `unassignFromLocation` → `responsiblePersonUnassignFromLocation`.
  2. Перелік ключів `Object.keys(api.responsiblePeople)` (~рядок 590) доповнити `'assignToLocation', 'unassignFromLocation'` у кінці; перелік сервісів (~рядок 513) — `'locationAssignments'`.
  3. Новий `it`: для кожного з двох каналів відхиляються `{ locationId: 'l1', personId: 'p1', extra: true }`, `{ locationId: '', personId: 'p1' }`, `{ locationId: 'l1' }` з `INVALID_REQUEST`, а сервіс не викликається (`vi.spyOn(services.locationAssignments, 'assign')`).
  4. Новий `it`: з недовіреним відправником (`registerForTest(services, false)`) обидва канали повертають `UNAUTHORIZED_IPC_SENDER`.
  5. Новий `it`: коректний запит викликає `assign`/`unassign` з `{ locationId: 'l1', personId: 'p1' }`.
  6. У `createStubIpcServices` додати `locationAssignments: { assign: async () => ({ ok: true, value: undefined }), unassign: async () => ({ ok: true, value: undefined }) }`.
- [ ] **Step 2:** `pnpm vitest run tests/integration/ipc-handlers.test.ts` — FAIL.
- [ ] **Step 3:** Реалізувати: канали в `channels.ts` після `responsiblePersonUpdate`; схеми в `schemas.ts` після `responsiblePersonUpdateRequestSchema`:

```ts
export const responsiblePersonAssignToLocationRequestSchema = z.strictObject({ locationId: identifierSchema, personId: identifierSchema });
export const responsiblePersonUnassignFromLocationRequestSchema = z.strictObject({ locationId: identifierSchema, personId: identifierSchema });
export type LocationAssignmentRequest = z.infer<typeof responsiblePersonAssignToLocationRequestSchema>;
```

У `contracts.ts` (імпорт типу з `schemas`, як для `ResponsiblePersonUpdateRequest`) у `responsiblePeople` додати `assignToLocation(request: LocationAssignmentRequest): Promise<Result<void>>;` і `unassignFromLocation(request: LocationAssignmentRequest): Promise<Result<void>>;`. У `register-ipc.ts` — поле `locationAssignments` у `IpcServices`. У `register-responsible-people-ipc.ts` після `responsiblePersonUpdate`:

```ts
  const { locationAssignments } = input.services;
  register(input, { channel: ipcChannels.responsiblePersonAssignToLocation, schema: responsiblePersonAssignToLocationRequestSchema, invoke: (request) => locationAssignments.assign(request), mapValue: command(ipcChannels.responsiblePersonAssignToLocation) });
  register(input, { channel: ipcChannels.responsiblePersonUnassignFromLocation, schema: responsiblePersonUnassignFromLocationRequestSchema, invoke: (request) => locationAssignments.unassign(request), mapValue: command(ipcChannels.responsiblePersonUnassignFromLocation) });
```

(імпортувати обидві схеми). У `composition-root.ts` після `responsiblePeople`: `locationAssignments: new ManageLocationAssignments(templateTransactions, responsiblePersonRepository),` (+ імпорт). У `accounting-api.ts` у `responsiblePeopleCapabilities`:

```ts
    assignToLocation: (request) => call(ipcChannels.responsiblePersonAssignToLocation, request),
    unassignFromLocation: (request) => call(ipcChannels.responsiblePersonUnassignFromLocation, request),
```

- [ ] **Step 4:** `pnpm vitest run tests/integration/ipc-handlers.test.ts` — PASS; повний гейт.
- [ ] **Step 5:** Commit `feat(responsible-people): assignment IPC channels`.

### Task 3: Картка місця в renderer

**Files:**
- Modify: `src/features/responsible-people/api/responsible-people-api.ts` (дві мутації)
- Modify: `src/features/responsible-people/routes.tsx`
- Create: `src/features/responsible-people/pages/LocationPage/LocationPage.tsx`, `index.ts`
- Create: `src/features/responsible-people/ui/LocationAssignedPeople/LocationAssignedPeople.tsx`, `index.ts`
- Create: `src/features/responsible-people/ui/AssignPersonModal/AssignPersonModal.tsx`, `index.ts`
- Modify: `src/features/references/ui/ReferenceSection/ReferenceSection.tsx`
- Modify: `src/features/settings/pages/SettingsPage/SettingsPage.tsx`

**Interfaces:**
- Consumes (Task 2): `window.accountingApi.responsiblePeople.assignToLocation/unassignFromLocation`; наявні `useResponsiblePeopleQuery({ includeInactive: true })`, `useReferenceOptions('LOCATION')` (з `../../../references`).
- Produces: `useAssignPersonToLocation()` і `useUnassignPersonFromLocation()` — мутації з аргументом `LocationAssignmentRequest`, що після успіху інвалідують кеш осіб (`responsiblePeopleKeys.people()`); маршрут `/settings/locations/$locationId` (без search-параметрів); `ReferenceSection` отримує необов'язковий проп `renderName?: (record: ReferenceDto) => ReactNode` — вміст клітинки «Назва».

Файли `pages/*/index.ts` і `ui/*/index.ts` — за зразком наявних (`export { X } from './X';`).

- [ ] **Step 1: Мутації.** У `responsible-people-api.ts` (імпортувати тип `LocationAssignmentRequest` з `schemas`):

```ts
function useInvalidatePeople() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: responsiblePeopleKeys.people() });
}

export function useAssignPersonToLocation() {
  const invalidate = useInvalidatePeople();
  return useMutation({
    mutationFn: (request: LocationAssignmentRequest): Promise<void> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.assignToLocation(request),
      'Не вдалося закріпити особу',
    ),
    onSuccess: invalidate,
    retry: false,
  });
}

export function useUnassignPersonFromLocation() {
  const invalidate = useInvalidatePeople();
  return useMutation({
    mutationFn: (request: LocationAssignmentRequest): Promise<void> => invokeAccountingApi(
      () => window.accountingApi.responsiblePeople.unassignFromLocation(request),
      'Не вдалося відкріпити особу',
    ),
    onSuccess: invalidate,
    retry: false,
  });
}
```

- [ ] **Step 2: Маршрут.** У `routes.tsx` додати до `createResponsiblePeopleRoutes` (і до повернутого кортежу) та оновити коментар «Навігаційного пункту фіча не має»: картка місця теж досяжна лише з вкладки «Місця зберігання»:

```ts
  const locationRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/settings/locations/$locationId',
    staticData: { screenLabel: 'Місце зберігання', sectionKey: 'settings' },
    component: LocationPage,
  });
  return [createPersonRoute, personRoute, locationRoute] as const;
```

Перевірити, що складання дерева маршрутів у `renderer/app` розгортає кортеж (а не перелічує елементи поіменно); інакше додати третій маршрут там.

- [ ] **Step 3: `LocationAssignedPeople`** — таблиця закріплених осіб. Props: `{ readonly locationId: string; readonly people: readonly ResponsiblePersonDto[] }`.

```tsx
import { Link } from '@tanstack/react-router';
import { App as AntdApp, Button, Empty, Popconfirm, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type { ResponsiblePersonDto } from '../../../../shared/contracts';
import { useUnassignPersonFromLocation } from '../../api/responsible-people-api';

type Props = {
  readonly locationId: string;
  readonly people: readonly ResponsiblePersonDto[];
};

export function LocationAssignedPeople({ locationId, people }: Props) {
  const { notification } = AntdApp.useApp();
  const unassignment = useUnassignPersonFromLocation();

  async function unassign(person: ResponsiblePersonDto): Promise<void> {
    try {
      await unassignment.mutateAsync({ locationId, personId: person.id });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відкріпити особу'));
    }
  }

  const columns: ColumnsType<ResponsiblePersonDto> = [
    {
      title: 'ПІБ',
      render: (_, person) => <Link to="/settings/people/$personId" params={{ personId: person.id }}>{person.name}</Link>,
    },
    {
      title: 'Стан',
      align: 'center',
      render: (_, person) => (person.isActive ? 'Активна' : <Tag>Неактивна</Tag>),
    },
    {
      title: 'Дії',
      align: 'center',
      width: 140,
      render: (_, person) => (
        <Popconfirm
          title={`Відкріпити «${person.name}» від місця?`}
          description="Залишки й операції не зміняться: закріплення лише підказує вибір особи."
          okText="Відкріпити"
          cancelText="Скасувати"
          onConfirm={() => void unassign(person)}
        >
          <Button type="link" danger loading={unassignment.isPending && unassignment.variables?.personId === person.id}>
            Відкріпити
          </Button>
        </Popconfirm>
      ),
    },
  ];

  return (
    <Table
      rowKey="id"
      columns={columns}
      dataSource={people}
      pagination={false}
      locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="За цим місцем ще не закріплено осіб" /> }}
    />
  );
}
```

- [ ] **Step 4: `AssignPersonModal`** — вибір однієї особи з кандидатів. Props: `{ readonly locationId: string; readonly candidates: readonly ResponsiblePersonDto[]; readonly open: boolean; readonly onClose: () => void }`. Форма — React Hook Form + Zod (`z.object({ personId: z.string().min(1, 'Оберіть особу') })`, `useForm` з `zodResolver`, `Controller` над `Select` з `showSearch={{ optionFilterProp: 'label' }}` і `options` з `candidates`). Підтвердження викликає `useAssignPersonToLocation().mutateAsync({ locationId, personId })`, при успіху `reset()` і `onClose()`; при помилці — `notification.error(failureNotification(error, 'Не вдалося закріпити особу'))`, значення зберігаються. Коли `candidates.length === 0`, замість `Select` показати `Typography.Text type="secondary"` «Немає активних осіб, які ще не закріплені за цим місцем.» і `<Link to="/settings/people/new">Створити особу</Link>`, а кнопку підтвердження вимкнути. `Modal`: `title="Закріпити особу"`, `okText="Закріпити"`, `cancelText="Скасувати"`, `destroyOnHidden`, `confirmLoading` з мутації. Стан модалки (`open`) належить сторінці.

- [ ] **Step 5: `LocationPage`.** Читає `locationId` через `getRouteApi('/settings/locations/$locationId')` один раз на рівні модуля; дані — `useReferenceOptions('LOCATION')` і `useResponsiblePeopleQuery({ includeInactive: true })`. Шапка `header = { backTo: '/settings', backSearch: { tab: 'locations' } } as const`. Структура за зразком `ResponsiblePersonPage`: завантаження → `LoadingState` «Завантаження місця зберігання…»; помилка → `AlertState` з `publicErrorOf(...)`; місця немає в довіднику → `EmptyState` «Місце зберігання не знайдено» (усе всередині `Page`, заголовок «Місце зберігання»). Інакше:

```tsx
const assigned = (people.data ?? []).filter((person) => person.locationIds.includes(locationId));
const candidates = (people.data ?? []).filter((person) => person.isActive && !person.locationIds.includes(locationId));
// …
<Page
  title={location.name}
  subtitle={<Space size="small" wrap>{location.isActive ? <Tag color="success">Активне</Tag> : <Tag>Неактивне</Tag>}<span>Картка місця зберігання</span></Space>}
  {...header}
  actions={location.isActive ? <Button type="primary" onClick={() => setIsAssigning(true)}>Закріпити особу</Button> : null}
>
  <Card>
    <Typography.Paragraph type="secondary">
      Закріплені особи показуються першими, коли в операції обирають особу для цього місця. На залишки й проведення закріплення не впливає.
    </Typography.Paragraph>
    <LocationAssignedPeople locationId={locationId} people={assigned} />
  </Card>
  <AssignPersonModal locationId={locationId} candidates={candidates} open={isAssigning} onClose={() => setIsAssigning(false)} />
</Page>
```

`useState` для `isAssigning` — до будь-якого раннього `return` (правила хуків).

- [ ] **Step 6: Вхід на картку.** У `ReferenceSection` додати проп `renderName?: (record: ReferenceDto) => ReactNode` і в колонці «Назва» `render: (_, record) => (renderName ? renderName(record) : record.name)`. У `SettingsPage` імпортувати `Link` з `@tanstack/react-router` і для вкладки місць передати:

```tsx
: <ReferenceSection
    kind={section.kind}
    query={query}
    searchField={searchField}
    renderName={section.kind === 'LOCATION'
      ? (record) => <Link to="/settings/locations/$locationId" params={{ locationId: record.id }}>{record.name}</Link>
      : undefined}
  />
```

Пошук лишається за `record.name` у `ReferenceSection` — розмітка його не торкається.

- [ ] **Step 7:** `pnpm typecheck && pnpm lint && pnpm test` — чисто. Ручна перевірка в `pnpm start`: відкрити картку з вкладки «Місця зберігання»; закріпити особу, побачити її в таблиці й на картці особи в полі «Місця зберігання»; повторити закріплення тієї самої; відкріпити; деактивувати особу — вона лишається з позначкою й відкріплюється; деактивувати місце — немає «Закріпити особу», відкріпити можна; вручну вписати в адресу неіснуючий `$locationId`; пошук у вкладці по назві з посиланням; посилання на особу з таблиці веде на її картку.
- [ ] **Step 8:** Commit `feat(responsible-people): storage location card`.

### Task 4: Документи стану й приймання

**Files:**
- Modify: `docs/status.md` (бекенд і renderer; IPC +2 → 80 каналів)
- Delete: цей план і, якщо ще лишився, `docs/superpowers/plans/2026-10-05-location-person-assignments.md` — після приймання (`CLAUDE.md`)

- [ ] **Step 1:** Пройти чекліст «Before marking a step complete» з `CLAUDE.md`, особливо пункти 3 (лише публічні API: `LocationPage` не експортується з `index.ts` фічі), 5 (`balances` не пишеться), 6 (транзакцію відкриває use case), 9–10 (закріплення — конфігурація, зміна не міняє створених документів).
- [ ] **Step 2:** Оновити `docs/status.md`: рядок бекенда (`ManageLocationAssignments`, два канали, відмова `PERSON_INACTIVE`), рядок renderer (картка `/settings/locations/$locationId`, вхід із вкладки місць), кількість каналів 78 → 80, рядок «Звірка з кодом». Позначити ручний прохід як виконаний лише якщо він справді виконаний.
- [ ] **Step 3:** Commit `docs: location card status`.
