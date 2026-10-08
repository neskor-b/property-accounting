# Стандартний шлях бекенду — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Бекенд отримує один стандартний шлях: кожна фіча має однакову назву в кожній зоні, одну назву на кожну роль, один спосіб транзакції й збою, а канал описаний один раз. Облікове ядро операцій переходить з SQLite-адаптера в use case.

**Architecture:**
- **Спершу шлях записується в правила проєкту,** і будуються спільні основи: опис каналу, типізований `handle`, відображення збою сховища.
- **Потім фічі переходять на шлях по одній.** Зразкова фіча — `locations`, найважливіша — `operations`. Кожна фіча переходить повністю в одній задачі.
- **Наприкінці видаляється старий транспорт:** `shared/contracts.ts`, `schemas.ts`, `ipc/channels.ts` і спільна функція реєстрації. Поведінка й коди відмов не змінюються.

**Tech Stack:** Electron, TypeScript, better-sqlite3 13, Zod 4, Vitest (`tests/unit`, `tests/integration`). Renderer зачіпається лише у файлах `src/features/*/api/*.ts`.

**Spec:** `refactoring-report-backend.md` (корінь репозиторію; розділи 2–3 — шлях, розділ 5 — знахідки P1–P3). Правила: `CLAUDE.md`, `docs/rules/backend.md`, `docs/rules/renderer.md` (лише для файлів `api`).

## Global Constraints

- **Варіант A зі звіту (§3.3).** Зони лишаються зверху, а фіча — тека з однаковою назвою в кожній зоні:
  - `src/shared/<f>/contract.ts`;
  - `src/domain/<f>/`;
  - `src/application/<f>/`;
  - `src/infrastructure/database/<f>/`;
  - `src/main/modules/<f>.ts`.

  Небазові адаптери (`infrastructure/backup`, `docx`, `export`, `inflection`) лишаються згрупованими за технологією.
- **Фічі й простори API.** Тека фічі володіє одним або кількома просторами `AccountingApi`. Простір належить рівно одній теці:

  | Фіча (тека) | Простори API |
  |---|---|
  | `locations` | `locations` |
  | `responsible-people` | `responsiblePeople` |
  | `record-tags` | — (канали позначок лежать у `operations` і `documents`; хендлери викликають `RecordTagCommands`) |
  | `references` | `references` |
  | `operations` | `operations` |
  | `operation-types` | `operationTypes` |
  | `documents` | `documents` |
  | `document-types` | `documentTypes` |
  | `inventory` | `inventory` (разом з експортом і прикріпленими документами) |
  | `document-templates` | `documentTemplates`, `generatedDocuments` |
  | `data` | `data` |
  | `home` | `home` |
- **Словник ролей (звіт §3.2), одна назва на роль:**
  - `<Feature>Commands` — кожен публічний метод — одна бізнес-операція, один `transactions.run`;
  - `<Feature>Queries` — читання для екранів, повертає DTO з `shared/<f>`;
  - `<Aggregate>Writer<Transaction>` — порт запису;
  - `<Feature>Reader` — порт читання;
  - `<Feature>Failure` — один union збою фічі.

  Винятки — точні доменні назви `OperationJournal` і `BalanceProjection`. `references` (рівень 3) лишається без порту запису (`backend.md` §2).
- **Писач приймає транзакцію першим аргументом:** `method(transaction: Transaction, input: {...})`. Як у `InventoryCardWriter`; стиль `{ transaction, ... }` переводиться на цей. Писач не відкриває транзакцій і не має `catch`.
- **Читання з адаптера** — через `readOrStorageFailure` (Task 4). Єдиний `catch` у `infrastructure/database` — в ній і в `SqliteTransactionRunner`.
- **DTO живуть лише в `shared/<f>/contract.ts`.** `application` імпортує з `shared` лише типи, а `domain` — нічого з `shared`.
- **Одна фіча — одна форма.** Задача фічі переносить її повністю. Старий і новий транспорт співіснують між різними фічами лише до Task 18, і лише в переліку «Legacy» (Task 3).
- **Межу IPC не чіпати:** рядки імен каналів (`accounting:<namespace>:<action>`) і форми запитів у main не змінюються. Змінюється лише сигнатура методів `AccountingApi`: кожен метод приймає рівно той об'єкт, який валідує його схема (`{ id }`, `{ id, request }`, `{ includeInactive }`…), або нічого, коли схема — `z.undefined()`.
- **Поведінка й коди відмов не змінюються.** Нових залежностей немає.
- **Переміщення файлів** — через `git mv`. Імпорти в `src`, `tests` і посилання в `docs` оновлюються в тому ж коміті. Реекспортів-сумісників немає.
- **Тести** лежать у `tests/unit` і `tests/integration`: скрипт `pnpm test` запускає саме їх плюс один явно названий колокований файл.
- **Коментарі** англійською, з інтерфейсним коментарем на кожному новому експортованому модулі (`CLAUDE.md`, «Clean code»).
- **Перед кодом** прочитати `docs/rules/backend.md`. Перед зміною `src/features/*/api` — ще й `docs/rules/renderer.md`.
- **Гейт перед кожним комітом:** `pnpm typecheck && pnpm lint && pnpm test`. Трейлери:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01DMJ6SSEhcgzWWEd7EPsghA
  ```

## Review Focus

1. **Програмна помилка всередині команди** (`TypeError`, порушений інваріант) має дійти до діагностики як `INTERNAL_ERROR` і відкотити транзакцію, а не стати `STORAGE_FAILURE`. Тест — у Task 3 (handle) і Task 9 (команди операцій).
2. **Збій на другому записі багатокрокової операції** (журнал замінено, запис залишків упав) не лишає часткового стану. Тест — у Task 9.
3. **Зайве поле або неправильний тип у запиті** відхиляються як `INVALID_REQUEST` до виклику команди. Тест — у Task 3.
4. **Значення довідника, деактивоване вже після збереження операції,** не блокує редагування інших полів, а щойно обране — блокує (рішення 52). Тест — у Task 9.
5. **Закрите з'єднання з базою** (після заміни робочої бази) дає `STORAGE_FAILURE`, а не падіння процесу. Тест — у Task 4.

---

## Feature Migration Checklist

Кожна задача фічі (Task 5–17) виконує ці кроки. Задача додає до них лише свої особливості. Чекліст — частина вимог кожної такої задачі.

1. **Файли.** Перенести файли фічі за таблицею задачі через `git mv` і оновити імпорти в `src`, `tests`, `docs`.
2. **Контракт.** Створити `src/shared/<f>/contract.ts` і перенести туди зі `shared/contracts.ts`, `shared/schemas.ts` і `shared/ipc/channels.ts` усе, що належить просторам фічі: DTO, типи запитів, схеми й імена каналів. Канали описати через `defineChannel` (Task 3) в об'єкті `<namespace>Channels` і додати його в `accountingChannels` (`shared/ipc/registry.ts`). Методи простору видалити з `LegacyAccountingApi`, а з `application/ports` видалити дублікати DTO.
3. **Застосункова зона.** `src/application/<f>/`:
   - `<f>-commands.ts` (`<Feature>Commands`) — кожен метод робить один `transactions.run`, правила й перевірки виконуються всередині `work`;
   - `<f>-queries.ts` (`<Feature>Queries`), якщо фіча має читання;
   - `ports.ts` — порти фічі;
   - `failures.ts` — `<Feature>Failure` = union її кодів | `StorageFailure`.

   Методи читання (`search`, `getCard`, `list…`) записувального порту переходять у `<Feature>Reader`.
4. **Адаптери.** `src/infrastructure/database/<f>/sqlite-<aggregate>-writer.ts` і `sqlite-<f>-reader.ts`. Писачі приймають `(transaction, input)`, без `.transaction(` і без `catch`. Читачі обгортають запити в `readOrStorageFailure`.
5. **Main.** `src/main/modules/<f>.ts` експортує:
   - `create<Feature>Module(context: ModuleContext)`, що повертає `{ commands, queries }` (або лише одне з них);
   - `register<Feature>Ipc(handle: Handle, module)`, де кожен канал — один виклик `handle(channel, (request) => …)`.

   Хендлер не містить правил. Канали простору видаляються з `registerHandlers` і `IpcServices`, а модуль підключається в `composition-root.ts`.
6. **Renderer.** У `src/features/*/api/*.ts` виклики просторів фічі передають один об'єкт запиту (наприклад, `getCard(id)` → `getCard({ id })`). Інших змін у renderer немає.
7. **Докази.** Чекліст на кожну зміну:
   - `grep -rn "\.transaction(" src/infrastructure/database/<f>` нічого не знаходить;
   - `grep -rnE "catch" src/infrastructure/database/<f>` нічого не знаходить;
   - старі шляхи не знаходяться ні в `src`, ні в `tests`, ні в `docs`;
   - гейт зелений;
   - ручна перевірка з переліку задачі в `pnpm start`.
8. **Коміт** `refactor(<f>): standard path`.

---

## File Structure (спільні модулі)

| Файл | Відповідальність | Задача |
|---|---|---|
| `src/shared/ipc/channel.ts` | `defineChannel`, `ChannelDefinition`, типи `RequestOf`/`ParsedRequestOf`/`ResponseOf`/`ChannelApi` | 3 |
| `src/shared/ipc/registry.ts` | `accountingChannels` (усі простори), тип `AccountingApi` | 3 |
| `src/shared/ipc/result.ts` | `Result<Value>`, `PublicError`, `PublicErrorCode` (переїжджають з `contracts.ts`) | 3 |
| `src/main/ipc/handle.ts` | `createHandle(context)` → `Handle`: відправник, схема, діагностика, `publicResult` | 3 |
| `src/main/modules/module-context.ts` | `ModuleContext` — що модуль фічі отримує від кореня | 3 |
| `src/application/storage-failure.ts` | `StorageFailure`, `storageFailure` | 4 |
| `src/infrastructure/database/read-or-storage-failure.ts` | `readOrStorageFailure` | 4 |
| `.claude/skills/backend-feature/SKILL.md` | короткий стандартний шлях із посиланням на `locations` | 5 |
| `src/domain/operations/balance-stages.ts` | чисті функції етапів залишків (з `operation-balance-policy.ts`) | 9 |
| `src/application/operations/operation-commands.ts` | `OperationCommands` — облікове ядро запису | 9 |
| `src/application/operations/operation-references.ts` | правило «щойно обране значення довідника має бути активним» | 9 |

---

### Task 1: Прибирання

**Files:**
- Delete: `docs/superpowers/plans/2026-10-07-service-date-shares.md` (виконаний, змерджено в `070aadd`).
- Add: `refactoring-report-backend.md`, цей план.

- [ ] **Step 1:** Видалити виконаний план (`git rm`).
- [ ] **Step 2:** Гейт зелений. Commit `chore: drop executed plan, add backend standard path plan`.

### Task 2: Стандартний шлях — у правила проєкту

**Files:**
- Modify: `docs/rules/backend.md` — новий §0 «Standard path» перед §1.
- Modify: `docs/architecture.md` — розділ «Карта бекенду» на початку і рішення з наступним вільним номером.
- Modify: `CLAUDE.md` — розділ «Zones and dependency direction».

- [ ] **Step 1:** У `backend.md` §0 (англійською) — три частини зі звіту:
  - карта §3.1 (блок-схема і таблиця «Зона | відповідає на питання | ніколи не містить»);
  - словник §3.2;
  - кроки §3.4.

  Плюс таблиця «Фічі й простори API» з Global Constraints і правило «писач — `(transaction, input)`». Обсяг — не більше одного екрана, приблизно 60 рядків: це інтерфейс бекенду для читача.
- [ ] **Step 2:** У `backend.md` §2 оновити перелік модулів рівнів на нові шляхи. Рівень 1: `domain/*`, `application/operations/*`, записи `application/inventory/*`. Рівень 2: решта `application/<f>/*`. Рівень 3: `application/references/*`.
- [ ] **Step 3:** У `architecture.md`:
  - на початку — розділ «Карта бекенду» з п'яти речень і посиланням на `backend.md` §0;
  - нове рішення «Стандартний шлях бекенду» з такими тезами:
    - вибрано варіант A, причини з §3.3 звіту;
    - простір API належить одній теці фічі;
    - `application` імпортує типи з `shared`;
    - канал описується один раз через `defineChannel`;
    - писач має форму `(transaction, input)`;
    - перехідний стан Legacy закривається в Task 18.
- [ ] **Step 4:** У `CLAUDE.md`, «Zones and dependency direction», додати два рядки:
  - «`application` may import types from `shared`; `domain` imports nothing outside itself»;
  - «Backend code of one feature lives in a folder with the same name in every zone (`docs/rules/backend.md` §0)».
- [ ] **Step 5:** Гейт зелений (зміна лише в документах). Commit `docs: backend standard path`.

### Task 3: Опис каналу, типізований `handle`, згенерований preload

**Files:**
- Create: `src/shared/ipc/channel.ts`, `src/shared/ipc/registry.ts`, `src/shared/ipc/result.ts`, `src/main/ipc/handle.ts`, `src/main/modules/module-context.ts`
- Modify: `src/shared/contracts.ts` (тип `AccountingApi` перейменувати на `LegacyAccountingApi`; `Result`/`PublicError`/`PublicErrorCode` переїжджають у `result.ts` з імпортом назад), `src/preload/accounting-api.ts`, `src/main/register-ipc.ts` (`secureHandler`/`publicResult` експортуються для `handle.ts`), `src/renderer/vite-env.d.ts` або місце, де оголошено `window.accountingApi`
- Test: `tests/unit/channel-api.test.ts`, `tests/integration/ipc-handle.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // shared/ipc/channel.ts
  export type ChannelDefinition<Schema extends z.ZodType, Response> = {
    readonly name: `accounting:${string}`;
    readonly request: Schema;              // z.strictObject(...) or z.undefined()
    readonly response?: Response;          // type-only marker, never set at runtime
  };
  /** Binds the response type, then takes the name and the request schema: defineChannel<InventoryCardDto>()({ name, request }). */
  export function defineChannel<Response>(): <Schema extends z.ZodType>(definition: { readonly name: `accounting:${string}`; readonly request: Schema }) => ChannelDefinition<Schema, Response>;
  export type RequestOf<D> = D extends ChannelDefinition<infer S, unknown> ? z.input<S> : never;
  export type ParsedRequestOf<D> = D extends ChannelDefinition<infer S, unknown> ? z.output<S> : never;
  export type ResponseOf<D> = D extends ChannelDefinition<z.ZodType, infer R> ? R : never;
  /** A namespace of `AccountingApi`: one method per channel, taking its request (nothing when the schema is `z.undefined()`). */
  export type ChannelApi<Channels extends Readonly<Record<string, ChannelDefinition<z.ZodType, unknown>>>> = { readonly [M in keyof Channels]: … };

  // shared/ipc/registry.ts
  export const accountingChannels = {} as const;   // each feature task adds its namespaces
  export type AccountingApi = LegacyAccountingApi & { readonly [N in keyof typeof accountingChannels]: ChannelApi<(typeof accountingChannels)[N]> };

  // preload/accounting-api.ts
  export function createAccountingApi(invoke: InvokeIpc): AccountingApi;   // legacy namespaces + generated namespaces, all frozen

  // main/ipc/handle.ts
  export type Handle = <Schema extends z.ZodType, Response>(
    channel: ChannelDefinition<Schema, Response>,
    handler: (request: z.output<Schema>) => Promise<ApplicationResult<Response>>,
  ) => void;
  export function createHandle(context: Pick<RegisterIpcHandlersInput, 'registrar' | 'isTrustedSender' | 'diagnostics'>): Handle;

  // main/modules/module-context.ts
  export type ModuleContext = {
    readonly sqlite: BetterSqlite3.Database;
    readonly transactions: SqliteTransactionRunner;
    readonly system: { readonly createId: () => string; readonly now: () => string; readonly today: () => string };
    readonly dialogs: Pick<RegisterIpcHandlersInput, 'chooseBackupDestination' | 'chooseBackupSource' | 'chooseExportDestination' | 'chooseTemplateSource' | 'chooseGeneratedDestination'>;
  };
  ```
  `createHandle` не дублює `secureHandler`, а використовує його. Відповідь — завжди `ApplicationResult`, яку `publicResult` перетворює на публічну форму. Читання повертають `ok(value)`.

- [ ] **Step 1: Написати тести, що падають**
  ```ts
  // tests/unit/channel-api.test.ts
  it('invokes the channel name with the request object unchanged', async () => { /* fixture namespace with getCard({ id }) → invoke('accounting:fixture:get-card', { id: 'a' }) */ });
  it('invokes a no-request channel with undefined', async () => { /* list() → invoke('accounting:fixture:list', undefined) */ });
  it('freezes every generated namespace', () => { expect(Object.isFrozen(api.fixture)).toBe(true); });

  // tests/integration/ipc-handle.test.ts
  it('refuses an untrusted sender before parsing', …);                     // UNAUTHORIZED_IPC_SENDER, handler not called
  it('refuses an extra field as INVALID_REQUEST', …);                      // z.strictObject
  it('passes a typed failure through publicResult', …);                    // err({ code: 'REFERENCE_INACTIVE', … }) → same public code
  it('reports a thrown TypeError as INTERNAL_ERROR and records it', …);    // diagnostics.record called once
  ```
  Тестові канали описати в самих тестах через `defineChannel`. `createAccountingApi` для тесту приймає реєстр параметром: `createAccountingApi(invoke, channels = accountingChannels)`.
- [ ] **Step 2:** Тести падають.
- [ ] **Step 3:** Реалізувати модулі. Генерація в preload: для кожного простору `accountingChannels` метод — це `(request) => invoke(definition.name, request)`, а результат заморожується. Приведення типу — одне, у цьому генераторі, з однорядковим коментарем. `LegacyAccountingApi` будується наявним кодом. Обидві частини зливаються в один об'єкт, і ім'я простору не може бути і там, і там: це гарантує тип, бо Task 5–17 видаляють простір з Legacy в тому ж коміті.
- [ ] **Step 4:** Тести зелені. Гейт зелений. Застосунок стартує, і будь-який екран працює як раніше (жоден простір ще не перенесено).
- [ ] **Step 5:** Commit `feat(ipc): channel definitions, typed handle, generated preload`.

### Task 4: Збій сховища — одне визначення

**Files:**
- Create: `src/application/storage-failure.ts`, `src/infrastructure/database/read-or-storage-failure.ts`
- Test: `tests/integration/read-or-storage-failure.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // application/storage-failure.ts
  export type StorageFailure = { readonly code: 'STORAGE_FAILURE'; readonly message: string };
  export const storageFailure: StorageFailure;   // message: «Не вдалося прочитати або зберегти дані» — copy the text the current local helpers use if they agree; otherwise this one

  // infrastructure/database/read-or-storage-failure.ts
  /** Runs a read; a SQLite error or a closed connection becomes `StorageFailure`, anything else is rethrown so the IPC boundary records it. */
  export function readOrStorageFailure<Value>(input: { readonly sqlite: BetterSqlite3.Database; readonly read: () => Value }): Result<Value, StorageFailure>;
  ```
  Правило відображення — те саме, що в `SqliteTransactionRunner.run`: `SqliteError` або `!sqlite.open`.

- [ ] **Step 1: Написати тести, що падають**
  ```ts
  it('returns the read value', …);                                    // ok(42)
  it('maps a SQLite error to STORAGE_FAILURE', …);                     // read: () => sqlite.prepare('SELECT * FROM missing').all()
  it('maps a closed connection to STORAGE_FAILURE', …);                // sqlite.close() before read
  it('rethrows a programming error', …);                               // read: () => { throw new TypeError('bug') } → toThrow(TypeError)
  ```
- [ ] **Step 2:** Тести падають.
- [ ] **Step 3:** Реалізувати. `SqliteTransactionRunner` переписати на спільну приватну перевірку `isStorageFailure(error, sqlite)` у тому ж модулі.
- [ ] **Step 4:** Тести й гейт зелені. Commit `feat(storage): one storage failure and read wrapper`.

### Task 5: Зразкова фіча — `locations`

**Files (Feature Migration Checklist, крок 1):**

| Звідки | Куди |
|---|---|
| `domain/location-assignments.ts` | `domain/locations/location-assignments.ts` |
| `application/use-cases/locations/manage-locations.ts` | `application/locations/location-commands.ts` (`LocationCommands`) |
| `application/ports/location-repository.ts`, `location-assignment-repository.ts` | `application/locations/ports.ts` (`LocationWriter<Transaction>`, `LocationAssignmentWriter<Transaction>`) |
| `infrastructure/database/sqlite-location-repository.ts`, `sqlite-location-assignment-repository.ts` | `infrastructure/database/locations/sqlite-location-writer.ts`, `sqlite-location-assignment-writer.ts` |
| `main/register-locations-ipc.ts` | `main/modules/locations.ts` |

- Create: `src/shared/locations/contract.ts`, `src/application/locations/failures.ts` (`LocationsFailure` переїжджає з use case), `.claude/skills/backend-feature/SKILL.md`

**Особливості:**
- Порти переходять із форми `{ transaction, … }` на `(transaction, input)`.
- `LocationAssignmentWriter` користується й `responsible-people`. Він експортується з `application/locations/ports.ts`, а `responsible-people` імпортує його звідти в Task 6.
- **Скіл `backend-feature`.** До 40 рядків англійською: опис «use when adding or changing anything under src/domain, src/application, src/infrastructure, src/main, src/preload, src/shared», кроки §3.4 звіту, словник ролей і посилання на файли `locations` як на зразок кожного кроку.

- [ ] **Step 1:** Виконати кроки 1–7 чекліста.
- [ ] **Step 2:** Тести `tests/integration/locations-flow.test.ts` і `location-assignments-flow.test.ts` проходять без зміни очікувань (змінюються лише імпорти й конструктори).
- [ ] **Step 3:** Написати скіл.
- [ ] **Step 4:** Вручну: картка місця — зберегти назву й закріплених осіб; закріпити неактивну особу — відмова біля поля, як раніше.
- [ ] **Step 5:** Commit `refactor(locations): standard path, backend-feature skill`.

### Task 6: `responsible-people`

**Files:**

| Звідки | Куди |
|---|---|
| `domain/responsible-people.ts` | `domain/responsible-people/responsible-people.ts` |
| `application/use-cases/responsible-people/manage-responsible-people.ts` | `application/responsible-people/responsible-people-commands.ts` (`ResponsiblePeopleCommands`) |
| `…/manage-responsible-person-attributes.ts` | `application/responsible-people/person-attribute-commands.ts` (`PersonAttributeCommands`) |
| `application/ports/responsible-person-repository.ts`, `responsible-people-queries.ts` | `application/responsible-people/ports.ts` |
| `infrastructure/database/sqlite-responsible-person-repository.ts`, `sqlite-responsible-people-queries.ts` | `infrastructure/database/responsible-people/sqlite-responsible-person-writer.ts`, `sqlite-responsible-people-reader.ts` |
| `main/register-responsible-people-ipc.ts` | `main/modules/responsible-people.ts` |

**Особливості:**
- **Типи збою.** `PersonAttributeFailure` і `PersonAttributesFailure` зводяться до `PersonAttributeFailure`; `ResponsiblePeopleFailure`, `PersonLocationFailure` і `LocationPeopleFailure` — до `ResponsiblePeopleFailure`. Коди не змінюються.
- **`catch`.** `catch {` у `manage-responsible-people.ts:58` або зникає, бо транзакцію тепер веде раннер, або стає явним відображенням конкретного коду з коментарем, чому.

- [ ] **Step 1:** Кроки 1–7 чекліста.
- [ ] **Step 2:** `tests/integration/responsible-people-flow.test.ts`, `responsible-person-repository.test.ts` і `person-attribute-deletion.test.ts` проходять без зміни очікувань.
- [ ] **Step 3:** Вручну: створити особу з реквізитами й закріпленими місцями, перейменувати й видалити реквізит.
- [ ] **Step 4:** Commit `refactor(responsible-people): standard path`.

### Task 7: `record-tags`

**Files:**

| Звідки | Куди |
|---|---|
| `domain/tags.ts` | `domain/record-tags/tags.ts` |
| `application/use-cases/tags/manage-record-tags.ts` | `application/record-tags/record-tag-commands.ts` (`RecordTagCommands`) |
| `application/ports/record-tag-repository.ts` | `application/record-tags/ports.ts` (`RecordTagWriter<Transaction>`) |
| `infrastructure/database/sqlite-record-tag-repository.ts`, `sqlite-record-tag-queries.ts` | `infrastructure/database/record-tags/sqlite-record-tag-writer.ts`, `sqlite-record-tag-reader.ts` |

**Особливості:**
- **Канали позначок лишаються на місці.** `operations.setTags` і `documents.setTags` належать просторам `operations` і `documents` й переїдуть у Task 10 і 13. Ця задача змінює лише застосункову зону й адаптери, тож пункти 2, 5 і 6 чекліста тут не виконуються. Ці канали в `registerHandlers` тимчасово викликають `RecordTagCommands`.
- **Типи збою.** `RecordTagError` і `RecordTagFailure` зводяться до `RecordTagFailure`.

- [ ] **Step 1:** Кроки 1, 3, 4, 7 чекліста.
- [ ] **Step 2:** `tests/integration/record-tags.test.ts`, `tests/unit/manage-record-tags.test.ts` (перейменувати на `record-tag-commands.test.ts`) і `tags.test.ts` зелені.
- [ ] **Step 3:** Вручну: позначки на картці документа й операції зберігаються, сьома позначка відхиляється.
- [ ] **Step 4:** Commit `refactor(record-tags): standard path`.

### Task 8: `references`

**Files:**

| Звідки | Куди |
|---|---|
| `application/use-cases/references/manage-references.ts` | `application/references/reference-commands.ts` (`ReferenceCommands`) і `reference-queries.ts` (`ReferenceQueries`) |
| `SqliteReferenceRepository` з `infrastructure/database/sqlite-catalog-repositories.ts` | `infrastructure/database/references/sqlite-reference-store.ts` |
| `ReferenceQuery`, `ReferenceDto`, `ReferenceKind`, `ReferenceError`, `ReferenceInactiveError` з `application/ports/catalog-repositories.ts` | `application/references/reference-query.ts` (порт для інших фіч) і `shared/references/contract.ts` (DTO) |

**Особливості:**
- **Рівень 3** (`backend.md` §2): `ReferenceCommands` викликає конкретний `SqliteReferenceStore` без порту запису. Суфікс `Store` тут — свідомий виняток рівня 3, записаний у `backend.md` §0.
- **`ReferenceQuery`** (перевірка «значення можна вибрати») лишається портом, бо ним користуються `inventory` і `documents`.
- **`domain/reference-name.ts`** лишається в корені `domain`: ним користуються кілька фіч.

- [ ] **Step 1:** Кроки 1–7 чекліста.
- [ ] **Step 2:** `tests/unit/reference-name.test.ts` і тести довідників у `tests/integration/catalog-services.test.ts` зелені.
- [ ] **Step 3:** Вручну: кожна вкладка довідника в налаштуваннях — створити, перейменувати, деактивувати; дубль назви відхиляється.
- [ ] **Step 4:** Commit `refactor(references): standard path`.

### Task 9: Облікове ядро операцій — у use case

Найважливіша задача плану (звіт P1-1). Транспорт і читання фічі `operations` переходять у Task 10, тут — лише запис.

**Files:**
- Move: `application/use-cases/operations/operation-balance-policy.ts` → `domain/operations/balance-stages.ts` (функції без змін); `domain/accounting.ts`, `movement.ts`, `operations.ts` → `domain/operations/`; `tests/unit/operation-balance-policy.test.ts` → `tests/unit/balance-stages.test.ts`
- Create: `application/operations/ports.ts`, `application/operations/operation-references.ts`, `application/operations/operation-commands.ts`, `application/operations/failures.ts`
- Move + change: `infrastructure/database/sqlite-operation-journal.ts` → `infrastructure/database/operations/sqlite-operation-journal.ts`, `sqlite-balance-store.ts` → `infrastructure/database/operations/sqlite-balance-projection.ts` (обидва — методи `(transaction, input)`); create `infrastructure/database/operations/sqlite-reference-states.ts`
- Delete: `infrastructure/database/sqlite-operation-repository.ts`, `application/use-cases/operations/post-operation.ts`, `application/use-cases/operations/rebuild-balances.ts`
- Modify: `infrastructure/database/sqlite-service-date-transition.ts` (імпорт `replayPostedOperations` з `domain/operations/balance-stages`), `main/composition-root.ts`, `main/register-ipc.ts` (`IpcServices.operations` → `OperationCommands`)
- Test: `tests/unit/operation-references.test.ts`, `tests/integration/operation-commands.test.ts`; `tests/integration/operation-service.test.ts` — лише імпорти й конструктори

**Interfaces:**
- Produces:
  ```ts
  // application/operations/ports.ts
  export interface OperationJournal<Transaction> {
    find(transaction: Transaction, operationId: string): OperationRecord | null;
    insert(transaction: Transaction, insertion: JournalInsertion): OperationRecord;
    replace(transaction: Transaction, replacement: JournalReplacement): OperationRecord;
    delete(transaction: Transaction, operationId: string): void;
    readPostedChronologically(transaction: Transaction): OperationRecord[];
    isLaunchReferenced(transaction: Transaction, operationId: string): boolean;
    resolvePrimitive(transaction: Transaction, operationTypeId: string): MovementPrimitive;
    findPostedAt(transaction: Transaction, operationId: string): string | null;
    nextTimestamp(transaction: Transaction, input: { readonly kind: 'CREATED' | 'POSTED'; readonly proposed: string } | { readonly kind: 'UPDATED'; readonly proposed: string; readonly previous: string }): string;
  }
  export interface BalanceProjection<Transaction> {
    read(transaction: Transaction, keys: readonly BalanceKey[]): BalanceSnapshot[];
    latestUpdatedAt(transaction: Transaction, keys: readonly BalanceKey[]): string | null;
    write(transaction: Transaction, input: { readonly balances: readonly BalanceSnapshot[]; readonly at: string }): void;
    writeReplayed(transaction: Transaction, input: { readonly keys: readonly BalanceKey[]; readonly balances: readonly BalanceSnapshot[]; readonly at: string }): void;
    /** `true` — the stored balances already equalled the rebuilt ones. */
    replaceFromRebuild(transaction: Transaction, input: { readonly balances: readonly BalanceSnapshot[]; readonly at: string }): boolean;
    matches(transaction: Transaction, balances: readonly BalanceSnapshot[]): boolean;
  }
  export type ReferenceState = 'MISSING' | 'INACTIVE' | 'ACTIVE';
  export type OperationReferenceKind = 'INVENTORY_ITEM' | 'LOCATION' | 'RESPONSIBLE_PERSON' | 'DOCUMENT';
  export interface ReferenceStates<Transaction> {
    state(transaction: Transaction, reference: { readonly kind: OperationReferenceKind; readonly id: string }): ReferenceState;
  }

  // application/operations/operation-references.ts
  /** A newly chosen inventory item, location or person must be active; a value the operation already had is accepted even if deactivated since (decision 52). A missing reference or document is refused. */
  export function checkOperationReferences(input: {
    readonly state: (reference: { readonly kind: OperationReferenceKind; readonly id: string }) => ReferenceState;
    readonly draft: OperationDraft;
    readonly previous: OperationRecord | null;
  }): Result<void, OperationFailure>;

  // application/operations/operation-commands.ts
  export class OperationCommands<Transaction> {
    constructor(dependencies: {
      readonly transactions: TransactionRunner<Transaction>;
      readonly journal: OperationJournal<Transaction>;
      readonly balances: BalanceProjection<Transaction>;
      readonly references: ReferenceStates<Transaction>;
      readonly operationTypes: OperationTypeQuery;
      readonly documentTypes: DocumentTypeQuery;
      readonly system: { readonly createId: () => string; readonly now: () => string; readonly today: () => string };
    });
    post(draft: OperationDraft): Promise<Result<OperationRecord, OperationFailure>>;
    update(operationId: string, draft: OperationDraft): Promise<Result<OperationRecord, OperationFailure>>;
    deletePosted(operationId: string): Promise<Result<void, OperationFailure>>;
    deleteDraft(operationId: string): Promise<Result<void, OperationFailure>>;
    setBasisDocument(input: { readonly operationId: string; readonly documentId: string }): Promise<Result<OperationRecord, OperationFailure>>;
    rebuildBalances(): Promise<Result<BalanceCheckDto, OperationFailure>>;
  }
  ```
  `OperationRecord` — нинішній записувальний `OperationDto` з `application/ports/operation-repository.ts`. Він перейменовується, бо це не DTO екрана (`backend.md` §5). `OperationFailure` — нинішній `AppError` з тими самими кодами плюс `StorageFailure`. `checkBalances` переходить до `OperationQueries` у Task 10.

- [ ] **Step 1: Написати тести, що падають**
  ```ts
  // tests/unit/operation-references.test.ts
  it('refuses a newly chosen inactive location', …);              // state LOCATION → INACTIVE, previous null → REFERENCE_INACTIVE
  it('accepts a retained location deactivated since', …);         // previous.source.locationId === draft.source.locationId → ok
  it('refuses a missing inventory item', …);                      // → REFERENCE_NOT_FOUND, kind INVENTORY_ITEM
  it('refuses a missing document but ignores its activity', …);   // DOCUMENT MISSING → REFERENCE_NOT_FOUND; INACTIVE never asked

  // tests/integration/operation-commands.test.ts
  it('rolls back the journal when the balance write fails', …);   // projection.writeReplayed throws SqliteError after journal.replace → STORAGE_FAILURE, journal row unchanged
  it('reports a programming error as a thrown error, not a storage failure', …); // journal.find throws TypeError → promise rejects with TypeError, no rows changed
  it('checks the operation type inside the write transaction', …); // type deactivated in the same transaction before post → refusal as today
  ```
- [ ] **Step 2:** Тести падають.
- [ ] **Step 3:** Перенести `balance-stages` у `domain` і оновити імпорти. `tests/unit/balance-stages.test.ts` зелений без зміни очікувань.
- [ ] **Step 4:** Перевести `SqliteOperationJournal` і `SqliteBalanceStore` (→ `SqliteBalanceProjection`) на методи `(transaction, input)`. Методи `nextCreatedAt`/`nextPostedAt`/`nextUpdatedAt` зливаються в `nextTimestamp`. Логіка SQL не змінюється. Новий `SqliteReferenceStates` містить запити `referenceExists`/`activeReferenceExists` із репозиторію.
- [ ] **Step 5:** Реалізувати `checkOperationReferences` (логіка `validateReferences` без змін) і `OperationCommands`:
  - кожен метод — один `transactions.run`;
  - усередині `work` — перевірки `PostOperation.prepare` (тип, документ, дата введення), `checkOperationReferences` і тіла `postInTransaction` / `updateInTransaction` / `deleteInTransaction` / `deleteDraftInTransaction` / `rebuildInTransaction` у тому самому порядку;
  - `setBasisDocument` будує чернетку й дельти всередині `work`.

  Усе в `work` синхронне, бо транзакція better-sqlite3 синхронна.
- [ ] **Step 6:** Видалити `sqlite-operation-repository.ts`, `post-operation.ts` і `rebuild-balances.ts`. Перевести композиційний корінь і `registerHandlers` на `OperationCommands`. Канал `data.rebuildBalances` (простір `data`) тепер викликає `OperationCommands.rebuildBalances`.
- [ ] **Step 7:** Тести Step 1 зелені. Увесь `tests/integration/operation-service.test.ts` зелений без зміни очікувань, зокрема «editing movement replays affected date shares and incremental balances equal full rebuild twice». `grep -rn "\.transaction(\|catch" src/infrastructure/database/operations` нічого не знаходить.
- [ ] **Step 8:** Вручну:
  - провести TRANSFER і COMMISSION;
  - відредагувати проведену операцію так, щоб залишок став від'ємним — відмова з рядком;
  - видалити проведене введення, на яке посилається повернення, — відмова `INCONSISTENT_JOURNAL`;
  - «Відновити залишки» на головній.
- [ ] **Step 9:** Commit `refactor(operations): accounting core in OperationCommands, one transaction per command`.

### Task 10: `operations` — читання, контракт, IPC

**Files:**

| Звідки | Куди |
|---|---|
| `application/use-cases/operations/view-operations.ts`, `balance-health.ts` | `application/operations/operation-queries.ts` (`OperationQueries`: `list`, `getCard`, `availableBalances`, `sourcePeople`, `checkBalances`), `balance-health.ts` |
| `application/ports/operation-queries.ts` | `application/operations/ports.ts` (`OperationReader`) |
| `infrastructure/database/sqlite-operation-queries.ts` | `infrastructure/database/operations/sqlite-operation-reader.ts` |

**Особливості:**
- `CatalogQueryError` в `sqlite-operation-queries.ts` замінюється на `readOrStorageFailure`, а `OperationQueries` повертає `Result`.
- **Канал `operations.setTags`** переходить у `shared/operations/contract.ts` і викликає `RecordTagCommands` з Task 7.
- **Рішення 52 в `architecture.md`** («`REFERENCE_INACTIVE` лишається в записувальному адаптері») переписати. Перевірка тепер у `checkOperationReferences` всередині транзакції `OperationCommands`. Причина, через яку вона лишалася в адаптері (транзакція в репозиторії), зникла.

- [ ] **Step 1:** Кроки 2, 3 (читання), 4 (читач), 5, 6, 7 чекліста.
- [ ] **Step 2:** `tests/integration/operation-queries.test.ts`, `tests/unit/view-operations.test.ts` і операційні тести `ipc-handlers.test.ts` зелені без зміни очікувань.
- [ ] **Step 3:** Вручну: журнал із фільтрами, картка операції, майстер — прев'ю «було → стане», вибір частки.
- [ ] **Step 4:** Commit `refactor(operations): standard path for reads and IPC`.

### Task 11: `operation-types`

**Files:** `application/use-cases/operations/manage-operation-types.ts` → `application/operation-types/operation-type-commands.ts` + `operation-type-queries.ts`; `application/ports/operation-type-repository.ts` → `application/operation-types/ports.ts` (`OperationTypeWriter<Transaction>`, `OperationTypeQuery` для інших фіч); `infrastructure/database/sqlite-operation-type-repository.ts` → `infrastructure/database/operation-types/sqlite-operation-type-writer.ts` + `sqlite-operation-type-reader.ts`.

**Особливості:** заміна допустимих підстав (`sqlite-operation-type-repository.ts:232`, власна транзакція) переходить у `OperationTypeCommands.setAllowedDocumentTypes`. Правило «у перелік потрапляє лише тип, що спричиняє рух» — в команді.

- [ ] **Step 1:** Кроки 1–7 чекліста.
- [ ] **Step 2:** `tests/integration/operation-types.test.ts` і `tests/unit/operation-type-scope.test.ts` зелені.
- [ ] **Step 3:** Вручну: створити тип, змінити допустимі підстави, деактивувати.
- [ ] **Step 4:** Commit `refactor(operation-types): standard path`.

### Task 12: `document-types`

**Files:** `domain/document-types.ts` → `domain/document-types/`; `application/use-cases/documents/manage-document-types.ts` → `application/document-types/document-type-commands.ts` + `document-type-queries.ts`; `application/ports/document-type-repository.ts` → `application/document-types/ports.ts`; `infrastructure/database/sqlite-document-type-repository.ts` → `infrastructure/database/document-types/sqlite-document-type-writer.ts` + `sqlite-document-type-reader.ts`.

**Особливості:**
- `replaceStatusRoute`: перевірки «тип існує», «кожен статус існує» і «маршрут не викидає статус, яким користуються документи» (`STATUS_CONFIGURATION_IN_USE`) переходять у `DocumentTypeCommands.replaceStatusRoute` всередину `work`.
- Існування статусів перевіряється одним запитом `SELECT id FROM statuses WHERE id IN (…)`, а не запитом на кожен статус.

- [ ] **Step 1:** Кроки 1–7 чекліста.
- [ ] **Step 2:** `tests/integration/document-types.test.ts` і `tests/unit/document-types.test.ts` зелені.
- [ ] **Step 3:** Вручну: картка типу документа — маршрут статусів, завершальний статус, обов'язкові реквізити; прибрати з маршруту статус, яким користуються документи, — відмова.
- [ ] **Step 4:** Commit `refactor(document-types): standard path`.

### Task 13: `documents`

**Files:** `domain/documents.ts` → `domain/documents/`; `application/use-cases/documents/manage-documents.ts` → `application/documents/document-commands.ts` + `document-queries.ts`; `SqliteDocumentRepository` з `sqlite-catalog-repositories.ts` → `infrastructure/database/documents/sqlite-document-writer.ts` + `sqlite-document-reader.ts`; документні типи з `application/ports/catalog-repositories.ts` → `application/documents/ports.ts` і `shared/documents/contract.ts`.

**Особливості:**
- `create`, `update` і `delete` документа — на `TransactionRunner`. Записаний виняток для `SqliteDocumentRepository.delete` в `architecture.md` («Транзакції», вузький виняток) видаляється разом з абзацом про перевірку `assertRegisterSelectable` поза транзакцією: перевірка тепер всередині `work`.
- **Канал `documents.setTags`** переходить сюди й викликає `RecordTagCommands`.

- [ ] **Step 1:** Кроки 1–7 чекліста.
- [ ] **Step 2:** `tests/integration/document-delete.test.ts`, `tests/unit/documents.test.ts` і документні тести `catalog-services.test.ts` зелені.
- [ ] **Step 3:** Вручну: створити документ, змінити статус і підпис, зв'язати з іншим документом, видалити документ з операцією (відмова) і без (успіх).
- [ ] **Step 4:** Commit `refactor(documents): standard path`.

### Task 14: `inventory`

**Files:**

| Звідки | Куди |
|---|---|
| `domain/inventory.ts`, `inventory-service-term.ts` | `domain/inventory/` |
| `application/use-cases/inventory/*`, `export/export-inventory-list.ts`, `documents/manage-inventory-documents.ts` | `application/inventory/inventory-commands.ts`, `inventory-queries.ts`, `inventory-export.ts` (`InventoryExport`), `inventory-document-commands.ts`, `inventory-filters.ts`, `failures.ts`, `ports.ts` |
| `application/ports/inventory-card-writer.ts`, `inventory-document-repository.ts`, `spreadsheet-writer.ts`, решта `catalog-repositories.ts` | `application/inventory/ports.ts` (`InventoryCardWriter`, `InventoryDocumentWriter`, `InventoryReader`, `SpreadsheetWriter`) |
| `SqliteInventoryRepository` з `sqlite-catalog-repositories.ts`, `sqlite-inventory-card-writer.ts`, `sqlite-inventory-document-repository.ts` | `infrastructure/database/inventory/sqlite-inventory-reader.ts`, `sqlite-inventory-card-writer.ts`, `sqlite-inventory-document-writer.ts` |

- Delete: `infrastructure/database/sqlite-catalog-repositories.ts`, `application/ports/catalog-repositories.ts` (після Task 8, 13 і цієї в них нічого не лишається).

**Особливості:**
- **Перевірка порожньої вибірки експорту** (`EXPORT_EMPTY_SELECTION`) переходить з хендлера в `InventoryExport.execute`. Хендлер лише вибирає шлях, викликає команду й запам'ятовує файл. Нова сигнатура:
  ```ts
  InventoryExport.execute(input: {
    readonly filters: InventoryFilters;
    readonly holderScope: InventoryHolderScope;
    readonly chooseDestination: (suggestedFileName: string) => Promise<string | null>;
  }): Promise<Result<InventoryExportOutcomeDto, InventoryExportFailure>>
  ```
  `CANCELLED` — це результат команди, а не гілка хендлера.
- **Тест у `tests/unit/export-inventory-list.test.ts`** (перейменувати на `inventory-export.test.ts`): `it('refuses an empty selection before asking for a destination')` — `chooseDestination` не викликається, результат `EXPORT_EMPTY_SELECTION`.
- `CatalogQueryError` видаляється, якщо після Task 10 і цієї задачі в нього немає споживачів. Інакше `sqlite-home-queries.ts` переходить у Task 17.

- [ ] **Step 1: Написати тест порожньої вибірки, що падає.** Переконатися, що він падає.
- [ ] **Step 2:** Кроки 1–7 чекліста.
- [ ] **Step 3:** Тест Step 1 зелений. `catalog-services.test.ts`, `inventory-*.test.ts` (integration), `manage-inventory-search.test.ts` і `export-inventory-list.test.ts` зелені без зміни очікувань, крім нової точки виклику `chooseDestination`.
- [ ] **Step 4:** Вручну:
  - список майна з фільтрами й пошуком;
  - створення картки з початковим залишком;
  - редагування номера на зайнятий — відмова біля поля;
  - прикріпити документ;
  - експорт: порожня вибірка — відмова без діалогу; скасування діалогу; успіх і відкриття файлу.
- [ ] **Step 5:** Commit `refactor(inventory): standard path, export rule in the use case`.

### Task 15: `document-templates`

**Files:** `domain/document-templates/*` і `domain/inflection/*` лишаються на місці (вже теки); `application/use-cases/document-templates/*` → `application/document-templates/` (`TemplateCommands`, `TemplateRoleCommands`, `GeneratedDocumentCommands`, `GenerateDocument`, `InflectTemplateValues` — останні два лишають назви, бо це одна дія, а не набір команд), `ports.ts` (з `document-template-repository.ts`, `docx-template-engine.ts`, `inflector.ts`); `sqlite-document-template-repository.ts`, `sqlite-generated-document-repository.ts` → `infrastructure/database/document-templates/`; `main/register-document-template-ipc.ts` → `main/modules/document-templates.ts`; `shared/document-template-documentation.ts` → `shared/document-templates/`.

**Особливості:**
- Простори `documentTemplates` і `generatedDocuments` описуються в одному `shared/document-templates/contract.ts`.
- `catch {` у `inflect-template-values.ts:45` і `manage-generated-documents.ts:26` або стає явним відображенням відомої помилки адаптера з коментарем, або зникає.
- Чотири хендлери з `invoke: async` (імпорт, збереження файлу) лишають у `main` лише вибір шляху й запис файлу, решту віддають командам.

- [ ] **Step 1:** Кроки 1–7 чекліста.
- [ ] **Step 2:** `document-templates-flow.test.ts`, `document-template-repositories.test.ts`, `docx-template-engine.test.ts` і юніт-тести шаблонів зелені.
- [ ] **Step 3:** Вручну: імпорт шаблону, налаштування поля особи, формування документа, перейменування й видалення сформованого файлу.
- [ ] **Step 4:** Commit `refactor(document-templates): standard path`.

### Task 16: `data`

**Files:** `application/use-cases/data/*` → `application/data/` (`CreateBackup`, `ReplaceWorkingDatabase`, `CheckDataIntegrity`, `TransitionServiceDateShares` лишають назви: кожна — одна дія); `application/ports/database-maintenance.ts`, `service-date-transition.ts` → `application/data/ports.ts`; `sqlite-integrity-checks.ts`, `sqlite-service-date-transition.ts`, `structure-check.ts` → `infrastructure/database/data/`; `infrastructure/backup/*` лишається.

**Особливості:**
- Шаблон «вибрати шлях → `CANCELLED` або виконати» в хендлерах резервної копії, відновлення й нової бази зводиться до одного помічника в `main/modules/data.ts`:
  ```ts
  function withChosenPath<Value>(input: {
    readonly choose: () => Promise<string | null>;
    readonly run: (path: string) => Promise<ApplicationResult<Value>>;
  }): Promise<ApplicationResult<Value | { readonly status: 'CANCELLED' }>>
  ```
- `createDataModule(context, dependencies: { readonly operations: OperationCommands<BetterSqlite3.Database> })`: канал `data.rebuildBalances` належить простору `data`, а команда — фічі `operations`. Корінь композиції передає готові команди операцій, модуль `data` їх не створює.
- Колокований тест `application/use-cases/data/transition-service-date-shares.test.ts` переїжджає в `tests/integration/transition-service-date-shares.test.ts`, а явне ім'я в скрипті `test` у `package.json` прибирається.

- [ ] **Step 1:** Кроки 1–7 чекліста.
- [ ] **Step 2:** `backup-and-integrity.test.ts`, `working-database-replacement.test.ts`, `startup-database-recovery.test.ts` і `service-date-transition.test.ts` зелені.
- [ ] **Step 3:** Вручну:
  - створити резервну копію і скасувати діалог;
  - перевірити цілісність;
  - відновити копію (блокувальне вікно перезапуску);
  - нова база з копією і без неї.
- [ ] **Step 4:** Commit `refactor(data): standard path`.

### Task 17: `home`

**Files:** `application/use-cases/home/*` → `application/home/home-queries.ts` (`HomeQueries`), `setup-progress.ts`; `application/ports/home-query-repository.ts` → `application/home/ports.ts` (`HomeReader`); `sqlite-home-queries.ts` → `infrastructure/database/home/sqlite-home-reader.ts` (`CatalogQueryError` → `readOrStorageFailure`).

- [ ] **Step 1:** Кроки 1–7 чекліста.
- [ ] **Step 2:** `home-queries.test.ts`, `view-home.test.ts` і `setup-progress.test.ts` зелені.
- [ ] **Step 3:** Вручну: головна з даними й з порожньою базою, швидкі дії, попередження про розбіжність залишків.
- [ ] **Step 4:** Commit `refactor(home): standard path`.

### Task 18: Прибрати Legacy, закрити план

**Files:**
- Delete: `src/shared/contracts.ts`, `src/shared/schemas.ts`, `src/shared/ipc/channels.ts` (усе вже розійшлося по `shared/<f>/` і `shared/ipc/`), `LegacyAccountingApi`, частина preload, що будує Legacy, `registerHandlers`/`IpcServices`/`createIpcServices`, а також `CatalogQueryError`, якщо він ще лишився
- Modify: `src/main/register-ipc.ts` → `src/main/ipc/secure-handler.ts` (`secureHandler`, `publicResult`); `src/main/composition-root.ts` збирає модулі через `create<Feature>Module` і `register<Feature>Ipc`
- Modify: `tests/integration/ipc-handlers.test.ts` — збирає handlers через модулі, очікування не змінюються
- Modify: `docs/status.md` — один рядок про стандартний шлях бекенду
- Delete: `refactoring-report-backend.md`, цей план

- [ ] **Step 1:** Видалити Legacy. `AccountingApi` = лише згенерована частина.
- [ ] **Step 2:** Підсумкова перевірка:
  - `grep -rn "\.transaction(" src/infrastructure | grep -v sqlite-transaction-runner` нічого не знаходить, крім `create-schema.ts`;
  - `grep -rnE "catch" src/infrastructure/database` знаходить лише `read-or-storage-failure.ts` і `sqlite-transaction-runner.ts`;
  - `ls src/application` показує лише теки фіч, `storage-failure.ts` і `transaction-runner.ts`;
  - теки `src/application/use-cases` і `src/application/ports` не існують;
  - на кожну фічу не більше одного типу `*Failure`;
  - жоден тип DTO не оголошено в `src/application`.
- [ ] **Step 3:** Перевірка стандартного шляху. Додати пробну команду в `locations` (наприклад, `locations.describe`), пройти кроки скіла й порахувати змінені файли. Очікування: 5 файлів у теках `locations` плюс тест. Пробну зміну відкотити, а результат записати в повідомлення коміту.
- [ ] **Step 4:** Гейт зелений. Вручну: прохід головними екранами — майно, операції, документи, налаштування, шаблони, дані.
- [ ] **Step 5:** Видалити звіт і цей план. Commit `refactor(ipc): remove legacy transport; backend standard path complete`.
