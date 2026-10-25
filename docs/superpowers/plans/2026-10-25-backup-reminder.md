# Нагадування про резервну копію й копія перед масовою дією — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Значок нагадування про копію в смузі вікна за локальним станом і одна спільна модалка «Створити резервну копію перед …?» перед кожною масовою дією над непорожньою базою.

**Architecture:** Бекенд отримує три зміни в зоні `data`: обов'язкова автоматична аварійна копія при відновленні замінюється копією в обране користувачем місце (або жодною); канали копії приймають підказану теку; новий читач відповідає, чи є в базі записи користувача. Рендерер тримає машинний стан нагадування в `localStorage` (модуль-власник у `features/data/model`), фіксує зміни одним `MutationCache.onSuccess` у `renderer/app/App`, а модалку — одним провайдером фічі `data` з хуком `useBackupGuard`.

**Tech Stack:** Electron, TypeScript, React 19, Ant Design 6, TanStack Query, Zod, better-sqlite3, Vitest (лише бекенд).

**Spec:** `docs/superpowers/specs/2026-10-25-backup-reminder-design.md`. Перед кожною задачею виконавець читає `CLAUDE.md` і правила зони (`docs/rules/backend.md` або `docs/rules/renderer.md`).

## Global Constraints

- Усі тексти для користувача — українською, поруч із фічею-власницею; коментарі в коді — англійською; кожен новий експортований модуль має інтерфейсний коментар (`CLAUDE.md`).
- Кожен IPC-канал: власний контракт, `z.strictObject` або `z.undefined()`, перевірка відправника (дає `createHandle`).
- Рендерер не отримує привілейованого доступу; новий канал видно рендереру лише через `src/shared/ipc/registry.ts` → preload.
- Жодних нових залежностей.
- Жодних модульних мутабельних змінних; стан `localStorage` читається через `useSyncExternalStore` за зразком `src/renderer/lib/use-column-visibility.ts`.
- Колір значка — лише токени теми (`theme.useToken()`), без літералів; жодних селекторів на `.ant-*`.
- Термін нагадування: ціле 1–365 днів, типово 7. Відкладання: 24 години.
- Модалка для масових дій не залежить від локального стану; пропускається лише над порожньою базою. Відмова запиту порожнечі = база непорожня.
- Гейт перед кожним комітом: `pnpm typecheck && pnpm lint && pnpm test` — усі три чисті.
- Коміти — без `Co-Authored-By`, `Claude-Session` чи будь-якої згадки AI (`CLAUDE.md`, «Commit authorship»).

## Review Focus

1. **Пошкоджене або недоступне `localStorage`** (чужий JSON, виняток доступу) — застосунок працює, значок прихований, запис стану мовчки пропускається. Ручна перевірка в Task 4.
2. **Користувач закрив діалог збереження в модалці** перед імпортом / відновленням залишків — дія не виконується, модалка закрита, жодного «Залишки відновлено». Ручна перевірка в Task 5 і 6.
3. **Копія перед масовою дією не вдалася** (`BACKUP_SNAPSHOT_CORRUPT` чи помилка запису) — дія не виконується, показано наявне повідомлення про відмову. Ручна перевірка в Task 5.
4. **Підказана тека відносна, порожня чи зникла** — діалог відкривається в «Документах». Тест `backupDialogDefaultPath` у Task 2.
5. **Застосунок відкритий довше за термін** — значок з'являється без перезапуску. Ручна перевірка в Task 7 (переведений годинник або термін 1 день + підправлений стан).

---

### Task 1: Відновлення копіює поточну базу лише в обране користувачем місце

**Files:**
- Modify: `src/application/data/ports.ts` (`ReplacementSource`, `WorkingDatabaseReplacement`, коментарі)
- Modify: `src/application/data/replace-working-database.ts` (`emergencyCopyDestination`, інтерфейсний коментар)
- Modify: `src/infrastructure/backup/sqlite-working-database-replacement.ts` (видалити `emergencyCopyPath()` і `now`, якщо більше не вживається)
- Modify: `src/main/modules/data.ts` (тимчасово: `restoreBackup` передає `emergencyCopyDestinationPath: null` — поведінку з копією додає Task 2)
- Test: `tests/unit/replace-working-database.test.ts`, `tests/integration/working-database-replacement.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type ReplacementSource =
    | { readonly kind: 'BACKUP_CONTAINER'; readonly containerPath: string; readonly emergencyCopyDestinationPath: string | null }
    | { readonly kind: 'EMPTY_DATABASE'; readonly emergencyCopyDestinationPath: string | null };
  ```
  `WorkingDatabaseReplacement` без `emergencyCopyPath()`.

- [ ] **Step 1: Оновити юніт-тести.** У `replace-working-database.test.ts` прибрати `emergencyCopyPath` з фейка; тест «replaces … from a backup container and reports the emergency copy» передає `emergencyCopyDestinationPath: '/home/обране/перед-відновленням.pabak'` і перевіряє `sealSnapshot` викликано з `destinationPath` = цей шлях та результат `{ emergencyCopy: { path: emergencyPath, structure: 'VERIFIED' } }`. Новий тест `'restores without any copy when the user declined it'`: `emergencyCopyDestinationPath: null` → `snapshots.createSnapshot` не викликано, `swapWorkingDatabase` викликано, результат `{ ok: true, value: { emergencyCopy: null } }`.
- [ ] **Step 2: Оновити інтеграційні тести.** У `working-database-replacement.test.ts` кожен `BACKUP_CONTAINER` отримує `emergencyCopyDestinationPath`; тест рядка 78 передає шлях у тимчасовій теці й перевіряє, що файл копії існує саме там і поруч із робочою базою немає файлів `property-accounting-before-replacement-*`; додати тест із `null`: після заміни поруч із робочою базою немає жодного `.pabak`.
- [ ] **Step 3: Запустити й побачити падіння.** Run: `pnpm vitest run tests/unit/replace-working-database.test.ts tests/integration/working-database-replacement.test.ts` — Expected: FAIL (тип `emergencyCopyDestinationPath` не існує для `BACKUP_CONTAINER`).
- [ ] **Step 4: Реалізувати.** `emergencyCopyDestination` видаляється: `captureEmergencyCopy` викликається, коли `input.source.emergencyCopyDestinationPath !== null`. Рішення 83 (копія навіть із пошкодженого знімка) лишається без змін. Інтерфейсні коментарі `ports.ts` і use case кажуть: копія перед будь-якою заміною — лише за вибором користувача (§10).
- [ ] **Step 5: Запустити тести.** Та сама команда — Expected: PASS.
- [ ] **Step 6: Гейт і коміт.**
  ```bash
  pnpm typecheck && pnpm lint && pnpm test
  git add src/application/data src/infrastructure/backup src/main/modules/data.ts tests/unit/replace-working-database.test.ts tests/integration/working-database-replacement.test.ts
  git commit -m "feat(data): copy before restore only where the user chose"
  ```

### Task 2: Канали копії — вибір «з копією / без» для відновлення і підказана тека

**Files:**
- Modify: `src/shared/data/contract.ts`
- Modify: `src/infrastructure/backup/backup-container.ts` (нова чиста функція поруч із `defaultBackupFileName`)
- Modify: `src/main/modules/module-context.ts` (сигнатура `chooseBackupDestination`)
- Modify: `src/main/composition-root.ts:124-134`
- Modify: `src/main/modules/data.ts` (`registerDataIpc`)
- Modify: `src/features/data/api/data-api.ts` (нові аргументи; поки `suggestedDirectory: null`)
- Modify: `src/features/data/ui/BackupSection/BackupSection.tsx`, `src/features/data/ui/FreshDatabaseSection/FreshDatabaseSection.tsx` (лише щоб компілювались із новими сигнатурами мутацій; поведінка UI не змінюється — її змінює Task 5)
- Test: `tests/unit/backup-container.test.ts`, Create: `tests/integration/data-ipc.test.ts`

**Interfaces:**
- Produces (contract):
  ```ts
  const suggestedDirectorySchema = z.string().max(4096).nullable();
  export const dataCreateBackupRequestSchema = z.strictObject({ suggestedDirectory: suggestedDirectorySchema });
  export const dataCreateDatabaseRequestSchema = z.strictObject({ createBackup: z.boolean(), suggestedDirectory: suggestedDirectorySchema });
  export const dataRestoreBackupRequestSchema = z.strictObject({ createBackup: z.boolean(), suggestedDirectory: suggestedDirectorySchema });
  ```
  `createBackup`, `createDatabase`, `restoreBackup` у `dataChannels` використовують ці схеми.
- Produces (infrastructure): `backupDialogDefaultPath(input: { readonly suggestedDirectory: string | null; readonly documentsDirectory: string; readonly now: Date }): string` — `join(dir, defaultBackupFileName(now))`, де `dir` = `suggestedDirectory`, якщо він непорожній, абсолютний і існує як тека (`statSync(...).isDirectory()` у `try`), інакше `documentsDirectory`.
- Produces (main): `ModuleContext['dialogs']['chooseBackupDestination']: (suggestedDirectory: string | null) => Promise<string | null>`.
- Produces (renderer api): `useCreateBackupMutation()` — `mutationFn(suggestedDirectory: string | null)`; `useCreateDatabaseMutation()` і `useRestoreBackupMutation()` — `mutationFn(request: { readonly createBackup: boolean; readonly suggestedDirectory: string | null })`.

- [ ] **Step 1: Тест чистої функції.** У `backup-container.test.ts` `describe('backupDialogDefaultPath')`: існуюча абсолютна тека (`mkdtempSync`) → шлях у ній з іменем `defaultBackupFileName(now)`; `null`, `''`, `'relative/dir'`, неіснуюча абсолютна тека → шлях у `documentsDirectory`.
- [ ] **Step 2: Тест IPC.** `tests/integration/data-ipc.test.ts` за зразком `excel-import-ipc.test.ts` (фейковий `handle`, фейковий `DataModule`): 
  - `restore-backup` з `{ createBackup: true, suggestedDirectory: '/копії' }` → `chooseBackupSource` викликано першим, далі `chooseBackupDestination('/копії')`, далі `replaceWorkingDatabase` з `{ kind: 'BACKUP_CONTAINER', containerPath, emergencyCopyDestinationPath: <обране> }`;
  - `restore-backup` з `createBackup: false` → `chooseBackupDestination` не викликано, `emergencyCopyDestinationPath: null`;
  - скасування вибору джерела або місця копії → `ok({ status: 'CANCELLED' })`, `replaceWorkingDatabase` не викликано;
  - `create-backup` з `{ suggestedDirectory: '/копії' }` → `chooseBackupDestination('/копії')`;
  - `create-database` з `createBackup: true` передає `suggestedDirectory` у `chooseBackupDestination`.
  Схеми каналів перевіряє окремий тест: `dataChannels.restoreBackup.request.safeParse({ createBackup: true, suggestedDirectory: null, extra: 1 }).success === false`.
- [ ] **Step 3: Запустити й побачити падіння.** Run: `pnpm vitest run tests/unit/backup-container.test.ts tests/integration/data-ipc.test.ts` — Expected: FAIL.
- [ ] **Step 4: Реалізувати контракт, функцію, діалог і `registerDataIpc`.** `composition-root.ts` будує `defaultPath` через `backupDialogDefaultPath({ suggestedDirectory, documentsDirectory: app.getPath('documents'), now: new Date() })`. `restoreBackup`: `withChosenPath(chooseBackupSource)` → якщо `createBackup`, вкладений `withChosenPath(() => chooseBackupDestination(suggestedDirectory))` → `replace(...)`.
- [ ] **Step 5: Оновити рендерер до нових сигнатур** у `data-api.ts`, `BackupSection`, `FreshDatabaseSection`: поки передається `suggestedDirectory: null`, а відновлення — `createBackup: false` (тимчасово; Task 5 підключає модалку). Між Task 2 і Task 5 відновлення не робить жодної копії — це очікуваний проміжний стан, не випускати реліз між ними.
- [ ] **Step 6: Запустити тести.** Та сама команда — Expected: PASS.
- [ ] **Step 7: Гейт і коміт.**
  ```bash
  pnpm typecheck && pnpm lint && pnpm test
  git add src/shared/data/contract.ts src/infrastructure/backup/backup-container.ts src/main src/features/data tests/unit/backup-container.test.ts tests/integration/data-ipc.test.ts
  git commit -m "feat(data): restore asks whether to copy first; dialogs open in the suggested folder"
  ```

### Task 3: Читач «чи є в базі записи користувача»

**Files:**
- Modify: `src/application/data/ports.ts` (новий порт)
- Create: `src/infrastructure/database/data/sqlite-user-record-presence.ts`
- Modify: `src/infrastructure/database/document-templates/seed-built-in-example-template.ts` (експортувати `BUILT_IN_TEMPLATE_ID`)
- Modify: `src/shared/data/contract.ts`, `src/main/modules/data.ts`
- Test: Create `tests/integration/user-record-presence.test.ts`; доповнити `tests/integration/data-ipc.test.ts`

**Interfaces:**
- Produces (application):
  ```ts
  /** Whether the working database holds anything the user could lose; the seeded example template does not count. */
  export interface UserRecordPresence {
    hasUserRecords(): Promise<Result<boolean, DataFailure>>;
  }
  ```
- Produces (contract): `export type UserRecordPresenceDto = { readonly hasUserRecords: boolean };` і канал `dataChannels.getUserRecordPresence` — `name: 'accounting:data:get-user-record-presence'`, `request: z.undefined()`.
- Produces (main): `DataModule['queries']['userRecordPresence']: () => Promise<Result<UserRecordPresenceDto, DataFailure>>`.

- [ ] **Step 1: Інтеграційні тести.** `user-record-presence.test.ts` на `openDatabase` + `createSchema` у тимчасовій теці:
  - `'a fresh database with only the built-in example template has no user records'` → `{ ok: true, value: false }`;
  - `'the built-in template counts as nothing even after it was renamed'` → `false`;
  - `it.each` по одному запису кожного виду, створеному штатними командами з `tests/support` (місце, відповідальна особа, книга через `createReferences`, статус і тип документа через `document-type-commands`, тип операції через `operation-type-commands`, картка через `create-inventory`, документ через `create-documents`, імпортований шаблон через `docx-fixture`) → `true`;
  - `'a storage failure is reported, not thrown'` — закрите з'єднання → `{ ok: false }` з кодом зберігання за зразком `data-integrity-reader.test.ts`.
- [ ] **Step 2: Запустити й побачити падіння.** Run: `pnpm vitest run tests/integration/user-record-presence.test.ts` — Expected: FAIL (модуль не існує).
- [ ] **Step 3: Реалізувати `SqliteUserRecordPresence`.** Читання через `readOrStorageFailure`. Таблиці беруться з `sqlite_master` (`type = 'table' AND name NOT LIKE 'sqlite_%'`) мінус явний набір `NOT_USER_RECORDS = new Set(['app_metadata', 'balances'])` — так нова таблиця в майбутньому автоматично рахується (помилка в бік зайвої пропозиції). Для кожної: `SELECT EXISTS (SELECT 1 FROM "<name>" LIMIT 1)`; для `document_templates` додатково `WHERE id <> ?` з `BUILT_IN_TEMPLATE_ID`. Ім'я таблиці походить лише з `sqlite_master`, не з вводу користувача. Якщо тест «свіжа база → false» покаже ще одну таблицю, що заповнюється в `createSchema`, вона додається в `NOT_USER_RECORDS` з коментарем, звідки рядок.
- [ ] **Step 4: Канал і модуль.** `registerDataIpc` реєструє `getUserRecordPresence` → `queries.userRecordPresence()`; доповнити `data-ipc.test.ts`: відповідь `{ hasUserRecords: true }` проходить без змін.
- [ ] **Step 5: Запустити тести.** Run: `pnpm vitest run tests/integration/user-record-presence.test.ts tests/integration/data-ipc.test.ts` — Expected: PASS.
- [ ] **Step 6: Гейт і коміт.**
  ```bash
  pnpm typecheck && pnpm lint && pnpm test
  git add src tests/integration/user-record-presence.test.ts tests/integration/data-ipc.test.ts
  git commit -m "feat(data): report whether the database holds user records"
  ```

### Task 4: Локальний стан нагадування і фіксація змін

**Files:**
- Create: `src/features/data/model/backup-reminder.ts`
- Create: `src/renderer/lib/mutation-meta.ts` (реєстрація типу `meta`)
- Modify: `src/renderer/app/App/App.tsx` (`MutationCache`)
- Modify: `src/features/data/api/data-api.ts` (фіксація копії й заміни, `meta`)
- Modify: `src/features/data/index.ts`
- Modify: кожна мутація, що не змінює базу (`meta: { changesData: false }`)

**Interfaces:**
- Produces (`features/data/model/backup-reminder.ts`):
  ```ts
  export type BackupReminderLedger = {
    readonly lastBackupAt: string | null;        // real backups only, for the modal text
    readonly countFrom: string | null;           // start of the term
    readonly hasUnsavedChanges: boolean;
    readonly snoozedUntil: string | null;
    readonly termDays: number;                   // 1..365, default 7
    readonly lastDirectory: string | null;
  };
  export type BackupReminderState =
    | { readonly status: 'HIDDEN' }
    | { readonly status: 'DUE'; readonly lastBackupAt: string | null };
  export function backupReminderState(ledger: BackupReminderLedger, now: Date): BackupReminderState;
  export function recordDataChange(now: Date): void;
  export function recordBackup(input: { readonly createdAt: string; readonly path: string }): void;
  export function recordDatabaseReplaced(input: { readonly now: Date; readonly copyPath: string | null }): void;
  export function snoozeBackupReminder(now: Date): void;
  export function setBackupReminderTermDays(days: number): void;
  export function useBackupReminderLedger(): BackupReminderLedger;
  export function useBackupReminderState(): BackupReminderState;   // re-evaluates every 5 minutes
  export const BACKUP_REMINDER_TERM_LIMITS = { min: 1, max: 365, default: 7 } as const;
  ```
- Produces (`renderer/lib/mutation-meta.ts`): `declare module '@tanstack/react-query' { interface Register { mutationMeta: { readonly changesData?: false } } }`.
- Produces (`features/data/index.ts`): додатково `recordDataChange`.
- Consumes: Task 2 — `BackupOutcomeDto`, `DatabaseReplacementOutcomeDto`.

- [ ] **Step 1: Реалізувати модуль стану.** Один ключ `localStorage` `'backup.reminder'`, значення — JSON, що розбирається `z.object(...)` через `safeParse`; невдача або відсутність → типовий стан (`termDays: 7`, решта `null`/`false`). Кожне читання й запис у `try`/`catch`: недоступне сховище → типовий стан, запис пропускається. Запис кидає `window.dispatchEvent(new Event('backup-reminder-change'))`; хук читає через `useSyncExternalStore` (як `use-column-visibility.ts`) і тікає раз на 5 хвилин локальним `useState` + `setInterval` в `useEffect`. Правила оновлення:
  - `recordDataChange`: `hasUnsavedChanges = true`; `countFrom ??= now`.
  - `recordBackup`: `lastBackupAt = countFrom = createdAt`; `hasUnsavedChanges = false`; `snoozedUntil = null`; `lastDirectory` = частина `path` до останнього `/` або `\`.
  - `recordDatabaseReplaced`: `countFrom = now`; `hasUnsavedChanges = false`; `snoozedUntil = null`; `lastDirectory` оновлюється з `copyPath`, якщо він є.
  - `snoozeBackupReminder`: `snoozedUntil = now + 24 h`.
  - `setBackupReminderTermDays`: ціле в межах `BACKUP_REMINDER_TERM_LIMITS`, інакше ігнор.
  - `backupReminderState`: `DUE`, якщо `hasUnsavedChanges && countFrom !== null && now − countFrom ≥ termDays × 24 h && !(snoozedUntil > now)`; інакше `HIDDEN`.
- [ ] **Step 2: Тип `meta` і `MutationCache`.** У `createRendererQueryClient` додати `mutationCache: new MutationCache({ onSuccess: (_data, _variables, _context, mutation) => { if (mutation.meta?.changesData !== false) recordDataChange(new Date()); } })`. `mutation-meta.ts` імпортується з `App.tsx` побічним імпортом типу або підключається через `tsconfig` include — що з двох вже прийнято в проєкті для `declare module`, те й брати.
- [ ] **Step 3: Позначити мутації без змін бази.** Пройти `grep -rn "useMutation(" src/features` і додати `meta: { changesData: false }` до кожної, чий канал не пише в базу. Мінімальний перелік зі специфікації: `excelImport.inspect`, `labels.generate`, `inventory.exportList` / `exportAsOf` / `exportTurnover` / `openExport`, `data.revealDatabase` / `createBackup` / `restoreBackup` / `createDatabase` / `relaunch`, `documentTemplates.openOriginal` / `inflect`, `generatedDocuments.open` / `saveAs`. Для кожної іншої мутації, де не очевидно, — прочитати її use case у `src/application`; якщо сумнів лишився, позначки не ставити (зайве нагадування нешкідливе).
- [ ] **Step 4: Фіксація копії й заміни в `data-api.ts`.** `useCreateBackupMutation`: `onSuccess(outcome)` → якщо `outcome.status === 'CREATED'`, `recordBackup({ createdAt: outcome.createdAt, path: outcome.path })`. `useRestoreBackupMutation` і `useCreateDatabaseMutation`: `onSuccess(outcome)` → якщо `outcome.status === 'REPLACED'`, `recordDatabaseReplaced({ now: new Date(), copyPath: outcome.emergencyCopy?.path ?? null })`. Мутації читають `useBackupReminderLedger().lastDirectory` і передають його як `suggestedDirectory` замість тимчасового `null` з Task 2.
- [ ] **Step 5: Гейт.** Run: `pnpm typecheck && pnpm lint && pnpm test` — Expected: усе чисто.
- [ ] **Step 6: Ручна перевірка (`pnpm start`).** У DevTools: (а) додати місце → `localStorage['backup.reminder']` має `hasUnsavedChanges: true` і `countFrom`; (б) «Показати в теці» стан не змінює; (в) створити копію на «Даних» → `hasUnsavedChanges: false`, `lastDirectory` = тека копії; наступна копія відкриває діалог у цій теці; (г) записати в ключ `'{'` і перезавантажити вікно — застосунок працює, стан типовий (Review Focus 1).
- [ ] **Step 7: Коміт.**
  ```bash
  git add src
  git commit -m "feat(data): remember changes and backups on this machine"
  ```

### Task 5: Спільна модалка, провайдер, `useBackupGuard`, екран «Дані»

**Files:**
- Create: `src/features/data/model/backup-guard-copy.ts`
- Create: `src/features/data/model/use-create-backup-action.ts`
- Create: `src/features/data/model/backup-guard.tsx` (контекст + хук)
- Create: `src/features/data/ui/BackupGuardProvider/BackupGuardProvider.tsx`, `index.ts`
- Create: `src/features/data/ui/BackupGuardModal/BackupGuardModal.tsx`, `index.ts`
- Create: `src/features/data/ui/BackupReminderTermField/BackupReminderTermField.tsx`, `index.ts`
- Modify: `src/features/data/ui/BackupSection/BackupSection.tsx`, `src/features/data/ui/FreshDatabaseSection/FreshDatabaseSection.tsx`
- Modify: `src/features/data/api/data-api.ts` (запит порожнечі)
- Modify: `src/features/data/index.ts`, `src/renderer/app/App/App.tsx`

**Interfaces:**
- Produces:
  ```ts
  export type BackupGuardReason = 'REMINDER' | 'EXCEL_IMPORT' | 'BALANCE_REBUILD' | 'NEW_DATABASE' | 'RESTORE';
  export type ExcelImportScale = { readonly newCards: number; readonly receipts: number; readonly writeOffs: number };
  export type BackupGuardRequest =
    | { readonly reason: 'REMINDER' }
    | { readonly reason: 'EXCEL_IMPORT'; readonly scale: ExcelImportScale; readonly run: () => Promise<void> }
    | { readonly reason: 'BALANCE_REBUILD'; readonly run: () => Promise<void> }
    | { readonly reason: 'NEW_DATABASE' | 'RESTORE'; readonly run: (choice: { readonly createBackup: boolean }) => Promise<void> };
  export type BackupGuardOutcome = 'DONE' | 'CANCELLED';
  /** Runs the action at once over an empty database, otherwise asks first; resolves when the user's choice has played out. */
  export function useBackupGuard(): { readonly guard: (request: BackupGuardRequest) => Promise<BackupGuardOutcome> };
  export function BackupGuardProvider(props: { readonly children: ReactNode }): JSX.Element;
  ```
  `useCreateBackupAction(): { readonly create: () => Promise<'CREATED' | 'CANCELLED' | 'FAILED'>; readonly isPending: boolean }` — єдине місце, що викликає `useCreateBackupMutation` і показує наявні повідомлення успіху/відмови (тексти переносяться з `BackupSection` без змін).
  `backupGuardCopy: Record<BackupGuardReason, { readonly title: string; readonly declineLabel: string; readonly body: … }>` — заголовки й підписи з таблиці специфікації: «Час зробити резервну копію» / «Відкласти на добу»; «Створити резервну копію перед імпортом?» / «Продовжити без копії»; «Створити резервну копію перед відновленням залишків?» / «Продовжити без копії»; «Створити резервну копію перед новою базою?» / «Ні, не потрібно»; «Створити резервну копію перед відновленням?» / «Ні, не потрібно». Кнопка підтвердження всюди «Так, обрати місце», скасування «Скасувати».
  `features/data/index.ts` додатково експортує `BackupGuardProvider`, `useBackupGuard`, типи `BackupGuardRequest`, `ExcelImportScale`.

- [ ] **Step 1: Запит порожнечі.** У `data-api.ts` `fetchUserRecordPresence(queryClient: QueryClient): Promise<boolean>` — `queryClient.fetchQuery({ queryKey: [...dataKeys.all, 'user-record-presence'], queryFn: …, staleTime: 0 })`; будь-яка помилка → `true`.
- [ ] **Step 2: Провайдер і модалка.** Провайдер тримає один стан `{ status: 'CLOSED' } | { status: 'OPEN'; request; resolve }` і рендерить `BackupGuardModal`. `guard(request)`: для `REMINDER` — одразу відкрити; інакше `fetchUserRecordPresence` → `false`: виконати `run` (з `{ createBackup: false }` для заміни) і повернути `'DONE'`; `true`: відкрити модалку. Наслідки кнопок (специфікація, «Наслідки кнопок»):
  - «Скасувати»/закриття → `'CANCELLED'`.
  - «ні»: `REMINDER` → `snoozeBackupReminder(new Date())`, `'CANCELLED'`; заміна → `run({ createBackup: false })`; інші → `run()`; далі `'DONE'`.
  - «Так, обрати місце»: заміна → `run({ createBackup: true })`, `'DONE'`; інші → `create()`; `'CREATED'` → `run()` (для `REMINDER` нічого), `'DONE'`; `'CANCELLED'` або `'FAILED'` → модалка закривається, `'CANCELLED'`.
  - Поки `run` або `create` триває, натиснута кнопка в стані `loading`, решта вимкнені; модалка закривається після завершення. Виняток із `run` прокидається до викликача `guard` (наявні обробники помилок лишаються в місці виклику).
  Тіло модалки: `REMINDER` — «Остання копія — N днів тому» або «Резервних копій на цьому комп'ютері ще не було», «Зміни відтоді не збережені в копії.», посилання «Змінити термін» на `/data`; `EXCEL_IMPORT` — масштаб («Нових карток: …, надходжень: …, списань: …») і «Скасувати імпорт можна лише відновленням резервної копії.»; `BALANCE_REBUILD` — «Залишки буде перебудовано з журналу операцій.»; `NEW_DATABASE` — теперішній текст; `RESTORE` — «Поточні дані буде замінено вмістом обраної копії. Повернутись до них можна лише з резервної копії.»
- [ ] **Step 3: Підключити провайдер** у `App.tsx` всередині `AntdApp`, зовні `BalanceRebuildProvider` (Task 6 використовує хук у ньому).
- [ ] **Step 4: Екран «Дані».** `BackupSection`: кнопка створення використовує `useCreateBackupAction`; `Popconfirm` відновлення прибирається — кнопка викликає `guard({ reason: 'RESTORE', run: ({ createBackup }) => restore(createBackup) })`, де `restore` — наявна логіка з `onReplacementFinished`. `FreshDatabaseSection`: власна `Modal` і `confirmOpen` прибираються; кнопка викликає `guard({ reason: 'NEW_DATABASE', run: ({ createBackup }) => createFreshDatabase(createBackup) })`. У секцію «Резервна копія» додати `BackupReminderTermField`: `InputNumber` (`min`/`max`/`precision={0}` з `BACKUP_REMINDER_TERM_LIMITS`), підпис «Нагадувати про копію, якщо її не робили», суфікс «днів», значення з `useBackupReminderLedger().termDays`, зміна → `setBackupReminderTermDays`.
- [ ] **Step 5: Гейт.** Run: `pnpm typecheck && pnpm lint && pnpm test` — Expected: усе чисто.
- [ ] **Step 6: Ручна перевірка (`pnpm start`) на копії бази.**
  - Нова порожня база → «Створити нову базу» не показує модалку; додати місце → модалка є.
  - «Відновити з копії» → модалка; «Так» → вибір файла, потім місце копії → після «Перезапустити» копія лежить в обраній теці, поруч із робочою базою нового `.pabak` немає; «Ні, не потрібно» → копії немає ніде; закриття будь-якого діалогу → база не змінена.
  - Пошкодити робочу базу неможливо в UI — Review Focus 3 перевіряється в Task 6 через відмову запису (обрати теку без права запису).
- [ ] **Step 7: Коміт.**
  ```bash
  git add src
  git commit -m "feat(data): one backup prompt before destructive actions"
  ```

### Task 6: Модалка перед імпортом з Excel і відновленням залишків

**Files:**
- Modify: `src/features/excel-import/pages/ImportPage/ImportPage.tsx:95-100`
- Modify: `src/renderer/lib/balance-rebuild/BalanceRebuildContext.tsx`
- Modify: `src/renderer/app/BalanceRebuildProvider/BalanceRebuildProvider.tsx`
- Modify: `src/features/home/pages/HomePage/HomePage.tsx:26-33`, `src/features/data/ui/IntegrityReportSection/IntegrityReportSection.tsx:65-72`

**Interfaces:**
- Consumes: Task 5 — `useBackupGuard`, `BackupGuardOutcome`, `ExcelImportScale`.
- Produces: `BalanceRebuildCapability['rebuild']: () => Promise<'REBUILT' | 'CANCELLED'>`.

- [ ] **Step 1: Імпорт.** `runImport` → `guard({ reason: 'EXCEL_IMPORT', scale: { newCards, receipts, writeOffs } з review.data.totals, run: async () => flow.finish(await commit.mutateAsync(importRequestOf(getValues()))) })`; наявний `try`/`failureToast` охоплює весь `guard`.
- [ ] **Step 2: Відновлення залишків.** `BalanceRebuildProvider.rebuild` загортає наявне тіло в `guard({ reason: 'BALANCE_REBUILD', run })` і повертає `'REBUILT'`, коли `guard` дав `'DONE'`, інакше `'CANCELLED'`. Обидва викликачі показують «Залишки відновлено з журналу» лише для `'REBUILT'`.
- [ ] **Step 3: Гейт.** Run: `pnpm typecheck && pnpm lint && pnpm test` — Expected: усе чисто.
- [ ] **Step 4: Ручна перевірка (`pnpm start`).**
  - Імпорт над порожньою базою — без модалки; над непорожньою — модалка з масштабом; «Так» → закрити діалог збереження → імпорт не виконано (Review Focus 2); «Так» → тека без права запису → повідомлення про відмову, імпорт не виконано (Review Focus 3); «Продовжити без копії» → імпорт виконано.
  - «Відновити залишки» з головної й з «Даних» → модалка; скасування → жодного «Залишки відновлено».
- [ ] **Step 5: Коміт.**
  ```bash
  git add src
  git commit -m "feat: offer a backup before Excel import and balance rebuild"
  ```

### Task 7: Значок нагадування в смузі вікна

**Files:**
- Create: `src/features/data/ui/BackupReminderBadge/BackupReminderBadge.tsx`, `BackupReminderBadge.module.css`, `index.ts`
- Modify: `src/features/data/index.ts` (експорт `BackupReminderBadge`)
- Modify: `src/renderer/app/WindowChrome/WindowChrome.tsx` (після `Typography.Text` розташування)

**Interfaces:**
- Consumes: Task 4 — `useBackupReminderState`; Task 5 — `useBackupGuard`.
- Produces: `BackupReminderBadge(): JSX.Element | null` — без пропсів.

- [ ] **Step 1: Компонент.** `null` для `HIDDEN`. Для `DUE` — `Button` (`size="small"`, `shape="round"`) з `WarningOutlined` і текстом «Резервна копія», `aria-label="Час зробити резервну копію"`, кольори з `theme.useToken()` (`colorWarningBg`, `colorWarningBorder`, `colorWarningText`) через `style`; натискання → `guard({ reason: 'REMINDER' })`. Обгортка зі свого CSS-модуля: `-webkit-app-region: no-drag`; `animation: pulse 1s ease-in-out 3` (масштаб 1 → 1.08 → 1); `@media (prefers-reduced-motion: reduce) { animation: none; }`. Анімація програється при кожній появі значка (компонент монтується заново після `HIDDEN`).
- [ ] **Step 2: Смуга вікна.** `WindowChrome` рендерить `<BackupReminderBadge />` одразу після напису розташування, у лівій групі.
- [ ] **Step 3: Гейт.** Run: `pnpm typecheck && pnpm lint && pnpm test` — Expected: усе чисто.
- [ ] **Step 4: Ручна перевірка (`pnpm start`).** Записати в `localStorage['backup.reminder']` стан із `hasUnsavedChanges: true`, `countFrom` 8 днів тому, `termDays: 7` → значок з'являється, тричі пульсує, далі статичний; з увімкненим «Зменшити рух» у системі — без пульсу; вікно перетягується за смугу, а значок натискається; «Відкласти на добу» ховає значок; змінити `countFrom` на «7 днів мінус 2 хвилини тому», не перезапускаючи, — значок з'являється протягом 5 хвилин (Review Focus 5); створити копію з модалки — значок зникає.
- [ ] **Step 5: Коміт.**
  ```bash
  git add src
  git commit -m "feat(data): backup reminder badge in the window chrome"
  ```

### Task 8: Документи, довідка й підсумкова перевірка

**Files:**
- Modify: `docs/spec.md` (§8.6, §8.8 «Імпорт з Excel», §10, §12 — рішення 152–155)
- Modify: `docs/architecture.md` («Копія не має стану», «Аварійна копія фіксує стан, а не здоровʼя», новий підрозділ про `MutationCache` і вибір A замість B)
- Modify: `docs/rules/renderer.md` §6e
- Modify: `docs/status.md`
- Modify: `src/features/help/model/chapters/data-and-backups.ts` (і `excel.ts`, якщо там описано запуск імпорту)

- [ ] **Step 1: Специфікація.** §8.6 — нагадування, термін (1–365, типово 7), відкладання на добу, модалка; §8.8 — пропозиція копії перед записом імпорту; §10 — крок 2 відновлення: «за згодою користувача створює копію поточної бази в обраному ним місці»; абзац про нову базу узгодити з відновленням; визначення порожньої бази. Рішення §12, нумерація з 152: (152) машинний стан нагадування в `localStorage`, база без стану; (153) модалка завжди перед масовими й руйнівними діями, крім порожньої бази; навчальний шаблон не рахується; (154) відновлення без обов'язкової автоматичної копії; (155) значок у смузі вікна, три пульси, без безперервного блимання. Специфікація пишеться в теперішньому часі, без історії (`CLAUDE.md`).
- [ ] **Step 2: Архітектура й правила.** У «Копія не має стану» — база лишається без стану; нагадування — стан машини в рендерері, з причиною (рішення 79 не порушено). Аварійна копія — лише за вибором, шлях від користувача; рішення 83 чинне. Новий підрозділ: один `MutationCache.onSuccess` з `meta.changesData`, чому не подія з `SqliteTransactionRunner` і не лічильник у базі. `renderer.md` §6e: смуга несе три речі — стрілки, напис, значок нагадування (власник — фіча `data`, рендерить лише `WindowChrome`).
- [ ] **Step 3: Довідка й статус.** Тема довідки «Дані й резервні копії»: нагадування, термін, модалка; тема відновлення — без автоматичної аварійної копії. `status.md` — рядок §8.6 і чек-лист.
- [ ] **Step 4: Підсумковий гейт і чек-лист `CLAUDE.md`.** Run: `pnpm typecheck && pnpm lint && pnpm test` — Expected: усе чисто. Пройти 16 пунктів «Before marking a step complete»; особливо: 2 (новий канал перевіряє відправника), 3 (імпорт лише через `features/data/index.ts`), 15 (модульних змінних немає; модалка й копія не дублюються), 16 (інтерфейсні коментарі).
- [ ] **Step 5: Коміт.**
  ```bash
  git add docs src/features/help
  git commit -m "docs: backup reminder and backup prompt before destructive actions"
  ```
