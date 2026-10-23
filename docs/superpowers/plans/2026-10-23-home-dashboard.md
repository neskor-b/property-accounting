# Головна: робочий огляд та аналітика — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Метод виконання обирається перед реалізацією.

**Goal:** Реалізувати весь §8.1: зручну головну зі зведенням, незавершеною роботою, шістьма розподілами залишків, графіками, останніми операціями й інструментами без власних стилів головної.

**Architecture:** Чотири незалежні запити home: огляд із шістьма розподілами, нагадування, останні операції, стан журналу. Зведення та розподіли будуються разом з однієї вибірки позитивних часток, з чинною цілочисельною арифметикою. Точні переходи розширюють наявні фільтри inventory/documents; UI складається зі стандартних Ant Design та Ant Design Charts, стан вибору належить маршруту.

**Tech Stack:** TypeScript, React 19, Ant Design 6, Ant Design Charts, TanStack Query/Router, Zod, SQLite, Vitest лише для backend.

**Spec:** `docs/spec.md` §8.1, §4.2, §4.1.1, §8.2–8.4, §8.7; `CLAUDE.md`; `docs/rules/renderer.md`; `docs/rules/backend.md`.

## Global Constraints

- Увесь §8.1 входить до реалізації; експлуатація, кільце, точні переходи й доступність не відкладаються.
- Український інтерфейс, офлайн, macOS/Windows, мінімальна ширина вікна 1024 px.
- Без CSS-файлів головної, довільних inline-стилів, `.ant-*`, самописних SVG/canvas і другої базової UI-бібліотеки. Штатна конфігурація графіків дозволена.
- Лише MIT/Unlicense; версію Charts і ліцензії транзитивних залежностей перевірити перед встановленням, версію зафіксувати в manifest/lockfile.
- Гроші — копійки, кількість — integer × 1000; жодної float-арифметики в backend. `balances` лише читається.
- Немає нової схеми БД, аудиту, часових графіків, конструкторів віджетів або нових механізмів руху.
- Renderer: TypeScript, ESLint, ручна перевірка, без нових автоматизованих UI-тестів. Backend: регресійний тест до реалізації, red → green.
- Перед кожним commit: `pnpm typecheck`, `pnpm lint`, `pnpm test`; усі три успішні. Коміти лише від імені користувача, без AI attribution.
- Перед виконанням перевірити стан checkout і застосувати using-git-worktrees за потреби ізоляції; зберегти вже змінені spec/status. Після завершення перенести факти в status/architecture, виконаний план видалити за правилами репозиторію.

## Approved chart dependency exception

User approval: 23.10.2026. Use `@ant-design/plots` 2.6.7, the statistical chart package of Ant Design Charts. ISC, BSD-3-Clause and 0BSD are approved only within its locked transitive dependency tree, including MIT AND ISC for `@antv/vendor`. Preserve copyright and licence notices in distributed resources. This does not permit graph packages or styled-components. Re-audit on chart-version or dependency-resolution changes. `@antv/g2-extension-plot` 0.2.2 omits npm licence metadata; its upstream repository LICENSE is MIT.

## Review Focus

1. Картка має зберігання й кілька дат експлуатації у двох тримачів: вартість розподілів збігається до копійки, переходи відбирають правильну частку — задачі 1–2.
2. Властивість порожня або деактивована, ціна нульова: запис не зникає, порожня група має точний перехід — задачі 1–2, 6.
3. Документ належить кільком нагадуванням; операція внесена заднім числом: лічильники не додаються, останні записи сортуються за створенням — задачі 3, 5, 7.
4. Довгі назви, понад 100 груп, сьома група кільця, повернення по історії: читабельність, сталий масштаб, відновлений вибір — задачі 4, 6, 9.
5. Окремий запит відмовив, refetch не вдався, стан журналу невідомий: решта екрана працює, попередні числа не видаються за підтверджені — задачі 1, 4, 8–9.

## Карта власності та інтерфейси

| Файли | Власник, відповідальність, залежності та мінімальний API |
| --- | --- |
| `src/shared/home/contract.ts` | home, shared: серіалізовані DTO/канали; Zod і наявні shared-контракти, без логіки |
| `src/application/home/{home-queries,ports}.ts` | home, application: читання огляду й health; domain та типи shared, без SQL |
| `src/infrastructure/database/home/sqlite-home-reader.ts` | home, infrastructure: SQL огляду, нагадувань, останніх операцій; реалізація HomeReader |
| новий `src/infrastructure/database/home/aggregate-home-balances.ts` | home, infrastructure: агрегує результат SQL, використовує `allocateLineValue`, повертає summary/distributions; без I/O і власної арифметики округлення |
| новий `src/infrastructure/database/documents/document-attention-predicate.ts` | documents, infrastructure: єдині SQL-умови категорій, спільні для reader документів та home; `documentAttentionPredicate(filter): string`, лише закритий enum, без користувацького SQL |
| `src/main/modules/home.ts` | composition: реєстрація чотирьох типізованих запитів; preload/API виводяться з реєстру |
| `src/features/home/api/home-api.ts` | home, renderer: чотири query hooks, приватні ключі, один публічний `invalidateHome` |
| нові `src/features/home/model/{home-search-params,useHomeDashboard,distribution-presentation}.ts` | home, renderer: схема маршруту; orchestration hooks; сортування, доступність кільця й перетворення DTO для показу |
| `src/features/home/pages/HomePage/HomePage.tsx` | home, renderer: композиція секцій, без обчислення обліку й роботи з QueryClient |
| `src/features/home/ui/` | home, renderer: існуючі KpiStrip, AttentionPanel, SetupChecklist, CreateOperationMenu; нові DistributionPanel, DistributionChart, ChartBoundary, RecentOperations, HomeTools, HomeQuickActions, HomeSectionState; лише доменні props, без транспорту/route reads. ChartBoundary ізолює лише завантаження/рендер графіка, приймає children/fallback, скидається ключем спроби |
| inventory/documents contracts, queries, readers, route model, filter drawer/chips | свої фічі: точний відбір і видиме пояснення переходів із home; жодних імпортів внутрішнього renderer home |

Всі нові експортовані модулі мають англомовний interface comment. Папки UI створюються під названу відповідальність із component та index. Public API home залишається route factory, navigation item, `invalidateHome`.

Цільові контракти (readonly-поля в реалізації):

```ts
type HomeDistributionDimension = 'SOURCE' | 'CATEGORY' | 'BOOK' | 'LOCATION' | 'PERSON' | 'SERVICE';
type HomeDistributionRowDto = {
  key: string; // reference id, 'STORED'/'IN_SERVICE', or dedicated missing-value key
  referenceId: string | null;
  name: string;
  valueMinor: number;
  positionCount: number;
};
type HomeDistributionDto = {
  dimension: HomeDistributionDimension;
  groups: readonly HomeDistributionRowDto[];
};
type HomeOverviewDto = {
  summary: HomeSummaryDto;
  distributions: readonly HomeDistributionDto[]; // exactly six dimensions
  quickActions: readonly HomeQuickActionDto[];
  setupProgress: SetupProgressDto;
};
// Extract the existing four reminders fields into HomeRemindersDto.
type HomeRecentOperationDto = HomeOperationReminderDto & {
  createdAt: string;
  state: 'DRAFT' | 'POSTED';
  documentId: string | null;
};
```

Для SERVICE `key` є станом, `referenceId = null`; відсутня властивість розрізняється dimension/key, не плутається зі станом. Джерело/категорія в БД — зв'язки `inventory_item_sources`/`inventory_item_categories`, а не вигадані колонки картки.

`HomeQueries`: `getOverview(): Promise<Result<HomeOverviewDto, HomeFailure>>`, `getReminders(): Promise<Result<HomeRemindersDto, HomeFailure>>`, `getRecentOperations(): Promise<Result<readonly HomeRecentOperationDto[], HomeFailure>>`, `getBalanceHealth(): Promise<Result<BalanceHealthDto, HomeFailure>>`. HomeReader має перші три читання (overview без setupProgress) та чинний `getConfigurationCounts`; health читає чинний OperationReader. Канали `accounting:home:get-overview`, `get-reminders`, `get-recent-operations`, `get-balance-health`, з порожнім `z.strictObject({})` запитом. Старий getDashboard видаляється при переключенні UI, без сумісного дубля після завершення.

## Задача 1. Узгоджені дані головної й незалежні читання

**Files:** змінити home shared/application/reader/main з карти; створити aggregate-home-balances.ts; оновити `tests/integration/home-queries.test.ts`, `home-reader-failures.test.ts`, `tests/unit/view-home.test.ts`; новий `tests/integration/home-distributions.test.ts`.

**Interfaces:** реалізувати чотири методи HomeQueries вище; `aggregateHomeBalances(rows: readonly HomeBalanceRow[]): Pick<HomeOverviewDto, 'summary' | 'distributions'>`, тип HomeBalanceRow оголошується поруч і містить ідентифікатор картки, ціну, holder, servedSince, quantityMilli, id/name трьох властивостей.

- [ ] Додати backend fixtures через наявну підтримку тестів: 1 картка, ціна 1 коп., три частки по 333/333/334 milli між зберіганням/експлуатацією; інша картка з нульовою ціною, незаповненими реквізитами; деактивоване джерело з залишком; нульові залишки; кілька дат у одного тримача. Assert для кожного dimension: `sum(valueMinor) === summary.totalValueMinor`, унікальні позиції, відсутні порожні довідникові групи. Звірити значення часток із чинним inventory reader, не лише суму.
- [ ] Запустити `pnpm vitest run tests/integration/home-distributions.test.ts` і підтвердити очікувану відсутність нового API.
- [ ] Розширити SQL без множення рядків JOIN-ами; читати всі потрібні частки одним запитом. `allocateLineValue` викликати на повному наборі часток картки в такому самому стабільному порядку, як inventory reader, зберігати зв'язок результату з servedSince за індексом. Потім згортати вже розподілені копійки за шістьма вимірами. Зберегти перевірки safe integer/overflow.
- [ ] Винести нагадування й останні 10 операцій у незалежні reader methods; recent — `created_at DESC, id DESC`, includes documentId, без повного аудиту й N+1. Огляд і шість розподілів повертаються разом; health не блокує їх запит.
- [ ] Додати тести: 11 операцій → 10 новіших за створенням, стара господарська дата не ховає новий запис, редагування не переставляє старий; відмова health не змінює результат getOverview; помилка reader повертає typed failure, overflow не стає числом.
- [ ] Зареєструвати канали й доповнити `tests/integration/ipc-handlers.test.ts`: extra input keys та неавторизований sender відхиляються, DTO серіалізуються. Прогнати home-тести, IPC, typecheck. Старий контракт тимчасово лишається лише до задачі 4, яка видаляє його.

## Задача 2. Точні переходи до майна

**Files:** `src/shared/inventory/contract.ts`, `src/application/inventory/inventory-filters.ts`, `src/infrastructure/database/inventory/sqlite-inventory-reader.ts`; renderer `inventory-search-params.ts`, `inventory-list-filters.ts`, `useInventorySearch.ts`, `InventoryFilterDrawer/InventoryFilterDrawer.tsx`, `InventoryFilterChips/InventoryFilterChips.tsx`; новий `tests/integration/home-inventory-drilldown.test.ts`.

**Interfaces:** search та export отримують `positiveBalanceOnly?: true`, `balanceServiceState?: 'STORED' | 'IN_SERVICE'`; bookId/categoryId/sourceId/personId приймають `string | null | undefined` (null = не зазначено, undefined = будь-яке). Route schema підтримує ті самі значення. Чинний `serviceState` залишається станом усієї картки й не підміняється новим фільтром частки.

- [ ] Написати red-тест: для кожної групи задачі 1 список з відповідними умовами має `total === group.positionCount`; missing/deactivated/zero price, PARTIAL-картка присутня в обох SERVICE-групах. У місця A є тільки нульовий залишок, а позитивний у B — фільтр A її не знаходить.
- [ ] Розширити Zod, нормалізацію, SQL і export: всі holder/service/positive умови об'єднати в один correlated EXISTS над тією самою часткою. Для відсутніх категорії/джерела застосувати NOT EXISTS до зв'язків. Не втратити null через truthy-перевірки. Переходи задають `state: 'ALL'`, очищують сторонні умови й починаються зі сторінки 1.
- [ ] Провести нові поля через route → request → filter chips/drawer. Кожен чип знімається; експортується та сама вибірка. Наявні as-of/export споживачі розширених схем зберігають свої попередні результати без нових умов.
- [ ] Прогнати `pnpm vitest run tests/integration/home-inventory-drilldown.test.ts tests/integration/inventory-as-of.test.ts tests/integration/inventory-turnover.test.ts tests/unit/inventory-queries.test.ts tests/unit/inventory-export.test.ts`; typecheck/lint. Вручну перевірити missing person, reset chips, переходи PARTIAL і експорт після переходу.

## Задача 3. Точні категорії документів

**Files:** `src/shared/documents/contract.ts`, `src/application/documents/document-queries.ts`, `src/application/documents/ports.ts`; `src/infrastructure/database/documents/select-documents.ts`, новий document-attention-predicate.ts, home reader; `src/features/documents/model/{document-search-params,document-list-filters,useDocumentSearch}.ts`, `ui/DocumentFilterDrawer/DocumentFilterDrawer.tsx`, `ui/DocumentFilterChips/DocumentFilterChips.tsx`; новий `tests/integration/home-document-drilldown.test.ts`.

**Interfaces:** `DocumentAttentionFilter = 'UNSIGNED' | 'SIGNED_WITHOUT_POSTING' | 'UNFINISHED'`, `attention?: DocumentAttentionFilter` у route/request/reader filter. `documentAttentionPredicate(attention: DocumentAttentionFilter): string` — один набір SQL-предикатів для home та documents. Чинний completion зберігає зміст; явне поєднання фільтрів — AND.

- [ ] Написати red-тест набору документів: один у двох категоріях, signed non-movement, signed movement із DRAFT/POSTED, final/nonfinal; для кожної категорії `search.total === reminders.totalCount`, усі reminder ids входять до повної вибірки.
- [ ] Додати контракт і єдині предикати; перенести наявні умови home без зміни значення. Передати поле через queries/ports, filter drawer/chips. Для draft operations використати вже наявний `state: 'DRAFT'`, без нового фільтра.
- [ ] Прогнати новий тест і `tests/integration/home-queries.test.ts`, `tests/unit/documents.test.ts`; typecheck/lint. Вручну перевірити «Переглянути всі», чип категорії, скидання та відсутність старих дат у переході.

## Задача 4. Стан маршруту, query hooks і каркас Ant Design

**Files:** home routes/api/model/pages з карти, існуючі KpiStrip, SetupChecklist, HomeDashboardSkeleton; нові HomeSectionState, HomeQuickActions; `package.json`, `pnpm-lock.yaml`.

**Interfaces:** `homeSearchParamsSchema`: dimension LOCATION, metric VALUE/POSITIONS (VALUE), view BAR/DONUT/TABLE (BAR), page positive int (1), attention UNSIGNED/SIGNED_WITHOUT_POSTING/UNFINISHED/DRAFTS optional. `useHomeDashboard()` повертає незалежні query results, нормалізований route selection та локальні обробники зміни вибору. API hooks: `useHomeOverviewQuery`, `useHomeRemindersQuery`, `useHomeRecentOperationsQuery`, `useHomeBalanceHealthQuery`; `invalidateHome(QueryClient): Promise<void>` зберігається.

- [ ] Перевірити сумісну версію Charts з React 19/Vite та ліцензії, встановити точну версію; перевірити dev і packaged/offline графік до розширення його можливостей. Залежності не оновлювати масово.
- [ ] Реалізувати route validation `.catch(...).default(...)`, функціональні route updates. Відсутнє attention означає auto-first-nonempty; явний вибір не змінювати через refetch. Сторінку, що стала завеликою після зміни даних, обмежувати останньою доступною.
- [ ] Додати незалежні hooks і стани секцій: initial loading/error, content, refetch error із позначенням попередніх даних та retry. QueryState використовувати там, де він покриває цей зміст; HomeSectionState додає лише повторювану поведінку незалежної секції.
- [ ] Важкий DistributionChart завантажувати через dynamic import/React.lazy лише для BAR/DONUT. Локальний Suspense із стандартним Skeleton охоплює тільки область графіка; заголовок, керування, TABLE, нагадування та швидкі дії доступні незалежно від завантаження Charts. Не експортувати Charts через eagerly imported barrel. Помилки імпорту/рендеру ізолювати ChartBoundary із задачі 6.
- [ ] У HomePage створити одну постійно змонтовану область `role="status" aria-live="polite" aria-atomic="true"` для контекстного повідомлення. Home model володіє повідомленням: зміна категорії — назва й кількість, refetch failure — який блок не оновився, DONUT → BAR — причина. Не робити live region із кожного Badge та не оголошувати повторно незмінні числа. Фокус лишається на контролі, яким користувач виконав дію; оновлення не переводять його до повідомлення. Видимий текст може бути стандартним Typography, власні стилі приховування не потрібні.
- [ ] Перекомпонувати HomePage стандартними Card/Row/Col/Flex; KpiStrip — Statistic без власного styles. SetupChecklist і skeleton також перевести на штатні компоненти. Заголовок містить одну primary-кнопку «Додати майно», документ і операцію — другорядні.
- [ ] Переключити споживачів на нові канали, видалити getDashboard/старі DTO й адаптувати наявні backend-тести. Не залишати друге джерело розподілів або query keys. CSS видаляти разом з останнім споживачем, не до нього.
- [ ] `pnpm typecheck`, `pnpm lint`, home backend tests. Ручна перевірка 1024 px, широкого вікна, tab focus, reload/deep link/назад, malformed route, однієї помилки запиту при доступності решти секцій.

## Задача 5. Видимі нагадування й повні переходи

**Files:** `src/features/home/ui/AttentionPanel/AttentionPanel.tsx`, home model, видалити AttentionPanel.module.css.

**Interfaces:** `AttentionPanel({ reminders, activeCategory, onCategoryChange })`; типи з задач 1, 3–4. Навігацію до інших екранів компонент виконує сам через Link/useNavigate, не callback-prop.

- [ ] Замінити Collapse на Tabs із чотирма назвами та Badge. Відкрита категорія одразу показує до 5 записів стандартною таблицею, точні дати й стани; не додавати aggregate badge.
- [ ] Задати адаптивність стандартним API Tabs та `Grid.useBreakpoint`: горизонтальні вкладки лише від `xl`, нижче — вертикальні ліворуч. Блок нагадувань займає повну ширину контенту. У вертикальному режимі назва й точний лічильник компонуються через Flex, довгі назви діляться на змістові рядки JSX без nowrap, ellipsis або власного CSS. Усі чотири категорії доступні без меню «ще». Перевірити на 1024 px при 100% і 200%: табличний вміст не витісняється за межі, фокус і обрана категорія зберігаються при зміні орієнтації. Якщо штатні Tabs не забезпечують ці умови, це невиконаний критерій задачі, а не дозвіл приховати категорії.
- [ ] Додати повні переходи на основі задач 2–3, рядки й документи зробити посиланнями. Додати all-clear/empty-category із нульовими лічильниками; ordinary pending не червоний.
- [ ] Typecheck/lint; вручну пройти 0/1/6+ записів, документ у двох категоріях, підписання/проведення з поверненням, явний вибір вкладки при її спорожненні. Перевірити кількість повної вибірки й клавіатурні переходи.

## Задача 6. Аналітика: смуги, кільце, таблиця

**Files:** нові `ui/DistributionPanel/DistributionPanel.tsx`, `ui/DistributionChart/DistributionChart.tsx`, `ui/ChartBoundary/ChartBoundary.tsx` та index; model/distribution-presentation.ts; переробити DistributionTable, видалити її CSS і непотрібний model/distribution-row.ts.

**Interfaces:** `DistributionPanel({ overview, selection, onSelectionChange })`; `DistributionChart({ groups, dimension, metric, view, maximum, totalValueMinor })`, лише BAR/DONUT. `totalValueMinor` завжди дорівнює `overview.summary.totalValueMinor`, а не сумі поточної сторінки. `DistributionTable({ groups, dimension, totalValueMinor, pagination, onPageChange })` отримує той самий знаменник. `getDistributionPresentation({ distribution, metric, view, page, totalValueMinor })` повертає sortedGroups, pageGroups, maximum, effectiveView, notice, zeroGroupCount; чиста UI-функція, без дублювання облікової арифметики.

- [ ] Побудувати Select для шести вимірів, Segmented для показника й подання. Значення гривень конвертувати лише на UI boundary; точні копійки/відсотки форматувати чинними форматтерами. SERVICE-позиції мають пояснення перетину, як LOCATION/PERSON.
- [ ] Реалізувати Bar із сортованими групами, спільним maximum усіх груп для кожної сторінки, 10 груп/сторінку. У підказці точні значення, у підписах не губляться довгі назви; графік має доступну назву.
- [ ] Частку вартості для підказки рахувати тільки від totalValueMinor; при нулі показувати «—». Ручна fixture: 21 група по 100 коп., загалом 2100 коп.; кожна група на будь-якій сторінці має приблизно 4,76%, а не 10% чи 100%. Звірити підказку й таблицю після перемикання сторінок та показника. Для DONUT передати всі додатні групи доступного розподілу, ніколи pageGroups.
- [ ] Реалізувати Pie innerRadius для 1–6 додатних груп, без «Інші». При невалідному DONUT нормалізувати маршрут до BAR replace-переходом із поясненням, без циклу рендерів і зайвого history entry. Нульові групи пояснити; для перетинних позицій кільце недоступне.
- [ ] Реалізувати Table з усіма групами, назвою-посиланням і точними числами; коректні null percentages. Навігація на графіку та в таблиці збігається з задачею 2. Відсутні властивості, SERVICE і ідентифікатори не кодуються через назву групи.
- [ ] ChartBoundary охоплює lazy-компонент і його Suspense, але не контролі й таблицю. При відмові показує стандартний Alert «Не вдалося показати графік», кнопки «Показати таблицю» та «Повторити». TABLE використовує вже завантажені DTO і не імпортує Charts. Повтор скидає boundary; після відхиленого lazy-import створює нову спробу завантаження, а не повторно читає закешований rejected Promise. Повторний збій лишається локальним, вибір dimension/metric/page не губиться. Відмови асинхронної ініціалізації Charts обробити явно, якщо їх не перехоплює React boundary.
- [ ] У DistributionChart врахувати `prefers-reduced-motion` через matchMedia з cleanup підписки або чинний спільний hook, якщо він уже є. При reduce вимкнути анімацію через API Charts, включно зі зміною даних; не додавати CSS/GSAP. Перевірити зміну системної переваги під час відкритої головної. Для першого завантаження стандартний Skeleton займає ту саму область, що й графік, через штатні API розмірів; при refetch готовий графік не замінюється Skeleton.
- [ ] Видалити саморобні смуги та старі дублікати розподілу. Перевірити typecheck/lint; вручну всі 6 × 2 режими, кільце 0/1/6/7 груп, 21/101 груп, нульову ціну, всі нулі, довгі українські назви, missing/deactivated, keyboard-only таблицю, сталий масштаб на сторінках, перехід і повернення.

## Задача 7. Останні операції та інструменти

**Files:** нові `ui/RecentOperations/RecentOperations.tsx`, `ui/HomeTools/HomeTools.tsx` та index, HomePage.

**Interfaces:** `RecentOperations({ operations }: { operations: readonly HomeRecentOperationDto[] })`; `HomeTools()` без props. Точні маршрути взяти з чинних route declarations інструментів; не вигадувати URL і не експортувати сторінки інших фіч.

- [ ] Зібрати компактну Table на 10 операцій, стан текстом/Tag, картки операції та документа за id, пояснення порядку з §8.1.3, «Усі операції», Empty.
- [ ] Додати чотири іменовані переходи до звітів/звірки/етикеток і «Усі інструменти»; стандартні Button, Typography, Space/Flex, без декоративних карток та копій форм.
- [ ] Typecheck/lint. Вручну відкрити всі переходи, backdated операцію, чернетку без документа, пусту базу й повернення по історії.

## Задача 8. Актуальність, цілісність і очищення

**Files:** home API/model/page; API mutations у inventory, documents, operations, references (включно з місцями), operation-types, document-types, responsible-people; чинний BalanceRebuildProvider; `tests/integration/home-reader-failures.test.ts`.

**Interfaces:** зберегти один публічний `invalidateHome`; він інвалідовує всі чотири приватні home query families. Мутація володіє інвалідацією, сторінка не отримує QueryClient.

- [ ] Перевірити кожну наявну mutation: create/update/delete/post, ціна/джерело/категорія/книга, підпис/статус, перейменування/деактивація довідника, імпорт, відновлення бази та rebuild. Додати лише відсутні invalidations через public API.
- [ ] Health loading/failure/MISMATCH/UNREPLAYABLE позначає числа непідтвердженими, не приховує нагадування/операції. Відновлення — чинний сценарій; успіх оновлює overview та health. Зберегти попередній коректний контент при refetch failure з явним повідомленням.
- [ ] Прибрати всі залишки CSS/styles головної, старі DTO/helpers і imports; не видаляти корисні спільні компоненти. За потреби прибрати старі UI-unit тести видалених helpers, не додавати нові renderer-тести всупереч правилам.
- [ ] Прогнати home failures/backend regression, typecheck/lint; вручну перевірити зміну кожного виду даних із поверненням на головну, часткову відмову, повтор запиту, відновлення health та збереження вибору.

## Задача 9. Приймання UI/UX і завершення

**Files:** `docs/status.md`, `docs/architecture.md`; лише виправлення знайдених проблем у власниках задач 1–8.

- [ ] Повний gate: `pnpm typecheck`, `pnpm lint`, `pnpm test`, потім `pnpm package` для перевірки локального bundling Charts. Помилки усунути до заяви про завершення.
- [ ] На ізольованій демонстраційній базі пройти три сценарії: порожня база; щоденна робота з перекриттям нагадувань; великий облік із 101 групою, довгими назвами, частковою експлуатацією й нульовою ціною. Робочу базу користувача не наповнювати тестовими записами.
- [ ] Оглянути перший екран і весь scroll на 1024 px та широкому вікні; немає горизонтального scroll, обрізаних контролів, перекриття чисел, стрибків на порожні великі поверхні. Довести руками сценарії «знайти незавершений документ», «порівняти джерела», «відкрити майно групи», «продовжити останню операцію», «відкрити звіт».
- [ ] Пройти клавіатурою всі кнопки/вкладки/табличні посилання; звірити accessible names, focus, tooltip alternatives, поведінку при 200% масштабі. Вимкнути мережу й повторити відкриття графіків у packaged app. На недоступній ОС не заявляти проведену перевірку; зафіксувати залишок у status.
- [ ] Скринрідером перевірити одну контекстну озвучку після зміни категорії, помилки refetch та DONUT → BAR; немає конкуруючих голосових лічильників і втрати фокуса. Перевірити всі чотири назви/лічильники при 1024 px і 200%, збереження активної вкладки при зміні орієнтації, системний reduced motion та відсутність анімації оновлення графіка в цьому режимі.
- [ ] Лише на ізольованому dev-сеансі штучно затримати lazy import, відхилити його та спричинити render error графіка. В кожному випадку нагадування й швидкі дії працюють, TABLE відкривається без Charts, retry робить нову спробу; після усунення причини графік відновлюється. Перевірити також повторну відмову та відсутність стрибка фокуса. Тимчасову fault injection прибрати до commit.
- [ ] Для fixture 21 × 100 коп. перевірити однакові 4,76% у підказці й таблиці на першій, другій та останній сторінках; загальний знаменник 2100 коп. і масштаб не змінюються при пагінації.
- [ ] Звірити всі числа графіка/таблиці/списку, повідомлення zero/empty/error/stale, history restore. Виконати ручний архітектурний checklist CLAUDE.md; виправити порушення лише в зміненій зоні.
- [ ] Оновити status фактичними перевірками й обмеженнями, architecture — причинами незалежних читань та спільного округлення; прибрати застарілі твердження про готовність попередньої головної. Після приймання видалити виконаний план, лишити spec джерелом поведінки.

## Залежності та перевірка покриття

Порядок: 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9. Кожна задача має окремий перевірюваний результат; на інтеграційних межах не припускати, що компіляція замінює ручний огляд.

| Вимога §8.1 | Задачі |
| --- | --- |
| Ієрархія, лише бібліотечний UI, адаптивність | 4, 9 |
| Зведення, швидкі дії, початкове налаштування | 1, 4 |
| Нагадування, точні лічильники й повні вибірки | 1, 3, 5 |
| Усі шість розподілів, копійки, перетини, null/zero | 1, 2, 6 |
| Bar/Pie/Table, усі групи, paging, спільний масштаб | 6, 9 |
| Останні внесені операції, інструменти | 1, 7 |
| Незалежні стани, health, актуальність, history | 4, 8, 9 |
| Доступність, офлайн, повне приймання | 6, 9 |

План не змінює обсяг spec. Вибір точного patch-релізу Charts після перевірки сумісності й ліцензій є технічною дією задачі 4, не приводом відкладати графіки.

## Уточнення ручного приймання: прокрутка та місця

- Внутрішні зміни search-параметрів головної, включно з нормалізацією, використовують `resetScroll: false`; міжекранні переходи зберігають штатну поведінку.
- LOCATION/TABLE: рядок місця розгортає дерево дочірніх рядків осіб через `children` у тій самій Table, як у `main`, позиціями та узгодженою вартістю. Дані обчислюються з тих самих уже розподілених часток; кілька дат однієї картки не дублюють позицію в особи. Перехід з дочірнього рядка фільтрує одночасно місце й особу, зокрема null.
- Backend-регресії: дочірні суми дорівнюють місцю, позиції унікальні, вкладені переходи/експорт відповідають перетину. Renderer: typecheck/lint, ручне приймання користувачем.
