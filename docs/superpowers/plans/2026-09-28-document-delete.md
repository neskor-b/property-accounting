# Видалення документа без операцій — план

> **Для виконавця:** задачі виконуються по черзі, кожна — TDD там, де є бекенд. Після кожної задачі — `pnpm typecheck && pnpm lint`; після задач 1–3 ще й `pnpm test`. Перед задачею 1 прочитати `docs/rules/backend.md`, перед задачею 4 — `docs/rules/renderer.md` (скіл `renderer-ui`).

**Мета.** Документ, створений помилково, досі не можна прибрати: він висить на головній («Підписані без проведення» тощо). Дати змогу видалити документ, на який не посилається жодна операція.

**Погоджені правила (брейншторм 28.09.2026).**

1. Документ видаляється, лише якщо на нього не посилається **жодна операція — ні проведена, ні чернетка**. Чернетка теж блокує: тихо відірвати її від підстави означало б змінити її зміст. Відмова — типізована, код `DOCUMENT_HAS_OPERATIONS`, з кількістю операцій.
2. Зв'язки з іншими документами (`document_links`, в обидва боки) знімаються **в тій самій транзакції**, що й видалення. Позначки прибирає наявний `ON DELETE CASCADE` (`document_tags`).
3. Правило (1) — в `application` (`ManageDocuments.delete`). Зовнішній ключ `operations.document_id` без каскаду лишається страховкою: якщо він спрацює, адаптер перекладає `FOREIGN KEY constraint failed` у ту саму `DOCUMENT_HAS_OPERATIONS`, а не в `STORAGE_FAILURE`.
4. На картці — окрема небезпечна зона внизу, як «Видалення чернетки» на картці операції. Якщо є операції, кнопка неактивна з поясненням.

**Поза межами:** каскадне видалення операцій разом із документом; видалення документа, пов'язаного з операцією через будь-що, крім `operations.document_id` (іншого зв'язку немає); м'яке видалення / кошик.

**Архітектура.** `DocumentRepository` отримує `delete(id)` і `countReferencingOperations(id)`. Сусідні записувальні методи адаптера (`create`, `update`) вже тримають власну `sqlite.transaction(...).immediate()` — `delete` іде тим самим шляхом (зв'язки + документ атомарно), щоб не вводити в цю одну задачу `TransactionRunner` для документів. Новий канал `accounting:documents:delete` з `z.strictObject({ id })`, перевіркою відправника, контрактом і preload-методом за зразком `documentSetSigned`.

---

## Задача 1. Порт і адаптер

**Файли:** `src/application/ports/catalog-repositories.ts`, `src/infrastructure/database/sqlite-catalog-repositories.ts`, тест — `tests/integration/catalog-services.test.ts` (або новий `tests/integration/document-delete.test.ts`, якщо той розростеться).

- [ ] До `DocumentCatalogError` додати код `'DOCUMENT_HAS_OPERATIONS'` з полем `operationCount: number` (окремим членом union, як `RecordNotFoundError`).
- [ ] До `DocumentRepository` додати:
  - `countReferencingOperations(id: string): Promise<number>` — `SELECT COUNT(*) FROM operations WHERE document_id = ?` (чернетки й проведені разом);
  - `delete(id: string): Promise<Result<void, DocumentCatalogError>>`.
- [ ] Інтеграційні тести (червоні) на реальній SQLite зі `tests/support/seed-configuration.ts`:
  - документ без операцій, із двома зв'язками (він джерело одного й ціль другого) і двома позначками → `ok`; у `documents`, `document_links`, `document_tags` про нього нічого не лишилось; другий документ зв'язку цілий;
  - неіснуючий `id` → `CATALOG_RECORD_NOT_FOUND` / `DOCUMENT`;
  - документ, на який посилається чернетка, викликаний напряму через адаптер → `DOCUMENT_HAS_OPERATIONS` (страховка FK), документ і зв'язки на місці.
- [ ] Реалізувати `delete` в `SqliteDocumentRepository`: одна `this.sqlite.transaction(() => { ... }).immediate()` — перевірка існування (`readDocument`), `DELETE FROM document_links WHERE source_document_id = ? OR target_document_id = ?`, `DELETE FROM documents WHERE id = ?`. `catch`: повідомлення з `FOREIGN KEY constraint failed` → `DOCUMENT_HAS_OPERATIONS` (кількість дочитати `countReferencingOperations` поза транзакцією), решта → наявний `storageFailure()`.
- [ ] Тести зелені.

## Задача 2. Use case

**Файли:** `src/application/use-cases/documents/manage-documents.ts`, `tests/unit/documents.test.ts`.

- [ ] Юніт-тести (червоні) на фейковому репозиторії:
  - 0 операцій → викликає `repository.delete`, повертає `ok`;
  - 1 чернетка → `DOCUMENT_HAS_OPERATIONS`, `operationCount: 1`, `repository.delete` **не** викликано;
  - 2 операції (чернетка + проведена) → `operationCount: 2`;
  - неіснуючий документ → `CATALOG_RECORD_NOT_FOUND` (через `getCard`/`documentNotFound`, як в `update`).
- [ ] `ManageDocuments.delete(id)`: `getCard` → не знайдено → `documentNotFound`; `countReferencingOperations` > 0 → `err({ code: 'DOCUMENT_HAS_OPERATIONS', message: 'Документ є підставою операцій — спершу видаліть їх або змініть підставу', operationCount })`; інакше `repository.delete(id)`. JSDoc — одне речення, чому чернетка теж блокує (правило 1).
- [ ] Тести зелені.

## Задача 3. Канал IPC, контракт, preload

**Файли:** `src/shared/ipc/channels.ts`, `src/shared/schemas.ts`, `src/shared/contracts.ts`, `src/main/register-ipc.ts`, `src/preload/accounting-api.ts`, `tests/integration/ipc-handlers.test.ts`.

- [ ] `documentDelete: 'accounting:documents:delete'` у реєстрі каналів.
- [ ] Схема запиту `documentDeleteRequestSchema = z.strictObject({ id: <та сама схема id, що в documentSignedRequestSchema> })`.
- [ ] Контракт: `documents.delete(request: DocumentDeleteRequest): Promise<Result<void>>`; серіалізована помилка несе `operationCount` (перевірити, як `mapValue`/мапінг помилок передає додаткові поля — за зразком `RecordNotFoundError`).
- [ ] `register-ipc.ts`: додати `'delete'` до `Pick<ManageDocuments, ...>` у `IpcServices`, зареєструвати канал поруч із `documentSetSigned` через `command(ipcChannels.documentDelete)`.
- [ ] Preload: `delete: (request) => call(ipcChannels.documentDelete, request)`.
- [ ] Тест у `ipc-handlers.test.ts` за зразком сусідніх: канал викликає `documents.delete`, відкидає зайве поле (`strictObject`) і чужого відправника.
- [ ] Повний гейт: `pnpm typecheck && pnpm lint && pnpm test`.

## Задача 4. Картка документа

**Файли:** `src/features/documents/api/document-api.ts`, `src/features/documents/pages/DocumentCardPage/DocumentCardPage.tsx` (+ `DocumentCardPage.module.css`, якщо потрібна небезпечна зона — стилі скопіювати з підходу `OperationCardPage.module.css`, **не** імпортувати чужий модуль).

- [ ] `useDocumentDeleteMutation(documentId)`: викликає `window.accountingApi.documents.delete({ id })`; `onSuccess` — `removeQueries` для `documentKeys.detail(documentId)` + інвалідація `documentKeys.lists()`, `documentKeys.summaries()` і `invalidateHome` (не `invalidateDocument`, щоб не перезапитувати щойно видалену картку). Якщо фіча `data` показує звіт цілісності з документами — додати `invalidateDataIntegrity` через її `index.ts`.
- [ ] Небезпечна зона внизу картки, після `DocumentCardTabs`:
  - заголовок «Видалення документа», підпис другорядним текстом;
  - `document.linkedOperations.length > 0` → кнопка `danger` неактивна, підпис: «Документ є підставою N операцій. Щоб видалити його, спершу видаліть ці операції або змініть у них підставу.» (відмінок — `format-ukrainian-count.ts`);
  - інакше `Popconfirm` «Видалити документ?», опис: «Документ зникне з реєстру й головної. Буде знято зв'язки з іншими документами: N.» (рядок про зв'язки — лише коли `linkedDocuments.length > 0`), `okText="Видалити"`, `okButtonProps={{ danger: true }}`.
- [ ] Після успіху — `navigate({ to: '/documents' })`, `notification.success` «Документ видалено». Помилка — наявний `failureNotification(error, 'Не вдалося видалити документ')` (відмова `DOCUMENT_HAS_OPERATIONS` можлива, якщо картка застаріла, — повідомлення з main показується як є).
- [ ] Ручна перевірка в `pnpm start`:
  1. створити документ без операцій, позначити «підписано» → він на головній у «Підписані без проведення»;
  2. зв'язати його з іншим документом, додати позначку;
  3. видалити з картки → перехід на список, документа немає ні в списку, ні на головній; у пов'язаного документа зв'язок зник;
  4. документ із чернеткою операції → кнопка неактивна з поясненням;
  5. видалити чернетку → на картці документа кнопка стала активною (інвалідація спрацювала).

## Задача 5. Документація

- [ ] `docs/spec.md` §7.3 — після рядка про чернетки додати: «Документ, на який не посилається жодна операція — ні проведена, ні чернетка, — видаляється підтверджувальною дією разом зі своїми зв'язками з іншими документами й позначками. Документ, що є підставою хоча б однієї операції, не видаляється.»
- [ ] `docs/spec.md` §8.4 (екран документів) — якщо там перелічено дії картки, додати видалення як окрему небезпечну дію.
- [ ] `docs/status.md` — рядок у таблиці бекенду (§7.3 видалення документа — готово, `ManageDocuments.delete`, канал `accounting:documents:delete`), оновити кількість каналів IPC в абзаці §1 (50 → 51) і дату звірки та рахунок тестів у шапці.
- [ ] Рев'ю за чек-листом «Before marking a step complete» з `CLAUDE.md` (пункти 1, 2, 3, 6, 11, 14 — найімовірніші тут).
- [ ] Гейт `pnpm typecheck && pnpm lint && pnpm test` чистий → коміт.
- [ ] План виконано → видалити цей файл окремим комітом (виконані плани не архівуються).
