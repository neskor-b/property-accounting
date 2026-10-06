# Рефакторинг renderer: аналіз і план

Дата: 2026-10-06 · Обсяг: `src/features/**`, `src/renderer/**` (~240 файлів, ~23 тис. рядків) · Мірило: Clean Code (Robert C. Martin), *A Philosophy of Software Design* (John Ousterhout), `CLAUDE.md`, `docs/rules/renderer.md`.

> Робочий звіт, не джерело правди. Після виконання — видалити (як виконаний план), а рішення, які лишаються в силі, перенести в `docs/architecture.md` / `docs/rules/renderer.md`.

---

## 1. Висновок одним абзацом

Архітектура renderer **здорова**: зрізи за фічами, приватні фабрики ключів, єдиний `Page`, маршрут як власник фільтрів. Проблеми **тактичні**, але їх багато, і разом вони дають когнітивне навантаження. Ті самі 6–7 патернів написано вручну по 2–40 разів (ефект «помилка → toast», дебаунс пошуку з маршрутом, `Form.Item` + `Controller`, трійка loading/error/empty). Компоненти майстра операції мають **широкі мілкі інтерфейси**: 19 пропсів, із них 4 булеві, а дані передаються вгору ефектом. Ефекти реагують на події, хоча це робота обробників. І ще коментарі, які пояснюють рецензенту, *чому правило дотримано*, а не читачеві, *що тут відбувається*. Майже все лікується кількома **глибокими модулями** (Ousterhout) у `renderer/lib` і `model/` фіч, а не переписуванням.

## 2. Цифри

| Сигнал | Кількість | Що означає |
|---|---|---|
| `retry: false` у запитах/мутаціях | **90** | Уже задано за замовчуванням у `QueryClient` (`App.tsx`). Чистий шум |
| `notification.error(...)` | 78 | Обробку помилок не винесено в один модуль |
| `Form.Item validateStatus=… help=…` + `Controller` | 43 | Дубльована композиція поля форми |
| Коментарі з посиланнями на `docs/rules`, «рішення N», `CLAUDE.md` | 68 | Коментарі для рецензента, а не для читача |
| `dayjs(...).format('DD.MM.YYYY…')` | 23 у 16 файлах | Немає одного форматера дати |
| Inline `style={{…}}`, з них `marginBottom: 0` / `width: '100%'` | 111 / 20 / 17 | Розкладка, яку мав би дати спільний компонент |
| Перевірки `=== 'COMMISSION'` поза `mechanism-sides` | 16 у 10 файлах | Знання про механізм розпорошене (shotgun surgery) |
| `useEffect` у компонентах фіч | 24 у 17 файлах | Щонайменше 10 із них не синхронізують із зовнішнім світом |
| Трійка Loading/Alert/Empty на екранах | 17 файлів | Немає межі стану запиту |
| Селектори `.ant-*` у CSS | 20 (3 модулі + `app.css`) | Пряме порушення §6a |
| `eslint-disable … no-explicit-any` для `Control<…, any, …>` | 7 | Наслідок протягування `control` пропсами |

---

## 3. Принципи, якими міряю

- **Deep modules** (Ousterhout): простий інтерфейс над суттєвою реалізацією. Мілкий модуль, де інтерфейс майже такий самий складний, як реалізація, додає складності, а не ховає її.
- **Information hiding / leakage**: одне рішення живе в одному місці. Якщо зміна однієї речі (новий механізм) вимагає правок у 10 файлах, знання протекло.
- **Pull complexity downward**: складність краще взяти на себе модулю, ніж викликачам.
- **Define errors out of existence**: стан, якого не може бути, не перевіряють, а роблять неможливим.
- **SRP / small functions / few arguments / no flag arguments** (Martin).
- **DRY** у сенсі *знання*, а не тексту.
- **Comments**: пояснюють *навіщо* й *обмеження*, а не переказують код і не захищаються від рецензента.

---

## 4. Знахідки за пріоритетом

Пріоритет означає співвідношення «зменшення когнітивного навантаження / ризик». **P1** — робити першим: великий виграш, локальна зміна. **P2** — системні дублікати. **P3** — гігієна.

### P1-1. Майстер операції: мілкі компоненти, широкі інтерфейси

**Файли:** `operations/ui/OperationForm/OperationForm.tsx` (310), `operations/ui/OperationLinesFields/OperationLinesFields.tsx` (428), `OperationHeaderFields`, `OperationHolderFields`, `OperationShareField`.

**Що не так**

1. **Дані течуть угору ефектом.** `OperationLineRow` у `useEffect` викликає `onResolveLabel(id, label)`, а `OperationForm` тримає `useState<Record<string,string>>` + `useCallback`, щоб скласти мапу підписів для `postingConsequences`. Сім рядків коментарів пояснюють, чому потрібна стабільна ідентичність колбека. Тим часом `OperationLinesFields` уже викликає `useInventorySummariesQuery(inventoryItemIds)`, і саме з цього запиту беруться підписи. Якщо `OperationForm` викличе той самий хук з тим самим масивом id, TanStack Query поверне кешований результат (той самий ключ, жодного нового IPC), і мапа рахується під час рендеру.
   → Зникають `useState`, `useCallback`, `useEffect`, проп `onResolveLabel` і весь коментар. Це прямо §1 і §8 правил: «не дзеркаль похідне у стан».

2. **19 пропсів у `OperationLineRow`, 10 в `OperationLinesFields`**, і більшість просто транзитом: `sourcePreviewReady`, `destinationPreviewReady`, `sourcePreviewLoading`, `destinationPreviewLoading`. Це чотири булеві, що кодують один стан на кожен бік. Можливі комбінації на кшталт `ready && loading` вимагають у коді перевірок `ready && !loading` (рядки 82, 264).
   → Один тип на бік, з якого неможливі стани вилучено:
   ```ts
   // operations/model/balance-preview.ts
   type BalancePreview =
     | { status: 'off' }                 // бік не задано
     | { status: 'loading' }
     | { status: 'error'; error: Error }
     | { status: 'ready'; balances: readonly AvailableBalanceDto[] };
   ```
   І хук `useBalancePreview(control, primitive)` у `model/`, який повертає `{ source, destination, consequences }`. Він ховає обидва `useAvailableBalancesQuery`, умови «чи потрібен бік» і `postingConsequences`. `OperationForm` втрачає ~90 рядків і лишається композицією.

3. **`control` + `errors` (+ `setValue`) протягуються в кожну частину**, і через це в 7 місцях стоїть `eslint-disable no-explicit-any`. React Hook Form має для цього ambient-механізм: `<FormProvider>` + `useFormContext<OperationFormInput>()`. Правила (§2) прямо кажуть: можливість, яку дає контекст, береться хуком, а не пропсом.
   → Пропси `control`/`errors` зникають, `any` зникає, підпис кожної частини — 0–2 доменні аргументи.

4. **Тексти за механізмом — вкладеними тернарниками в JSX** (`'Кількість до введення' : … 'Кількість до повернення' : 'Кількість'` тричі, заголовок картки, кнопка «Провести …», `aria-label`). Див. P1-4.

5. **`OperationShareField` сам себе заповнює ефектом** (`if value === '' && soleLaunch → onChange(soleLaunch)`). Це похідне значення: «єдина придатна частка» можна підставити в момент, коли частки стають відомими, у тому ж `useBalancePreview`/резолвері. Альтернатива — трактувати `''` при єдиній частці як цю частку на межі `operationPostRequest`. Тоді поле стає чистим відображенням.

**Цільова форма**
```
OperationForm            ← FormProvider, submit, 3 картки (≈120 рядків)
 ├─ OperationHeaderFields   useFormContext
 ├─ OperationHolderFields   useFormContext, primitive
 └─ OperationLinesFields    useFormContext, primitive, preview
     └─ OperationLineRow    index, preview  (≈5 пропсів)
model/useBalancePreview.ts  ← обидва запити + consequences + підписи
model/mechanism-copy.ts     ← усі тексти за механізмом (P1-4)
```

### P1-2. Ефекти, які реагують на події

Правила §8: *реакція на дію користувача належить обробнику*. Порушення:

| Файл | Ефект | Куди перенести |
|---|---|---|
| `inventory/ui/InventoryCreateForm` | 3 ефекти: `cardError` → `setError`/toast, `postingError` → те саме, `createdInventory` → success-toast | Сторінка передає `onSave…` як `Promise`. Форма робить `try { await save() } catch { applySaveFailure() }`, як уже зроблено в `OperationForm.submit`. Пропси `cardError`, `postingError`, `createdInventory` зникають (6 → 3) |
| `data/ui/BackupSection`, `FreshDatabaseSection` | `outcome` → `onReplacementFinished(outcome)` | Одразу після `await mutateAsync()` в обробнику |
| `inventory/ui/InventoryForm` | `hasPriceOrNumberChange` → warning-toast | Це похідний стан, його треба показати inline `<Alert>` під полями, обчисленим у рендері. Toast, що вистрибує під час набору, ще й поганий UX |

### P1-3. Один патерн, написаний вручну N разів → один глибокий модуль

| Патерн | Де | Глибокий модуль |
|---|---|---|
| **«Помилка запиту → toast» в ефекті** | `OperationForm` ×2, `OperationFilterDrawer`, `InventoryFilterDrawer`, `DocumentFilterDrawer`, `DocumentTypeStatusRoute`, `IntegrityReportSection` | `useQueryFailureNotice(query.error, { key, message })` у `renderer/lib/notifications`. Для фільтр-дроверів краще показати inline-помилку біля порожнього select: це «тупик одного поля» з §6c |
| **«Збій збереження → `setError` біля поля або toast»** | `OperationForm.submit`, `InventoryCreateForm` ×2, інші форми | `applySaveFailure(error, { fallback, fieldOf: (code) => field, setError, notification })`. Одна функція замість 4–5 копій try/catch |
| **Рядок пошуку, що дебаунсить у маршрут і «слідує» за маршрутом ефектом** | `useInventorySearch`, `useDocumentSearch`, `useGeneratedDocumentSearch`, `useSettingsSearch` (4 копії, у кожній `eslint-disable set-state-in-effect`) | `useRouteSearchInput({ value: query, delay, commit })` у `renderer/lib`. Повертає `{ text, setText }` і ховає дебаунс і слідування. `eslint-disable` лишається в одному місці з одним поясненням |
| **«Форма слідує за авторитетним записом» через два `useRef` (`loadedUpdatedAt`, `resetAfterSuccessfulSave`)** | `InventoryForm`, `DocumentForm` | React Hook Form уже вміє це: `useForm({ values: formDefaults(record), resetOptions: { keepDirtyValues: true } })` (так уже зроблено в `DocumentTypeStatusRoute`). Ефект і обидва ref зникають |
| **`Form.Item` + `Controller` + `validateStatus`/`help`/`marginBottom: 0`** | 43 місця | `<FormField name label required>{(field) => <Select … />}</FormField>` у `renderer/lib/components`: `useController` + `useFormContext` + помилка + розкладка. Це «повторна композиція», тож правило про обгортки (§6) її дозволяє. Зникає також більшість inline `style` |
| **Трійка `isLoading` / `isError` / `!data`** | 17 екранів | `<QueryState query={card} loading="…" error="…" empty="…">{(data) => …}</QueryState>`. Звужує тип `data` і прибирає ранній `return` з дубльованим `Page` |

### P1-4. Знання про механізм розпорошене

Механізм (`INCOMING…DECOMMISSION`) — закрита множина. Але тексти й гілки за ним живуть у 10 файлах: тернарники в `OperationForm`, `OperationLinesFields`, `OperationMovementTable`, `OperationTable`, `InventoryOperationHistoryTab`; **копія** `primitiveLabels` у `HomePage` (дублює `operation-types/lib/primitive-label.ts`); `OperationCardPage` двічі пише `primitive === 'COMMISSION' || primitive === 'DECOMMISSION'` замість наявного `changesServiceState()`.

→ `operations/model/mechanism-copy.ts` як одна вичерпна таблиця `Record<MovementPrimitive, MechanismCopy>` (`quantityLabel`, `linesTitle`, `postAction`, `postConfirm`, `draftHint`, `balanceSides`, …). TypeScript сам вимагатиме всі п'ять ключів, тож шостий механізм не загубить жодного тексту. Підпис для HomePage береться з `operation-types` через `index.ts`.

### P2-1. Сторінки-картки роблять роботу шару `api`

`OperationCardPage`:
- **Міжфічеву інвалідацію** (`invalidateInventory` для кожного рядка + `invalidateDocument`) робить сторінка через `useQueryClient`. Ця знахідка — єдиний `useQueryClient` у `.tsx`. Це наслідок мутації, тож місце йому в `onSuccess` хуків `useDeleteDraftOperationMutation` / `useUpdateOperationMutation` (як уже зроблено в `document-template-api`). Сторінка перестає знати, що інвалідувати.
- `runMutation(mutation, message, recoveryAction?)` — локальний помічник обробки помилок. Його поглине `applySaveFailure`/спільний обробник (P1-3).
- **Дубль із `DocumentCardPage`**: «небезпечна зона» (розмітка + однаковий CSS-модуль), `TagEditor` з однаковим `mutateAsync().catch(toast)`. Тут годяться спільні `DangerZone` (title, description, action) і `RecordTagsEditor` (`mutation`).
- `positionCountLabel` з власним `Intl.PluralRules` дублює наявний `renderer/lib/format-ukrainian-count.ts` (ще одна копія в `OperationTable`).

### P2-2. Розділи налаштувань — «божественні» компоненти

`OperationTypeSection` (302 рядки) тримає 5 мутацій, 4 стани модалок, лічильник `modalSession` для перемонтування, інлайнові колонки з обробниками мутацій усередині `render`. Та сама конструкція повторена в `ReferenceSection`, `DocumentTypeSection`, `ReferenceSelect`, `PersonAttributesModal` (`modalSession` ×5).

→ (а) `useModalTarget<T>()`, що повертає `{ target, open(t), close, key }`, де `key` перемонтовує модалку. Замінить пари `useState` + лічильник. (б) Колонки разом з їхніми мутаціями — окремий `useOperationTypeColumns()` (§6: «column definitions are their own unit»). (в) Секція лишається композицією «таблиця + модалки».

### P2-3. `InventoryAllocationTable` (282 рядки)

- **Модульна змінна `const expandedByInventory = new Map()`**: прихований глобальний стан, який живе весь сеанс, не скидається й не видно, хто його власник. За §1 стан, що має пережити навігацію, живе в search params маршруту (`expanded` як масив ключів, Zod `.catch([])`).
- **Імпорт з `src/domain`** (`formatServicePeriod`). Це єдиний такий імпорт у renderer. Зони дозволяють фічам лише контракти `shared` і публічні API фіч. Або форматер справді спільний і переїздить у `shared`, або період приходить готовим у DTO.
- `visibleCount` — потрійно вкладений `reduce` у тілі компонента, а підрахунок «Відповідальних» — вираз на ~150 символів просто в JSX. Обидва варто винести в іменовані функції в `model/buildAllocationTree.ts` (поруч, з бекенд-подібними чистими тестами, якщо там є правило).

### P2-4. `HomePage` (334 рядки) рендерить через функції, а не компоненти

`distributionTable()`, `reminderRow()`, `reminderContent()`, `attentionPanel()` — це функції, що повертають JSX. Вони не мають власної ідентичності для React DevTools, не можуть мати хуків і змішують рівні абстракції на сторінці. → `ui/DistributionTable`, `ui/AttentionPanel` (з `ReminderGroup` усередині), `ui/KpiStrip`. Сторінка лишається ~60 рядків композиції.

### P2-5. Стилі (§6a, прямі порушення)

- `renderer/styles/app.css`: класи на ім'я фічі (`.person-attribute-deactivate-action`, `…-confirm`), селектори `.ant-dropdown .ant-dropdown-menu …`, `.ant-btn.ant-btn-primary` і **9 захардкоджених hex-кольорів**. Усі три дефекти, які §6a велить ловити на рев'ю, в одному блоці. → Колір через `danger`/токен `colorWarning*`, стиль через `styles`-проп меню/кнопки, CSS — у модуль `PersonAttributesModal`.
- `:global(.ant-*)` у `HomePage.module.css` (9), `InventoryAllocation.module.css` (6), `ApplicationShell.module.css` (1). Для `Statistic`, `Collapse`, `Table`, `Layout.Sider` Ant Design 6 має `styles`/`classNames` (семантичні слоти). Перейти на них.

### P3-1. Шум, що забирає увагу

- **`retry: false` ×90** у фічах, хоча `QueryClient` уже має `retry: false` для queries і mutations. Видалити всі. Правило §4 виконане в одному місці, і так має бути.
- **Коментарі-виправдання (68).** Приклади: «not a prop that forwards what a hook already provides (docs/rules/renderer.md §2)», «A sanctioned §8 effect», «decision 124/125», 7 рядків над `resolver`, 6 над `useCallback`. Вони адресовані рецензентові/агентові, а читачеві коду кажуть «тут небезпечно». За Martin і Ousterhout коментар має пояснювати неочевидне *навіщо*. Правило: лишити один рядок з наміром, посилання на правила прибрати (правила й так обов'язкові), а коментар, що виправдовує обхідний шлях, — сигнал, що треба переписати код (майже всі такі місця зникають після P1).
- **`type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>`** повторено тричі у вкладках документа. Тип протікає з реалізації хука. Імпортувати `DocumentCardDto` з `shared/contracts`.
- **Дати:** `dayjs(x).format('DD.MM.YYYY')` 23 рази → `renderer/lib/format-date.ts` (`formatDate`, `formatDateTime`), за зразком `format-quantity.ts`.

### P3-2. Назви та теки

- `renderer/lib/utils/` суперечить `CLAUDE.md` («No global … `utils`»). Файли там уже названі за призначенням (`format-hryvnia.ts`, `parse-quantity.ts`). Тека зайва: перенести їх на рівень `renderer/lib/` і прибрати barrel.
- `renderer/lib/components/` і `renderer/lib/hooks/` формально теж «grab-bag» за `CLAUDE.md`, але `renderer.md` їх легалізує. Тут треба **явно вирішити конфлікт документів** (одне речення в `renderer.md` або перейменування), а не лишати мовчазний виняток.
- `generate-accounting-number.ts` у renderer генерує обліковий ідентифікатор (`GEN-DOC-…`). Якщо це бізнес-правило формату номера, воно належить `domain`/`application` (main генерує номер), а не UI.

### Поза React, одним рядком

У `docs/superpowers/plans/` лежать **три** плани, а `CLAUDE.md` вимагає «single active plan». Виконані треба видалити.

---

## 5. План виконання

Кожен крок — окремий коміт, гейт `pnpm typecheck && pnpm lint && pnpm test` + ручна перевірка зачеплених екранів. Порядок обрано так, щоб ранні кроки спрощували пізні.

| # | Крок | Зачіпає | Ризик | Виграш |
|---|---|---|---|---|
| 1 | Видалити `retry: false` з фіч; `formatDate`; прибрати копії `PluralRules` і `primitiveLabels` | ~40 файлів, механічно | дуже низький | шум |
| 2 | `mechanism-copy.ts` + заміна тернарників і `COMMISSION \|\| DECOMMISSION` | operations, inventory | низький | P1-4 |
| 3 | `FormProvider`/`useFormContext` у майстрі операції та формі майна; прибрати `any` | 7 файлів | низький | P1-1.3 |
| 4 | `useBalancePreview` + підписи з кешованого запиту; прибрати `onResolveLabel`, 4 булеві | operations/ui, model | середній (ручна перевірка всіх 5 механізмів) | P1-1 |
| 5 | `FormField`; поступово по формах | 43 місця | низький на поле | P1-3 |
| 6 | `applySaveFailure`, `useQueryFailureNotice`; ефекти → обробники (InventoryCreateForm, Backup/Fresh) | ~12 файлів | середній | P1-2, P1-3 |
| 7 | `useRouteSearchInput`; `values` + `keepDirtyValues` замість ref-ефектів | 6 файлів | середній (історія вікна, незбережені зміни) | P1-3 |
| 8 | `QueryState`, `DangerZone`, `RecordTagsEditor`; інвалідація в `onSuccess` мутацій операції | картки | низький | P2-1 |
| 9 | `useModalTarget`, колонки окремо в розділах налаштувань | 5 файлів | низький | P2-2 |
| 10 | `InventoryAllocationTable`: розгорнуті рядки в маршрут, прибрати імпорт `domain`, іменовані підрахунки | 1–3 файли | низький | P2-3 |
| 11 | `HomePage` → компоненти в `ui/` | home | низький | P2-4 |
| 12 | Стилі без `.ant-*` і hex; CSS фічі з `app.css` | 4 CSS + 3 tsx | низький, візуальна перевірка | P2-5 |
| 13 | Чистка коментарів-виправдань (після 1–12 більшість зникне сама) | широко | нульовий | P3-1 |
| 14 | `utils/` → `lib/`; рішення щодо `components/`, `hooks/`; `generate-accounting-number` | renderer/lib, docs | низький | P3-2 |

Очікуваний ефект після кроків 1–8: −1 500–2 000 рядків renderer, жодного `eslint-disable no-explicit-any`, ≤ 3 `eslint-disable` загалом, найбільший компонент ≤ 200 рядків, жоден компонент не має > 7 пропсів.

## 6. Що лишити як є

- Зрізи за фічами, `index.ts` як вузький публічний API, міжфічеві імпорти лише через нього (глибоких імпортів між фічами не знайдено).
- Приватні фабрики ключів і `invalidateX(queryClient, id)`.
- `invokeAccountingApi` / `RendererError` — гарний глибокий модуль: одна межа `Result` → значення/помилка.
- `Page`, `FilterDrawer`/`FilterChips`, `SearchSelect`: ними користуються послідовно.
- Чисті правила екрана в `model/` (`posting-consequences`, `mechanism-sides`, `*-list-filters`). Рефакторинг має **посилювати** цей шар, переносячи туди логіку з компонентів.
