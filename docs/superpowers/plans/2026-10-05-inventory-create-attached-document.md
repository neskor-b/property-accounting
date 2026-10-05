# Прикріплений документ при створенні майна — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** У формі «Створити майно» з початковим залишком можна вибрати або створити один документ, який прикріплюється до нової картки вручну в тій самій транзакції, що й створення картки.

**Architecture:** `inventoryCreateRequestSchema` і `CreateInventoryInput` отримують `attachedDocumentId: string | null`. `ManageInventory.create` перевіряє документ до першого запису і в своїй транзакції пише картку та рядок `inventory_document_links` через наявний порт `InventoryDocumentRepository`. Операція початкового залишку лишається окремою транзакцією (рішення 23). У renderer нове поле `AttachedDocumentField` рендерить `InventoryCreateForm`, поки картку ще не створено.

**Tech Stack:** Electron, TypeScript, better-sqlite3, Zod, Vitest; React 19, Ant Design 6, TanStack Query, React Hook Form.

**Spec:** `docs/superpowers/specs/2026-10-05-inventory-create-attached-document-design.md`; `docs/spec.md` §8.2, §8.2.1.

## Global Constraints

- Прикріплюється **один** документ, будь-якого типу; поле необов'язкове; лише у варіанті `entry === 'WITH_BALANCE'`.
- Картка і зв'язок — одна транзакція; усі перевірки до першого запису (раннер комітить і при відмові).
- Відсутній документ → `{ code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' }`, картки немає.
- IPC: `attachedDocumentId: identifierSchema.nullable()` у `z.strictObject`; renderer завжди надсилає поле (`null`, якщо порожньо або `CARD_ONLY`).
- Схема БД і `SCHEMA_STAMP` не змінюються.
- Перед кодом у зоні прочитати `docs/rules/backend.md` (Task 1) або `docs/rules/renderer.md` (Task 2).
- Усі рядки інтерфейсу українською. Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test`.
- Коміти: автор як у попередніх комітах (`git -c user.name=... -c user.email=...`, якщо ідентичність не налаштована), трейлери `Co-Authored-By` / `Claude-Session`.

## Review Focus

1. **Проведення відхилено після створення картки з документом** — повтор не створює ні картку, ні зв'язок удруге; поле документа зникає (Task 2, ручна перевірка; Task 1 тест 1 перевіряє, що зв'язок уже є після `create`).
2. **Документ видалили між вибором і збереженням** — відмова біля поля «Прикріплений документ», картки немає (Task 1 тест 2; Task 2 мапінг відмови).
3. **Той самий документ — підстава і прикріплений** — на картці один рядок, `isManuallyLinked: true`, `operationCount: 1` (Task 1 тест 3).
4. **Перемкнули на «Поки лише картка» з уже вибраним документом** — запит несе `attachedDocumentId: null`, зв'язку немає (Task 2, `inventoryCreateRequestFrom`; Task 1 тест 4 для `null`).
5. **Документ створено в модалці, форму скасовано** — документ лишається в реєстрі без зв'язку; це прийнятий компроміс зі spec, не баг (ручна перевірка, Task 2).

---

### Task 1: Бекенд — створення картки з прикріпленим документом

**Files:**
- Modify: `src/shared/schemas.ts` (`inventoryCreateRequestSchema`, ~рядок 96)
- Modify: `src/application/ports/catalog-repositories.ts` (`CreateInventoryInput` ~129, `InventoryError` ~165)
- Modify: `src/application/use-cases/inventory/manage-inventory.ts` (конструктор, `create`)
- Modify: `src/main/composition-root.ts` (~183, передати `new SqliteInventoryDocumentRepository()`)
- Modify: `tests/unit/manage-inventory-search.test.ts`, `tests/integration/inventory-category-and-service-term.test.ts`, `tests/integration/ipc-handlers.test.ts` і будь-які інші місця, які позначить `pnpm typecheck`
- Create: `tests/integration/inventory-create-attached-document.test.ts`

**Interfaces:**
- Produces: `InventoryCreateRequest['attachedDocumentId']: string | null`; `CreateInventoryInput.attachedDocumentId: string | null`; код `'DOCUMENT_NOT_FOUND'` у `InventoryError`.
- `ManageInventory` constructor: `(transactions, writer, repository, references, clock, documentLinks: InventoryDocumentRepository<Transaction>)` — новий шостий параметр.

- [ ] **Step 1: Write the failing tests** у `tests/integration/inventory-create-attached-document.test.ts`. Фікстура: `openDatabase(':memory:')`, `seedConfiguration(sqlite)`, документ `doc-a` (`demand-invoice`, `drafted`) як у `inventory-document-links.test.ts`; `ManageInventory` як у `createWriteServices()` з `inventory-category-and-service-term.test.ts` плюс `new SqliteInventoryDocumentRepository()`.

```ts
it('creates the card and its manual link together', async () => {
  const created = await inventory.create(create({ attachedDocumentId: 'doc-a' }));
  expect(created.ok).toBe(true);
  const id = created.ok ? created.value.id : '';
  expect((await repository.getCard(id))?.documents).toMatchObject([
    { id: 'doc-a', isManuallyLinked: true, operationCount: 0 },
  ]);
});

it('refuses a missing document and writes neither card nor link', async () => {
  expect(await inventory.create(create({ attachedDocumentId: 'missing' }))).toMatchObject({
    ok: false, error: { code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' },
  });
  expect(count(sqlite, 'inventory_items')).toBe(0);
  expect(count(sqlite, 'inventory_document_links')).toBe(0);
});

it('lists a document that is both basis and attachment once', async () => {
  // create with doc-a, then INSERT operation ('opening', 'POSTED' or 'DRAFT', document_id 'doc-a') + line for the new card
  expect((await repository.getCard(id))?.documents).toMatchObject([
    { id: 'doc-a', isManuallyLinked: true, operationCount: 1 },
  ]);
});

it('creates no link when attachedDocumentId is null', async () => {
  // create(create()) → card exists, count(inventory_document_links) === 0
});
```

Хелпер `create(overrides)` має `attachedDocumentId: null` за замовчуванням.

- [ ] **Step 2: Run** `pnpm vitest run tests/integration/inventory-create-attached-document.test.ts` — Expected: FAIL (тип/аргумент `attachedDocumentId`, зв'язку немає).

- [ ] **Step 3: Implement.**
  - `inventoryCreateRequestSchema`: `.extend({ categoryId: identifierSchema.nullable(), attachedDocumentId: identifierSchema.nullable() })`.
  - `CreateInventoryInput`: `readonly attachedDocumentId: string | null`.
  - `InventoryError`: додати `'DOCUMENT_NOT_FOUND'` до union кодів.
  - `ManageInventory.create`: у `work`, після перевірки номера й до `insert`: якщо `attachedDocumentId !== null && !this.documentLinks.documentExists(transaction, id)` → `err({ code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' })`. Після `insert` — `this.documentLinks.attach(transaction, { inventoryItemId: id, documentId })`. Фабрика відмови — локальна функція поруч із `inventoryNumberTaken()`.
  - `composition-root.ts`: шостий аргумент `new SqliteInventoryDocumentRepository()` (імпорт уже є).

- [ ] **Step 4: Fix call sites.** `pnpm typecheck`; у кожне місце, яке він позначить, додати `attachedDocumentId: null` (тестові хелпери `create`, IPC-запити в `ipc-handlers.test.ts`) і шостий аргумент конструктора (у юніт-тесті — заглушка, що кидає при виклику, як `unusedWriter`). У `ipc-handlers.test.ts` додати кейс: запит без `attachedDocumentId` відхиляється схемою, з `null` — приймається.

- [ ] **Step 5: Run** `pnpm typecheck && pnpm lint && pnpm test` — Expected: усе PASS.

- [ ] **Step 6: Commit** — `feat(inventory): attach a document when creating a card`.

---

### Task 2: Renderer — поле «Прикріплений документ» у формі створення

**Files:**
- Modify: `src/features/inventory/model/inventory-create-schema.ts` (поле `attachedDocumentId: z.string()`, default `''`)
- Modify: `src/features/inventory/model/inventory-form-request.ts` (`inventoryCreateRequestFrom`)
- Modify: `src/features/inventory/model/inventory-save-failure.ts` (нова функція)
- Create: `src/features/inventory/ui/AttachedDocumentField/AttachedDocumentField.tsx`, `index.ts`
- Modify: `src/features/inventory/ui/InventoryCreateForm/InventoryCreateForm.tsx`
- Modify: `src/features/inventory/api/inventory-api.ts` (`useInventoryCreateMutation.onSuccess`)

**Interfaces:**
- Consumes: Task 1 — `InventoryCreateRequest.attachedDocumentId`, код `DOCUMENT_NOT_FOUND`.
- Consumes з `../../../documents`: `useDocumentOptionSource`, `formatDocumentLabel`, `DocumentCreateModal` (`initialDocumentDate`), `invalidateDocument(queryClient, documentId)`.
- Produces:
  - `inventoryCreateRequestFrom(values): InventoryCreateRequest` — `attachedDocumentId: values.entry === 'WITH_BALANCE' && values.attachedDocumentId !== '' ? values.attachedDocumentId : null`.
  - `inventoryCreateFailureField(code: string, newlyChosen: NewlyChosenReferences): keyof InventoryCreateFormInput | null` — `'DOCUMENT_NOT_FOUND'` → `'attachedDocumentId'`, інакше `inventoryDetailsFailureField`.
  - `AttachedDocumentField({ control, error })` — `control` того самого типу, що в `InitialBalanceFields`; `error?: string`.

- [ ] **Step 1: Model.** Додати поле до схеми й defaults; оновити `inventoryCreateRequestFrom`; додати `inventoryCreateFailureField`. Коментар у `inventory-save-failure.ts` пояснює, що `DOCUMENT_NOT_FOUND` тут однозначний: у створенні картки документ — лише прикріплений.

- [ ] **Step 2: `AttachedDocumentField`.** `Form.Item` з label «Прикріплений документ» і `extra` «Прикріплюється до картки вручну й не є підставою операції». `Controller` над `SearchSelect` (`id="inventory-attached-document"`, placeholder «Не вказано», `source` = `useDocumentOptionSource({ selectedValue, toOption: (d) => ({ value: d.id, label: formatDocumentLabel(d) }) })` без `documentTypeIds`, `emptyNotice` «Документів ще немає», `popupAction` = кнопка-посилання «Створити документ»). `DocumentCreateModal` з `initialDocumentDate` = `useWatch({ control, name: 'operationDate' })`; `onCreated` ставить `field.onChange(document.id)` і закриває модалку. Компонент-зразок — `BasisDocumentSelect` (без `allowedDocumentTypeIds`).

- [ ] **Step 3: Форма.** У `InventoryCreateForm` всередині секції «Операція надходження», після `InitialBalanceFields`, рендерити `AttachedDocumentField` лише коли `createdInventory === null`. Ефект `cardError` використовує `inventoryCreateFailureField` замість `inventoryDetailsFailureField`.

- [ ] **Step 4: Кеш.** `useInventoryCreateMutation.onSuccess(card, request)`: додатково `invalidateDocument(queryClient, request.attachedDocumentId)`, якщо він не `null` (лічильник «Майно за документом (N)» і перелік документів).

- [ ] **Step 5: Run** `pnpm typecheck && pnpm lint && pnpm test` — Expected: PASS.

- [ ] **Step 6: Ручна перевірка** (`pnpm start`): (а) вибір наявного документа → «Зберегти й провести» → вкладка «Документи» показує його зі скріпкою; (б) «Створити документ» → дата за замовчуванням = дата операції → документ вибрано; (в) той самий документ як підстава і прикріплений → один рядок; (г) проведення відхилено → поле зникає, повтор проведення не дублює зв'язок; (д) вибрати документ, перемкнути на «Поки лише картка» → зв'язку немає; (е) створити документ у модалці й скасувати форму → документ у реєстрі без майна.

- [ ] **Step 7: Commit** — `feat(inventory): attached document field in inventory creation`.

---

### Task 3: Документація й фінальна ревізія

**Files:**
- Modify: `docs/spec.md` §8.2.1 (пункт 5 «Прикріплений документ» після «Кількість»; речення: картка й прикріплення — одна транзакція, проведення — друга), §12 (рядок 55)
- Modify: `docs/architecture.md` розділ «Створення майна з початковим залишком» (~253): чому зв'язок у транзакції картки, а не третім кроком
- Modify: `docs/status.md` пункт 4 (§8.2.1)
- Delete: цей план після виконання

- [ ] **Step 1: spec.md.** Пункт 5: «**Прикріплений документ** — необов'язковий; один документ будь-якого типу, наявний або створений не виходячи з форми, з датою операції за замовчуванням. Прикріплюється вручну (як на вкладці «Документи») і не є підставою операції.» Рішення 55: | 55 | Прикріплений документ при створенні майна | Один, ручний зв'язок, у транзакції створення картки | Відмова проведення не лишає проміжного стану «картку створено, документ не прикріплено»; решту документів додає вкладка «Документи» |.
- [ ] **Step 2: architecture.md і status.md** — по абзацу/реченню, без дублювання spec.
- [ ] **Step 3: Чекліст `CLAUDE.md` «Before marking a step complete»** — пройти 14 пунктів по диффу гілки; виправити порушення.
- [ ] **Step 4: Run** `pnpm typecheck && pnpm lint && pnpm test` — PASS.
- [ ] **Step 5: Commit** — `docs: attached document in inventory creation`; потім видалити цей план окремим комітом (`docs/superpowers/plans/README.md` правило: виконаний план видаляється).
