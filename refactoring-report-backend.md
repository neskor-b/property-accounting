# Рефакторинг бекенду: аналіз і звіт

Дата: 2026-10-08 · Обсяг: `src/domain`, `src/application`, `src/infrastructure`, `src/main`, `src/preload`, `src/shared` (~140 файлів, ~17 тис. рядків) · Мірило: *A Philosophy of Software Design* (John Ousterhout) як головне, Clean Code (Robert C. Martin), `CLAUDE.md` («Design principles»), `docs/rules/backend.md`, `docs/architecture.md`.

> Робочий звіт, не джерело правди. Після виконання плану, що з нього виросте, звіт видаляється, а рішення, що лишаються в силі, переносяться в `docs/architecture.md` і `docs/rules/backend.md`.

---

## 1. Висновок одним абзацом

Окремі модулі бекенду здебільшого добрі:
- `domain` чистий, float немає, `throw` у застосунковій зоні немає;
- `balances` пише лише один модуль, є тест «інкрементальні залишки = повна перебудова»;
- IPC-обгортка перевіряє відправника й вхід.

Важко зрозуміти не модулі, а систему. **У бекенді немає одного стандартного шляху.** Транзакцію відкриває то use case, то репозиторій. Читання йдуть то окремими запитами, то через записувальний репозиторій. Збій приходить то як `Result`, то як виняток. DTO лежать то в `application/ports`, то в `shared`, то в обох місцях. Канал реєструється то у файлі фічі, то в спільній функції на 57 каналів. Назви фіч у зонах не збігаються між собою й з renderer. Тому кожен флоу доводиться розплутувати окремо, з кодом і журналом рішень на 800 рядків у руках, а зразка «так додаємо нову фічу» немає.

Ousterhout називає це трьома симптомами складності: **cognitive load**, **change amplification** і **unknown unknowns** (розділ 2). Головна пропозиція звіту — **один стандартний шлях** (розділ 3): однакові назви фіч у всіх зонах, одна назва на одну роль, один спосіб транзакції й збою, і канал, описаний один раз. Решта знахідок (розділ 5) — конкретні місця, які на цей шлях переводяться, і найважливіше з них — облікове ядро операцій, що зараз живе в SQLite-адаптері.

---

## 2. Когнітивне навантаження: чому важко зрозуміти флоу

### 2.1. Одна дія — дев'ять файлів у семи теках

Коміт `a4bb82e` «видалити реквізит особи» — одна команда без складної логіки:

| Файл | Що в ньому довелося змінити |
|---|---|
| `shared/ipc/channels.ts` | ім'я каналу |
| `shared/schemas.ts` | схема запиту |
| `shared/contracts.ts` | тип у `AccountingApi`, коди збою |
| `preload/accounting-api.ts` | метод, що викликає канал |
| `main/register-responsible-people-ipc.ts` | реєстрація хендлера |
| `main/register-ipc.ts` | тип `IpcServices` (`Pick<...>`) |
| `application/ports/responsible-person-repository.ts` | метод порту |
| `application/use-cases/responsible-people/manage-responsible-person-attributes.ts` | сама команда |
| `infrastructure/database/sqlite-responsible-person-repository.ts` | SQL |

Шість із дев'яти — транспорт: вони лише переносять ту саму форму запиту з місця на місце. Кожен з них — **pass-through шар** (Ousterhout, розд. 7): інтерфейс не простіший за те, що ховає. Коміт `a6359ce` («assignment IPC channels») узагалі складається лише з цих шести транспортних файлів, і ще тесту.

### 2.2. Кілька способів зробити одне й те саме

Ousterhout (розд. 17, «Consistency»): однакове має виглядати однаково, бо тоді читач, побачивши один зразок, знає всі. Зараз:

| Питання, яке ставить читач | Скільки відповідей у коді |
|---|---|
| Хто відкриває транзакцію? | 2: use case через `TransactionRunner` (10 use cases) або репозиторій сам (11 місць, включно з обліковим ядром) |
| Як приходить очікуваний збій? | 2: `Result` для команд; `throw CatalogQueryError` для читань операцій і головної |
| Звідки беруться дані для екрана? | 2: окремі читальні модулі (`*Queries`, `*QueryRepository` для операцій, головної, осіб, позначок) або методи записувального репозиторію (`search`/`getCard` у `InventoryRepository`, `DocumentRepository`) |
| Де лежить DTO? | 3: `shared/contracts.ts`, `application/ports/*`, або обидва (28 типів двічі) |
| Як називається порт? | 6 суфіксів на подібні ролі: `Repository` (18), `Query` (6), `Writer` (2), `Queries`, `Gateway`, `Engine` |
| Синхронний чи асинхронний порт? | обидва: `DocumentTypeQuery` повертає `Result`, `InventoryRepository` — `Promise` |
| Як називається тип збою? | 35 різних типів `*Error`/`*Failure`, деякі з дублями (`PersonAttributeFailure` і `PersonAttributesFailure`, `RecordTagError` і `RecordTagFailure`) |
| Як виглядає use case? | 3 форми: клас з `execute` (`PostOperation`, `ViewHome`), клас-набір команд `Manage*` (13 штук), клас-набір читань `View*` |
| Де зареєстровано канал фічі? | 2: у файлі фічі (`register-*-ipc.ts` для трьох фіч) або в спільній функції на 57 каналів; тип `IpcServices` — завжди в спільному файлі |

### 2.3. Назва фічі не веде до коду

| Renderer (`src/features`) | `application/use-cases` | Де насправді |
|---|---|---|
| `operation-types` | — | `operations/manage-operation-types.ts` |
| `document-types` | — | `documents/manage-document-types.ts` |
| `inventory` (прикріплені документи) | — | `documents/manage-inventory-documents.ts` |
| `inventory` (експорт) | — | `export/export-inventory-list.ts` |
| `responsible-people` (місця) | — | `locations/` |
| — | `tags` | позначки документів і операцій |

`application/ports` (20 файлів) і `infrastructure/database` (24 файли) — пласкі, впорядковані за технологією, а не за фічею. Щоб знайти, де «живе» фіча, треба знати, як вона зветься в кожній зоні окремо. Це і є **unknown unknowns** (Ousterhout, розд. 2): читач не знає, що він чогось не знає, доки не натрапить на третій варіант назви.

### 2.4. Пояснення є, але розкидані

- `docs/architecture.md` — 801 рядок і 110 заголовків. Це журнал рішень, а не карта: на питання «який шлях проходить запит» відповіді немає, є лише відповіді на «чому тут зроблено так».
- `docs/rules/backend.md` (89 рядків) каже, *які* правила, але не *як* виглядає стандартна фіча.
- Для renderer є скіл `renderer-ui` з короткими правилами; для бекенду аналога немає.

---

## 3. Цільова форма: один стандартний шлях

Тут дві частини: як бекенд має виглядати і як нову фічу додавати. Обидві мають бути записані в правилах проєкту, а не лише в цьому звіті.

### 3.1. Карта: що за що відповідає

```
renderer  features/<f>/api ──► window.accountingApi.<f>.<method>()
                                  │  (preload: згенеровано з опису каналів, без ручних обгорток)
main      main/ipc/<f>.ts ───────►  secureHandler: відправник, z.strictObject, діагностика
                                  │  один рядок на канал: handle(channel, (request) => commands.method(request))
application application/<f>/
            <f>-commands.ts   ──►  запис: КОЖЕН метод = одна бізнес-операція = один transactions.run
            <f>-queries.ts    ──►  читання для екрана: DTO з shared, без транзакції й доменних сутностей
            ports.ts               <F>Writer<Tx> (запис агрегату), <F>Reader (екранні запити)
            failures.ts            <F>Failure — один тип збою фічі
domain      domain/<f>/        ──► чисті правила, ціла арифметика, Result; з тестами
infrastructure
            infrastructure/database/<f>/
              sqlite-<f>-writer.ts ─► лише SQL, приймає Tx, жодних правил, транзакцій і catch
              sqlite-<f>-reader.ts ─► оптимізовані SELECT → DTO
shared      shared/<f>/contract.ts ─► опис каналів фічі: ім'я + схема запиту + тип відповіді + DTO
```

| Зона | Відповідає на питання | Ніколи не містить |
|---|---|---|
| `shared/<f>` | Що можна попросити й що повернеться? | Логіки |
| `main/ipc/<f>` | Хто може попросити й чи коректний запит? | Бізнес-правил, оркестрації, діалогів поза вибором шляху |
| `application/<f>` | Що відбувається, в якому порядку, в одній транзакції? | SQL, Electron, файлової системи |
| `domain/<f>` | Чи дозволено це? Яким буде результат? | Звернень до бази, файлів чи мережі; читання поточної дати («сьогодні»); генерації id. Усе це передається в домен готовим значенням |
| `infrastructure/.../<f>` | Як це зберегти й прочитати? | Рішень «можна/не можна», транзакцій, ковтання помилок |

### 3.2. Словник: одна назва на одну роль

| Роль | Назва | Правило |
|---|---|---|
| Записи фічі | `<Feature>Commands` | Кожен публічний метод — одна бізнес-операція, один `transactions.run`, повертає `Result<_, <Feature>Failure>` |
| Читання для екрана | `<Feature>Queries` | Повертає DTO з `shared/<f>`; не пише; не відкриває транзакцію |
| Порт запису | `<Aggregate>Writer<Tx>` | Приймає `Tx`; без правил і без `catch` |
| Порт читання | `<Feature>Reader` | Повертає DTO; без доменних сутностей |
| Збій | `<Feature>Failure` | Один union кодів на фічу плюс спільний `StorageFailure` |
| Канал | опис у `shared/<f>/contract.ts` | Єдине джерело для preload і main |

Виняток із суфіксів — точні доменні назви: `OperationJournal` (журнал) і `BalanceProjection` (проєкція) кажуть більше, ніж `Writer`, і лишаються. Рівень 3 (`references`) за `backend.md` §2 лишається без порту.

### 3.3. Теки: однакові назви фіч у кожній зоні

Ousterhout, «Design it twice». Розглянуто два варіанти:

| Варіант | Як | Плюси | Мінуси |
|---|---|---|---|
| **A. Зони зверху, фічі всередині** (рекомендую) | `src/application/<f>/`, `src/infrastructure/database/<f>/`, `src/main/ipc/<f>.ts`, `src/shared/<f>/` | Правила зон, імпорти й тести на шляхи лишаються; змінюється лише глибина тек | Фіча все одно в п'яти теках, але з однаковою назвою в кожній |
| B. Вертикальні зрізи | `src/backend/<f>/{domain,application,adapters,ipc}` | Уся фіча в одній теці | Переписує всі правила зон у `CLAUDE.md` і `backend.md`, змішує зони в одній теці, конфліктує з назвою `src/features` у renderer |

Назви фіч беруться з renderer: `inventory`, `operations`, `operation-types`, `documents`, `document-types`, `references`, `responsible-people` (разом з місцями й реквізитами), `document-templates`, `data`, `home`. Позначки (`tags`) обслуговують документи й операції, тож лишаються окремою фічею `record-tags`.

### 3.4. Стандартний шлях додавання команди

Ціль: **5 місць у теках з однією назвою фічі** (сьогодні 9 файлів у 7 теках) плюс тести.

1. `shared/<f>/contract.ts` — опис каналу: ім'я, `z.strictObject` запиту, тип відповіді, коди збою. Preload і `AccountingApi` будуються з цього опису, руками не пишуться.
2. `domain/<f>/` — правило, якщо воно є, і unit-тест на нього.
3. `application/<f>/<f>-commands.ts` — метод: перевірки → `transactions.run` → `Result`. Метод порту `<Aggregate>Writer`, якщо потрібен новий запис.
4. `infrastructure/database/<f>/sqlite-<f>-writer.ts` — SQL і інтеграційний тест.
5. `main/ipc/<f>.ts` — один рядок реєстрації.

Для читання — те саме з `<f>-queries.ts` і `sqlite-<f>-reader.ts`. Новий модуль збирає в `composition-root.ts` одна функція `create<Feature>Module(context)`, яка повертає `{ commands, queries }`, тож корінь не росте від кожної фічі.

### 3.5. Де це записати

- **`docs/rules/backend.md`** — новий перший розділ «Стандартний шлях»: карта 3.1, словник 3.2, кроки 3.4. Це «інтерфейс» бекенду для читача, і він має вміщатися на один екран.
- **`docs/architecture.md`** — короткий розділ «Карта бекенду» на початку з посиланням на `backend.md`; журнал рішень лишається нижче. Рішення про варіант A записується тут.
- **Скіл `.claude/skills/backend-feature/SKILL.md`** — коротка версія кроків 3.4 і словника, як `renderer-ui` для renderer.
- **Зразкова фіча.** Першою на стандартний шлях переходить невелика фіча рівня 2, що вже користується `TransactionRunner`, — `record-tags` або місця з `responsible-people`. Вона стає живим прикладом, на який посилається скіл. Документ без прикладу знову лишає unknown unknowns.

---

## 4. Цифри

| Сигнал | Значення |
|---|---|
| Файлів коду на одну просту команду (`a4bb82e`) | 9 у 7 теках, з них 6 — транспорт |
| Транзакції, відкриті в репозиторіях | **11** (операції 6, каталог 3, тип операції 1, тип документа 1); записаний виняток — лише `SqliteDocumentRepository.delete` |
| Use cases з `TransactionRunner` | 10 |
| `catch` в `infrastructure` / з них розрізняють тип помилки | 72 / 6 |
| Локальні визначення `storageFailure` | 10 |
| DTO, оголошені двічі (`application/ports` і `shared`) | 28 |
| Типів збою | 35 |
| Суфіксів ролей портів | 6 |
| Форм use case | 3 |
| Найбільший файл | `sqlite-catalog-repositories.ts`, 1332 рядки, три репозиторії |
| `main/register-ipc.ts` | 782 рядки, одна функція на 57 каналів |
| `docs/architecture.md` | 801 рядок, 110 заголовків, без карти флоу |
| Функції з 3+ позиційними параметрами | 1 (добре) |
| float / `throw new Error` в `application`·`domain` | 0 / 0 (добре) |

---

## 5. Конкретні знахідки

Кожна знахідка нижче — місце, яке стандартний шлях з розділу 3 виправляє. Пріоритет означає, наскільки сильно воно заважає розуміти систему й наскільки дорога помилка в ньому.

### P1-1. Облікове ядро в адаптері SQLite

**Файли:** `infrastructure/database/sqlite-operation-repository.ts` (502 рядки), `application/use-cases/operations/post-operation.ts`, `application/use-cases/operations/operation-balance-policy.ts`.

1. **Транзакцію відкриває репозиторій.** `post`, `update`, `deletePosted`, `deleteDraft`, `setBasisDocument`, `rebuildBalances` кожен викликає `this.sqlite.transaction(...).immediate()`. Це порушує правило №3 `CLAUDE.md`, і в `architecture.md` виняток не записаний.
2. **Бізнес-логіка в адаптері.** `updateInTransaction` і `deleteInTransaction`:
   - перевіряють стан операції («не чернетка», «не проведена»);
   - забороняють видаляти введення, на яке посилаються;
   - інвертують дельти, застосовують етапи з перевіркою від'ємного залишку;
   - будують «майбутній журнал» і переграють його.

   `setBasisDocument` сам рахує `movementDeltas`. Це правила специфікації §4 і §7.
3. **Залежність навспак.** Адаптер імпортує `applyBalanceStages`, `replayPostedOperations` та інші з `application/use-cases/.../operation-balance-policy.ts`. Ці функції чисті, тобто за правилами вони належать `domain`.
4. **`PostOperation` — мілкий модуль.** Три з п'яти методів — pass-through, а назва описує лише одну з п'яти команд.
5. **Перевірки до транзакції.** `PostOperation.prepare` читає тип операції й документа поза транзакцією запису. Рішення 52 в `architecture.md` («`REFERENCE_INACTIVE` лишається в записувальному адаптері») обґрунтоване тим, що транзакція в репозиторії, тож після перенесення воно переписується.

**На стандартному шляху:**
- `domain/operations/balance-stages.ts` — чисті функції;
- `application/operations/operation-commands.ts` (`OperationCommands`) — кожна команда в одному `transactions.run`, всі перевірки всередині;
- порти `OperationJournal<Tx>` і `BalanceProjection<Tx>`. Їхні адаптери вже виділені всередині репозиторію (`SqliteOperationJournal`, `SqliteBalanceStore`);
- `sqlite-operation-repository.ts` видаляється.

Поведінку стереже `tests/integration/operation-service.test.ts` (понад 2 300 рядків, разом з «incremental balances equal full rebuild twice»).

### P1-2. Проковтнуті винятки

72 блоки `catch` в `infrastructure`, з них 66 мають вигляд `catch { return err(storageFailure()) }` або кидають `CatalogQueryError('STORAGE_FAILURE')`. Будь-яка помилка, включно з `TypeError` у логіці, стає «Не вдалося зберегти» без запису в діагностику. Баг ядра виглядає як збій диска (`backend.md` §9: «Never swallow an exception»).

Правильний зразок уже є — `SqliteTransactionRunner`: на збій сховища він відображає лише `SqliteError` і закрите з'єднання, а решту кидає до `secureHandler`, який пише діагностику. На стандартному шляху записи не мають `catch` взагалі (раннер), читання — одну функцію `readOrStorageFailure`, а 10 копій `storageFailure` зводяться до одного `StorageFailure`.

### P1-3. 28 DTO оголошено двічі

`application/ports/*.ts` і `shared/contracts.ts` оголошують ті самі типи, серед них `InventorySummaryDto`, `DocumentDto`, `OperationCardDto`, `ReferenceDto`, `ResponsiblePersonDto` та ще 23. `application` ніколи не імпортує `shared`, тож форми тримаються однаковими вручну, і ніде не записано, чому. На стандартному шляху DTO живуть лише в `shared/<f>/contract.ts`, як і каже `backend.md` §5, а `application` їх імпортує. Рішення записати в `architecture.md`: `application` може імпортувати типи з `shared`, `domain` — ні.

### P2-1. Правила конфігурації в репозиторіях рівня 2

- `sqlite-document-type-repository.ts`: `replaceStatusRoute` перевіряє тип, кожен статус (по запиту на статус) і правило `STATUS_CONFIGURATION_IN_USE` до власної транзакції.
- `sqlite-operation-type-repository.ts`: заміна допустимих підстав відкриває власну транзакцію.
- `SqliteDocumentRepository.create`/`update`: власні транзакції. `architecture.md` прямо відкладає їх перенесення.

На стандартному шляху це `DocumentTypeCommands`, `OperationTypeCommands` і `DocumentCommands` з правилами всередині й портами-писачами. Тоді й записаний виняток для `delete` знімається.

### P2-2. God module `sqlite-catalog-repositories.ts`

1332 рядки, три незалежні класи (майно — 520 рядків, довідники, документи). Порт `catalog-repositories.ts` (366 рядків) так само змішує три фічі, читання й запис, і `CatalogQueryError`. На стандартному шляху він розкладається за фічами на `sqlite-<f>-writer.ts` / `sqlite-<f>-reader.ts`, а `search`/`getCard` переходять у читальні модулі (`backend.md` §5).

### P2-3. IPC і канали

- `register-ipc.ts`: одна функція на 57 каналів. Стає `main/ipc/<f>.ts` по фічі, а в спільному файлі лишаються `secureHandler`, `register`, `publicResult`.
- **Бізнес-правило в хендлері:** `inventoryExportList` сам перевіряє порожню вибірку (`EXPORT_EMPTY_SELECTION`, «authoritative check») і оркеструє весь процес. Перевірка переходить в `ExportInventoryList`.
- **Шаблон «вибрати шлях → CANCELLED або виконати»** повторено 4 рази (експорт, резервна копія, відновлення, нова база). Його варто звести в одного помічника.
- **Контракт каналу в п'яти файлах** (`channels.ts`, `schemas.ts`, `contracts.ts`, preload, main), а preload приводить тип відповіді через `as Promise<Value>`. На стандартному шляху це один опис у `shared/<f>/contract.ts`, з якого типізуються обидва боки, тож розбіжність стає помилкою компіляції.
- **Два механізми збою** (`Result` і `CatalogQueryError`) зводяться до `Result` разом із P1-2.

### P3. Гігієна

- `shared/contracts.ts` (914 рядків) і `shared/schemas.ts` (575) розходяться по `shared/<f>/` разом з P2-3.
- 35 типів збою зводяться до одного на фічу. Дублі (`PersonAttributeFailure`/`PersonAttributesFailure`, `RecordTagError`/`RecordTagFailure`) прибираються першими.
- Назви `Manage*` → `<Feature>Commands` — під час переходу фічі на стандартний шлях, не окремою кампанією.
- `getCard(id): Promise<Dto | null>` — `null` як «не знайдено» без документації. На стандартному шляху це `Result` з кодом `NOT_FOUND` або записаний контракт.
- `composition-root.ts` (423 рядки, `createIpcServices` збирає 49 об'єктів) → `create<Feature>Module` по фічі.

---

## 6. Що лишити як є

- **`domain`:** чисті функції, ціла арифметика, `Result`, жодних імпортів з інших зон.
- **Проєкція залишків:** один писач і тест рівності інкрементального й повного перерахунку.
- **`SqliteTransactionRunner`:** зразок для всіх записів.
- **`secureHandler`:** відправник, `safeParse`, діагностика, що не змінює результат.
- **Preload:** вузький, заморожений, без загального `send`.
- **Рівні строгості** (`backend.md` §2) і журнал рішень `architecture.md`. Карта додається над ним, а не замість нього.

## 7. Порядок, якщо робити план

Принцип Ousterhout — стратегічне програмування, а не тактичне: спершу зафіксувати форму, потім переводити на неї код, по фічі за раз, і ніколи не лишати одну фічу в двох формах.

1. **Записати стандартний шлях** (розділ 3.5): `backend.md`, карта в `architecture.md`, рішення про варіант A, скіл `backend-feature`. Коду не змінює, але далі кожна задача перевіряється за ним.
2. **Спільна основа:** опис каналу в `shared/<f>/contract.ts` з типізованим preload і main (P2-3); `StorageFailure` і `readOrStorageFailure` (P1-2); DTO лише в `shared` (P1-3).
3. **Зразкова фіча** (`record-tags` або місця) повністю на стандартному шляху. Скіл посилається на неї.
4. **Операції** (P1-1) — найважливіша й найризикованіша, під захистом інтеграційних тестів.
5. **Інші фічі по одній:** документи й типи документів (P2-1), майно й довідники (P2-2), шаблони, дані, головна. Кожна — окремою задачею з тим самим чеклістом.
6. **Гігієна** (P3) — разом із переходом відповідної фічі.

Мірило готовності: нова команда додається в 5 місцях з однаковою назвою фічі; у кожній ролі одна назва; транзакцій в адаптерах — 0; типів збою — не більше одного на фічу; на питання «де код фічі X» відповідає сама назва X.
