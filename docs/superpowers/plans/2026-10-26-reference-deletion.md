# Видалення невикористаних записів довідників — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Пункт «Видалити» в меню «Дії» таблиць довідників повністю видаляє невикористаний запис (разом із його власними даними), а для використаного недоступний і пояснює, які саме зв'язки є; бекенд повторно перевіряє зв'язки й видаляє атомарно.

**Architecture:** Один модуль інфраструктури `SqliteReferenceUsageReader` рахує зв'язки записів за закритим набором кодів; його читають і екран налаштувань (новий канал `references.usage`), і use case видалення рівня 2 (`ReferenceDeletionCommands`) у своїй транзакції, і «Перевірка даних». Декларативна карта зовнішніх ключів `referenceForeignKeys` разом із тестом від `pragma_foreign_key_list` гарантує, що нова таблиця з посиланням на довідник не випаде з перевірки. Рендерер підвантажує використання поруч зі списком і показує пояснення другим рядком у вимкненому пункті меню.

**Tech Stack:** Electron, TypeScript, React 19, Ant Design 6, TanStack Query, Zod, better-sqlite3, Vitest (лише бекенд).

**Spec:** `docs/superpowers/specs/2026-10-26-reference-deletion-design.md` (рішення Д1–Д8). Перед кожною задачею виконавець читає `CLAUDE.md` і правила зони: `docs/rules/backend.md` + `.claude/skills/backend-feature/SKILL.md` або `docs/rules/renderer.md` + `.claude/skills/renderer-ui/SKILL.md`.

## Global Constraints

- Сім довідників: `LOCATION`, `RESPONSIBLE_PERSON`, `STATUS`, `ACCOUNTING_BOOK`, `DOCUMENT_REGISTER`, `INVENTORY_CATEGORY`, `INVENTORY_SOURCE`. Визначення реквізитів осіб не зачіпаються.
- Будь-який зв'язок забороняє видалення: картки (включно з архівними), операції (включно з чернетками), документи, маршрути типів документа (включно з неактивними типами), закріплення місце — особа з обох боків.
- Власні дані особи, що видаляються з нею: `responsible_person_attribute_values`, `responsible_person_genders`.
- Перевірка й видалення — одна транзакція; усі перевірки до першого запису (повернений збій транзакцію не відкочує — див. `location-commands.ts`).
- Канали: `accounting:references:usage`, `accounting:references:delete`; `z.strictObject`; перевірка відправника через `createHandle`; видимі рендереру лише через `src/shared/ipc/registry.ts` → preload. `references.list` не змінюється.
- Коди збоїв: `CATALOG_RECORD_NOT_FOUND` (наявний), `CATALOG_RECORD_IN_USE` (новий, несе `links`).
- Жодних нових залежностей, міграцій схеми, індексів.
- Тексти для користувача — українською, поруч із фічею-власницею; коментарі — англійською; кожен новий експортований модуль має інтерфейсний коментар.
- Жодних селекторів на `.ant-*`; кольори лише з токенів теми.
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test` — усі три чисті.
- Коміти — від імені користувача, без `Co-Authored-By`, `Claude-Session` чи будь-якої згадки AI (`CLAUDE.md`, «Commit authorship»).
- Робота — у гілці `feat/reference-deletion` від `main`. Git на комп'ютері користувача потребує дозволу на видалення в теці проєкту (інакше лишаються `.lock`-файли); виконавець просить його один раз перед першим комітом.

## Review Focus

1. **Дані змінилися між показом меню й підтвердженням** (у фоні створено операцію з цим місцем) — бекенд відмовляє `CATALOG_RECORD_IN_USE`, сповіщення пояснює зв'язки, список і використання перечитуються, пункт стає недоступним. Тест `refuses deletion when a link appears after usage was read` у Task 3; ручна перевірка в Task 5.
2. **Особа зі значеннями реквізитів і збереженою статтю, без жодних зв'язків** — видаляється разом із ними; визначення реквізитів і значення інших осіб лишаються. Тест у Task 3.
3. **Статус, що є лише в маршруті неактивного типу документа** — використаний. Тест у Task 2.
4. **Запис іншого виду з тим самим id / неіснуючий id** — `CATALOG_RECORD_NOT_FOUND`, база не змінюється. Тест у Task 3.
5. **Нова таблиця з ключем на довідник у майбутньому** — тест повноти від схеми падає з назвою таблиці й колонки. Тест у Task 2.

---

### Task 1: Документи — правило видалення в специфікації, рівні, прибирання виконаного плану

**Files:**
- Modify: `docs/spec.md` — §5.6 (абзац про деактивацію замість видалення), §7.3 (останній пункт), §8.5 (меню «Дії»), §9 (перелік відмов), §12 (нове рішення наступним номером)
- Modify: `docs/rules/backend.md` §2 (таблиця рівнів і абзац під нею)
- Modify: `docs/architecture.md` (розділ про довідники/рівні — новий підрозділ «Видалення довідникового запису»)
- Delete: `docs/superpowers/plans/2026-10-25-backup-reminder.md` (виконаний; гілку `feat/backup-reminder` злито в `main`)
- Add: `docs/superpowers/specs/2026-10-26-reference-deletion-design.md` (уже на диску, не закомічений), цей план

- [ ] **Step 1: Створити гілку** `git switch -c feat/reference-deletion` від `main`; попросити дозвіл на видалення в теці проєкту.
- [ ] **Step 2: Специфікація.** §5.6: «…поповнюються також безпосередньо з форми, що їх потребує (§8.7). Запис, на який ніщо не посилається, можна видалити повністю разом із його власними даними (для особи — значеннями реквізитів і статтю); використаний запис лише деактивується.» Далі — що таке використання: перелік видів зв'язку з Д1 дизайну, архівні й неактивні дані враховуються, закріплення місце — особа є зв'язком. §7.3: останній пункт замінити на «Невикористаний довідниковий запис видаляється підтверджувальною дією (§5.6); використаний — деактивується. Перевірка зв'язків і видалення виконуються атомарно; відмова не змінює базу.» §8.5: пункт «Видалити» в меню «Дії» кожної вкладки довідника — видимий завжди, недоступний для використаного запису з поясненням-переліком зв'язків, для невикористаного — видаляє після підтвердження; є і для неактивних записів. §9: додати «видалення довідникового запису, який використовується, з переліком зв'язків». §12: рядок «Видалення довідникового запису | Лише невикористаного, разом із власними даними; використаний — деактивується | Помилкові записи не накопичуються серед деактивованих; історія не втрачається, бо запис із посиланнями не видаляється».
- [ ] **Step 3: Рівні.** `docs/rules/backend.md` §2: у рядку рівня 2 додати `application/references/reference-deletion-commands.ts`; в абзаці під таблицею — одне речення: видалення довідникового запису має правило «лише невикористаний», тому воно на рівні 2, а створення, перейменування й деактивація лишаються на рівні 3. `docs/architecture.md`: підрозділ — один модуль використання для екрана, видалення й «Перевірки даних»; карта `referenceForeignKeys` і тест від схеми; `foreign_keys = ON` як страховка.
- [ ] **Step 4: Перевірити, що жоден інший документ не каже «деактивуються замість видалення»:** `grep -rn "замість фізичного видалення\|фізично не видаляють" docs` — лишаються лише рядки, які змінить Task 6 (довідка в `src/features/help`), у `docs` — нуль.
- [ ] **Step 5: Коміт** (код не змінено, але гейт однаково): `pnpm typecheck && pnpm lint && pnpm test`; `git add docs && git commit -m "docs: delete unused reference records instead of only deactivating"`.

---

### Task 2: Контракт і читач використання

**Files:**
- Modify: `src/shared/references/contract.ts`
- Create: `src/infrastructure/database/references/reference-foreign-keys.ts`
- Create: `src/infrastructure/database/references/sqlite-reference-usage-reader.ts`
- Modify: `src/infrastructure/database/references/sqlite-reference-store.ts` (імпортує `referenceTables` з `reference-foreign-keys.ts` замість локальної копії)
- Test: `tests/integration/reference-usage.test.ts`

**Interfaces:**
- Produces (у `shared/references/contract.ts`):
  ```ts
  export type ReferenceLinkDto =
    | { readonly code: 'INVENTORY_ITEM'; readonly count: number; readonly archivedCount: number }
    | { readonly code: 'OPERATION'; readonly count: number; readonly draftCount: number }
    | { readonly code: 'DOCUMENT'; readonly count: number }
    | { readonly code: 'DOCUMENT_TYPE_ROUTE'; readonly count: number }
    | { readonly code: 'LOCATION_ASSIGNMENT'; readonly count: number };
  export type ReferenceLinkCode = ReferenceLinkDto['code'];
  /** A used record; a record absent from a usage list is unused. `links` is non-empty, in the fixed order of its kind. */
  export type ReferenceUsageDto = { readonly recordId: string; readonly links: readonly ReferenceLinkDto[] };
  export type ReferenceDeleteRequest = z.infer<typeof referenceDeleteRequestSchema>; // { kind, id }
  // referencesChannels additions:
  usage: defineChannel<readonly ReferenceUsageDto[]>()({ name: 'accounting:references:usage', request: z.strictObject({ kind: referenceKindSchema }) }),
  delete: defineChannel<void>()({ name: 'accounting:references:delete', request: referenceDeleteRequestSchema }),
  ```
- Produces (у `reference-foreign-keys.ts`):
  ```ts
  export const referenceTables: Readonly<Record<ReferenceKind, string>>;
  /** LINK — counted by the usage reader and blocks deletion; OWN — deleted with the record; DERIVED — rebuilt from operations. */
  export type ReferenceForeignKey = { readonly table: string; readonly column: string; readonly role: 'LINK' | 'OWN' | 'DERIVED' };
  export const referenceForeignKeys: Readonly<Record<ReferenceKind, readonly ReferenceForeignKey[]>>;
  ```
  Вміст карти: `ACCOUNTING_BOOK` — `inventory_items.book_id` LINK; `INVENTORY_CATEGORY` — `inventory_item_categories.category_id` LINK; `INVENTORY_SOURCE` — `inventory_item_sources.source_id` LINK; `DOCUMENT_REGISTER` — `documents.register_id` LINK; `STATUS` — `document_type_statuses.status_id` LINK; `LOCATION` — `operations.source_location_id`, `operations.destination_location_id`, `location_person_assignments.location_id` LINK, `balances.location_id` DERIVED; `RESPONSIBLE_PERSON` — `operations.source_person_id`, `operations.destination_person_id`, `location_person_assignments.person_id` LINK, `balances.responsible_person_id` DERIVED, `responsible_person_attribute_values.person_id`, `responsible_person_genders.person_id` OWN.
- Produces (у `sqlite-reference-usage-reader.ts`):
  ```ts
  export class SqliteReferenceUsageReader {
    constructor(sqlite: BetterSqlite3.Database);
    /** Screen read: every used record of `kind`, ordered by record id. Storage error → StorageFailure. */
    usage(kind: ReferenceKind): Result<readonly ReferenceUsageDto[], StorageFailure>;
    /** Inside a command's transaction; empty array = unused. Lets a storage error reach the runner. */
    linksOf(transaction: BetterSqlite3.Database, input: { readonly kind: ReferenceKind; readonly id: string }): readonly ReferenceLinkDto[];
    /** For another reader already inside `readOrStorageFailure`: ids of used records of `kind`. */
    usedIds(kind: ReferenceKind): ReadonlySet<string>;
  }
  ```
  Порядок кодів і що рахується — таблиця Д1: книга/категорія/джерело → `INVENTORY_ITEM` (archivedCount — картки з `is_active = 0`); журнал → `DOCUMENT`; статус → `DOCUMENT_TYPE_ROUTE`, потім `DOCUMENT`; місце й особа → `OPERATION` (операція, де запис і джерело, і призначення, рахується один раз; draftCount — `state = 'DRAFT'`), потім `LOCATION_ASSIGNMENT`. Код із нульовим `count` у `links` не потрапляє. Кожен код — один агрегат `GROUP BY` на вид (параметр `id` звужує до одного запису), без корельованих підзапитів на рядок.

- [ ] **Step 1: Тести.** У `tests/integration/reference-usage.test.ts` (база `:memory:` + `foreign_keys = ON` + `createSchema`, дані через `tests/support/create-references.ts`, `create-inventory.ts`, `create-documents.ts`, `operation-fixture.ts`):
  - `'maps every foreign key to a reference table in referenceForeignKeys'` — для кожного `table` з `sqlite_master` (type='table') зібрати `pragma_foreign_key_list(table)`, лишити ті, де `"table"` ∈ `Object.values(referenceTables)`; множина `${table}.${from}→${kind}` дорівнює множині з `referenceForeignKeys` (без пропущених і без зайвих). Повідомлення падіння містить таблицю й колонку.
  - `'reports nothing for unused records of every kind'` — по одному активному й одному деактивованому запису кожного виду → `usage(kind)` = `[]`, `linksOf` = `[]`.
  - `'counts cards with archived ones for books, categories and sources'` — книга на двох картках, одна архівна → `[{ code: 'INVENTORY_ITEM', count: 2, archivedCount: 1 }]`; те саме для категорії й джерела.
  - `'counts operations with drafts and assignments for a place and a person'` — місце як призначення проведеної операції й джерело чернетки, закріплене за однією особою → `[{ code: 'OPERATION', count: 2, draftCount: 1 }, { code: 'LOCATION_ASSIGNMENT', count: 1 }]`; для цієї особи — `LOCATION_ASSIGNMENT` count 1; операція переміщення з місця А в А іншій особі рахується для місця один раз.
  - `'treats an assignment alone as a link from both sides'` — місце й особа без операцій, лише закріплені → обидва використані.
  - `'counts a status in the route of an inactive document type'` → `[{ code: 'DOCUMENT_TYPE_ROUTE', count: 1 }]`; той самий статус на документі → додатково `{ code: 'DOCUMENT', count: 1 }`.
  - `'counts documents of a register'`.
  - `'agrees between usage and linksOf'` — на одному наборі даних для кожного запису `linksOf` дорівнює `links` з `usage`, а `usedIds` — множині `recordId`.
- [ ] **Step 2: Запустити** `pnpm vitest run tests/integration/reference-usage.test.ts` — FAIL (модулів немає).
- [ ] **Step 3: Реалізувати** контракт, `reference-foreign-keys.ts`, читач; `SqliteReferenceStore` імпортує `referenceTables`. Канали `usage` і `delete` визначаються тут, а реєструє їх у main Task 3; рендерер викликає їх лише з Task 5.
- [ ] **Step 4: Запустити** той самий файл — PASS.
- [ ] **Step 5: Гейт і коміт** `feat(references): read which records of a catalog are in use`.

---

### Task 3: Use case видалення, IPC і передача зв'язків у відмові

**Files:**
- Create: `src/application/references/ports.ts`
- Create: `src/application/references/reference-deletion-commands.ts`
- Modify: `src/application/references/failures.ts`
- Create: `src/infrastructure/database/references/sqlite-reference-deletion-writer.ts`
- Modify: `src/shared/ipc/result.ts` (код і варіант `PublicError`)
- Modify: `src/main/ipc/secure-handler.ts` (`publicResult` копіює `links`)
- Modify: `src/main/modules/references.ts` (модуль і реєстрація `usage`, `delete`)
- Modify: `tests/support/create-references.ts` (повертає також `deletion` і `usage`)
- Test: `tests/integration/reference-deletion.test.ts`; доповнити `tests/integration/ipc-handlers.test.ts` (або той, що перевіряє `publicResult`)

**Interfaces:**
- Consumes: `SqliteReferenceUsageReader.linksOf`, `.usage`, `referenceForeignKeys`, `referenceTables`, `ReferenceDeleteRequest`, `ReferenceLinkDto` (Task 2).
- Produces:
  ```ts
  // application/references/ports.ts
  export interface ReferenceUsageReader<Transaction> {
    linksOf(transaction: Transaction, input: { readonly kind: ReferenceKind; readonly id: string }): readonly ReferenceLinkDto[];
  }
  export interface ReferenceDeletionWriter<Transaction> {
    exists(transaction: Transaction, input: { readonly kind: ReferenceKind; readonly id: string }): boolean;
    /** Deletes the record's OWN rows, then the record. No checks. */
    delete(transaction: Transaction, input: { readonly kind: ReferenceKind; readonly id: string }): void;
  }
  // application/references/failures.ts
  export type ReferenceInUseFailure = {
    readonly code: 'CATALOG_RECORD_IN_USE'; readonly message: string;
    readonly recordType: ReferenceKind; readonly recordId: string; readonly links: readonly ReferenceLinkDto[];
  };
  export type ReferenceDeletionFailure = /* CATALOG_RECORD_NOT_FOUND variant of ReferencesFailure */ | ReferenceInUseFailure | StorageFailure;
  // application/references/reference-deletion-commands.ts
  export class ReferenceDeletionCommands<Transaction = unknown> {
    constructor(transactions: TransactionRunner<Transaction>, usage: ReferenceUsageReader<Transaction>, records: ReferenceDeletionWriter<Transaction>);
    delete(request: ReferenceDeleteRequest): Promise<Result<void, ReferenceDeletionFailure>>;
  }
  // shared/ipc/result.ts — PublicErrorCode gains 'CATALOG_RECORD_IN_USE'; PublicError gains
  | { readonly code: 'CATALOG_RECORD_IN_USE'; readonly message: string; readonly links: readonly ReferenceLinkDto[] }
  // main/modules/references.ts
  export type ReferencesModule = {
    readonly commands: Pick<ReferenceCommands, 'create' | 'update' | 'deactivate'>;
    readonly deletion: Pick<ReferenceDeletionCommands, 'delete'>;
    readonly queries: Pick<ReferenceQueries, 'list'>;
    readonly usage: Pick<SqliteReferenceUsageReader, 'usage'>;
  };
  ```
  Повідомлення відмови: `CATALOG_RECORD_IN_USE` — «Запис використовується, тому його не можна видалити. Його можна деактивувати.»; `CATALOG_RECORD_NOT_FOUND` — наявне «Довідниковий запис не знайдено» (переюзати `recordNotFound` з `reference-commands.ts`, перенісши його у `failures.ts`). `delete` у writer бере `OWN`-рядки з `referenceForeignKeys[kind]` — жодного окремого списку таблиць. Реєстрація `usage`: `handle(referencesChannels.usage, ({ kind }) => Promise.resolve(module.usage.usage(kind)))` (рядок без правил).

- [ ] **Step 1: Тести** у `tests/integration/reference-deletion.test.ts`:
  - `'deletes an unused record of every kind, active or deactivated'` (`it.each` × 7 × {active, inactive}) — `ok`, рядка в таблиці виду немає, інші записи цілі.
  - `'deletes a person together with requisite values and gender, keeping requisite definitions and other people'` — дві особи з однаковими реквізитами, одна видаляється → її значень і статі немає, `responsible_person_attributes` без змін, друга особа й її значення на місці.
  - `'refuses every kind of link and changes nothing'` (`it.each` по одному випадку на кожен LINK-рядок `referenceForeignKeys`, включно з архівною карткою, чернеткою, неактивним типом документа, закріпленням з боку місця й особи) — `{ ok: false, error: { code: 'CATALOG_RECORD_IN_USE', links: <як у usage> } }`; кількість рядків у кожній таблиці з `sqlite_master` до й після однакова.
  - `'refuses deletion when a link appears after usage was read'` — прочитати `usage` (порожньо), створити операцію з місцем, `delete` → `CATALOG_RECORD_IN_USE`.
  - `'reports CATALOG_RECORD_NOT_FOUND for a missing id and for an id of another kind'`.
  - `'publicResult carries links of CATALOG_RECORD_IN_USE'` (у тесті `publicResult`) — `links` копіюються, `recordType`/`recordId` не потрапляють назовні.
- [ ] **Step 2: Запустити** `pnpm vitest run tests/integration/reference-deletion.test.ts` — FAIL.
- [ ] **Step 3: Реалізувати.** Use case: `exists` → інакше not found; `linksOf` → непорожньо → in use; лише потім `records.delete`. Інтерфейсний коментар класу каже, що це рівень 2 і чому (`docs/rules/backend.md` §2). Wire у `createReferencesModule` (один `SqliteReferenceUsageReader` на модуль), реєстрація двох каналів.
- [ ] **Step 4: Запустити** файл і `pnpm vitest run tests/integration/ipc-handlers.test.ts` — PASS.
- [ ] **Step 5: Гейт і коміт** `feat(references): delete a catalog record only when nothing links to it`.

---

### Task 4: «Перевірка даних» читає використання зі спільного модуля

**Files:**
- Modify: `src/infrastructure/database/data-quality/sqlite-data-quality-reader.ts`
- Modify: `src/main/modules/data-quality.ts`
- Modify: `tests/integration/data-quality.test.ts` (лише побудова читача)

**Interfaces:**
- Consumes: `SqliteReferenceUsageReader.usedIds(kind)` (Task 2).
- Produces: `new SqliteDataQualityReader(sqlite, referenceUsage: Pick<SqliteReferenceUsageReader, 'usedIds'>)`.

- [ ] **Step 1:** Змінити конструктор у тесті на новий підпис; запустити `pnpm vitest run tests/integration/data-quality.test.ts` — FAIL (типи).
- [ ] **Step 2: Реалізувати.** `unusedReferenceQueries` і SQL `unusedLocations` видаляються; невикористаний запис = активний запис виду (з `referenceTables`), id якого немає в `usedIds(kind)`. Набір і порядок видів у групі `UNUSED_REFERENCE` не змінюються (книги, категорії, місця, журнали, статуси; джерел і осіб немає), як і форма `DataQualityTargetDto`.
- [ ] **Step 3: Запустити** той самий файл — PASS без зміни жодного очікування.
- [ ] **Step 4: Гейт і коміт** `refactor(data-quality): one definition of an unused catalog record`.

---

### Task 5: Рендерер — використання, пояснення і «Видалити» в таблицях довідників

**Files:**
- Modify: `src/features/references/api/reference-api.ts`
- Create: `src/features/references/lib/reference-link-copy.ts`
- Create: `src/features/references/model/use-reference-delete-item.tsx`
- Modify: `src/features/references/ui/ReferenceSection/ReferenceSection.tsx`
- Modify: `src/features/references/index.ts`
- Modify: `src/features/responsible-people/ui/ResponsiblePeopleSection/ResponsiblePeopleSection.tsx`
- Modify: `src/features/responsible-people/api/responsible-people-api.ts`

**Interfaces:**
- Consumes: канали `references.usage`, `references.delete`; `PublicError` з `CATALOG_RECORD_IN_USE` (Task 3).
- Produces:
  ```ts
  // reference-api.ts (key factory gains usage: (kind) => [...referenceKeys.all, 'usage', kind])
  export function useReferenceUsage(kind: ReferenceKind): UseQueryResult<ReadonlyMap<string, readonly ReferenceLinkDto[]>>;
  /** On success invalidates this kind's list and usage, and home; on CATALOG_RECORD_IN_USE / NOT_FOUND invalidates list and usage too. */
  export function useDeleteReference(kind: ReferenceKind): UseMutationResult<void, Error, string>;
  // reference-link-copy.ts
  /** «використовується в 12 картках майна (з них 2 архівні), 3 операціях (з них 1 чернетка); закріплено 1 особу» — the links in their given order. */
  export function describeReferenceLinks(kind: ReferenceKind, links: readonly ReferenceLinkDto[]): string;
  // model/use-reference-delete-item.tsx — one owner of the menu item state and the confirmation for both sections
  export function useReferenceDeleteItem(input: { readonly kind: ReferenceKind; readonly record: { readonly id: string; readonly name: string } }): {
    readonly item: MenuItemType;      // label (+ second line), disabled, danger
    readonly confirm: () => void;     // opens modal.confirm; no-op when disabled
    readonly isDeleting: boolean;
  };
  ```
  Копія (точно):
  - пункт: «Видалити»;
  - завантаження використання: «Перевіряємо, чи використовується запис…»;
  - збій читання: «Не вдалося перевірити використання запису»;
  - використаний: «Не можна видалити: » + `describeReferenceLinks(...)` + «. Деактивуйте запис, щоб прибрати його з нового вибору.»;
  - підтвердження: заголовок «Видалити «<назва>»?», текст «Запис буде видалено назавжди. Його не використовують ні майно, ні документи, ні операції, ні налаштування. Відновити його можна лише з резервної копії.», для `RESPONSIBLE_PERSON` перше речення — «Особу буде видалено назавжди разом із її реквізитами.»; `okText` «Видалити» (`danger`), `cancelText` «Скасувати»;
  - відмова: `notification.error` з заголовком «Не вдалося видалити довідниковий запис»; для `CATALOG_RECORD_IN_USE` опис — «Запис уже використовується: » + `describeReferenceLinks(kind, error.links)` + «.», інакше `failureNotification`.
  Фрази зв'язків (через `formatUkrainianCount` з `src/renderer/lib/format-ukrainian-count.ts`; підлічильник у дужках лише коли > 0; частини через «, », група `LOCATION_ASSIGNMENT` — після «; »):
  - `INVENTORY_ITEM`: «в N картці/картках/картках майна» (one «картці», few «картках», many «картках», other «картки»), «(з них N архівна/архівні/архівних)»;
  - `OPERATION`: «N операції/операціях/операціях», «(з них N чернетка/чернетки/чернеток)»;
  - `DOCUMENT`: «N документі/документах/документах»;
  - `DOCUMENT_TYPE_ROUTE`: «у маршруті N типу/типів/типів документа»;
  - `LOCATION_ASSIGNMENT`: для місця «закріплено N особу/особи/осіб», для особи «закріплено за N місцем/місцями/місцями».

- [ ] **Step 1: API.** `useReferenceUsage` будує `Map` з відповіді `usage` (запис, якого немає в мапі, невикористаний). `useDeleteReference` за зразком `useDeactivateReference`. `useDeactivateReference` додатково інвалідує `usage(kind)`. Мутації позначаються як зміна даних (типова `meta`, нагадування про копію фіксує це саме).
- [ ] **Step 2: `useReferenceDeleteItem`.** Хук читає `useReferenceUsage(kind)` і `useDeleteReference(kind)` сам (не через пропси). Другий рядок пояснення — `Typography.Text type="secondary"` усередині `label`, обмежений шириною через CSS Module фічі (без `.ant-*`). Стан пункту — один дискримінований union `{ status: 'checking' } | { status: 'failed' } | { status: 'used'; links } | { status: 'unused' }`.
- [ ] **Step 3: `ReferenceSection`.** Меню: «Перейменувати», «Деактивувати» (лише активний), `{ type: 'divider' }`, пункт з хука. `onClick` з ключем `delete` викликає `confirm()`. Кнопка «Дії» показує `loading` і під час видалення.
- [ ] **Step 4: `ResponsiblePeopleSection`.** Те саме меню через `useReferenceDeleteItem({ kind: 'RESPONSIBLE_PERSON', record: person })`, імпорт через `../../../references` (публічний API). Кеш осіб належить `responsible-people`, а імпорт із нього в `references` дав би цикл. Тому параметр-об'єкт `useReferenceDeleteItem` має необов'язкове `onDeleted?: () => Promise<void>`, і секція осіб передає функцію з `responsible-people-api.ts` `invalidateResponsiblePeople(queryClient)` (інвалідує `responsiblePeopleKeys.people()`). Інших параметрів не додається.
- [ ] **Step 5: Експорт.** `references/index.ts` додає лише `useReferenceDeleteItem` з коментарем, хто його імпортує; `responsible-people-api.ts` експортує `invalidateResponsiblePeople(queryClient: QueryClient): Promise<void>` лише для своєї секції.
- [ ] **Step 6: Гейт** `pnpm typecheck && pnpm lint && pnpm test`.
- [ ] **Step 7: Ручна перевірка** `pnpm start` на копії демонстраційної бази (`pnpm seed`): на кожній із семи вкладок — невикористаний запис видаляється після підтвердження; «Основний склад» показує пояснення з операціями й закріпленнями; книга з архівною карткою — «(з них 1 архівна)»; форми множини 1/2/5; неактивний невикористаний запис видаляється; особа видаляється і зникає з таблиці осіб; Review Focus 1: створити чернетку з невикористаним місцем на екрані «Операції», повернутися на вкладку місць — пункт «Видалити» вже недоступний з поясненням (запит перечитано при монтуванні). Саму відмову бекенду на застарілих даних покриває тест Task 3.
- [ ] **Step 8: Коміт** `feat(references): Видалити in the catalog action menus`.

---

### Task 6: Довідка й статус

**Files:**
- Modify: `src/features/help/model/chapters/accounting-setup.ts` (рядки 146, 215, 232)
- Modify: `docs/status.md`

- [ ] **Step 1: Довідка.** Рядок 146: «Активне місце доступне у формах операцій і фільтрах. Непотрібне місце, яке вже використовувалося, деактивують; помилково створене й ніде не використане — видаляють.» Рядок 215: «…Через меню «Дії» запис можна перейменувати, деактивувати або видалити, якщо він ніде не використовується.» Рядок 232: «…Записи довідників перейменовують і деактивують; запис, на який ніщо не посилається, можна видалити повністю — недоступний пункт «Видалити» пояснює, де запис використовується.»
- [ ] **Step 2: Статус.** Абзац у `docs/status.md` у стилі наявних: що реалізовано (два канали, спільний модуль використання, тест від схеми), кількість тестів після гейту, що ручний прохід екрана виконав/потребує користувач.
- [ ] **Step 3: Перевірка** `grep -rn "фізично не видаляють\|не видаляють, а деактивують" src docs` — нуль.
- [ ] **Step 4: Гейт і коміт** `docs: help and status for catalog record deletion`.
- [ ] **Step 5:** Ручний чек-лист `CLAUDE.md` «Before marking a step complete» (16 пунктів) — пройти по всій гілці; порушення виправити в межах змін.
