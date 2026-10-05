# Закріплення відповідальних осіб за місцями зберігання — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Особу можна закріпити за місцями зберігання на її картці; у майстрі операції сторона надходження групує осіб за закріпленням, а сторона вибуття пропонує лише осіб із залишком у вибраному місці.

**Architecture:** Нова конфігураційна таблиця `location_person_assignments`, яку пише `ManageResponsiblePeople` у транзакції збереження особи; `ResponsiblePersonDto` несе `locationIds`. Звуження на стороні вибуття — новий читальний канал `operations:source-people` над `balances`. У renderer `ReferenceSelect` отримує необов'язкові `preferred`, `allowedIds`, `disabled`, `placeholder`; фіча `responsible-people` експортує хук `usePeopleAssignedToLocation`.

**Tech Stack:** Electron, TypeScript, better-sqlite3, Zod, Vitest; React 19, Ant Design 6, TanStack Query, React Hook Form.

**Spec:** `docs/spec.md` §4.4, §8.2.1 п. 3, §8.3 (абзац про поле відповідальної особи), §8.5, §12 рішення 56; обґрунтування й виняток схеми — `docs/architecture.md`, «Закріплення осіб за місцями (рішення 56)».

## Global Constraints

- Закріплення — **підказка**: не входить до ключа залишку, не перевіряється при проведенні, не пишеться в `balances`, не змінює наявних операцій і документів.
- Нове закріплення — лише за активним місцем; наявне закріплення за деактивованим місцем зберігається й не блокує збереження інших змін.
- Особа без закріплень і місце без закріплених осіб поводяться як сьогодні: перелік без груп.
- `SCHEMA_STAMP` лишається `3`. Додаткове створення таблиці для наявної бази — лише `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS` для `location_person_assignments`, нічого більше (виняток записано в `docs/architecture.md`).
- IPC: `locationIds: z.array(identifierSchema).max(500)` у `z.strictObject` create/update особи; новий канал — власна `z.strictObject({ locationId: identifierSchema })` і sender check через наявний `register`.
- Тексти: групи «Закріплені за місцем» / «Інші особи»; поле картки «Місця зберігання»; плейсхолдер сторони вибуття до вибору місця «Спершу оберіть місце зберігання»; пояснення «У цьому місці в особи немає залишку»; позначка неактивного місця «(неактивне)»; відмови `'Місце зберігання не знайдено'`, `'Місце зберігання деактивовано'`.
- Перед кодом у зоні прочитати `docs/rules/backend.md` (Task 1–3) або `docs/rules/renderer.md` (Task 4–5).
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test`. Трейлери `Co-Authored-By` / `Claude-Session`.

## Review Focus

1. **Наявна робоча база зі штампом 3 без нової таблиці** — відкривається, таблиця з'являється, дані на місці (Task 1 тест 2).
2. **Відновлення старої резервної копії** — та сама гілка `createSchema` через `openDatabase` (Task 1 тест 2 покриває механізм; ручна перевірка відновлення в Task 6).
3. **Місце деактивовано після закріплення, особу редагують** — збереження проходить, закріплення лишається (Task 2 тест 3).
4. **Дублікат ідентифікатора місця в запиті** — без порушення первинного ключа, один рядок (Task 2 тест 5).
5. **Стара чернетка, особа джерела без залишку в місці** — вибір лишається з поясненням, не скидається (Task 5, ручна перевірка).

---

### Task 1: Схема — таблиця закріплень

**Files:**
- Modify: `src/infrastructure/database/create-schema.ts`
- Modify: `tests/integration/database-schema.test.ts` (перелік таблиць ~255, перелік об'єктів ~582)

**Interfaces:**
- Produces: таблиця `location_person_assignments (location_id TEXT NOT NULL REFERENCES locations(id), person_id TEXT NOT NULL REFERENCES responsible_people(id), PRIMARY KEY (location_id, person_id))`, індекс `location_person_assignments_person_idx ON (person_id)`.

- [ ] **Step 1: Failing tests** у `database-schema.test.ts`: додати `'location_person_assignments'` до очікуваних переліків таблиць/об'єктів; новий тест:

```ts
it('adds the assignment table to an existing database with the current stamp and keeps its rows', () => {
  const path = createTestDatabasePath();
  const first = openTrackedDatabase(path);
  first.sqlite.prepare("INSERT INTO locations (id, name) VALUES ('loc-1', 'Склад')").run();
  first.sqlite.exec('DROP TABLE location_person_assignments');
  first.close();
  const reopened = openTrackedDatabase(path);
  expect(reopened.sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'location_person_assignments'").get()).toBeDefined();
  expect(reopened.sqlite.prepare('SELECT count(*) AS n FROM locations').get()).toEqual({ n: 1 });
});
```

- [ ] **Step 2:** `pnpm vitest run tests/integration/database-schema.test.ts` — FAIL.
- [ ] **Step 3:** Константа `locationPersonAssignmentTables` (DDL вище з `IF NOT EXISTS`) входить до `baseline`; у `createSchema` гілка `stamp === SCHEMA_STAMP` виконує `sqlite.exec(locationPersonAssignmentTables)` перед `return`. Коментар біля гілки посилається на виняток в `architecture.md`.
- [ ] **Step 4:** Тест — PASS; повний гейт.
- [ ] **Step 5:** Commit `feat(schema): location person assignments table`.

### Task 2: Закріплення в збереженні й читанні особи

**Files:**
- Modify: `src/domain/responsible-people.ts`
- Modify: `src/application/ports/responsible-person-repository.ts`, `src/application/ports/responsible-people-queries.ts`
- Modify: `src/application/use-cases/responsible-people/manage-responsible-people.ts`
- Modify: `src/infrastructure/database/sqlite-responsible-person-repository.ts`, `sqlite-responsible-people-queries.ts`
- Modify: `src/shared/schemas.ts` (~153–158), `src/shared/contracts.ts` (`ResponsiblePersonDto` ~642), `src/main/register-responsible-people-ipc.ts`
- Test: `tests/integration/responsible-people-flow.test.ts`; виклики, які позначить typecheck

**Interfaces:**
- Produces (domain): `type PersonLocationFailure = { code: 'PERSON_LOCATION_NOT_FOUND'; message: 'Місце зберігання не знайдено' } | { code: 'PERSON_LOCATION_INACTIVE'; message: 'Місце зберігання деактивовано' }`; `planLocationAssignments(input: { requested: readonly string[]; current: readonly string[]; locations: readonly { id: string; isActive: boolean }[] }): Result<readonly string[], PersonLocationFailure>` — дедуплікує; невідоме → NOT_FOUND; неактивне, якого немає в `current` → INACTIVE.
- Produces (port): `listLocationStates({ transaction, ids }): readonly { id: string; isActive: boolean }[]`; `listLocationAssignments({ transaction, personId }): readonly string[]`; `replaceLocationAssignments({ transaction, personId, locationIds }): void`.
- Produces (DTO): `ResponsiblePersonDto.locationIds: readonly string[]` (усі закріплення, і за неактивними місцями).
- Produces (use case): `PersonInput.locationIds: readonly string[]`; `ResponsiblePeopleFailure` включає `PersonLocationFailure`. Усі перевірки — до першого запису.

- [ ] **Step 1: Failing tests** у `responsible-people-flow.test.ts` (місця вставляти SQL-ом у `locations`):
  1. `create` з `locationIds: ['loc-a','loc-b']` → `list` повертає особу з `locationIds` `['loc-a','loc-b']` (порядок за `location_id`).
  2. `create` з невідомим місцем → `PERSON_LOCATION_NOT_FOUND`, особи немає.
  3. Закріпити за `loc-a`, деактивувати `loc-a`, `update` з `locationIds: ['loc-a']` і новим ПІБ → `ok`, закріплення лишилось.
  4. `update` з новим неактивним `loc-c` → `PERSON_LOCATION_INACTIVE`, ПІБ не змінився.
  5. `create` з `['loc-a','loc-a']` → `ok`, один рядок.
  6. `update` з `[]` знімає всі закріплення.
- [ ] **Step 2:** `pnpm vitest run tests/integration/responsible-people-flow.test.ts` — FAIL.
- [ ] **Step 3:** Реалізувати за Interfaces. Читання `locationIds` — один додатковий запит по всій таблиці, згрупований у `Map`, без N+1. IPC-обробник передає `locationIds` як є.
- [ ] **Step 4:** Тести — PASS; гейт.
- [ ] **Step 5:** Commit `feat(responsible-people): assign people to storage locations`.

### Task 3: Читальний канал осіб джерела

**Files:**
- Modify: `src/application/ports/operation-queries.ts`, `src/infrastructure/database/sqlite-operation-queries.ts`
- Modify: `src/shared/ipc/channels.ts`, `src/shared/schemas.ts`, `src/shared/contracts.ts` (`operations`), `src/main/register-ipc.ts`, `src/preload/accounting-api.ts`
- Test: `tests/integration/operation-queries.test.ts`

**Interfaces:**
- Produces: `OperationQueryRepository.sourcePeople(query: { locationId: string }): Promise<readonly string[]>` — ідентифікатори осіб із `quantity_milli > 0` у цьому місці, без `NULL`, за зростанням id; канал `operationSourcePeople: 'accounting:operations:source-people'`; `operationSourcePeopleRequestSchema = z.strictObject({ locationId: identifierSchema })`; `window.accountingApi.operations.sourcePeople(request): Promise<Result<readonly string[]>>`.

- [ ] **Step 1: Failing test:** провести надходження на (`loc-1`, `p-1`), (`loc-1`, без особи), (`loc-2`, `p-2`) і вибуття всього в `p-3` у `loc-1` після надходження → `sourcePeople({ locationId: 'loc-1' })` дорівнює `['p-1']`.
- [ ] **Step 2:** FAIL. **Step 3:** реалізувати. **Step 4:** PASS; гейт.
- [ ] **Step 5:** Commit `feat(operations): source people read channel`.

### Task 4: Картка особи — поле «Місця зберігання»

**Files:**
- Modify: `src/features/responsible-people/ui/ResponsiblePersonForm/ResponsiblePersonForm.tsx`
- Modify: `src/features/responsible-people/api/responsible-people-api.ts` (інвалідація без змін, якщо ключ уже спільний)

- [ ] **Step 1:** `locationIds: z.array(z.string())` у схемі форми; значення за замовчуванням — `person?.locationIds ?? []`; запит завжди несе `locationIds`.
- [ ] **Step 2:** `Select mode="multiple"` з `useReferenceOptions('LOCATION')`: активні місця плюс уже закріплені неактивні з підписом «<назва> (неактивне)». Відмови `PERSON_LOCATION_*` → `setError('locationIds', …)`.
- [ ] **Step 3:** Гейт; ручна перевірка: створення з місцями, зняття, деактивоване місце лишається й збереження проходить.
- [ ] **Step 4:** Commit `feat(responsible-people): storage locations on the person card`.

### Task 5: Вибір особи в майстрі операції та початковому залишку

**Files:**
- Modify: `src/features/references/ui/ReferenceSelect/ReferenceSelect.tsx`
- Create: `src/features/responsible-people/model/usePeopleAssignedToLocation.ts`; export у `src/features/responsible-people/index.ts`
- Modify: `src/features/operations/api/operation-api.ts` (`useSourcePeopleQuery`)
- Modify: `src/features/operations/ui/OperationHolderFields/OperationHolderFields.tsx`
- Modify: `src/features/inventory/ui/InitialBalanceFields/InitialBalanceFields.tsx`

**Interfaces:**
- `ReferenceSelect` нові необов'язкові пропси: `preferred?: { readonly ids: ReadonlySet<string>; readonly label: string; readonly othersLabel: string }` — дві групи опцій, якщо перетин непорожній, інакше один перелік; `allowedIds?: ReadonlySet<string>` — лише ці опції, поточне значення лишається видимим, дія створення прихована; `disabled?: boolean`; `placeholder?: string`.
- `usePeopleAssignedToLocation(locationId: string): ReadonlySet<string>` — з `useResponsiblePeopleQuery({ includeInactive: false })`; `''` → порожня множина.
- `useSourcePeopleQuery(locationId: string)` — `enabled: locationId !== ''`, ключ під `operationKeys.all`, тож наявні інвалідації після проведення його оновлюють.

- [ ] **Step 1:** Розширити `ReferenceSelect`; наявні виклики без нових пропсів не змінюють поведінки.
- [ ] **Step 2:** Сторона вибуття: `useWatch` на `sourceLocationId`; поле особи `disabled` + плейсхолдер «Спершу оберіть місце зберігання», доки місця немає; `allowedIds` з `useSourcePeopleQuery`; якщо вибрана особа не в множині — `help` «У цьому місці в особи немає залишку».
- [ ] **Step 3:** Сторона надходження й `InitialBalanceFields`: `preferred` з `usePeopleAssignedToLocation(<місце>)`, підписи «Закріплені за місцем» / «Інші особи». Вибір особи не скидається при зміні місця.
- [ ] **Step 4:** Гейт; ручна перевірка в `pnpm start`: усі три примітиви, порядок «особа → місце» на надходженні, місце без закріплень, редагування старої чернетки.
- [ ] **Step 5:** Commit `feat(operations): person choice follows the storage location`.

### Task 6: Документи стану й приймання

**Files:**
- Modify: `docs/status.md` (бекенд і renderer; кількість каналів IPC +1)
- Delete: цей план після приймання (`CLAUDE.md`)

- [ ] **Step 1:** Ручне відновлення резервної копії, зробленої до Task 1: відкривається, закріплення порожні, операції не змінились.
- [ ] **Step 2:** Пройти чекліст «Before marking a step complete» з `CLAUDE.md`, особливо пункти 5, 9, 10.
- [ ] **Step 3:** Оновити `docs/status.md`; commit `docs: location person assignments status`.
