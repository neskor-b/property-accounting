# Поля експлуатації конкретної частки — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Execution starts after the user reviews this plan and selects an execution method.

**Goal:** Замінити зведений строк картки в шаблоні двома текстовими полями конкретної частки та використовувати спільний селект часток в операціях і шаблонах.

**Architecture:** Дата береться з рядка журналу для автозаповнення та з актуальної частки для ручного вибору. Domain визначає початок і форматує тривалість; application повертає готові значення DTO з переданою поточною датою. Inventory володіє спільним компонентом вибору, operations лишає власні обмеження механізму, document-templates — заповнення й захист ручних правок.

**Tech Stack:** TypeScript, SQLite / better-sqlite3, Electron typed IPC, React 19, Ant Design 6, React Hook Form, TanStack Query, Zod, Vitest. Нові залежності не потрібні.

**Spec:** `docs/spec.md`, §4.1.1 і §8.8: «Експлуатація в шаблоні», «Вибір частки для шаблону», «Заповнення з операції».

## Global Constraints

- `docs/spec.md` — єдине джерело потрібної поведінки; цей файл задає лише порядок реалізації.
- Перед виконанням прочитати `CLAUDE.md`, `docs/rules/backend.md`, `docs/rules/renderer.md`.
- «Дати — календарні рядки без часового пояса; арифметика цілочисельна».
- «Порожні поля не блокують генерацію»; «Значення завжди лишається текстом і зберігається зі сформованим файлом».
- Назви: «Експлуатація: початок», «Експлуатація: термін». Дата `дд.мм.рррр`, тривалість `2 роки 3 місяці 5 днів`, нуль `0 днів`.
- Прибрати підстановку зведення картки; зведення у списку, експорті й етикетках не змінювати.
- Нові канали мають `z.strictObject`, обмеження розміру запиту й перевірку відправника в наявному `handle`; не створювати ручний міст preload.
- Без renderer/DOM/E2E тестів: backend перевіряється Vitest, renderer — typecheck, lint і ручними сценаріями.
- Перед кожним комітом виконати `pnpm typecheck`, `pnpm lint`, `pnpm test`; коміти без AI attribution. Не чіпати `.claude/worktrees/`.
- Після завершення оновити `docs/status.md`; виконаний план видалити, не архівувати.

## Review Focus

1. Повернення/вибуття всього залишку: згенерований акт зберігає дату вихідної частки, хоча її вже немає в balances — інтеграційна перевірка завдання 3.
2. Одна картка, одна дата, різні тримачі: ручний селект не склеює частки — backend завдання 4 і ручна перевірка завдання 6.
3. Зміна джерела під час асинхронного вибору: пізня відповідь не переписує нову частку чи ручні значення — ручна перевірка завдання 6.
4. Поле експлуатації лише в одному списку: решта виборів лишаються виборами карток — ручна перевірка завдання 6.
5. Старий шаблон і старий сформований файл: прив’язка стає терміном, байти та збережені тексти файла не змінюються — міграція завдання 2 і інтеграція завдання 6.

## Межі й рішення перед виконанням

- Поточний stamp — 6. Новий крок міграції 6 → 7; застосовані кроки та `schema-5-baseline.ts` не редагувати.
- Ідентифікатори типів: додати `INVENTORY_SERVICE_START`; `INVENTORY_SERVICE_TERM` залишити як стабільний ідентифікатор терміну з новою семантикою й підписом. Це не третє поле та не compatibility wrapper.
- У таблиці `document_template_inventory_attribute_fields` зберігати `CATEGORY`, `SERVICE_START`, `SERVICE_TERM`. Наявні `SERVICE_TERM` вже відповідають потрібним прив’язкам; переносити/перейменовувати мітки Word не треба.
- Початок для `COMMISSION` — дата операції, для `DECOMMISSION`, `TRANSFER`, `OUTGOING` — `operation_lines.served_since`, для `INCOMING` — дата рядка або null. У SQL читати факт, правило вибору застосовувати в domain.
- Не додавати новий маршрут генерації: використовувати наявний вхід і вибір операції за §8.8. Розширити дані його рядка; зміна навігації не входить у цей план.
- Дата майбутньої чернетки: застосувати наявне `calendarDifference`, яке повертає нуль для початку не раніше кінця. Не змінювати правила проведення; цей випадок явно перевірити.
- Тексти розраховуються backend на дату читання форми. Перед submit після зміни календарного дня оновити лише незмінені автоматичні значення терміну; ручні правки й «Сформувати ще раз» зберігають свої тексти. Поточний день брати через backend, не UTC-зріз `Date` у renderer.

## Структура нових модулів

| Файл | Власник / відповідальність | Зона, залежності, мінімальний API |
| --- | --- | --- |
| `src/domain/document-templates/share-service-values.ts` | document-templates: дата рядка і тексти двох полів | domain; calendar-date, inventory formatter, movement types; `operationServiceStart`, `shareServiceValues` |
| `src/domain/document-templates/share-service-values.test.ts` | Правила попереднього модуля | colocated backend test, Vitest |
| `src/application/document-templates/template-service-queries.ts` | document-templates: форматування дат для ручних часток на backend | application; domain і shared types; `TemplateServiceQueries.values` |
| `src/features/inventory/ui/InventoryShareSelect/InventoryShareSelect.tsx` | inventory: спільна оболонка поля частки | renderer; shared DTO, SearchSelect; `InventoryShareSelect` |
| `src/features/inventory/ui/InventoryShareSelect/ShareOptionContent.tsx`, `ShareOptionContent.module.css` | Перенесені відображення картки/частки | renderer; shared DTO, leaf formatters; використовуються селектом та його option builders |
| `src/features/inventory/model/inventory-share-choice.ts` | inventory: ідентичність вибору | renderer; shared types; `inventoryShareChoiceKey`, `parseInventoryShareChoiceKey` |
| `tests/integration/inventory-share-options.test.ts` | Пакетне читання актуальних часток | Cross-module backend integration |
| `tests/integration/template-service-queries.test.ts` | Дата форматування й ручні запити | Cross-module backend integration |

Інші зміни виконуються в наявних файлах нижче. Не створювати універсальний picker framework. Наявний `OperationLineShareSelect` стає адаптером правил операції над одним спільним UI-компонентом.

### Task 1: Правила початку й терміну

**Files:** Create domain модуль і colocated тест із таблиці; modify `src/domain/inventory/inventory-service-term.ts`.

**Interfaces:**

- `operationServiceStart(input: { primitive: MovementPrimitive; operationDate: string; servedSince: string | null }): string | null`.
- `shareServiceValues(input: { servedSince: string | null; today: string }): { start: string; term: string }`.
- У наявному inventory formatter відкрити вузьку функцію `formatServiceDuration(term: CalendarDuration): string` із пробілами між частинами; `formatServicePeriod` зі своїми комами та інші зовнішні формати зберегти.

- [ ] Написати failing tests: null → `{ start: '', term: '' }`; `2024-07-17` до `2026-10-22` → `{ start: '17.07.2024', term: '2 роки 3 місяці 5 днів' }`; однакові дати → `0 днів`; `2026-01-31` до `2026-02-28` → `1 місяць`; майбутній початок → `0 днів`. Table-driven перевірити всі п’ять механізмів, особливо COMMISSION і DECOMMISSION.
- [ ] Виконати `pnpm vitest run src/domain/document-templates/share-service-values.test.ts`; очікувати FAIL через відсутність реалізації.
- [ ] Реалізувати інтерфейси через наявну календарну арифметику, не дублювати pluralization, не читати системну дату всередині domain.
- [ ] Повторити тест; очікувати PASS, перевірити незмінність наявних форматів тестами `tests/integration/inventory-category-and-service-term.test.ts`.

### Task 2: Типи полів і збереження

**Files:** Modify `src/domain/document-templates/field-kind.ts`, `src/shared/document-templates/contract.ts`, `src/infrastructure/database/{create-schema.ts,schema-migrations.ts}`, `src/infrastructure/database/document-templates/{sqlite-template-records.ts,sqlite-template-writer.ts}`, `src/features/document-templates/model/{template-field-kinds.ts,template-setup.ts}`; tests `tests/integration/{schema-migrations.test.ts,document-template-repositories.test.ts}`, `tests/unit/document-templates.test.ts`.

**Interfaces:** `TemplateFieldKind` містить `INVENTORY_SERVICE_START` і `INVENTORY_SERVICE_TERM`; обидва беруть участь у `fillsFromOperationLine` та inventory slot, не мають відмінка.

- [ ] Додати failing repository tests для обох полів поза списками й у списку; перемикання START → TERM → TEXT видаляє попередню прив’язку; видалення шаблону видаляє налаштування. Перевірити прийняття нового kind через strict IPC schema.
- [ ] Додати migration test: база stamp 6 із `SERVICE_TERM`, категорією та generated document після відкриття має stamp 7, ті самі прив’язки й незмінні source/generated bytes та values. Порівняти schema baseline і повного ланцюжка.
- [ ] Запустити названі тести, підтвердити FAIL нових очікувань.
- [ ] Додати 6 → 7: перебудувати лише attribute table із розширеним CHECK, перенести всі рядки, зберегти PK/FK/ON DELETE CASCADE; оновити baseline і stamp. Reader використовує явне exhaustive відображення attribute → kind замість ELSE → TERM; writer підтримує обидва види й очищення.
- [ ] Оновити підписи й меню: старий підпис прибрати, нові показати в групі «Майно». Для терміну перестати повертати `item.serviceStateText`; значення надходять з окремого контексту частки (завдання 5).
- [ ] Повторити named tests до PASS; не редагувати legacy fixtures так, щоб приховати перевірку оновлення старої бази.

### Task 3: Дані конкретного рядка в автозаповненні

**Files:** Modify `src/application/document-templates/{ports.ts,template-autofill-queries.ts}`, `src/shared/document-templates/contract.ts`, `src/infrastructure/database/document-templates/sqlite-template-autofill-reader.ts`, `src/main/modules/document-templates.ts`; tests `tests/integration/template-autofill-queries.test.ts`, `tests/unit/operation-autofill.test.ts`.

**Interfaces:**

- `AutofillOperationRecord.lines[number]` додає `servedSince: string | null`.
- `AutofillLineDto` додає `service: { servedSince: string | null; start: string; term: string }`.
- `TemplateAutofillDto` додає `asOf: string`; `TemplateAutofillQueries` отримує `today: () => string` через constructor, main передає `context.system.today`. День читається один раз на відповідь, зокрема коли операцій немає.

- [ ] Додати integration tests з фіксованим today `2026-10-22`: дві частки однієї картки з різними датами лишаються різними lineId; TERM/START відповідають своєму рядку, а не oldest summary. COMMISSION використовує дату операції; DECOMMISSION — вихідну дату; stored → два порожні тексти.
- [ ] Додати сценарій проведеного повного повернення/вибуття: актуальна вихідна частка відсутня, проте DTO містить її дату й тексти. Перевірити чернетку та майбутню дату згідно Task 1, порядок рядків і coverage нового kind.
- [ ] Виконати `pnpm vitest run tests/integration/template-autofill-queries.test.ts tests/unit/operation-autofill.test.ts`; підтвердити FAIL.
- [ ] У SQL вибрати `operation_lines.served_since` без join на balances. Application викликає Task 1 з primitive/date операції, повертає DTO, не реконструює domain entities. Оновити всі constructor call sites і fixtures.
- [ ] Повторити тести до PASS; не змінювати ранжування джерел, збережені зіставлення й правила редагування журналу.

### Task 4: Пакетне читання часток і текстів для ручного вибору

**Files:** Modify `src/shared/inventory/contract.ts`, `src/application/inventory/{ports.ts,inventory-queries.ts}`, `src/infrastructure/database/inventory/sqlite-inventory-reader.ts`, `src/main/modules/inventory.ts`, `src/features/inventory/api/inventory-api.ts`; create `template-service-queries.ts` і два integration tests із таблиці; modify `src/shared/document-templates/contract.ts`, `src/main/modules/document-templates.ts`, `src/features/document-templates/api/document-template-api.ts`, `tests/integration/ipc-handlers.test.ts`.

**Interfaces:**

- `InventoryShareDto = { inventoryItemId: string } & InventoryHolderDto`.
- `inventory.getShares({ inventoryItemIds: readonly string[] })` → `readonly InventoryShareDto[]`; strict schema, 1–200 непорожніх унікальних ids. Reader `getShares(ids)` — один пакетний SELECT додатних balances із назвами тримачів, без історії картки.
- `documentTemplates.serviceValues({ dates: readonly (string | null)[] })` → `{ asOf: string; values: readonly { servedSince: string | null; start: string; term: string }[] }`. Strict schema: 1–200 ISO calendar dates/null, реальна перевірка календарної дати; порядок збережений. `TemplateServiceQueries.values` використовує `today: () => string`, Task 1, без I/O та транзакцій.
- Inventory API додає `useInventorySharesLoader()` і пошук сторінки для picker: наявний inventory.search, потім getShares для ids сторінки. Ключі приватні під inventory cache; mutations інвалідують і ці читання.

- [ ] Написати failing tests getShares: різні тримачі з однаковою датою — окремі рядки; storage null, кілька дат, відсутня особа, нульові залишки, невідомий id. Перевірити batch без виклику getCard/N+1.
- [ ] Написати failing serviceValues tests: значення Task 1, один today на весь batch, порожні storage values; boundary відхиляє некалендарну дату, зайві поля, >200 дат/ids, порожній id; sender check працює через наявний handle.
- [ ] Виконати `pnpm vitest run tests/integration/inventory-share-options.test.ts tests/integration/template-service-queries.test.ts tests/integration/ipc-handlers.test.ts`; очікувати FAIL нових сценаріїв.
- [ ] Реалізувати канали через typed registry і main composition, без нового ручного методу preload. Пошук не завантажує всі картки: cursor просувається на кількість прочитаних карток, навіть якщо сторінка не має додатних часток; не завершувати пошук на порожній видимій сторінці, поки є nextOffset.
- [ ] Повторити до PASS. Для labels з операції не вимагати getShares: історична частка приходить з Task 3, навіть коли її вже немає в актуальному пошуку.

### Task 5: Один селект часток для операцій і шаблонів

**Files:** Create UI/model файли inventory з таблиці; move `src/features/operations/ui/OperationLineShareSelect/{ShareOptionContent.tsx,ShareOptionContent.module.css}` в inventory; modify `src/features/operations/ui/OperationLineShareSelect/{OperationLineShareSelect.tsx,share-options.tsx}`, `src/features/operations/lib/format-share.ts`, `src/features/inventory/index.ts`; modify `src/features/document-templates/model/{template-field-kinds.ts,template-roles.ts,generation-form-schema.ts,operation-autofill.ts}`, `src/features/document-templates/ui/GenerationForm/{RolePicker.tsx,RolesCard.tsx,GenerationListTable.tsx,useGenerationInflection.ts,useOperationAutofill.ts,GenerationForm.tsx}`, `src/features/document-templates/ui/TemplateSetup/{FieldSetupEditor.tsx,PreviewSubjects.tsx}`.

**Interfaces:**

- `InventoryShareChoice = { inventoryItemId: string; locationId: string; personId: string | null; servedSince: string | null }`; encode/decode key як JSON tuple, без delimiter collisions. Не використовувати operation-only key `item:date` для глобального вибору.
- `InventoryShareSelect({ id, label, selection, source, onChange, onBlur, feedback })`: сім props; selection — `{ value: string; disabled: boolean }`, feedback — `{ placeholder: string; emptyNotice: ReactNode }`, source — наявний `SearchSelectSource`, onChange приймає option key. Без доступу до transport, query client чи route всередині компонента.
- Operations adapter зберігає свої keys, eligible shares, takenValues, sole-share prefill і помилки; передає їхню готову source спільному компоненту. Inventory option display використовується обома адаптерами; dependencies operations → inventory, templates → inventory, зворотних imports немає.
- `FillSlot` для inventory містить `selection: 'CARD' | 'SHARE'`, обчислену з полів саме цієї області, не з усіх fieldKinds шаблону.
- `RoleSubject` inventory variant додає `service: { servedSince: string | null; start: string; term: string } | null`; `inventoryValue` приймає `{ item, service }` + kind. Звичайні реквізити беруться з item, START/TERM — виключно з service або `''`.
- `rolePicks` лишається record string: у CARD slot — card id, у SHARE — encoded choice key. Усі місця, які завантажують summary або порівнюють picks, спочатку декодують за видом slot. До generation values надходить лише текст.

- [ ] Виділити спільний UI і підключити operations adapter; не змінювати механізми й доступні операції. Перенести CSS/imports разом; не лишати дублікати або wrappers старого display.
- [ ] Підключити ручний SHARE picker до Task 4: група картки, варіанти конкретних тримачів/дат; label і закрите поле розрізняють місце, особу, стан, дату й кількість. Відсутня особа не отримує вигадане ім’я. Залишити retainedOption для історичного вибору з операції, не додавати його в актуальні результати.
- [ ] Передавати контекст Task 3 в `operationLineValue`, `rowsOfOperation` і `fillRole`; значення quantity лишається з рядка. Кожен список отримує рядок на рядок операції незалежно від однакової картки. Заповнення з операції не запускає повторний ручний вибір актуальної частки.
- [ ] Для ручного вибору використовувати serviceValues; вибір лише однієї картки у «Додати кілька» дає null service і порожні START/TERM до уточнення. У preview нового поля використати той самий SHARE picker; preview не зберігати.
- [ ] Зберегти захист ручних правок при зміні картки й частки, перестановку рядків, очищення тільки picks. Використати request ownership за аналогією з наявною inflection: пізні summary/service відповіді не перезаписують нові picks і ручні тексти.
- [ ] На submit отримати актуальний asOf через serviceValues; якщо день змінився, оновити лише автозаповнені незмінені TERM за тим самим servedSince. START і ручні тексти не змінювати; значення «Сформувати ще раз» без нового вибору не перераховувати. Скасування/помилка запиту залишає форму й показує локальну помилку з повтором.
- [ ] Виконати `pnpm typecheck`, `pnpm lint`; виправити exhaustive maps і всі consumers нового DTO. Renderer tests не створювати.

### Task 6: Перевірка всього процесу й завершення

**Files:** Modify `tests/integration/document-templates-flow.test.ts`, `docs/status.md`, `docs/architecture.md` лише для фактичного рішення про спільний селект; цей план видалити після виконання.

**Interfaces:** Використовувати DTO й domain functions попередніх завдань; generation зберігає фінальні текстові values і байти DOCX, а не live посилання на частку.

- [ ] Додати failing backend integration test: створити шаблон із START/TERM, сформувати через реальний engine зі значеннями Task 3, перевірити в DOCX `17.07.2024` і `2 роки 3 місяці 5 днів`; змінити налаштування/залишки й повторно прочитати старі values/bytes — вони незмінні. Окремо storage дає порожні місця й не блокує generate. Тест не імпортує renderer.
- [ ] Виконати `pnpm vitest run tests/integration/document-templates-flow.test.ts`; очікувати PASS після реалізації; якщо новий сценарій викрив пропуск, спочатку зафіксувати його failing test, потім виправити власника правила.
- [ ] Ручна перевірка в застосунку: шаблон без полів експлуатації; лише START; лише TERM; обидва; поле тільки в одному списку; preview; «Додати кілька»; sole share; storage; дві дати; одна дата в різних тримачів; тримач без особи; багатосторінковий пошук із порожньою видимою сторінкою; скидання пошуку й повторне відкриття.
- [ ] Ручна перевірка операцій: COMMISSION, DECOMMISSION, TRANSFER, OUTGOING, INCOMING; чернетка; повторна картка в кількох рядках; повністю витрачена історична частка. Перевірити date/term, quantity та retained labels без запиту до актуального залишку для історичної частки.
- [ ] Ручна перевірка збереження введеного: редагувати TERM, міняти операцію/частку, погодити й відхилити перезапис, швидко змінити вибір до відповіді, переставити рядки, очистити picker, повторити після помилки. Перевірити перехід календарного дня та «Сформувати ще раз».
- [ ] Клавіатура й доступність: назви українською, відкриття/вибір/очищення, focus після скасування підтвердження, переноси довгих назв, вікно 1024 px, ознаки стану не лише кольором. Перевірити operations selector на відсутність регресії.
- [ ] Виконати послідовно `pnpm typecheck`, `pnpm lint`, `pnpm test`, `git diff --check`; усі exit code 0. Провести 16-пунктовий ручний архітектурний review з `CLAUDE.md`, зокрема відсутність N+1, cycles, business rules у JSX та записів у balances.
- [ ] Оновити status лише реально виконаним і перевіреним. Перед комітом повторно звірити diff зі scope, не додавати `.claude/worktrees/`; комітити завершені перевірені завдання без attribution. Видалити виконаний план після завершення всіх кроків.

## Самоперевірка плану

- Нові поля/формат/порожні значення: Task 1–2; старі прив’язки: Task 2.
- Конкретний рядок, усі механізми, історичні частки: Task 3.
- Актуальні частки всіх тримачів без N+1 і строгий IPC: Task 4.
- Спільний компонент, умовність за областю, preview, bulk, ручні правки: Task 5–6.
- Незмінність сформованого файла, міграція baseline/chain, повний gate: Task 2 і 6.
- План не запускає реалізацію, не створює нову поведінкову специфікацію та не змінює поточний стан обліку.
