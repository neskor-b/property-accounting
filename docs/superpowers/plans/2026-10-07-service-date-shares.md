# Service Date Shares Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking. Execution method requires the user's choice before implementation.

**Goal:** Об’єднати залишки одного номера в одного тримача за календарною датою введення, зберігши журнал і перевівши наявну БД на нову модель.

**Architecture:** Ключ частки використовує `servedSince: string | null` замість ідентифікатора введення. Domain/application визначають рух і проєкцію, SQLite зберігає дату й історичне походження, renderer працює з готовими DTO. Окремий контрольований перехід схеми 4 → 5 відтворює залишки з журналу на копії; штатний запуск несумісну базу відхиляє.

**Tech Stack:** TypeScript, SQLite/better-sqlite3, Electron, React 19, TanStack Query/Router, React Hook Form, Zod, Vitest. Нових залежностей немає.

**Spec:** `docs/superpowers/specs/2026-10-07-service-date-shares-design.md`; перед виконанням прочитати також `CLAUDE.md`, `docs/spec.md`, `docs/architecture.md`, правила відповідних зон.

## Global Constraints

- «Повний ключ залишку: `(inventoryItemId, locationId, personId, servedSince)`».
- «`servedSince` — календарна дата `YYYY-MM-DD` або `null` для зберігання».
- «Кількість і гроші залишаються цілими числами в чинних одиницях зберігання».
- «Не виправляти `balances` вручну і не створювати фіктивні переміщення або введення».
- «Перед комітом проходять `pnpm typecheck`, `pnpm lint`, `pnpm test`».
- П’ять механізмів; журнал — джерело істини; українська UI-копія; англійські коментарі коду; privileged I/O лише поза renderer.
- Backend має змістовні тести; renderer — TypeScript, ESLint і ручну перевірку без нових renderer/DOM/E2E тестів.
- Робоча БД до завершення Task 6 не змінюється. Файлові дії поза writable roots виконуються з належним дозволом середовища.
- Завершений план видаляється після внесення результату в `docs/status.md`; не створювати архів виконаних планів.

## Review Focus

1. Історична проведена операція має два рядки різних введень однієї дати: зберегти рядки, а replay підсумовує їх (Tasks 1, 5).
2. Чернетка має ті самі дублікати: після переходу один редагований рядок, походження не губиться (Tasks 4, 5).
3. Видалення одного з кількох введень тієї самої дати: не стерти інший залишок; залежний журнал або історичне посилання зупиняє видалення (Task 2).
4. Некалендарна дата, посилання на чернетку/інший механізм, переповнення суми: typed відмова без заміни робочої БД (Tasks 1, 5).
5. Непорожній WAL або зміна робочої БД після snapshot: зняти узгоджену копію, перед заміною зупинити записи й повторно перевірити актуальність кандидата (Tasks 5, 6).

## Карта файлів і межі

- `src/domain/{inventory,operations,accounting}.ts`, `src/application/use-cases/operations/operation-balance-policy.ts`: дата частки, механізми, replay і достатність; без I/O.
- `src/application/ports/{operation-repository,operation-queries,catalog-repositories}.ts`, `src/shared/{schemas,contracts}.ts`: семантика запитів, помилок і DTO; історичне походження не входить до ключа.
- `src/infrastructure/database/{create-schema,sqlite-operation-journal,sqlite-operation-repository,sqlite-balance-store}.ts`: схема, журнал і збереження проєкції.
- `src/infrastructure/database/{sqlite-operation-queries,sqlite-catalog-repositories,sqlite-home-queries}.ts`: запити для екранів і історії.
- `src/features/operations/model/`, `src/features/operations/ui/`, `src/features/inventory/model/`, `src/features/inventory/ui/InventoryCardTabs/`: вибір і дії над часткою за датою; точні файли перелічені в Task 4.
- Новий `src/application/ports/service-date-transition.ts`: порт переходу; залежності — domain Result та DTO операцій; API — `ServiceDateTransitionRepository<Transaction>`, типи помилки й результату.
- Новий `src/application/use-cases/data/transition-service-date-shares.ts`: сценарій переходу на кандидатові та його транзакція; залежності — domain, application ports; API — `TransitionServiceDateShares<Transaction>.execute()`.
- Новий `src/infrastructure/database/sqlite-service-date-transition.ts`: статичне перетворення тільки схеми 4, валідація посилань, збереження походження, звірки; залежності — SQLite, application ports, domain; API — `SqliteServiceDateTransitionRepository`.
- Нові `vitest.service-date-transition.config.ts`, `tests/maintenance/service-date-shares.transition.ts`: окремий запуск переходу через наявний Vitest, виключений зі звичайного `pnpm test`; не входить у Electron-збірку. Нова папка `tests/maintenance/` має відповідальність контрольованих файлових операцій і два файли: runner та `service-date-transition-source.ts` із читанням snapshot/підготовкою кандидата.
- Нові `tests/integration/service-date-transition.test.ts`, `tests/support/service-date-legacy-database.ts`: перевірка переходу й fixture статичної старої схеми; legacy fixture не імпортує новий baseline як стару схему.

## Послідовність і коміти

Tasks 1–4 змінюють один наскрізний контракт. Виконувати їх послідовно, запускати цільові перевірки після кожного; один інтегрований коміт після Task 4, коли весь репозиторій компілюється і проходить gate. Це свідомо уникає комітів із несумісними domain/IPC/renderer типами. Task 5 і Task 6 — окремі коміти після власних gate.

### Task 1: Ключ частки, арифметика та контракти

**Modify:** `src/domain/inventory.ts`, `src/domain/operations.ts`, `src/domain/accounting.ts`, `src/application/use-cases/operations/operation-balance-policy.ts`, `src/application/ports/operation-repository.ts`, `src/application/ports/operation-queries.ts`, `src/application/ports/catalog-repositories.ts`, `src/shared/schemas.ts`, `src/shared/contracts.ts`, `docs/spec.md`, `docs/architecture.md`, `docs/rules/backend.md`.

**Test:** `tests/unit/accounting.test.ts`, `tests/unit/operation-balance-policy.test.ts`, `tests/integration/ipc-handlers.test.ts`.

**Interfaces:** `OperationLine = { inventoryItemId: string; quantityMilli: number; servedSince: string | null }`; `BalanceKey = { inventoryItemId: string; holder: Holder; servedSince: string | null }`; `BalanceDelta` і `BalanceSnapshot` використовують той самий ключ. Сигнатури `calculateDeltas`, `applyBalanceStages`, `affectedBalanceKeys`, `replayPostedOperations` зберігаються з оновленими типами. Помилки достатності й переповнення містять `servedSince`, не `serviceOperationId`.

- [ ] Оновити §3.1–3.2, §4.1.1, §4.5, §5.5 та опис вибору частки в `docs/spec.md` за погодженим дизайном; у `docs/architecture.md` пояснити дату як ключ; у backend rules оновити формулу. Прибрати суперечливе правило окремих часток за введеннями однієї дати.
- [ ] Написати failing тести `same-date commissions share one balance` та `different service dates remain separate`: дві операції введення `1_315_000` і `40_000` за `2026-09-28` дають одну частку `1_355_000`; дата `2026-09-29` дає іншу частку.
- [ ] Написати `legacy same-date lines replay without losing journal rows`: replay проведеної операції з двома рядками однієї дати застосовує суму; вихідний масив рядків незмінний. Звичайний `calculateDeltas` для нового запиту з повторною часткою повертає чинну помилку дублювання. Нормалізація legacy рядків відбувається тільки всередині replay, не послаблює live валідацію.
- [ ] Написати `invalid servedSince is refused at IPC and domain`: `2026-02-30`, UUID замість дати та пропущене поле відхиляються; `null` приймається як зберігання. Перевірити різні тримачі/номери та safe-integer overflow.
- [ ] Запустити `corepack pnpm vitest run tests/unit/accounting.test.ts tests/unit/operation-balance-policy.test.ts tests/integration/ipc-handlers.test.ts`; зафіксувати очікувані FAIL до реалізації.
- [ ] Замінити ідентичність запуску датою у перелічених типах і domain/application функціях; `COMMISSION` використовує `operationDate`, `TRANSFER` переносить `servedSince`. Використати `isValidCalendarDate` з `src/domain/calendar-date.ts`; Zod на IPC перевіряє календарну дату та strict shape.
- [ ] Повторити цільові тести; core тести PASS. Помилки компіляції старих споживачів усуваються Tasks 2–4, не тимчасовими union типами або передаванням дат у поле ID.

### Task 2: Схема, журнал, поточна проєкція і replay після змін

**Modify:** `src/infrastructure/database/create-schema.ts`, `src/infrastructure/database/sqlite-operation-journal.ts`, `src/infrastructure/database/sqlite-operation-repository.ts`, `src/infrastructure/database/sqlite-balance-store.ts`, `src/application/use-cases/operations/post-operation.ts`, `tests/support/seed-demo-database.ts`.

**Test:** `tests/integration/database-schema.test.ts`, `tests/integration/operation-service.test.ts`, `tests/integration/seed-demo-database.test.ts`.

**Interfaces:** `SCHEMA_STAMP = 5`; `operation_lines.served_since`, `balances.served_since` — nullable calendar dates. `SqliteBalanceStore.read/write/writeReplayed/replaceFromRebuild/matches/latestUpdatedAt` зберігають сигнатури та використовують ключ Task 1. `operation_lines.service_operation_id` залишається nullable історичним посиланням лише для перенесених записів; нові рядки записують туди `NULL`.

- [ ] Написати failing сценарій: ввести/перемістити `1_315_000`, `40_000`, `996_000` за `2026-09-28` до одного тримача; `expect(positiveShares).toEqual([{ servedSince: '2026-09-28', quantityMilli: 2_351_000 }])` з іншими полями перевіреними через `toMatchObject`.
- [ ] Написати `can move more than individual contribution`: перемістити `2_000_000` із сумарних `2_351_000`; `2_351_001` відхиляється, журнал і balances незмінні. Повторити для OUTGOING і DECOMMISSION; перевірити цілу вартість до/після поділу.
- [ ] Написати `deleting one unreferenced commission preserves another same-date contribution`; `deletion that breaks later movement is atomic`; `legacy referenced commission cannot be deleted`; `editing movement replays affected date shares`; `incremental balances equal full rebuild twice`.
- [ ] Запустити `corepack pnpm vitest run tests/integration/database-schema.test.ts tests/integration/operation-service.test.ts`; підтвердити FAIL.
- [ ] Оновити baseline та stamp. Unique index включає `COALESCE(served_since, '')`; наявне історичне посилання не входить до індексу. Не додавати автоматичну міграцію в `createSchema`.
- [ ] Оновити read/write журналу й BalanceStore; нові рядки мають дату і порожнє історичне посилання. У видаленні прибрати очищення всіх часток за ID введення: записати проєкцію відповідних ключів після replay решти журналу; зберегти перевірку історичних посилань.
- [ ] Оновити fixture seed та запустити три перелічені integration suites; очікувати PASS і рівність повторної перебудови. Не розширювати наявний технічний борг repository-owned транзакцій: не додавати вкладених транзакцій; новий перехід у Task 5 має application-owned транзакцію. Чинну невідповідність `PostOperation`/repository правилам зафіксувати при ручному review, не маскувати твердженням про виправлене володіння транзакціями.

### Task 3: Запити залишків та історії за датою

**Modify:** `src/infrastructure/database/sqlite-operation-queries.ts`, `src/infrastructure/database/sqlite-catalog-repositories.ts`, `src/infrastructure/database/sqlite-home-queries.ts`, `src/application/use-cases/operations/view-operations.ts`.

**Test:** `tests/integration/operation-queries.test.ts`, `tests/integration/catalog-services.test.ts`, `tests/integration/home-queries.test.ts`, `tests/integration/inventory-category-and-service-term.test.ts`, `tests/integration/inventory-document-filter.test.ts`.

**Interfaces:** `AvailableBalanceDto`, `InventoryAllocationDto` та рядки руху використовують `servedSince` з Task 1. Existing query methods зберігають назви/параметри; `sourceServedSince`/`destinationServedSince` лишаються датами. Показ назви операції має ID самої операції, а не вигадане введення-представник.

- [ ] Написати `available balances expose one same-date share` із кількістю `2_351_000`; `movement preview before/after uses the summed date balance`; `inventory history retains both transfers` з окремими ID та кількостями `40_000`, `996_000`.
- [ ] Запустити `corepack pnpm vitest run tests/integration/operation-queries.test.ts tests/integration/catalog-services.test.ts`; підтвердити FAIL.
- [ ] Прибрати JOIN до введення для отримання дати поточного залишку; читати `balances.served_since`. SQL історичної проєкції групує за датою; дата отримувача COMMISSION — `operations.operation_date`. Журнал не групувати в одну операцію.
- [ ] Оновити підрахунки стану/строку та сортування часток (зберігання, дати від старішої); перевірити експорт і шаблони через їхні чинні DTO, без нової системи експорту.
- [ ] Запустити всі п’ять перелічених integration suites; очікувати PASS, незмінні підсумкові кількість і вартість, правильний найдавніший строк.

### Task 4: Форми, передзаповнення та дії об’єднаної частки

**Modify:** `src/features/operations/model/{operation-form-values,operation-form-schema,operation-post-request,operation-create-search-params,mechanism-sides,share-key,posting-consequences}.ts`, `src/features/operations/model/useStoredShareLines.ts`, `src/features/operations/model/useBalancePreview.ts`, `src/features/operations/model/useOperationCreatePrefill.ts`, `src/features/operations/ui/OperationLineShareSelect/{OperationLineShareSelect,share-options}.tsx`, `src/features/operations/ui/OperationLinesFields/OperationLinesFields.tsx`, `src/features/operations/ui/OperationMovementTable/OperationMovementTable.tsx`, `src/features/inventory/model/{allocation-share-actions,inventory-create-request,buildInventoryAllocationRows}.ts`, `src/features/inventory/ui/InventoryCardTabs/{InventoryAllocationTable,InventoryServiceDrawer}.tsx`, `src/main/register-ipc.ts`, `src/preload/accounting-api.ts`, `src/features/operations/api/operation-api.ts` (лише споживачі зміненого контракту).

**Interfaces:** форма зберігає `servedSince: string`, `''` означає зберігання, чинний `UNSELECTED_SHARE` — відсутність вибору; request конвертує тільки `''` у `null`. `shareValue(inventoryItemId: string, servedSince: string): string` і `parseShareValue(value: string): { inventoryItemId: string; servedSince: string }`; route prefill містить дату, не ID введення.

- [ ] Оновити перелічені споживачі Task 1; вибір частки має один варіант на дату із сумарною кількістю, без нумерації введень однієї дати. Не залишати старе поле ID як сумісний псевдонім.
- [ ] Оновити існуючі fixtures старого контракту в backend tests, знайдені `rg -l 'serviceOperationId' tests`; не додавати renderer tests. Зберегти зміст backend перевірок, не міняти asserts лише заради PASS.
- [ ] Запустити `corepack pnpm typecheck` та `corepack pnpm lint`; очікувати exit 0. `rg -n 'serviceOperationId' src` не знаходить поля поточного ключа; SQL `service_operation_id` лишається тільки для історичного походження і переходу.
- [ ] Ручно перевірити на новій демонстраційній БД: одна дата/один рядок; різні дати; автообрання єдиної частки; явна відсутність вибору; дубль рядка; переміщення `2 000` із сумарних `2 351`; відкриття/повторне відкриття чернетки; дії картки й preview; історія з окремими операціями. Зафіксувати конкретні результати в `docs/status.md`.
- [ ] Виконати `corepack pnpm typecheck`, `corepack pnpm lint`, `corepack pnpm test` (усі exit 0), ручний архітектурний review за CLAUDE.md. Коміт Tasks 1–4: `feat: account for inventory shares by service date`.

### Task 5: Контрольований перехід копії схеми 4 → 5

**Create:** файли переходу та fixture, перелічені в карті файлів; `src/application/use-cases/data/transition-service-date-shares.test.ts` для правил сценарію. **Modify:** `src/infrastructure/database/create-schema.ts` (таблиця походження), `src/infrastructure/database/sqlite-operation-journal.ts` (перевірка історичних посилань), `package.json` (окрема команда), `docs/architecture.md` (межі одноразового переходу).

**Interfaces:** `TransitionServiceDateShares<Transaction>.execute(): Promise<Result<ServiceDateTransitionReceipt, ServiceDateTransitionError>>` використовує `TransactionRunner<Transaction>` та `ServiceDateTransitionRepository<Transaction>`. Методи порту: `inspect(transaction): Result<'LEGACY' | 'CURRENT', ServiceDateTransitionError>`, `convert(transaction): Result<void, ServiceDateTransitionError>`, `verify(transaction): Result<ServiceDateTransitionReceipt, ServiceDateTransitionError>`. Receipt: `{ status: 'CONVERTED' | 'ALREADY_CURRENT'; operationCount: number; balanceCount: number }`. Error codes: `TRANSITION_SCHEMA_UNSUPPORTED`, `TRANSITION_SOURCE_INVALID`, `TRANSITION_QUANTITY_OVERFLOW`, `TRANSITION_VERIFICATION_FAILED`, `TRANSITION_STORAGE_FAILURE`, з українськими повідомленнями.

- [ ] Написати failing fixture контрольного випадку із stamp 4, трьома введеннями `2026-09-28` та двома переміщеннями; після переходу assert stamp 5, одна частка `2_351_000`, однакові headers/posted lines/документи/posted order, однакові підсумки за тримачами.
- [ ] Написати `duplicate draft dates merge preserving origins`, `legacy posted duplicate dates replay`, `invalid launch reference/date refuses conversion`, `overflow rolls back`, `current schema returns ALREADY_CURRENT without writes`, `failure does not touch source`, `snapshot includes uncheckpointed WAL`. Для чернетки assert один рядок із сумою, обидва старі посилання збережено.
- [ ] Запустити `corepack pnpm vitest run tests/integration/service-date-transition.test.ts src/application/use-cases/data/transition-service-date-shares.test.ts`; підтвердити FAIL.
- [ ] Реалізувати application-owned транзакцію через чинний TransactionRunner. Adapter працює тільки з кандидатом, ніколи з робочим файлом. Перевірити stamp і старі FK перед DDL; дату старого джерела взяти тільки з POSTED COMMISSION. Новий baseline і результат перетворення мають однакову схему.
- [ ] Зберегти posted lines і їхні старі посилання. Для злитих draft lines зберегти походження в `operation_line_service_origins` (`original_line_id` PK, `operation_line_id` FK CASCADE на збережений рядок, `service_operation_id` FK на введення, `quantity_milli`, `created_at`); вибрати перший рядок за `(created_at, id)` збереженим, безпечно підсумувати кількість. `isLaunchReferenced` перевіряє обидва місця історичних посилань. Нові операції не створюють вигаданого походження. Після переходу rebuild записує balances штатною проєкцією, не SQL GROUP BY як окремим джерелом істини.
- [ ] Реалізувати окрему команду `transition:service-date-shares` через `vitest run --config vitest.service-date-transition.config.ts`. Runner приймає `SERVICE_DATE_SOURCE_PATH` і `SERVICE_DATE_OUTPUT_PATH`: readonly джерело → online SQLite backup до нового кандидата → use case → integrity/FK/replay/підсумки → sealed `.pabak` нової схеми. Існуючі output/container файли не перезаписуються; стандартний `pnpm test` runner не запускає.
- [ ] Запустити цільові тести та повний gate, перевірити відмову від старого backup штатним restore і прийняття нового. Коміт: `feat: add verified service date database transition`.

### Task 6: Перевірка реального випадку та застосування

**Modify:** `docs/status.md`, `docs/spec.md` (документована команда переходу); після завершення видалити цей активний план. **Use:** `src/infrastructure/backup/sqlite-database-snapshot-gateway.ts`, `src/application/use-cases/data/replace-working-database.ts`, `src/infrastructure/backup/sqlite-working-database-replacement.ts` без обходу штатної перевірки кандидата.

**Interfaces:** командний runner Task 5 створює новий SQLite та `.pabak`; `ReplaceWorkingDatabase.execute({ source: { kind: 'BACKUP_CONTAINER', containerPath } })` застосовує перевірений контейнер із аварійною копією. Не додавати заміну довільним shell copy живого SQLite-файлу.

- [ ] Readonly перевірити актуальну БД `/Users/neskorozenijbogdan/Library/Application Support/AssetLedger/property-accounting.sqlite`: stamp, integrity/FK, поточні кількості номера `1816016681`, повний журнал, headers і контрольні підсумки. Якщо дані змінилися після розслідування, перевіряти актуальну суму та пояснити різницю; не підганяти її до старого числа.
- [ ] Зняти узгоджену snapshot і резервний контейнер старої схеми, зберегти шляхи. Запустити перехід Task 5 на snapshot у writable root. Прочитати звіт і readonly перевірити кандидата: контрольна частка, історія, кількості/вартість за тримачами, повторний rebuild без розбіжностей.
- [ ] До заміни зупинити внесення операцій і штатно закрити з’єднання. Якщо робоча БД відрізняється від snapshot, створити свіжу копію й повторити перехід; застарілий кандидат не застосовувати.
- [ ] Застосувати новий контейнер штатним сценарієм заміни/restore; при запуску старої робочої схеми використовувати чинний шлях recovery несумісної БД, не додавати silent startup conversion. За потреби дозволу sandbox на запис за межами репозиторію подати конкретний запит із готовим перевіреним кандидатом.
- [ ] Ручно перевірити картку Счастного: одна частка за `28.09.2026`, контрольна кількість `2 351 шт.` за незмінних даних; обидві операції 07.10 доступні. Операції для ручної перевірки списання/переміщення виконувати на копії, не додавати тестових господарських операцій у робочу БД.
- [ ] Пройти final gate і review; у `docs/status.md` вказати виконані перевірки, резервну копію й факт застосування або конкретну невиконану дію. Видалити виконаний план лише коли завершено всі критерії. Коміт: `docs: record verified service date shares rollout`.

## Self-review

Покриття дизайну: модель й контракти — Task 1; всі механізми, достатність, replay/видалення — Task 2; усі read consumers — Task 3; UI/чернетки — Task 4; цілісність, походження, перехід — Task 5; реальна БД та критерій `1816016681` — Task 6. П’ять Review Focus прив’язані до конкретних перевірок. Єдині назви ключа — `servedSince`/`served_since`; `service_operation_id` означає тільки історичне походження. Реалізацію до вибору методу виконання не починати.
