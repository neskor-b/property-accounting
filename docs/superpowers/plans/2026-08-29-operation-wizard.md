# Майстер операції (пункт 7b) — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** відкрити записувальний бік операцій у рендерері — створення багаторядкової операції на кожен із трьох примітивів, редагування проведеної (§7.2), проведення чернетки (§15.11) — з доступним залишком у кожному рядку й попереднім переглядом наслідків (§8.3).

**Architecture:** записувальний бекенд не змінюється взагалі: `PostOperation.execute/update` і п'ять каналів існують від пункту 1. Читальний бік отримує рівно два розширення — ідентифікатори тримачів і типу документа в `OperationCardDto` (форма редагування наповнюється з картки, а не з окремого «редакційного» каналу) і новий запит доступних залишків для одного тримача. У рендерері фіча `operations` отримує `model` форми (схема, зібрана з примітиву; два конвертери; відповідність кодів відмови полям), три `ui`-частини й дві сторінки на одній формі. Поле вибору майна живе у фічі майна й експортується з неї, як `ReferenceSelect` і `BasisDocumentSelect`.

**Tech Stack:** TypeScript, Electron, better-sqlite3 (сирий SQL), React 19, Ant Design 6, TanStack Query + Router, React Hook Form + Zod, Vitest (лише backend).

**Spec:** `docs/spec.md` — §8.3 (майстер, картка), §7.2 (редагування проведеної), §6.2 (два стани, перевірки підстави при проведенні), §3.2 (три примітиви), §4.5 (правила руху), §4.6 (дата й хронологія), §8 (наскрізні посилання, кнопка «Назад»), §8.7 (порожні стани, перешкода видна при спробі), §9 (перевірки й повідомлення), критерії §15.9, §15.11, §15.14, §15.19. Окремого файла дизайну немає навмисно: `CLAUDE.md` забороняє четвертий документ, що уточнює `spec.md`/`architecture.md`/`status.md`, тому узгоджені рішення живуть у розділі «Ухвалені рішення» нижче й переїжджають у `docs/architecture.md` §5.1 останньою задачею.

## Global Constraints

- **Ціла арифметика.** Кількість — ціле × 1000, гроші — копійки. Жодної плаваючої коми в `domain`, `application`, `infrastructure`. Перетворення — на межі UI, через наявні `parseQuantityMilli`/`formatQuantity`.
- **Журнал — істина, `balances` — проєкція.** Цей план не пише в `balances` жодного разу і не відкриває жодної транзакції: він читає й викликає наявні записувальні канали.
- **Кожен канал IPC** має власний контракт, `z.strictObject` на вході й перевірку відправника в `main`. Цей план додає рівно один канал.
- **Рендерер не має привілейованого доступу** — лише типізований preload API.
- **Очікувані відмови типізовані** `Result` зі сталим кодом; `PublicError` лишається `{ code, message }` (рішення 52).
- **Українська для кожного рядка, який бачить користувач**, колокейтно з фічею-власником. Жодного глобального файла рядків.
- **Правила зони перед кодом:** `src/features/**`, `src/renderer/**` → `docs/rules/renderer.md`; `src/domain/**`, `src/application/**`, `src/infrastructure/**`, `src/main/**`, `src/preload/**` → `docs/rules/backend.md`.
- **Тести лише backend** (`docs/superpowers/specs/2026-08-26-backend-only-testing-design.md`): нові тести з'являються тільки в `tests/unit/**` і `tests/integration/**` і ніколи не імпортують `src/features/**` чи `src/renderer/**`. Рендерер перевіряється TypeScript, ESLint і ручним проходом. Наслідок для цього плану: арифметика попереднього перегляду в `model` навмисно тривіальна, а авторитетна перевірка лишається за бекендом, який її вже має протестованою.
- **Гейт:** `pnpm typecheck && pnpm lint && pnpm test` — усі три чисті перед кожним комітом. З Cowork-сесії через міст доступні лише перші дві ноги (`./node_modules/.bin/tsc --noEmit`, `./node_modules/.bin/eslint --ext .ts,.tsx .`); `pnpm test` виконує користувач на своєму Mac перед комітом, і жоден крок не оголошується виконаним без цього.

## Ухвалені рішення (брейншторм 29.08.2026)

- **44. Майстер — один екран із секціями, не покроковий `Steps`.** Сім пунктів §8.3 читаються як порядок полів, а не як стани візарда: §8.2.1 для скороченого входу в той самий механізм прямо вимагає «форма з двох блоків, без покрокового майстра», і два входи в один механізм не можуть мати різну форму. Крім того, відмова бекенду часто стосується поля з ранньої секції (тип, підстава), а на кроковому екрані таке поле в мить відмови невидиме — §9 вимагає вести туди, де це виправляється.
- **45. Дві сторінки на одній формі: `/operations/new` і `/operations/$operationId/edit`.** Той самий патерн, що вже працює для документів (`/documents/new` + картка) і майна. Редагування — маршрут, а не модалка поверх картки: §8 вимагає, щоб адреса лишалась тим, куди можна повернутися.
- **46. Доступний залишок — новий читальний канал `accounting:operations:available-balances`.** Один запит на всі обрані номери для одного тримача, на читальному порту `OperationQueryRepository`. Альтернатива — виклик `inventory.getCard` на кожен рядок — це N викликів IPC, кожен із яких тягне ще історію операцій і документи картки; `docs/rules/backend.md` §5 забороняє N+1 у екранних читаннях.
- **47. Форма редагування наповнюється з `OperationCardDto`,** який для цього отримує `sourceLocationId`, `sourcePersonId`, `destinationLocationId`, `destinationPersonId` і `documentTypeId`. Це те саме правило `docs/rules/backend.md` §5 («ім'я в читальному DTO передбачає ідентифікатор поруч»), лише його друге застосування: у 7a ідентифікатори були потрібні для посилань, тут — для наповнення полів. Окремого «редакційного» каналу немає: другий читальний шлях до тієї самої операції розійшовся б із першим.
- **48. Редагування проведеної дозволяє змінити тип операції, включно зі зміною примітиву.** `PostOperation.update` уже перераховує дельти від нового типу в одній транзакції, а майстер єдиний для трьох примітивів, тож форма просто перемальовує тримачів. Поля, яких новий примітив не має, очищаються в момент зміни типу. Заборона означала б, що помилково обраний тип виправляється лише видаленням проведеної операції — небезпечною дією §7.3 замість звичайного виправлення §7.2.
- **49. Проведення чернетки з картки — одна дія, що надсилає `update` з тим самим вмістом і станом `POSTED`.** Запит збирає той самий конвертер `operationPostRequest`, яким користується форма: картка не вчиться другого способу зібрати запит. Якщо чернетці бракує підстави чи залишку, бекенд відмовляє з названою причиною, і повідомлення веде в форму — рівно та «перешкода, видна тільки при спробі», яку описує §8.7.
- **50. Поле вибору майна — `InventoryItemSelect` у фічі майна, експортоване з її `index.ts`.** Той самий доказ, що для `ReferenceSelect` і `BasisDocumentSelect` (`docs/rules/renderer.md` §3a): фіча-власник сутності володіє єдиним полем, що її обирає. Поле пропонує лише активні картки (§7.4: архівна не пропонується у формах створення операцій). Порожній каталог майна — речення з посиланням на `/inventory/new`, без створення в модалці: §8.7 перелічує довідники, які створюються не виходячи з форми, і майна серед них немає — картка майна не довідниковий рядок, вона має власний майстер із розвилкою.
- **51. Попередній перегляд наслідків — `model/posting-consequences.ts`, ціла арифметика, дзеркало `deletion-consequences.ts`.** Для створення «стане» = доступний залишок ± кількість рядка. Для редагування проведеної «стане» = поточний залишок − старий вплив + новий, і старий вплив береться з рядків картки, які вже прийшли з бекенду. Від'ємний результат не ховається: він пояснює майбутню відмову наперед.
- **52. `REFERENCE_INACTIVE` лишається в записувальному sqlite-адаптері; борг закривається рішенням, а не переїздом.** Перевірка розрізняє щойно обраний неактивний довідник і збережений раніше, тобто спирається на попередній стан операції всередині тієї самої транзакції. Винесення в застосункову зону дало б або друге читання поза транзакцією (вікно між перевіркою і записом), або новий порт лише заради місця перевірки — Tier 1 ceremony без правила за нею. `PublicError` з тієї ж причини не розводиться на місце проти особи: майстер не реагує на вид довідника програмно.
- **53. Рядок називає попередній перегляд, причину — відмова.** §9 вимагає «недостатній залишок із зазначенням рядка». Рядок називає таблиця наслідків, яка показує доступно/потрібно/стане для кожного інвентарного номера ще до натискання; повідомлення бекенду лишається загальним, бо `PublicError` не несе payload, а протягнути номер у відмову означало б читати `inventory_items` усередині транзакції, що вже відкочується.

## Карта файлів

**Створюються**
- `src/features/operations/model/operation-form-schema.ts` — схема, зібрана з примітиву; дефолти; типи `Input`/`Values`.
- `src/features/operations/model/operation-form-values.ts` — `OperationCardDto` → значення форми; порожня форма на сьогодні.
- `src/features/operations/model/operation-post-request.ts` — значення форми → `OperationPostRequest`.
- `src/features/operations/model/operation-save-failure.ts` — код відмови → поле цієї форми.
- `src/features/operations/model/posting-consequences.ts` — наслідки збереження.
- `src/features/operations/model/useOperationEditor.ts` — мутації, навігація, відмови.
- `src/features/operations/ui/OperationHeaderFields.tsx` — тип, дата, підстава, примітка.
- `src/features/operations/ui/OperationHolderFields.tsx` — джерело й отримувач за примітивом.
- `src/features/operations/ui/OperationLinesFields.tsx` — рядки майна з кількостями й доступним залишком.
- `src/features/operations/ui/OperationConsequencesTable.tsx` — попередній перегляд наслідків.
- `src/features/operations/ui/OperationForm.tsx` — композиція форми й завершальні дії.
- `src/features/operations/pages/OperationCreatePage.tsx`
- `src/features/operations/pages/OperationEditPage.tsx`
- `src/features/inventory/ui/InventoryItemSelect/InventoryItemSelect.tsx` + `index.ts`

**Змінюються**
- `src/application/ports/operation-queries.ts` — ідентифікатори в картці; запит доступних залишків.
- `src/application/use-cases/operations/view-operations.ts` — нормалізація нового запиту.
- `src/infrastructure/database/sqlite-operation-queries.ts` — два SQL-розширення.
- `src/shared/contracts.ts`, `src/shared/schemas.ts`, `src/shared/ipc/channels.ts` — один канал і його DTO.
- `src/preload/accounting-api.ts`, `src/main/register-ipc.ts`.
- `src/features/operations/api/operation-api.ts` — запит залишків, мутація оновлення.
- `src/features/operations/routes.tsx`, `src/features/operations/index.ts`.
- `src/features/operations/pages/OperationsPage.tsx` — кнопка «Створити операцію», перецілений порожній стан.
- `src/features/operations/pages/OperationCardPage.tsx` — «Редагувати» і «Провести».
- `src/features/inventory/index.ts` — експорт `InventoryItemSelect`.
- `tests/unit/view-operations.test.ts`, `tests/integration/operation-queries.test.ts`, `tests/integration/ipc-handlers.test.ts`.
- `docs/status.md`, `docs/architecture.md`.

---

## Task 1: ідентифікатори тримачів і типу документа в картці операції

Форма редагування наповнюється з картки (рішення 47), а картка сьогодні несе лише назви. Адаптер уже читає ідентифікатори тримачів у своєму `detail`-запиті й викидає їх — лишається довести до DTO.

**Files:**
- Modify: `src/application/ports/operation-queries.ts`
- Modify: `src/infrastructure/database/sqlite-operation-queries.ts`
- Modify: `src/shared/contracts.ts`
- Test: `tests/integration/operation-queries.test.ts`

**Interfaces:**
- Consumes: нічого.
- Produces: `OperationCardDto` з `sourceLocationId`, `sourcePersonId`, `destinationLocationId`, `destinationPersonId`, `documentTypeId`.

- [ ] **Step 1: Прочитати чинні визначення**

`src/application/ports/operation-queries.ts` (весь), `sqlite-operation-queries.ts` — метод `getCard` і його `detail`-запит, `src/shared/contracts.ts` навколо `OperationCardDto`.

- [ ] **Step 2: Розширити `OperationCardDto` у порту**

Додати п'ять полів поруч із відповідними назвами, з коментарем, який називає правило:

```ts
  /**
   * Ідентифікатори поруч із назвами — те саме правило, що дало `inventoryItemId`
   * рядкам картки (docs/rules/backend.md §5). Тут вони потрібні не для посилання:
   * форма редагування §7.2 наповнюється з цієї картки, а назва місця не обирає
   * значення поля.
   */
  readonly sourceLocationId: string | null;
  readonly sourcePersonId: string | null;
  readonly destinationLocationId: string | null;
  readonly destinationPersonId: string | null;
  readonly documentTypeId: string | null;
```

- [ ] **Step 3: Віддати їх з адаптера**

У `getCard`: до заголовкового запиту додати `documents.document_type_id AS documentTypeId` (з'єднання з `documents` там уже є — звірити з фактичним текстом запиту й, якщо з'єднання зроблене в `list`, а не в `getCard`, додати `LEFT JOIN documents`). Ідентифікатори тримачів уже є в `detail` — перенести їх у результат без нового запиту.

- [ ] **Step 4: Віддзеркалити в `src/shared/contracts.ts`**

Ті самі п'ять полів у `OperationCardDto`. Контракт і порт лишаються дослівними двійниками.

- [ ] **Step 5: Тести**

У `tests/integration/operation-queries.test.ts` додати три перевірки:
- картка переміщення несе ідентифікатори місця й особи обох боків, і вони збігаються з тими, що записала операція;
- картка надходження несе `null` у полях джерела (примітив цього боку не має);
- операція без підстави несе `documentId: null` і `documentTypeId: null`; операція з підставою — обидва задані.

- [ ] **Step 6: Гейт і коміт**

Run: `pnpm typecheck && pnpm lint && pnpm test`

```bash
git add src/application/ports/operation-queries.ts src/infrastructure/database/sqlite-operation-queries.ts src/shared/contracts.ts tests/integration/operation-queries.test.ts
git commit -m "feat(operations): carry holder and document type ids on the operation card"
```

---

## Task 2: доступні залишки — порт, use case, адаптер

§8.3: «Для кожного рядка одразу показується доступний залишок у джерела». Одне читання на всі обрані номери для одного тримача (рішення 46).

**Files:**
- Modify: `src/application/ports/operation-queries.ts`
- Modify: `src/application/use-cases/operations/view-operations.ts`
- Modify: `src/infrastructure/database/sqlite-operation-queries.ts`
- Test: `tests/unit/view-operations.test.ts`, `tests/integration/operation-queries.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces: `AvailableBalanceQuery`, `AvailableBalanceDto`, `OperationQueryRepository.availableBalances`, `ViewOperations.availableBalances`.

- [ ] **Step 1: Типи в порту**

```ts
/** Тримач, для якого рахується доступність: та сама трійка, що й у проєкції. */
export type AvailableBalanceQuery = {
  readonly inventoryItemIds: readonly string[];
  readonly locationId: string;
  readonly personId: string | null;
};

/**
 * Рядка немає там, де залишок нульовий: «немає рядка» і нуль — той самий стан
 * обліку, і споживач читає відсутній номер як нуль.
 */
export type AvailableBalanceDto = {
  readonly inventoryItemId: string;
  readonly quantityMilli: number;
};
```

Додати до інтерфейсу: `availableBalances(query: AvailableBalanceQuery): Promise<readonly AvailableBalanceDto[]>`.

- [ ] **Step 2: `ViewOperations.availableBalances`**

Нормалізація в use case, як у `list`: зняти порожні рядки, згорнути дублікати, обрізати за `MAXIMUM_PAGE_LIMIT`. Порожній перелік не йде в сховище взагалі — `Promise.resolve([])`.

```ts
  public availableBalances(
    query: AvailableBalanceQuery,
  ): Promise<readonly AvailableBalanceDto[]> {
    const inventoryItemIds = [
      ...new Set(query.inventoryItemIds.map((id) => id.trim()).filter(Boolean)),
    ].slice(0, MAXIMUM_PAGE_LIMIT);
    if (inventoryItemIds.length === 0) {
      return Promise.resolve([]);
    }
    return this.repository.availableBalances({ ...query, inventoryItemIds });
  }
```

- [ ] **Step 3: Адаптер**

Один запит із динамічним переліком плейсхолдерів; `responsible_person_id IS ?` — та сама null-безпечна рівність, що вже вживається в `readBalance`:

```sql
SELECT inventory_item_id AS inventoryItemId,
       COALESCE(SUM(quantity_milli), 0) AS quantityMilli
FROM balances
WHERE location_id = ?
  AND responsible_person_id IS ?
  AND inventory_item_id IN (<плейсхолдери>)
GROUP BY inventory_item_id
```

Помилки загортаються в наявний `CatalogQueryError('STORAGE_FAILURE', …)`, як решта методів цього класу.

- [ ] **Step 4: Тести**

`tests/unit/view-operations.test.ts` (порт — заглушка):
- порожній перелік не доходить до сховища;
- дублікати й порожні рядки згортаються перед викликом;
- понад ліміт — обрізається.

`tests/integration/operation-queries.test.ts`:
- сума за комбінацією «номер + місце + особа» збігається з проєкцією після проведення двох операцій;
- та сама пара «номер + місце» з особою й без особи дає різні рядки;
- номер без залишку в результаті відсутній.

- [ ] **Step 5: Гейт і коміт**

```bash
git add src/application src/infrastructure tests
git commit -m "feat(operations): read available balances for one holder in a single query"
```

---

## Task 3: канал `accounting:operations:available-balances`

**Files:**
- Modify: `src/shared/ipc/channels.ts`, `src/shared/schemas.ts`, `src/shared/contracts.ts`, `src/preload/accounting-api.ts`, `src/main/register-ipc.ts`
- Test: `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Consumes: Task 2.
- Produces: `accountingApi.operations.availableBalances(request)`.

- [ ] **Step 1: Канал і контракт**

`channels.ts`: `operationAvailableBalances: 'accounting:operations:available-balances'`.

`schemas.ts`, поруч із `operationJournalRequestSchema`:

```ts
// Обмеження на кількість номерів — та сама межа сторінки, що й в інших читаннях:
// майстер показує доступність для рядків однієї операції, не для всього каталогу.
export const operationAvailableBalancesRequestSchema = z.strictObject({
  inventoryItemIds: z.array(identifierSchema).max(200),
  locationId: identifierSchema,
  personId: identifierSchema.nullable(),
});
```

Плюс експорт типу `OperationAvailableBalancesRequest`.

- [ ] **Step 2: DTO й API у `contracts.ts`**

`AvailableBalanceDto` (дзеркало порту) і метод у `AccountingApi['operations']`:
`availableBalances(request: OperationAvailableBalancesRequest): Promise<Result<readonly AvailableBalanceDto[]>>`.

- [ ] **Step 3: preload і `register-ipc`**

У `operationCapabilities` — `availableBalances: (request) => call(ipcChannels.operationAvailableBalances, request)`.

У `register-ipc.ts`, поруч із рядками `operationList`/`operationGetCard` (читання, тому без `mapValue`):

```ts
register(input, { channel: ipcChannels.operationAvailableBalances, schema: operationAvailableBalancesRequestSchema, invoke: (request) => operationQueries.availableBalances(request) });
```

- [ ] **Step 4: Тест межі**

`tests/integration/ipc-handlers.test.ts`: канал відхиляє зайве поле (`z.strictObject`), відхиляє чужого відправника, і повертає серіалізований масив на коректний запит.

- [ ] **Step 5: Гейт і коміт**

```bash
git add src/shared src/preload src/main tests/integration/ipc-handlers.test.ts
git commit -m "feat(operations): expose available balances over IPC"
```

---

## Task 4: читальний і записувальний API фічі операцій

**Files:**
- Modify: `src/features/operations/api/operation-api.ts`

**Interfaces:**
- Consumes: Task 3.
- Produces: `useAvailableBalancesQuery`, `useUpdateOperationMutation`. Публічний API фічі не розширюється: обидва споживає лише ця фіча.

- [ ] **Step 1: Ключ і запит залишків**

Додати рівень до наявної фабрики ключів: `availableBalances: (request) => [...operationKeys.all, 'available-balances', request] as const`.

```ts
/**
 * `null` означає «джерело ще не обране» — примітив надходження не має джерела
 * взагалі, і запит тоді не виконується замість того, щоб їхати з порожнім місцем.
 */
export function useAvailableBalancesQuery(request: OperationAvailableBalancesRequest | null) {
  return useQuery(queryOptions({
    queryKey: operationKeys.availableBalances(request),
    queryFn: (): Promise<readonly AvailableBalanceDto[]> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.availableBalances(request!),
        'Не вдалося прочитати доступні залишки',
      ),
    enabled: request !== null,
    retry: false,
  }));
}
```

- [ ] **Step 2: Мутація оновлення**

За зразком `usePostOperationMutation`, з інвалідацією журналу й самої картки; картки майна й документа інвалідує екран, який знає, які саме зачепило (те саме розмежування, що діє для видалення):

```ts
export function useUpdateOperationMutation(operationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: OperationPostRequest): Promise<PostedOperationDto> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.update(operationId, request),
        'Не вдалося зберегти операцію',
      ),
    onSuccess: async () => invalidateOperations(queryClient, operationId),
    retry: false,
  });
}
```

- [ ] **Step 3: Гейт і коміт**

```bash
git add src/features/operations/api/operation-api.ts
git commit -m "feat(operations): add available-balance query and update mutation to the feature api"
```

---

## Task 5: модель форми — схема, конвертери, відповідність відмов полям

Чисті модулі, без React. Схема будується з примітиву — той самий механізм, яким `buildDocumentFormSchema` будує схему з конфігурації типу документа (`docs/rules/renderer.md` §5).

**Files:**
- Create: `src/features/operations/model/operation-form-schema.ts`
- Create: `src/features/operations/model/operation-form-values.ts`
- Create: `src/features/operations/model/operation-post-request.ts`
- Create: `src/features/operations/model/operation-save-failure.ts`

**Interfaces:**
- Consumes: `OperationCardDto`, `OperationPostRequest`, `parseQuantityMilli`.
- Produces: `buildOperationFormSchema`, `OperationFormInput`, `OperationFormValues`, `emptyOperationForm`, `operationFormValuesFromCard`, `operationPostRequest`, `operationSaveFailureField`.

- [ ] **Step 1: `operation-form-schema.ts`**

Форма плоска, з масивом рядків; сентинел «не обрано» — `''`, як у решті форм проєкту.

```ts
export type OperationFormShape = {
  readonly primitive: MovementPrimitive | null;
};

/**
 * Примітив вирішує, які поля обов'язкові (§3.2), тож схема будується з нього, а
 * не перевіряє всі чотири тримачі однаково. `null` — тип операції ще не обрано:
 * форма валідна рівно настільки, наскільки її можна заповнити без типу.
 */
export function buildOperationFormSchema(shape: OperationFormShape) { … }
```

Правила:
- `operationTypeId` — непорожній, «Оберіть тип операції»;
- `operationDate` — `^\d{4}-\d{2}-\d{2}$`, «Вкажіть дату у форматі РРРР-ММ-ДД» (календар — справа бекенду, `OPERATION_DATE_INVALID`);
- `documentId`, `note` — вільні; обов'язковість підстави вирішує тип операції в момент проведення (§6.2), тож схема її не дублює, а форма показує підказку;
- `sourceLocationId` обов'язкове для `TRANSFER` і `OUTGOING`, `destinationLocationId` — для `INCOMING` і `TRANSFER`; поля, яких примітив не має, схема не читає взагалі;
- `TRANSFER` із однаковими джерелом і отримувачем (місце **і** особа) — «Джерело й отримувач збігаються» (§4.5; авторитетна відмова `SAME_ENDPOINT` лишається за бекендом);
- `lines` — щонайменше один рядок; кожен: непорожній `inventoryItemId` («Оберіть інвентарний номер»), `quantity` читається `parseQuantityMilli` і більша за нуль (ті самі два повідомлення, що вже вживає `inventory-create-schema.ts`);
- повторення одного номера в двох рядках — «Інвентарний номер уже є в операції» (дзеркало `DUPLICATE_INVENTORY_ITEM`).

Плюс `emptyOperationForm(today: string): OperationFormInput` з одним порожнім рядком і сьогоднішньою датою (`todayIsoDate` уже існує у фічі майна — тут це власна локальна копія з тим самим коментарем про `sv-SE`, бо міжфічевий експорт заради одного рядка розширив би публічний API фічі майна без потреби).

- [ ] **Step 2: `operation-form-values.ts`**

```ts
/**
 * Картка — єдине джерело наповнення форми редагування (рішення 47). Кількість
 * повертається в текст тим самим форматером, яким її показує таблиця, щоб
 * незмінене поле не змінювало числа після збереження.
 */
export function operationFormValuesFromCard(card: OperationCardDto): OperationFormInput
```

Порожні ідентифікатори → `''`; `note` → `''`; рядки → `{ inventoryItemId, quantity: quantityText(line.quantityMilli) }`.

- [ ] **Step 3: `operation-post-request.ts`**

```ts
/**
 * Єдина точка перетворення форми в контракт. Бік, якого примітив не має, їде
 * `null`: shape запиту визначає примітив, а не заповненість полів (§3.2, §6.2).
 */
export function operationPostRequest(
  values: OperationFormValues,
  primitive: MovementPrimitive,
  state: OperationPostRequest['state'],
): OperationPostRequest
```

Порожня особа → `null`; порожній документ → `null`; порожня примітка → `null`; кількість → `parseQuantityMilli` з тим самим `throw`, що в `initialBalanceRequest` (схема вже відхилила нечитабельне).

- [ ] **Step 4: `operation-save-failure.ts`**

Відповідність кодів полям цієї форми: `BASIS_DOCUMENT_REQUIRED`, `BASIS_DOCUMENT_TYPE_NOT_ALLOWED`, `DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT`, `DOCUMENT_NOT_ALLOWED`, `DOCUMENT_NOT_FOUND` → `documentId`; `SOURCE_REQUIRED`, `SOURCE_NOT_ALLOWED`, `SAME_ENDPOINT` → `sourceLocationId`; `DESTINATION_REQUIRED` → `destinationLocationId`; `OPERATION_DATE_INVALID` → `operationDate`; `OPERATION_TYPE_NOT_FOUND`, `OPERATION_TYPE_PRIMITIVE_LOCKED` → `operationTypeId`. Коментар називає навмисно відсутні: `INSUFFICIENT_BALANCE`, `QUANTITY_*`, `DUPLICATE_INVENTORY_ITEM` і `REFERENCE_*` не мають адреси в масиві рядків, бо `PublicError` не несе payload (рішення 52 і 53) — їх показує загальний алерт, а рядок називає таблиця наслідків.

- [ ] **Step 5: Гейт і коміт**

Тестів немає навмисно: модулі живуть у `src/features/**` (backend-only політика). Перевірка — `tsc`, `eslint` і ручний прохід у задачах 10–12.

```bash
git add src/features/operations/model
git commit -m "feat(operations): model the operation form, its conversions and failure mapping"
```

---

## Task 6: `InventoryItemSelect` — поле вибору майна у фічі майна

**Files:**
- Create: `src/features/inventory/ui/InventoryItemSelect/InventoryItemSelect.tsx`, `.../index.ts`
- Modify: `src/features/inventory/index.ts`

**Interfaces:**
- Consumes: `useInventorySearchQuery` (внутрішньофічевий імпорт).
- Produces: `InventoryItemSelect` з публічного API фічі майна.

- [ ] **Step 1: Компонент**

Props дзеркалять `BasisDocumentSelect`: `id`, `label`, `value`, `onChange`, `onBlur`, `disabled`. Усередині — `Select` із `showSearch`, `filterOption={false}` і пошуком, що йде в запит (пошук частковим збігом за номером і найменуванням уже реалізований бекендом), із наявним `useDebouncedCallback` із `renderer/lib/hooks`.

Запит: `useInventorySearchQuery({ query, state: 'ACTIVE', limit: 50, offset: 0 })` — §7.4: архівна картка у формах створення операцій не пропонується.

Підпис пункту: `${inventoryNumber} — ${name}`; обране значення, якого немає в поточній сторінці результатів (наприклад, при редагуванні операції), домальовується з `value`-підпису, який передає викликач — інакше поле показало б порожньо те, що насправді обране. Для цього props несуть ще `fallbackLabel: string | null`.

- [ ] **Step 2: Порожній каталог**

`Typography.Text` під полем: «Карток майна ще немає» з `Link` на `/inventory/new` (рішення 50 — без модалки створення).

- [ ] **Step 3: Експорт**

У `src/features/inventory/index.ts` — рядок з коментарем, що повторює доказ `ReferenceSelect`/`BasisDocumentSelect`: фіча-власник сутності володіє єдиним полем, що її обирає.

- [ ] **Step 4: Гейт і коміт**

```bash
git add src/features/inventory
git commit -m "feat(inventory): add the field that picks an inventory card"
```

---

## Task 7: наслідки збереження

**Files:**
- Create: `src/features/operations/model/posting-consequences.ts`
- Create: `src/features/operations/ui/OperationConsequencesTable.tsx`

**Interfaces:**
- Consumes: `AvailableBalanceDto`, `OperationCardDto`, `OperationFormValues`.
- Produces: `postingConsequences(...)`, `PostingConsequence`, `OperationConsequencesTable`.

- [ ] **Step 1: Модель**

```ts
export type PostingConsequence = {
  readonly key: string;
  readonly inventoryItemId: string;
  readonly label: string;          // номер і найменування, як їх показує поле
  readonly holder: 'SOURCE' | 'DESTINATION';
  readonly availableMilli: number;
  readonly requestedMilli: number;
  readonly afterMilli: number;
  readonly isNegative: boolean;    // рядок, який спричинить відмову (§9, рішення 53)
};

/**
 * «Стане» рахується цілими: доступний залишок мінус кількість у джерела, плюс
 * кількість в отримувача. При редагуванні проведеної операції поточний залишок
 * уже містить її власний вплив, тому старий вплив спершу знімається — рівно та
 * сама послідовність, яку §7.2 описує для транзакції.
 *
 * Це швидкий зворотний зв'язок, а не правило: авторитетну відмову дає бекенд.
 */
export function postingConsequences(input: {
  readonly primitive: MovementPrimitive;
  readonly lines: readonly { inventoryItemId: string; label: string; quantityMilli: number }[];
  readonly sourceBalances: readonly AvailableBalanceDto[];
  readonly destinationBalances: readonly AvailableBalanceDto[];
  readonly previous: OperationCardDto | null;
}): readonly PostingConsequence[]
```

Відсутній номер у переліку залишків читається як нуль. Знімання старого впливу: для кожного рядка `previous` з тим самим тримачем — джерелу повернути `quantityMilli`, отримувачу відняти. Якщо тримач у формі змінився проти картки, старий вплив на нього не знімається взагалі — його знімає бекенд у власного, іншого тримача, і показувати чуже число тут було б гірше, ніж не показувати.

- [ ] **Step 2: Таблиця**

Колонки: майно, тримач, доступно, потрібно, стане. Від'ємний результат — `Typography.Text type="danger"` з поясненням, що збереження буде відхилено (§8.7: перешкода видна наперед — пояснюється на місці). Під таблицею — те саме речення про §4.6, що вже стоїть під `OperationLinesTable`.

- [ ] **Step 3: Гейт і коміт**

```bash
git add src/features/operations
git commit -m "feat(operations): preview the balance consequences of saving an operation"
```

---

## Task 8: частини форми

**Files:**
- Create: `src/features/operations/ui/OperationHeaderFields.tsx`, `OperationHolderFields.tsx`, `OperationLinesFields.tsx`, `OperationForm.tsx`

**Interfaces:**
- Consumes: Tasks 4–7, `useOperationTypes`, `ReferenceSelect`, `BasisDocumentSelect`, `InventoryItemSelect`.
- Produces: `OperationForm` з props `mode` («створення» | «редагування»), `defaultValues`, `previous: OperationCardDto | null`, `failure: PublicError | null`, `isSaving`, `onSaveDraft`, `onSaveAndPost`.

- [ ] **Step 1: `OperationHeaderFields`**

Тип операції (усі активні типи, не лише надходження — це майстер на три примітиви), дата (`DatePicker`, дефолт сьогодні), документ-підстава (`BasisDocumentSelect` з `allowedDocumentTypeIds` обраного типу; підпис «(обов'язковий)», коли тип цього вимагає), примітка. Зміна типу очищає обраний документ — той самий захист, що вже стоїть в `InitialBalanceFields`, — і, за рішенням 48, очищає тримачів, яких новий примітив не має.

- [ ] **Step 2: `OperationHolderFields`**

Малює рівно ті боки, які має примітив: `INCOMING` — лише отримувач, `OUTGOING` — лише джерело, `TRANSFER` — обидва. Кожен бік — `ReferenceSelect` місця (обов'язкове) і `ReferenceSelect` особи (може бути порожньою, §4.4).

- [ ] **Step 3: `OperationLinesFields`**

`useFieldArray` (React Hook Form — єдиний рушій форм; `Form.List` Ant Design заборонений `CLAUDE.md`). Рядок: `InventoryItemSelect`, кількість, доступний залишок у джерела (з Task 4, `null`-запит для `INCOMING`), кнопка видалення рядка. Кнопка «Додати рядок» під переліком; останній рядок не видаляється (щонайменше один рядок вимагає §6.2).

- [ ] **Step 4: `OperationForm`**

`useForm<OperationFormInput, undefined, OperationFormValues>` з `resolver: zodResolver(buildOperationFormSchema({ primitive }))`, де `primitive` читається з обраного типу під час рендеру. Композиція трьох частин, таблиця наслідків, загальний `Alert` з повідомленням відмови, дві завершальні кнопки — «Зберегти чернетку» і «Зберегти й провести» (§8.3, крок 7). Невдале збереження нічого не скидає (`docs/rules/renderer.md` §5).

- [ ] **Step 5: Гейт і коміт**

```bash
git add src/features/operations/ui
git commit -m "feat(operations): compose the operation form from header, holder and line parts"
```

---

## Task 9: `useOperationEditor` — мутації, навігація, відмови

**Files:**
- Create: `src/features/operations/model/useOperationEditor.ts`

**Interfaces:**
- Consumes: Task 4, Task 5, `invalidateInventory`, `invalidateDocument`.
- Produces: `useOperationEditor({ operationId })` → `{ failure, isSaving, saveDraft, saveAndPost }`.

- [ ] **Step 1: Хук**

За зразком `useInventoryCreation`: `publicErrorOf` зі спільного `renderer/lib`, `mutateAsync` у `try/catch`, відмова лишається в стані мутації й читається формою. `operationId === null` — створення (`usePostOperationMutation`), інакше редагування (`useUpdateOperationMutation`).

Після успіху — інвалідація зачеплених карток майна й документа тими самими публічними інвалідаторами, які вже викликає картка операції при видаленні, і для редагування — обʼєднання рядків **до** і **після** зміни: картка, прибрана з операції, теж змінила історію. Далі — навігація на картку операції.

- [ ] **Step 2: Гейт і коміт**

```bash
git add src/features/operations/model/useOperationEditor.ts
git commit -m "feat(operations): own the operation save lifecycle in one model hook"
```

---

## Task 10: створення операції

**Files:**
- Create: `src/features/operations/pages/OperationCreatePage.tsx`
- Modify: `src/features/operations/routes.tsx`, `src/features/operations/pages/OperationsPage.tsx`

**Interfaces:**
- Consumes: Tasks 8–9.
- Produces: маршрут `/operations/new`; кнопка «Створити операцію» над журналом; перецілений порожній стан.

- [ ] **Step 1: Сторінка**

`PageTitle` з `fallbackTo="/operations"` (§8: екран, у який заглиблюються, має «Назад»), `OperationForm` із `emptyOperationForm(todayIsoDate())`.

- [ ] **Step 2: Маршрут**

У `routes.tsx` додати `createRoute` для `/operations/new` **перед** `/operations/$operationId`, щоб статичний сегмент не потрапив у параметр.

- [ ] **Step 3: Журнал**

Замінити коментар про рішення 42 на кнопку «Створити операцію» (`Link` на `/operations/new`) ліворуч від кнопки фільтрів; `emptyAction` порожнього стану перецілити з `/inventory/new` на `/operations/new` із текстом «Операцій ще немає. Створити першу операцію» (§8.7).

- [ ] **Step 4: Ручна перевірка**

`pnpm start`: провести багаторядкову операцію кожного з трьох примітивів (§15.9); переконатися, що доступний залишок показується в рядку джерела, а наслідки — під формою; зберегти чернетку й побачити її в журналі з фільтром стану «усі».

- [ ] **Step 5: Гейт і коміт**

```bash
git add src/features/operations
git commit -m "feat(operations): create an operation on all three movement primitives"
```

---

## Task 11: редагування проведеної операції

**Files:**
- Create: `src/features/operations/pages/OperationEditPage.tsx`
- Modify: `src/features/operations/routes.tsx`, `src/features/operations/pages/OperationCardPage.tsx`

**Interfaces:**
- Consumes: Tasks 1, 8–9.
- Produces: маршрут `/operations/$operationId/edit`; кнопка «Редагувати» на картці обох станів.

- [ ] **Step 1: Сторінка**

Читає `operationId` через `getRouteApi`, картку — через наявний `useOperationCardQuery`, наповнює форму `operationFormValuesFromCard` і передає ту саму картку як `previous` для наслідків (Task 7). Стани завантаження й «операцію не знайдено» — ті самі три гілки, що вже має `OperationCardPage`.

- [ ] **Step 2: Кнопка на картці**

`Link` «Редагувати» поруч із діями видалення, для чернетки й для проведеної. Для проведеної під формою редагування — речення §7.2 про те, що операція буде позначена як редагована з датою зміни.

- [ ] **Step 3: Ручна перевірка**

Виправити проведену операцію (кількість, тримача й тип, включно зі зміною примітиву — рішення 48); переконатися, що позначка «редаговано» з'явилась у журналі, на картці та в історії картки майна (§7.2, §15.14), а залишки зійшлися (§15.17). Перевірити відмову: зміна, що робить залишок від'ємним, відхиляється, форма зберігає введені значення й називає причину (§9, §15.19).

- [ ] **Step 4: Гейт і коміт**

```bash
git add src/features/operations
git commit -m "feat(operations): edit a posted operation and mark it as edited"
```

---

## Task 12: проведення чернетки з картки

**Files:**
- Modify: `src/features/operations/pages/OperationCardPage.tsx`

**Interfaces:**
- Consumes: Tasks 1, 5, 9.
- Produces: дія «Провести» на картці чернетки.

- [ ] **Step 1: Дія**

Кнопка «Провести» за `Popconfirm` — лише для `state === 'DRAFT'`. Запит збирає `operationPostRequest(operationFormValuesFromCard(card) → значення, card.primitive, 'POSTED')` (рішення 49); викликається `useUpdateOperationMutation`. Після успіху — інвалідація зачеплених карток майна й документа й лишаємось на картці, яка тепер показує «Проведено».

- [ ] **Step 2: Відмова веде у форму**

Якщо бекенд відмовляє (немає підстави, недостатній залишок, деактивований довідник), `Alert` показує повідомлення й `Link` «Відкрити для редагування» на `/operations/$operationId/edit` — §8.7 вимагає вести туди, де це виправляється.

- [ ] **Step 3: Ручна перевірка**

§15.11 повністю: знайти в журналі чернетку, не прив'язану до жодного документа, і завершити або видалити її.

- [ ] **Step 4: Гейт і коміт**

```bash
git add src/features/operations/pages/OperationCardPage.tsx
git commit -m "feat(operations): post a draft operation from its card"
```

---

## Task 13: документація й закриття плану

**Files:**
- Modify: `docs/status.md`, `docs/architecture.md`
- Delete: `docs/superpowers/plans/2026-08-29-operation-wizard.md`

- [ ] **Step 1: Повний гейт**

Run: `pnpm typecheck && pnpm lint && pnpm test` — усі три чисті. Кількість тестів має зрости приблизно на 10 (задачі 1–3; рендерер тестів не отримує за політикою).

- [ ] **Step 2: `docs/status.md`**

- Рядок звірки вгорі: нова дата й фактичний результат гейта.
- §1: майстер операції існує; операція заводиться незалежно від картки майна.
- §2: рядок «§8.3 Читання операцій» доповнити доступними залишками й ідентифікаторами тримачів у картці.
- §3: додати рядки «§8.3 Операції — створення» і «§8.3 Операції — редагування й проведення»; рядок §8.7 доповнити порожнім станом журналу з дією.
- §4: критерії 9, 11 і 14 переходять у «виконано»; 19 доповнюється відмовами майстра.
- §5: пункт 7b позначити `[x]` з описом зробленого.
- §6: прибрати обидва записи, привʼязані до 7b (`REFERENCE_INACTIVE`, `PublicError`) — вони закриті рішенням 52, а не переїздом; решту записів лишити без змін.

- [ ] **Step 3: `docs/architecture.md` §5.1**

Додати підрозділи з обґрунтуванням рішень 44–53, у тому самому стилі, що й підрозділи пунктів 6 і 7a: що вирішено, яку альтернативу відхилено і чому. Рішення 52 описати докладніше за інші — воно закриває запис техборгу, і причина, чому перевірка лишається в адаптері, має пережити цей план.

- [ ] **Step 4: Видалити план**

```bash
git rm docs/superpowers/plans/2026-08-29-operation-wizard.md
```

- [ ] **Step 5: Коміт**

```bash
git add docs
git commit -m "docs: record the operation wizard and close plan 7b"
```

---

## Самоперевірка плану

- **Покриття спеки.** §8.3 майстер — задачі 5–10; §8.3 «доступний залишок у рядку» — задачі 2–4, 8; §8.3 «попередній перегляд наслідків» — задача 7; §7.2 — задачі 1, 11; §6.2 проведення чернетки — задача 12; §3.2 три примітиви — задачі 5, 8; §4.5 — задача 5 (швидкий зворотний зв'язок) плюс наявний бекенд (авторитетно); §8 «Назад» і посилання — задачі 10, 11; §8.7 — задачі 6, 10, 12; §9 — задачі 5, 7, 12; §15.9, 11, 14 — задачі 10–12.
- **Межі.** Вхідні наскрізні посилання з карток майна й документа в операції лишаються пункту 8; екран налаштувань (створення типу операції з форми) — пункту 9; вартість операції на картці — поза §8.3 і поза цим планом.
- **Узгодженість типів.** `AvailableBalanceQuery`/`AvailableBalanceDto` (задачі 2–4), `OperationFormInput`/`OperationFormValues` (задачі 5, 8–11), `PostingConsequence` (задача 7), `operationPostRequest` (задачі 5, 9, 12) вживаються під одними іменами наскрізь. `OperationCardDto` розширюється рівно один раз, у задачі 1, і далі всі споживачі читають одну форму.
- **Що навмисно не тестується.** Усе в `src/features/**` — політика backend-only тестування; тому вся арифметика, яку можна протестувати, лишилась у бекенді (задачі 1–3), а рендерерна — тривіальна й дубльована авторитетною перевіркою в `PostOperation`.
