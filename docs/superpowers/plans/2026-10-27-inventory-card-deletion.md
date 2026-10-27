# Видалення невикористаної картки майна — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Execution method is selected by the user before implementation.

**Goal:** Дозволити видаляти активну або архівну картку майна лише за відсутності будь-якого використання.

**Architecture:** Окремий шлях видалення у фічі `inventory`, за підходом довідників. Один SQLite reader визначає використання для інтерфейсу та перевірки в транзакції команди; writer лише видаляє картку. Нових залежностей і міграції схеми не потрібно.

**Tech Stack:** TypeScript, better-sqlite3, Electron, Zod, React 19, Ant Design 6, TanStack Query/Router, Vitest для backend.

**Spec:** `docs/spec.md` §7.3–7.4 та погоджений дизайн нижче. Перед зміною поведінки перенести вимоги в єдину специфікацію. Після виконання видалити цей план; не архівувати його як другу специфікацію.

## Погоджений дизайн

Користувач погодив окрему реалізацію в `inventory` та такі правила:

- Видалення фізичне, доступне для активної й архівної картки без використання.
- Блокує будь-який рядок операції, включно з чернеткою, ручне прикріплення документа або запис `balances`, навіть нульовий. Нульовий сумарний залишок не означає відсутності використання.
- Книга обліку, категорія й джерело — реквізити, не блокери. Власні рядки категорії та джерела прибираються каскадно; довідники зберігаються.
- Обидва номери після фізичного видалення можна використовувати повторно. Архівування продовжує зберігати номери й історію.
- У меню «Дії» картки є «Видалити». Для використаної картки пункт недоступний і пояснює всі види зв’язків з кількостями. Для вільної — підтвердження; успіх повертає до `/inventory`.
- Перевірка існування, використання та видалення — одна транзакція. Відмова нічого не змінює. Дані, прочитані екраном, не є дозволом на видалення.
- Межі: без масового видалення, каскадного видалення операцій/документів, очищення залишків чи зміни архівування.

**Розглянуті підходи:** (1) окремий шлях `inventory` — обрано, зберігає власника правила та наявні межі; (2) включити майно до видалення довідників — менше повторення, але змішує облік і довідники, відхилено.

**Рішення автора плану:** окремі `InventoryDeletionCommands` і usage query, щоб не розширювати конструктори наявних команд та читачів усіх екранів. Кількість операцій — унікальні операції, додатково кількість чернеток; документи — ручні прикріплення; залишки — кількість рядків, а не сума кількості.

## Global Constraints

- `docs/spec.md` — єдине джерело потрібної поведінки; `docs/status.md` — фактичний стан; `docs/architecture.md` — причини.
- Перед виконанням перечитати `CLAUDE.md`, `docs/rules/backend.md`, `docs/rules/renderer.md`.
- Бізнес-правило в application, SQL в infrastructure, транзакцію відкриває use case.
- `balances` не записується й не очищується цим шляхом; журнал не змінюється.
- IPC: власний канал, `z.strictObject`, перевірка sender стандартним `handle`; тільки typed preload API.
- Українські user-facing тексти; англійські interface comments; без нових залежностей.
- Не створювати renderer/DOM/E2E тести; renderer перевіряється TypeScript, ESLint і вручну.
- Перед кожним комітом: `pnpm typecheck`, `pnpm lint`, `pnpm test`; автор користувач, без AI attribution.
- Наявний `2026-10-27-inventory-number-and-excel-enrichment.md` не змінювати й не видаляти. Цей план виконується окремо; перед стартом перевірити, чи його актуальний стан не змінив перелік полів і зв’язків.

## Review Focus

1. Зв’язок з’явився після читання екрана — транзакційна відмова без змін (task 1).
2. Нульова кількість у `balances` та операції з підсумком нуль — усе одно блокують (task 1).
3. Новий FK на картку — тест вимагає явно класифікувати його (task 1).
4. Видалена або відсутня картка, включно з повторним запитом — типізована відмова, без випадкових видалень (task 1, task 2).
5. Помилка читання usage, застарілий кеш або відмова під час підтвердження — видалення не стає доступним через відсутність даних (task 2).

## Файли та відповідальності

Нові файли (owner: inventory):
- `src/application/inventory/inventory-deletion-commands.ts`: application, атомарний дозвіл/відмова; залежить лише від ports, Result і контрактів; API `InventoryDeletionCommands.delete`.
- `src/infrastructure/database/inventory/sqlite-inventory-usage-reader.ts`: infrastructure, єдині SQL-запити використання; API `usage` та `linksOf`; імпортує application port, shared DTO, SQLite та read error boundary.
- `src/infrastructure/database/inventory/inventory-deletion-links.ts`: infrastructure, декларація FK з політикою `BLOCK`/`OWNED`; API `inventoryDeletionLinks`, використовується reader і schema coverage тестом, без динамічного DDL.
- `src/application/inventory/inventory-deletion-commands.test.ts`: colocated backend тести транзакційної політики.
- `tests/integration/inventory-deletion.test.ts`: реальна SQLite, видалення, usage і повнота FK.

Зміни: `src/shared/inventory/contract.ts` (DTO/канали), `src/application/inventory/ports.ts` (вузькі порти), `src/application/inventory/failures.ts` (типізована відмова), `src/infrastructure/database/inventory/sqlite-inventory-card-writer.ts` (delete), `src/main/modules/inventory.ts` (composition/IPC), `tests/integration/ipc-handlers.test.ts` (boundary), `src/features/inventory/api/inventory-api.ts` (query/mutation/cache), `src/features/inventory/pages/InventoryCardPage/InventoryCardPage.tsx` (дія/підтвердження), `src/features/inventory/model/inventory-deletion-message.ts` (локальне форматування пояснення), `src/features/help/model/chapters/daily-work.ts` (довідка), три основні документи.

### Task 1: Атомарне видалення й читання використання

**Interfaces:**
- `InventoryUsageLinkDto`: discriminated union `{ code: 'OPERATION'; count: number; draftCount: number } | { code: 'DOCUMENT'; count: number } | { code: 'BALANCE'; count: number }`.
- `InventoryUsageDto = { links: readonly InventoryUsageLinkDto[] }`.
- `InventoryUsageReader<T>.linksOf(transaction: T, input: { id: string }): readonly InventoryUsageLinkDto[]`.
- `InventoryDeletionWriter<T>`: `exists(transaction: T, input: { id: string }): boolean`, `delete(transaction: T, input: { id: string }): void`; реалізує існуючий `SqliteInventoryCardWriter`, не розширювати unrelated writer consumers.
- `InventoryDeletionCommands<T>(transactions, usage, cards).delete(input: { id: string }): Promise<Result<void, InventoryFailure>>`.
- Нова гілка failure: `{ code: 'INVENTORY_ITEM_IN_USE'; message: string; inventoryItemId: string; links: readonly InventoryUsageLinkDto[] }`; відсутня картка — наявний `CATALOG_RECORD_NOT_FOUND` з `recordType: 'INVENTORY_ITEM'`.
- `SqliteInventoryUsageReader(sqlite).usage(input: { id: string }): Result<InventoryUsageDto, InventoryFailure>`; відсутній id дає typed not-found. `linksOf` читає у переданій транзакції й передає storage exception runner-у.

- [ ] Перенести погоджені правила в `docs/spec.md` §7.3–7.4; уточнити довічність номерів для збережених/архівних карток та їх звільнення після видалення. Записати rationale окремого шляху в architecture, статус ще не позначати готовим.
- [ ] Написати failing тести: активна й архівна невикористані картки видаляються; книга/категорія/джерело не блокують, довідники та інша картка зберігаються, власні прив’язки зникають. Обидва номери доступні для створення нової картки.
- [ ] Додати окремі блокуючі fixture: чернетка, проведена операція, історія з нульовим підсумком, прикріплений документ, позитивний і нульовий рядок `balances`. Usage показує всі наявні види; операції не дублюються через кілька рядків. Порівняти повний вміст таблиць до/після відмови, не лише кількість рядків.
- [ ] Додати тести missing id, повторного delete, storage failure, одного `transactions.run` і відсутності write до всіх перевірок. Прочитати порожній usage, додати зв’язок, викликати delete — відмова з актуальними links без змін.
- [ ] За `pragma_foreign_key_list` зібрати всі FK на `inventory_items` і порівняти точно з декларацією: `operation_lines.inventory_item_id`, `inventory_document_links.inventory_item_id`, `balances.inventory_item_id` — BLOCK; `inventory_item_categories.inventory_item_id`, `inventory_item_sources.inventory_item_id` — OWNED. Невідомий FK валить тест, а не автоматично потрапляє в каскад.
- [ ] Run: `pnpm vitest run src/application/inventory/inventory-deletion-commands.test.ts tests/integration/inventory-deletion.test.ts`. Очікування: нові тести падають через відсутні інтерфейси/поведінку.
- [ ] Реалізувати перелічені DTO, порти, reader, writer і command. Перевірки `exists → linksOf → delete → ok` у власній транзакції. Reader використовує декларацію зв’язків; бізнес-рішення при непорожніх links робить application. Не видаляти документи, операції або balances.
- [ ] Повторити targeted tests — PASS; потім повний gate. Коміт `feat: delete inventory cards only when unused` з явним переліком файлів, без чужих змін.

### Task 2: IPC і дія на картці

**Interfaces:**
- `inventoryChannels.usage`: `accounting:inventory:usage`, request — existing strict identifier schema, response `InventoryUsageDto`.
- `inventoryChannels.delete`: `accounting:inventory:delete`, та сама request schema, response `void`.
- `InventoryModule.deletion: Pick<InventoryDeletionCommands<Database>, 'delete'>`; `InventoryModule.usage: Pick<SqliteInventoryUsageReader, 'usage'>`. Register через наявний `handle`; API/preload виводяться з реєстру, без ручного bridge.
- Локальні hooks `useInventoryUsageQuery(inventoryId: string)` і `useInventoryDeleteMutation(inventoryId: string)` у feature api; query key під `inventoryKeys.detail(inventoryId)`, щоб наявні invalidations картки оновлювали usage.
- `inventoryDeletionMessage(links: readonly InventoryUsageLinkDto[]): string`: вичерпний Record для українських пояснень і форм множини, без експорту через feature index.

- [ ] Додати failing IPC тести обох каналів: strict input відхиляє зайві поля й невалідний id, неправильний sender не досягає команди, валідний request передається правильному module method; typed in-use failure проходить без втрати links. Оновити всі typed module mocks.
- [ ] Run: `pnpm vitest run tests/integration/ipc-handlers.test.ts` — нові перевірки FAIL; реалізувати канали, composition та register, повторити до PASS.
- [ ] Додати usage query та delete mutation. Успіх оновлює inventory lists/details/summaries, селектори й home через наявні invalidation API. Не видаляти кеш активних observers; картка після refetch може бути null. In-use failure оновлює usage; кеш не є дозволом. Cache side effects належать mutation, навігація — сторінці.
- [ ] Додати пункт «Видалити» у наявне «Дії» для обох станів. Loading/error usage блокує видалення з поясненням; failed query має доступний повтор. Для links показати всі види та кількості з чернетками. Блокування решти дій на час mutation не допускає подвійного відправлення.
- [ ] Confirm: title «Видалити картку майна?», content «Картку буде видалено безповоротно. Її номенклатурний та інвентарний номери можна буде використати повторно.», ok «Видалити», cancel «Скасувати», danger. Скасування нічого не пише. Успіх — повідомлення «Картку майна видалено» і navigate `/inventory`; відмова лишає картку та показує актуальну причину. Повернення історією до видаленого id показує existing missing state.
- [ ] Ручний Electron-прохід на ізольованій базі: активна/архівна вільна картка; кожен блокер і комбінація; чернетка; нульовий balance; власні реквізити; cancel/confirm; повторне створення з обома номерами; stale usage; read/storage failure; списки й селектори після видалення; history back; довгі пояснення, клавіатура й 1024×768. Не змінювати робочу базу. Renderer automated tests не додавати.
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test`, `git diff --check` — clean; коміт `feat: expose unused inventory card deletion`.

### Task 3: Довідка та завершення

**Interfaces:** Тексти описують правило, реалізоване tasks 1–2; жодної нової поведінки.

- [ ] Оновити `src/features/help/model/chapters/daily-work.ts`: де знайти дію, що блокує, чим відрізняється архівування і що стається з номерами. Перевірити пошуком інші твердження «номер назавжди»/«картку не можна видалити» в специфікації та help; привести до погодженого правила.
- [ ] Записати в `docs/status.md` фактичні автоматичні й ручні результати та неперевірені сценарії; у `docs/architecture.md` — одне пояснення спільного reader і транзакційної перевірки, без дублювання вимог.
- [ ] Пройти 16 пунктів manual architecture review з `CLAUDE.md`; перевірити відсутність privileged renderer imports, deep imports, write у balances, нових транзакцій у writer і generic preload.
- [ ] Повний gate плюс `git diff --check` — clean. Видалити лише цей виконаний план, залишити інший наявний план. Коміт `docs: explain unused inventory card deletion`.

## Самоперевірка плану

Погоджені вимоги покриті: атомарність/усі зв’язки/номери — task 1; menu/confirm/cache/помилки — task 2; довідка й статус — task 3. Усі п’ять Review Focus мають відповідні автоматичні або ручні перевірки. Міграція, нові залежності, каскад бізнес-історії та renderer tests не потрібні. Реалізацію не почато.
