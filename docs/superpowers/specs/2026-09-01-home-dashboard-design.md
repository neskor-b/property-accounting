# Головна сторінка — design spec

## Мета

Замінити заглушку головної сторінки робочим dashboard, який відповідає на два питання зі специфікації: «що в мене є» і «що зависло». Екран показує повну статистику за поточними залишками, чотири короткі переліки незавершеного, швидкі дії за активними типами операцій і проблему розходження журналу з проєкцією залишків.

## Межі

У цей зріз входять:

- чотири загальні показники §8.1;
- повний розподіл вартості за всіма місцями зберігання;
- повний розподіл вартості за всіма відповідальними особами;
- чотири переліки нагадувань із точною загальною кількістю й максимум пʼятьма останніми рядками;
- швидкі дії за всіма активними типами операцій;
- read-only перевірка узгодженості `balances` із журналом і наявна команда відновлення;
- наскрізні переходи з dashboard у картки та відфільтрований список майна;
- статична й ручна перевірка renderer та автоматичні backend-тести.

Не входять:

- статистика за книгами обліку або типами операцій — це відкрите питання §13.6, яке вирішується на реальних даних;
- строки, прострочення, пріоритети чи рейтинг терміновості;
- резервні копії, `PRAGMA integrity_check`, версія бази й екран «Дані» — це наступний пункт чекліста;
- нове сховище read-моделі, фоновий процес або materialized view;
- автоматизовані renderer/E2E-тести, заборонені чинною політикою проєкту.

## Погоджені продуктові правила

### Зведення

- `positionCount` — кількість різних карток майна, чий сумарний поточний залишок більший за нуль.
- `totalValueMinor` — поточна вартість усього ненульового залишку за поточними цінами карток.
- `locationCount` — кількість різних місць із ненульовим залишком.
- `responsiblePersonCount` — кількість різних непорожніх відповідальних осіб із ненульовим залишком.

Архівна картка з ненульовим залишком неможлива через правило архівування, але запити не покладаються на `is_active`: джерелом статистики є фактичні позитивні рядки `balances`.

### Розподіли

Обидва розподіли показують усі категорії без top-N, агрегації «Інші» й пагінації:

- місця — усі `location_id`, що мають позитивний залишок;
- особи — усі непорожні `responsible_person_id`, що мають позитивний залишок, плюс один окремий рядок `personId: null` із підписом «Не закріплено» для залишку без особи.

Рядок із `personId: null` не входить у `responsiblePersonCount`, бо це не вигадана відповідальна особа. Рядки сортуються за вартістю за спаданням, потім за назвою українською; технічний ідентифікатор є останнім стабільним tie-breaker. Категорії з позитивною кількістю й нульовою ціною лишаються видимими з вартістю та часткою `0`.

Частка обчислюється в renderer як `row.valueMinor / totalValueMinor × 100`. Якщо загальна вартість дорівнює нулю, кожна частка показується як `0%`. Backend, application та infrastructure не виконують арифметики з плаваючою комою.

### Грошова узгодженість

Одна картка має одну поточну ціну, але її дробова кількість може бути розподілена між кількома тримачами. Незалежне half-up округлення кожної частини може дати суму, відмінну від вартості цілої картки. Dashboard не може показувати таке розходження.

Для кожної картки:

1. `calculateLineTotal` обчислює її повну поточну вартість із сумарної позитивної кількості.
2. Для кожного тримача береться точний чисельник `unitPriceMinor × quantityMilli` як `bigint`.
3. Кожен тримач спершу отримує цілу нижню частину вартості в копійках.
4. Різниця між повною вартістю картки й сумою нижніх частин розподіляється по одній копійці тримачам із найбільшими дробовими залишками; однакові залишки впорядковуються за `locationId`, потім за `personId ?? ''`.

Цей метод найбільших залишків гарантує, що сума тримачів дорівнює вартості картки, сума місць і сума осіб дорівнюють `totalValueMinor`, а всі значення лишаються цілими. Чиста функція розподілу належить домену й повторно використовується читанням картки майна та dashboard замість двох реалізацій округлення.

### Нагадування

Категорії не взаємовиключні: один документ може одночасно бути непідписаним і незавершеним.

1. **Непідписані документи:** `documents.is_signed = 0`.
2. **Підписані без проведеної операції:** `documents.is_signed = 1`, поточний тип має `causes_movement = 1`, і не існує `operations` із цим `document_id` та `state = 'POSTED'`. Чернетка не закриває нагадування.
3. **Документи без завершального статусу:** поточний рядок `document_type_statuses.is_final = 0`.
4. **Чернетки операцій:** `operations.state = 'DRAFT'`.

Кожна категорія повертає точний `totalCount` і максимум пʼять рядків, упорядкованих за `created_at DESC, id DESC`. «Останні» означає час створення запису в системі, а не господарську дату документа чи операції: внесений сьогодні заднім числом запис має бути видимим.

Документний рядок несе `documentId`, назву типу, номер або `null`, дату документа або `null`, назву поточного статусу. Рядок чернетки несе `operationId`, назву типу операції, дату операції та, якщо є, номер і назву типу документа-підстави. Ідентифікатор стоїть поруч із підписом сутності, щоб renderer міг виконати вимогу §8 про наскрізні посилання.

### Швидкі дії

Показуються всі активні типи операцій, згруповані за трьома незмінними примітивами: «Надходження», «Переміщення», «Вибуття». Натискання відкриває `/operations/new` із валідованим `operationTypeId` у search params; сторінка створення читає його один раз як початкове значення форми. Зміна URL після монтування не перезаписує введені користувачем значення.

Dashboard DTO не повертає повний конфігураційний `OperationTypeDto`. Він несе лише потрібний цьому екрану read-зріз активного типу: `operationTypeId`, `name`, `primitive`. Це усуває renderer-залежність `home → operation-types` і цикл, який інакше виник би, коли мутації типів інвалідують назви типів у reminder-рядках головної.

### Проблеми з даними

У цьому зрізі dashboard перевіряє лише узгодженість `balances` із повним відтворенням проведеного журналу:

- `CONSISTENT` — попередження немає;
- `MISMATCH` — показується warning і команда «Відновити залишки»;
- `UNREPLAYABLE` — журнал неможливо коректно відтворити; показується warning без автоматичної зміни даних.

Перевірка завжди read-only. Відновлення продовжує виконувати наявний `accounting:data:rebuild-balances`; `accounting:home:get-dashboard` ніколи не пише в базу.

## Backend-дизайн

### Один coarse-grained IPC-запит

Новий канал `accounting:home:get-dashboard` приймає тільки `undefined` і повертає один `HomeDashboardDto`. Це screen-specific CQRS read model і Remote Facade над міжпроцесною межею, а не універсальний query endpoint:

- канал належить рівно маршруту `/`;
- не приймає довільних фільтрів, SQL-фрагментів або списку полів;
- не повертає доменні сутності;
- не виконує команд;
- не поглинає `data:rebuild-balances` чи майбутні backup-команди.

Electron preload експонує один типізований метод `accountingApi.home.getDashboard()`, а не сирий `ipcRenderer` або generic invoke.

### Межі модулів

```text
accounting:home:get-dashboard
            │
         ViewHome
         ├── HomeQueryRepository
         │     └── SqliteHomeQueries
         └── BalanceConsistencyRepository
               └── SqliteOperationRepository
```

- `HomeQueryRepository.getDashboardContent()` читає зведення, розподіли, нагадування й мінімальні quick-action DTO.
- `SqliteHomeQueries` має один публічний метод і сфокусовані приватні читання; не відтворює доменні сутності й не виконує N+1.
- `BalanceConsistencyRepository.check()` повторно використовує наявні журнал, `replayPostedOperations` і читання `BalanceStore`; dashboard SQL не дублює три примітиви руху.
- `ViewHome` поєднує два read-only результати у транспортний DTO й переводить очікувану неможливість replay у `UNREPLAYABLE`. Неочікувана помилка сховища лишається зовнішньою типізованою відмовою.

Один канал не означає один великий SQL. Кілька синхронних SQLite-запитів виконуються послідовно в main process без `await` між ними; в однокористувацькому однопроцесному застосунку інший запис не може вклинитися між цими кроками. Репозиторій не відкриває транзакцію читання.

### Форма DTO

```ts
type HomeSummaryDto = {
  readonly positionCount: number;
  readonly totalValueMinor: number;
  readonly locationCount: number;
  readonly responsiblePersonCount: number;
};

type HomeValueDistributionDto = {
  readonly referenceId: string | null;
  readonly name: string;
  readonly valueMinor: number;
};

type HomeReminderGroupDto<Item> = {
  readonly totalCount: number;
  readonly items: readonly Item[];
};

type HomeBalanceHealthDto =
  | { readonly status: 'CONSISTENT' }
  | { readonly status: 'MISMATCH' }
  | { readonly status: 'UNREPLAYABLE'; readonly message: string };

type HomeQuickActionDto = {
  readonly operationTypeId: string;
  readonly name: string;
  readonly primitive: MovementPrimitive;
};

type HomeDashboardContentDto = {
  readonly summary: HomeSummaryDto;
  readonly valueByLocation: readonly HomeValueDistributionDto[];
  readonly valueByResponsiblePerson: readonly HomeValueDistributionDto[];
  readonly reminders: {
    readonly unsignedDocuments: HomeReminderGroupDto<HomeDocumentReminderDto>;
    readonly signedWithoutPostedOperation: HomeReminderGroupDto<HomeDocumentReminderDto>;
    readonly unfinishedDocuments: HomeReminderGroupDto<HomeDocumentReminderDto>;
    readonly draftOperations: HomeReminderGroupDto<HomeOperationReminderDto>;
  };
  readonly quickActions: readonly HomeQuickActionDto[];
};

type HomeDashboardDto = HomeDashboardContentDto & {
  readonly balanceHealth: HomeBalanceHealthDto;
};
```

Конкретні reminder DTO містять поля, перелічені в продуктових правилах вище. Усі counts, копійки та milli-кількості перевіряються як safe integers перед переходом IPC-межі.

## Renderer-дизайн

### Власник екрана

Зʼявляється `src/features/home` із сегментами `routes`, `pages`, `api`, `ui` та `index.ts`; порожніх `model` або `lib` наперед немає. Фіча володіє маршрутом `/` і `homeNavigationItem`. `renderer/app` лише підключає фабрику маршруту й пункт меню; `WelcomePage` видаляється.

Dashboard має один приватний TanStack Query key. `retry: false`; refetch на focus/reconnect не додається. `home` експортує тільки route/navigation API та вузький `invalidateHome(queryClient)` для мутацій інших фіч.

### Інформаційна ієрархія

Сторінка йде зверху вниз:

1. Спільний `Page` із заголовком «Головна» без кнопки назад.
2. Умовний `Alert` про health проєкції.
3. Один `Card` із чотирма responsive `Statistic`.
4. Два `Card` повних розподілів із `Table size="small"`, без пагінації.
5. Секція «Потребує уваги»: чотири компактні `Card` у сітці 2×2, кожен із `Listy` до пʼяти рядків і текстом `Показано 5 із N`, коли записів більше.
6. Останній `Card` швидких дій із кнопками, згрупованими за примітивом і здатними переноситися на новий рядок.

На широкому вікні KPI займають чотири колонки, розподіли — дві; на середньому KPI займають дві колонки, на вузькому всі блоки стають одноколонними. CSS Module володіє тільки компонуванням, якого не дають Ant Design props. Колір, радіус, шрифт і поверхні лишаються theme tokens.

`Progress` і кругові діаграми не використовуються: повний розподіл із багатьма категоріями точніше читається таблицею. Застарілий Ant Design `List` не використовується; у встановленому `antd@6.6.0` його замінює `Listy`.

Назва місця чи особи є посиланням на `/inventory` із відповідним route-filter. Ідентичність документа чи операції в reminder-рядку є єдиним посиланням на її картку; дубльованої дії «Відкрити» немає.

### Стани

- Завантаження — структурний `Skeleton`, а не порожня сторінка зі spinner.
- Неочікувана помилка dashboard — наявний `AlertState`; частково завантажена статистика не показується.
- Порожня база — нульові `Statistic`, пояснювальні `Empty` у розподілах і нагадуваннях, швидкі дії доступні.
- `MISMATCH` — `Alert type="warning"` із кнопкою rebuild і loading-станом.
- `UNREPLAYABLE` — warning із причиною, без кнопки, яка завідомо повторить відмову.
- Грошові значення форматуються `Intl.NumberFormat('uk-UA', { style: 'currency', currency: 'UAH' })`; колір ніколи не є єдиним носієм стану.

## Інвалідація

`invalidateHome(queryClient)` викликається після успішних мутацій, які змінюють dashboard:

- створення, зміна ціни або архівування майна;
- створення, проведення, редагування або видалення операції;
- створення документа, зміна його реквізитів, підпису чи статусу;
- перейменування місця чи відповідальної особи;
- створення, перейменування, зміна `causes_movement` або деактивація типу документа;
- перейменування статусу або зміна його завершальності;
- створення, перейменування або деактивація типу операції.

`home` не імпортує renderer API жодної з цих фіч. Вони можуть імпортувати вузький `invalidateHome` без зворотної залежності й циклу.

Після успішного rebuild інвалідуються dashboard, усі inventory lists/details/summaries та всі available-balance queries операцій. Фічі-власники експортують іменовані інвалідатори; приватні query keys не експортуються.

## Перевірка

### Автоматично

- unit: алгоритм розподілу вартості, half-up, стабільний tie-break, нульова ціна, overflow;
- integration `SqliteHomeQueries`: порожня база, KPI, повні розподіли, `Не закріплено`, сортування, нульова ціна, усі reminder-категорії, `causes_movement = false`, точний count і limit 5, порядок `created_at/id`;
- integration balance health: consistent, mismatch, unreplayable, read-only check, rebuild;
- integration IPC/preload: новий метод, `undefined` schema, sender check, серіалізований DTO, стабільні відмови;
- повний gate: `pnpm typecheck && pnpm lint && pnpm test`.

### Вручну

- порожня база;
- більше пʼяти записів у кожній категорії нагадувань;
- багато місць і осіб, включно із залишком без особи;
- широке й мінімальне підтримуване вікно;
- переходи з розподілів і reminder-рядків;
- quick action відкриває форму з потрібним типом і не перезаписує подальші зміни форми;
- mismatch показує warning, rebuild прибирає його й оновлює всі залежні екрани;
- `UNREPLAYABLE` не запускає автоматичної зміни даних.

## Джерела UI та backend-патернів

- Ant Design, [Visualization Page](https://ant.design/docs/spec/visualization-page/) — summary перед деталями, пріоритет ключових показників, межа 5–9 модулів.
- Ant Design, [Data Display](https://ant.design/docs/spec/data-display/) — таблиця для структурованого порівняння, порядок за важливістю, явні empty/loading стани.
- Ant Design, [List migration](https://ant.design/components/list/) — `Listy` як наступник deprecated `List` у `antd@6.6.0`.
- Microsoft Azure Architecture Center, [CQRS](https://learn.microsoft.com/en-us/azure/architecture/patterns/cqrs) — read DTO, оптимізований під presentation layer, зі спільним data store.
- Microsoft Azure Architecture Center, [Backends for Frontends](https://learn.microsoft.com/en-us/azure/architecture/patterns/backends-for-frontends) — відповідь, сформована під конкретний клієнтський інтерфейс.
- Martin Fowler, [Remote Facade](https://martinfowler.com/eaaCatalog/remoteFacade.html) — coarse-grained міжпроцесний виклик без доменної логіки у фасаді.
- Electron, [Context Isolation](https://www.electronjs.org/docs/latest/tutorial/context-isolation) — один вузький preload method на IPC-повідомлення, без відкритого `ipcRenderer`.
