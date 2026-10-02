# Ролі осіб і майна в шаблонах — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ролі («Здав», «Прийняв», «Що передається») групують поля шаблону навколо однієї особи чи одиниці майна; налаштування полів переїжджає на окрему сторінку, а на формі генерації кожна роль обирається один раз і заповнює всі свої поля.

**Architecture:** Нові таблиці ролей і прив'язок полів додаються сумісно, без підняття `SCHEMA_STAMP`; наявні шаблони доповнюються ролями на старті. Правила ролей — чисті функції в `domain/document-templates/template-role.ts`; керування ролями — новий use case `ManageTemplateRoles`, прив'язка — розширений `ManageDocumentTemplates.setFieldKind`. Рендерер отримує сторінку `/setup`, картку ролей на формі генерації й колонки ролей у списках; кнопки біля полів зникають.

**Tech Stack:** Electron, TypeScript, better-sqlite3, Zod, Vitest; React 19, Ant Design 6, TanStack Router/Query, React Hook Form.

**Spec:** `docs/superpowers/specs/2026-10-02-template-roles-design.md` (далі «Д§N»).

## Global Constraints

- Гілка `feat/template-roles`. Попередній план шаблонів видалено разом із додаванням цього (рішення користувача 02.10: код готовий, ручне приймання лишається пунктом у `docs/status.md`).
- Перед кодом у зоні — `docs/rules/backend.md` або `docs/rules/renderer.md` / скіл `renderer-ui`.
- Гейт після кожної задачі: `pnpm typecheck && pnpm lint && pnpm test`, усі три чисті.
- Рівень строгості 2 (`application/use-cases/document-templates/*`): use case + репозиторій, одна транзакція на операцію, типізований `Result`.
- Кожен новий канал: префікс `accounting:document-templates:`, `z.strictObject`, перевірка відправника (через наявний `register`), контракт у `shared/contracts.ts`, метод у preload.
- `SCHEMA_STAMP` не змінюється; нові таблиці — `CREATE TABLE IF NOT EXISTS` у `documentTemplateTables`.
- Назва ролі: після `trim()` 1–100 символів, унікальна в (шаблон, область) за `toLocaleLowerCase('uk-UA')`.
- Вид ролі незмінний. Порядок ролей — `created_at, rowid`.
- Тексти помилок (дослівно): `TEMPLATE_ROLE_NAME_INVALID` «Назва ролі має містити від 1 до 100 символів»; `TEMPLATE_ROLE_NAME_TAKEN` «Роль з такою назвою вже є»; `TEMPLATE_ROLE_NOT_FOUND` «Роль не знайдено»; `TEMPLATE_ROLE_KIND_MISMATCH` «Роль не підходить до типу поля»; `TEMPLATE_ROLE_SCOPE_MISMATCH` «Роль належить іншій частині шаблону»; `TEMPLATE_FIELD_ROLE_REQUIRED` «Для цього типу поля потрібна роль».
- Значення форми лишаються текстом; вибір ролі не потрапляє в `toGenerationValues` і не зберігається.
- Рендерер без автотестів: TypeScript, ESLint, ручна перевірка.

## Review Focus

1. **Шаблон, у якому особове поле і список мають однакову назву області чи збіг назв ролей при доповненні** (два особові поля `ПІБ` поза списком і в списку, поле з назвою «Майно» поряд з майновими полями) — доповнення дає унікальні назви в кожній області (« 2», « 3»). Тест — Задача 3 (`suffixes a role name already taken in the scope`).
2. **Видалення ролі, до полів якої прив'язані відмінок і реквізит** — поля стають «Текст», відмінок і прив'язка до реквізиту зникають, інші ролі не зачеплені. Тест — Задача 4 (`deleting a role turns its fields into text and drops their case and attribute`).
3. **Зміна типу поля з особи на майно з тією ж роллю** — відмова `TEMPLATE_ROLE_KIND_MISMATCH`, нічого не записано. Тест — Задача 4 (`rejects a role of another kind and writes nothing`).
4. **Ручна правка, а потім вибір іншої особи для ролі** — підтвердження перезапису; без правок — мовчки; перше заповнення поля з текстом зі «Сформувати ще раз» теж вважається ручним текстом. Ручна перевірка — Задача 8, крок 6.
5. **Переставляння рядків списку після вибору ролі в рядку** — вибір їде разом із рядком (зберігається в стані рядка, а не за індексом). Ручна перевірка — Задача 9, крок 5.

---

### Task 1: Домен ролей

**Files:**
- Create: `src/domain/document-templates/template-role.ts`
- Modify: `src/domain/document-templates/index.ts` (реекспорт)
- Test: `tests/unit/document-template-roles.test.ts`

**Interfaces:**
- Produces:
  - `type TemplateRoleKind = 'PERSON' | 'INVENTORY'`
  - `type TemplateRole = { id: string; list: string | null; name: string; kind: TemplateRoleKind }`
  - `type TemplateFieldRoleSetting = TemplateFieldAddress & { roleId: string }`
  - `type TemplateRoleFailure` — union шести помилок з Global Constraints (`{ code; message }` з літеральними `message`)
  - `templateRoleName(raw: string): Result<string, TemplateRoleFailure>` — обрізана назва або `TEMPLATE_ROLE_NAME_INVALID`
  - `roleNameTaken(input: { roles: readonly TemplateRole[]; list: string | null; name: string; exceptId?: string }): boolean`
  - `roleKindForFieldKind(kind: TemplateFieldKind): TemplateRoleKind | null` — `RESPONSIBLE_PERSON`, `PERSON_ATTRIBUTE` → `PERSON`; `INVENTORY_*` → `INVENTORY`; решта → `null`
  - `checkFieldRole(input: { address: TemplateFieldAddress; fieldKind: TemplateFieldKind; role: TemplateRole }): Result<void, TemplateRoleFailure>`

- [ ] **Step 1: Написати тести, що падають**

```ts
describe('template roles', () => {
  it('trims a role name and accepts 1..100 characters', () => {
    expect(templateRoleName('  Здав ')).toEqual({ ok: true, value: 'Здав' });
    expect(templateRoleName('я'.repeat(100)).ok).toBe(true);
  });
  it('rejects an empty or a 101-character role name', () => {
    for (const raw of ['   ', 'я'.repeat(101)]) {
      expect(templateRoleName(raw)).toEqual({ ok: false, error: { code: 'TEMPLATE_ROLE_NAME_INVALID', message: 'Назва ролі має містити від 1 до 100 символів' } });
    }
  });
  it('finds a taken name case-insensitively within one scope only', () => {
    const roles = [{ id: 'r1', list: null, name: 'Здав', kind: 'PERSON' as const }];
    expect(roleNameTaken({ roles, list: null, name: 'ЗДАВ' })).toBe(true);
    expect(roleNameTaken({ roles, list: 'Позиції', name: 'Здав' })).toBe(false);
    expect(roleNameTaken({ roles, list: null, name: 'здав', exceptId: 'r1' })).toBe(false);
  });
  it('maps field kinds to role kinds', () => {
    expect(roleKindForFieldKind('RESPONSIBLE_PERSON')).toBe('PERSON');
    expect(roleKindForFieldKind('PERSON_ATTRIBUTE')).toBe('PERSON');
    expect(roleKindForFieldKind('INVENTORY_PRICE')).toBe('INVENTORY');
    expect(roleKindForFieldKind('DATE')).toBeNull();
    expect(roleKindForFieldKind('TEXT')).toBeNull();
  });
  it('rejects a role of another kind', () => {
    const role = { id: 'r1', list: null, name: 'Майно', kind: 'INVENTORY' as const };
    expect(checkFieldRole({ address: { list: null, name: 'ПІБ' }, fieldKind: 'RESPONSIBLE_PERSON', role }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_ROLE_KIND_MISMATCH' } });
  });
  it('rejects a role of another scope', () => {
    const role = { id: 'r1', list: 'Позиції', name: 'Здав', kind: 'PERSON' as const };
    expect(checkFieldRole({ address: { list: null, name: 'ПІБ' }, fieldKind: 'RESPONSIBLE_PERSON', role }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_ROLE_SCOPE_MISMATCH' } });
  });
  it('rejects a role for a kind that takes none', () => {
    const role = { id: 'r1', list: null, name: 'Здав', kind: 'PERSON' as const };
    expect(checkFieldRole({ address: { list: null, name: 'Дата' }, fieldKind: 'DATE', role }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_ROLE_KIND_MISMATCH' } });
  });
});
```

- [ ] **Step 2: Запустити — падає**

Run: `pnpm vitest run tests/unit/document-template-roles.test.ts` → FAIL (модуль не існує).

- [ ] **Step 3: Реалізувати `template-role.ts` за інтерфейсами вище; реекспорт з `index.ts`**

- [ ] **Step 4: Тест проходить, гейт чистий, коміт**

```bash
git add src/domain/document-templates tests/unit/document-template-roles.test.ts
git commit -m "feat(document-templates): template role rules"
```

### Task 2: Таблиці й репозиторій ролей

**Files:**
- Modify: `src/infrastructure/database/create-schema.ts` (до `documentTemplateTables` — обидві таблиці з Д§6 дослівно)
- Modify: `src/application/ports/document-template-repository.ts`
- Modify: `src/infrastructure/database/sqlite-document-template-repository.ts`
- Test: `tests/integration/document-template-repositories.test.ts`, `tests/integration/database-schema.test.ts`

**Interfaces:**
- Consumes: `TemplateRole`, `TemplateRoleKind`, `TemplateFieldRoleSetting` (Task 1).
- Produces (у `DocumentTemplateRepository<Transaction>`):
  - `listRoles(input: { transaction; templateId: string }): readonly TemplateRole[]` — у порядку створення
  - `insertRole(input: { transaction; templateId: string; list: string | null; name: string; kind: TemplateRoleKind }): TemplateRole` — id створює `system.createId`
  - `renameRole(input: { transaction; roleId: string; name: string }): void`
  - `deleteRole(input: { transaction; roleId: string }): void` — прив'язки зникають каскадом
  - `listFieldRoles(input: { transaction; templateId: string }): readonly TemplateFieldRoleSetting[]`
  - `saveFieldRole(input: { transaction; templateId: string; address: TemplateFieldAddress; roleId: string | null }): void` — `null` видаляє прив'язку

- [ ] **Step 1: Тести, що падають** (у `document-template-repositories.test.ts`)

```ts
it('inserts, lists in creation order, renames and deletes roles', ...);
// insertRole двічі → listRoles повертає [Здав, Прийняв] з list null і kind PERSON;
// renameRole → нова назва; deleteRole → listRoles без неї.
it('saves, replaces and clears a field role', ...);
// saveFieldRole(r1) → [{ list: null, name: 'ПІБ', roleId: 'r1' }]; saveFieldRole(r2) → roleId 'r2'; saveFieldRole(null) → [].
it('drops field roles with their role', ...);
// saveFieldRole(r1); deleteRole(r1) → listFieldRoles порожній.
it('rejects a second role with the same folded name in one scope', ...);
// insertRole('Здав') і insertRole('ЗДАВ') в одній області → throw; в області 'Позиції' → ok.
```

У `database-schema.test.ts`:

```ts
it('deletes roles and field roles with their template', ...);
it('rejects an unknown role kind', ...); // INSERT kind 'OTHER' → throw
```

і доповнити наявний `adds document template tables to an existing stamped database` перевіркою, що `document_template_roles` і `document_template_field_roles` з'явились.

- [ ] **Step 2: Запустити — падає.** `pnpm vitest run tests/integration/document-template-repositories.test.ts tests/integration/database-schema.test.ts`

- [ ] **Step 3: Схема + порт + SQLite-реалізація.** `name_folded` = `name.toLocaleLowerCase('uk-UA')`, пише репозиторій.

- [ ] **Step 4: Тести проходять, гейт, коміт** `feat(document-templates): store template roles`

### Task 3: Доповнення наявних шаблонів ролями

**Files:**
- Create: `src/infrastructure/database/backfill-template-roles.ts`
- Modify: `src/infrastructure/database/create-schema.ts` (виклик у гілці `stamp === SCHEMA_STAMP` після `exec`)
- Test: `tests/integration/template-roles-backfill.test.ts`

**Interfaces:**
- Produces: `backfillTemplateRoles(input: { sqlite: BetterSqlite3.Database; createId: () => string; now: () => string }): void` — одна транзакція; `createSchema` передає `randomUUID` і `() => new Date().toISOString()`.

Алгоритм (Д§3.4), на кожен шаблон і кожну область (`list_name`):
1. Особові поля без ролі (рядки `document_template_field_kinds` з `RESPONSIBLE_PERSON` і всі `document_template_person_attribute_fields`, яких немає в `document_template_field_roles`) — по ролі `PERSON` на поле, назва = назва поля.
2. Майнові поля без ролі (`INVENTORY_*`) — одна роль `INVENTORY` «Майно» на область, усі ці поля до неї.
3. Зайнята назва в області (з урахуванням уже створених) → « 2», « 3»… до вільної.

- [ ] **Step 1: Тести, що падають**

```ts
it('gives every unbound person field its own role named after the field', ...);
it('binds every unbound inventory field of a scope to one role «Майно»', ...);
// два майнові поля поза списком і одне в «Позиції» → дві ролі «Майно» (list null і 'Позиції').
it('suffixes a role name already taken in the scope', ...);
// наявна роль «ПІБ» (insert напряму) + незв'язане поле «ПІБ» → нова роль «ПІБ 2».
it('leaves bound fields and text fields alone', ...);
it('changes nothing when run twice', ...);
// другий виклик → кількість рядків обох таблиць та сама.
```

Дані засіваються SQL-вставками в `document_templates` і таблиці налаштувань (байти шаблону не читаються).

- [ ] **Step 2: Падає.** `pnpm vitest run tests/integration/template-roles-backfill.test.ts`
- [ ] **Step 3: Реалізувати й викликати з `createSchema`.**
- [ ] **Step 4: Проходить, гейт, коміт** `feat(document-templates): give existing templates their roles`

### Task 4: Use cases — керування ролями й прив'язка поля

**Files:**
- Create: `src/application/use-cases/document-templates/manage-template-roles.ts`
- Modify: `src/application/use-cases/document-templates/manage-document-templates.ts` (`get`, `setFieldKind`, `TemplateFailure`)
- Test: `tests/integration/document-templates-flow.test.ts`

**Interfaces:**
- Consumes: Task 1, Task 2.
- Produces:
  - `type TemplateFieldRoleChoice = { roleId: string } | { newRoleName: string }`
  - `TemplateFailure` розширено `TemplateRoleFailure`
  - `ManageDocumentTemplates.get(id)` додатково повертає `roles: readonly TemplateRole[]` і `fieldRoles: readonly TemplateFieldRoleSetting[]`
  - `ManageDocumentTemplates.setFieldKind(input: { templateId; list; name; kind; attributeId; role: TemplateFieldRoleChoice | null })`:
    - `roleKindForFieldKind(kind) === null` → `role` має бути `null`, прив'язка видаляється;
    - інакше `role === null` → `TEMPLATE_FIELD_ROLE_REQUIRED`; `roleId` → роль шаблону або `TEMPLATE_ROLE_NOT_FOUND`, далі `checkFieldRole`; `newRoleName` → `templateRoleName`, `roleNameTaken` → `TEMPLATE_ROLE_NAME_TAKEN`, `insertRole` з видом `roleKindForFieldKind(kind)` і областю поля;
    - потім `saveFieldKind`, `saveFieldRole`, скидання відмінку як зараз. Усе в одній транзакції.
  - `class ManageTemplateRoles<Transaction>(transactions, repository, engine)`:
    - `create(input: { templateId: string; list: string | null; name: string; kind: TemplateRoleKind }): Promise<Result<TemplateRole, TemplateFailure>>` — область має існувати у формі шаблону (`list` — назва списку з форми), інакше `TEMPLATE_FIELD_NOT_FOUND`
    - `rename(input: { templateId: string; roleId: string; name: string }): Promise<Result<void, TemplateFailure>>`
    - `delete(input: { templateId: string; roleId: string }): Promise<Result<void, TemplateFailure>>` — поля ролі: `saveFieldKind(TEXT)`, `saveFieldCase(NOMINATIVE)`, потім `deleteRole`

- [ ] **Step 1: Тести, що падають** (у `document-templates-flow.test.ts`; `flow()` отримує `roles: new ManageTemplateRoles(...)`)

```ts
it('creates a person role and binds two fields to it', ...);
// create Здав → setFieldKind ПІБ RESPONSIBLE_PERSON {roleId} і Звання PERSON_ATTRIBUTE {roleId} → get().fieldRoles обидва з roleId.
it('creates a role from newRoleName in the scope of the field', ...);
// поле колонки 'Позиції' + { newRoleName: 'Особа рядка' } → roles містить { list: 'Позиції', kind: 'PERSON' }.
it('requires a role for person and inventory kinds', ...);          // TEMPLATE_FIELD_ROLE_REQUIRED
it('rejects a role of another kind and writes nothing', ...);        // INVENTORY_NAME з PERSON-роллю → KIND_MISMATCH; fieldKinds без змін
it('rejects a role of another scope', ...);                          // SCOPE_MISMATCH
it('rejects an unknown role', ...);                                  // TEMPLATE_ROLE_NOT_FOUND
it('rejects a taken newRoleName', ...);                              // TEMPLATE_ROLE_NAME_TAKEN
it('changing a person field to DATE drops its role', ...);
it('renames a role and rejects a taken or invalid name', ...);
it('deleting a role turns its fields into text and drops their case and attribute', ...);
// Здав: ПІБ (DATIVE) + Звання (PERSON_ATTRIBUTE, DATIVE); Прийняв: ПІБ_2 → delete Здав →
// fieldKinds без ПІБ і Звання, fieldCases без них, fieldRoles лише ПІБ_2.
it('rejects a role in a list the template does not have', ...);      // TEMPLATE_FIELD_NOT_FOUND
```

Наявні тести `setFieldKind` у файлі оновити: особові й майнові типи отримують `role: { newRoleName: ... }`, решта — `role: null`.

- [ ] **Step 2: Падає.** `pnpm vitest run tests/integration/document-templates-flow.test.ts`
- [ ] **Step 3: Реалізувати.** Спільне «знайти шаблон і прочитати форму» — приватний метод кожного класу (як `readForm` зараз); не виносити в спільний модуль.
- [ ] **Step 4: Проходить, гейт, коміт** `feat(document-templates): manage template roles`

### Task 5: IPC, контракти, preload, композиція

**Files:**
- Modify: `src/shared/ipc/channels.ts`, `src/shared/schemas.ts`, `src/shared/contracts.ts`, `src/preload/accounting-api.ts`, `src/main/register-document-template-ipc.ts`, `src/main/register-ipc.ts` (`IpcServices.templateRoles`), `src/main/composition-root.ts`
- Test: `tests/integration/ipc-handlers.test.ts`

**Interfaces:**
- Produces:
  - Канали: `documentTemplateCreateRole: 'accounting:document-templates:create-role'`, `documentTemplateRenameRole: '…:rename-role'`, `documentTemplateDeleteRole: '…:delete-role'`.
  - Схеми: `documentTemplateCreateRoleRequestSchema = z.strictObject({ id, list: z.string().min(1).nullable(), name: z.string(), kind: z.enum(['PERSON','INVENTORY']) })`; `…RenameRole… = { id, roleId: identifierSchema, name: z.string() }`; `…DeleteRole… = { id, roleId }`. `documentTemplateSetFieldKindRequestSchema` отримує `role: z.union([z.strictObject({ roleId: identifierSchema }), z.strictObject({ newRoleName: z.string() })]).nullable()`; `superRefine` додатково: `role !== null` тоді й лише тоді, коли тип особовий або майновий.
  - DTO: `TemplateRoleDto = { readonly id: string; readonly list: string | null; readonly name: string; readonly kind: 'PERSON' | 'INVENTORY' }`, `TemplateFieldRoleDto = { readonly list: string | null; readonly name: string; readonly roleId: string }`; `DocumentTemplateDetailsDto` + `roles`, `fieldRoles`.
  - `AccountingApi.documentTemplates`: `createRole(request: { id; list; name; kind }): Promise<Result<TemplateRoleDto>>`, `renameRole(request: { id; roleId; name }): Promise<Result<void>>`, `deleteRole(request: { id; roleId }): Promise<Result<void>>`; `setFieldKind` request + `role`.

- [ ] **Step 1: Тести, що падають** — за наявними зразками в `ipc-handlers.test.ts`:
  - три нові канали в переліку зареєстрованих (рядок ~117) і в таблиці «channel → service method» (рядок ~248);
  - `rejects malformed set-field-kind requests` доповнити: `role` для `DATE` → відмова; `role: null` для `RESPONSIBLE_PERSON` → відмова; `role: { roleId: 'r1', extra: 1 }` → відмова;
  - `rejects malformed create-role requests`: `kind: 'OTHER'`, зайвий ключ;
  - перелік ключів preload (рядок ~489) з `createRole`, `renameRole`, `deleteRole`;
  - preload-виклики (рядок ~916) для трьох методів.
- [ ] **Step 2: Падає.** `pnpm vitest run tests/integration/ipc-handlers.test.ts`
- [ ] **Step 3: Реалізувати; у composition root — `templateRoles: new ManageTemplateRoles(templateTransactions, templateRepository, templateEngine)`.**
- [ ] **Step 4: Проміжна сумісність рендерера:** `FieldKindButton` передає `role: null` для типів без ролі й `{ newRoleName: address.name }` для особових і майнових (так застосунок працює між задачами; компонент видаляється в Task 7). Гейт чистий. **Коміт** `feat(document-templates): template role channels`

### Task 6: Рендерер — API, модель ролей, вибір особи

**Files:**
- Modify: `src/features/document-templates/api/document-template-api.ts`
- Create: `src/features/document-templates/model/template-roles.ts`
- Create: `src/features/responsible-people/ui/PersonSelect/PersonSelect.tsx`, `index.ts`
- Modify: `src/features/responsible-people/index.ts` (експорт `PersonSelect`)

**Interfaces:**
- Produces:
  - Хуки: `useTemplateRoleCreateMutation(templateId)`, `useTemplateRoleRenameMutation(templateId)`, `useTemplateRoleDeleteMutation(templateId)` — інвалідують `templateKeys.detail(templateId)`; `useTemplateFieldKindMutation` приймає `role: TemplateFieldRoleChoice | null`.
  - `model/template-roles.ts` (чисті функції над DTO):
    - `rolesInScope(roles: readonly TemplateRoleDto[], list: string | null): readonly TemplateRoleDto[]`
    - `fieldRoleIdAt(fieldRoles: readonly TemplateFieldRoleDto[], address: TemplateFieldAddressDto): string | null`
    - `fieldsOfRole(fieldRoles, roleId: string): readonly TemplateFieldAddressDto[]`
    - `roleKindOfFieldKind(kind: TemplateFieldKind): 'PERSON' | 'INVENTORY' | null` (дзеркало домену, як `fieldKindHasCase`)
    - `defaultRoleChoice(input: { roles; list; kind; fieldName }): TemplateFieldRoleChoice | null` — роль потрібного виду в області одна → `{ roleId }`; жодної → `{ newRoleName: fieldName }`; кілька → перша за порядком.
  - `PersonSelect({ id, value, onChange, attributeIds, placeholder }: { readonly id?: string; readonly value: string | null; readonly onChange: (person: ResponsiblePersonDto) => void; readonly attributeIds: readonly string[]; readonly placeholder?: string })` — Ant `Select` з `showSearch`, активні особи (`useResponsiblePeopleQuery({ includeInactive: false })`); `optionRender` у два рядки: ПІБ і `Typography.Text type="secondary"` зі значеннями `attributeIds` через « · »; пошук за ПІБ і цими значеннями (`filterOption` над складеним рядком, `toLocaleLowerCase('uk-UA')`).

- [ ] **Step 1: Реалізувати.** Рендерер без автотестів.
- [ ] **Step 2: Гейт; ручна перевірка відкладена до Task 8. Коміт** `feat(document-templates): role queries and person select`

### Task 7: Сторінка «Налаштувати поля»

**Files:**
- Create: `src/features/document-templates/pages/TemplateSetupPage/TemplateSetupPage.tsx`, `index.ts`
- Create: `src/features/document-templates/ui/TemplateSetup/ScopeSetupCard.tsx`, `RolesBar.tsx`, `FieldSetupTable.tsx`, `PreviewSubjects.tsx`, `TemplateSetup.module.css`, `index.ts`
- Modify: `src/features/document-templates/routes.tsx` (маршрут `/tools/document-templates/$templateId/setup`, `screenLabel: 'Налаштування полів'`)
- Modify: `pages/DocumentTemplatesPage/DocumentTemplatesPage.tsx` (після імпорту — навігація на `/setup`), `ui/TemplateTable/TemplateTable.tsx` (дія «Налаштувати поля»), `pages/TemplateGeneratePage/TemplateGeneratePage.tsx` (кнопка «Налаштувати поля» в шапці)
- Delete: `ui/GenerationForm/FieldKindButton.tsx`

**Interfaces:**
- Consumes: Task 6.
- Produces: маршрут `/tools/document-templates/$templateId/setup` без search-параметрів.

Поведінка — Д§4:
- `PreviewSubjects` — два Select'и «Показувати приклад для»: `PersonSelect` (типово перша за алфавітом активна особа) і `InventoryItemSelect` (типово порожньо). Стан локальний для сторінки.
- `ScopeSetupCard` на область: «Поля поза списками» (якщо є поля) і «Список «<назва>»» на кожен список.
- `RolesBar` — теги ролей з іконками `UserOutlined` / `DatabaseOutlined`; «＋ Додати роль» відкриває форму (React Hook Form + Zod: назва, вид — `Segmented` «Особа» / «Майно»); перейменування — `Typography.Text editable`; видалення — `Popconfirm` «Видалити роль «<назва>»? N полів стануть текстовими».
- `FieldSetupTable` — колонки Д§4 («Поле», «Тип», «Роль», «Що підставити», «Відмінок», «Приклад»). «Тип» має пункти `TEXT`, `DATE`, `PERSON`, `INVENTORY`, `LOCATION`, `ACCOUNTING_BOOK`, `DOCUMENT_REGISTER`; вибір «Особа» → `RESPONSIBLE_PERSON`, «Майно» → `INVENTORY_NAME`, з `defaultRoleChoice`. «Роль» — Select ролей області потрібного виду + «＋ Нова роль…» (вводить назву у `Popover` з інпутом → `{ newRoleName }`). «Що підставити» для особи — «ПІБ» і реквізити (`usePersonAttributesQuery`, деактивований прив'язаний — « (неактивний)»); для майна — чотири `INVENTORY_*`. «Відмінок» — `grammaticalCaseLabels`. «Приклад» — для особи `personNominative` + `useInflectMutation` (один пакетний запит на таблицю при зміні прикладової особи чи налаштувань), для майна `inventoryValue`; порожньо, якщо прикладу немає.
- Кожна зміна — одразу мутація; помилка — `notification.error(failureNotification(...))`; таблиця читає дані із запиту, тож після невдачі показує збережене значення.
- Шапка: «Назад» → `/tools/document-templates`; «Перейти до заповнення» → `/generate`.

- [ ] **Step 1: Маршрут і сторінка-каркас з областями; гейт.**
- [ ] **Step 2: `RolesBar` зі створенням, перейменуванням, видаленням; гейт.**
- [ ] **Step 3: `FieldSetupTable` і прев'ю; видалити `FieldKindButton`; гейт.**
- [ ] **Step 4: Навігація: імпорт → `/setup`, дія в таблиці, кнопка на формі генерації; гейт.**
- [ ] **Step 5: Ручна перевірка (`pnpm start`):** імпорт шаблону «Здав {Звання_здав} {ПІБ_здав}, Прийняв {Звання_прийняв} {ПІБ_прийняв}» + список «Позиції» з `{Назва}`, `{Інв}`, `{Особа}` → відкривається `/setup`; створити ролі «Здав», «Прийняв»; прив'язати поля з давальним відмінком — «Приклад» показує відмінені значення; видалити «Прийняв» — його поля стали «Текст»; помилка зайнятої назви ролі показується сповіщенням.
- [ ] **Step 6: Коміт** `feat(document-templates): field setup page`

### Task 8: Форма генерації — картка ролей

**Files:**
- Create: `src/features/document-templates/ui/GenerationForm/RolesCard.tsx`, `RolePicker.tsx`
- Modify: `model/generation-form-schema.ts`, `ui/GenerationForm/GenerationForm.tsx`, `GenerationFieldsCard.tsx`, `TemplateValueInput.tsx`, `useGenerationInflection.ts`, `FieldCaseButton.tsx`, `model/template-field-kinds.ts`
- Delete: `ui/GenerationForm/PersonPickButton.tsx`

**Interfaces:**
- Consumes: Task 6.
- Produces:
  - Стан форми: верхній рівень `rolePicks: z.record(z.string(), z.string())` (roleId → id особи чи картки); рядок списку `{ cells, rolePicks }`. `initialGenerationFormValues` ставить `{}`; `toGenerationValues` їх ігнорує.
  - `hasManualText(cell: { value: string; source: InflectionSource | null }): boolean` у `generation-form-schema.ts` — `value.trim() !== '' && (source === null || source.result !== value)`.
  - `useGenerationInflection` → `fillRole(input: { cells: readonly CellTarget[]; subject: RoleSubject }): Promise<void>`, де `RoleSubject = { kind: 'PERSON'; person: ResponsiblePersonDto } | { kind: 'INVENTORY'; item: InventorySummaryDto }`. Особа — одним пакетним запитом як `fillFromPerson`; майно — `inventoryValue`, `source = { base: value, result: value, gender: null }`. `fillFromPerson` видаляється.
  - `RolePicker({ role, attributeIds, value, onPick })` — `PersonSelect` для `PERSON`; для `INVENTORY` — `InventoryItemSelect` з `useInventorySummariesQuery([value])` для підпису обраного (як у видаленому `InventoryPickButton`).

Поведінка — Д§5:
- `RolesCard` («Особи та майно») над «Полями», якщо в області поза списками є ролі: рядок на роль — назва, `RolePicker`, підказка `Заповнює: <поле> (<відмінок>)…` (відмінок лише для особових).
- Вибір: зібрати клітинки ролі; якщо хоч одна з них `hasManualText` — `modal.confirm({ title: 'Перезаписати ручні правки?', content: 'У N полях ролі «<назва>» є ручні правки. Перезаписати?', okText: 'Перезаписати', cancelText: 'Скасувати' })`; відмова — `rolePicks` не змінюється. Без ручного тексту — мовчки.
- `GenerationFieldsCard`: замість іконок типу — `Tag` з назвою ролі біля підпису поля з роллю; `FieldCaseButton` лишається тільки для `TEXT` і більше не викликає `useTemplateFieldCaseMutation` (видалити залежність і проп `templateId`); `TemplateValueInput` втрачає `pickLabel`/`onPickPerson`; кнопка «Вибрати майно» в шапці картки зникає.

- [ ] **Step 1: Стан форми й `hasManualText`, `fillRole`; гейт.**
- [ ] **Step 2: `RolePicker`, `RolesCard`, підтвердження; гейт.**
- [ ] **Step 3: Прибрати кнопки біля полів, теги ролей, `FieldCaseButton` лише для тексту; видалити `PersonPickButton`; гейт.**
- [ ] **Step 4: `grep -rn "PersonPickButton\|FieldKindButton\|fillFromPerson" src` — порожньо.**
- [ ] **Step 5: Ручна перевірка:** шаблон з Task 7 — вибір особи для «Здав» заповнює звання й ПІБ у давальному; особа без звання → порожнє поле і попередження в підсумку; та сама форма в модалці «Сформувати з шаблону» на картці документа працює так само.
- [ ] **Step 6: Ручна перевірка Review Focus 4:** змінити ПІБ вручну → вибрати іншу особу → підтвердження; «Скасувати» лишає і текст, і попередню особу; без правок — без підтвердження; «Сформувати ще раз» → вибір особи → підтвердження (тексти зі збереженого документа).
- [ ] **Step 7: Коміт** `feat(document-templates): pick each role once on the generation form`

### Task 9: Списки — колонки ролей і «Додати кілька»

**Files:**
- Modify: `ui/GenerationForm/GenerationListTable.tsx`, `GenerationForm.tsx`
- Create: `src/features/inventory/ui/InventoryItemsPicker/InventoryItemsPicker.tsx`, `index.ts`; Modify: `src/features/inventory/index.ts`
- Delete: `ui/GenerationForm/InventoryPickButton.tsx`

**Interfaces:**
- Consumes: Task 8 (`RolePicker`, `fillRole`, `rolePicks` рядка).
- Produces: `InventoryItemsPicker({ open, onCancel, onPick }: { readonly open: boolean; readonly onCancel: () => void; readonly onPick: (items: readonly InventorySummaryDto[]) => void })` — модалка «Додати майно»: пошук (`Input.Search`), `Table` активних карток (`window.accountingApi.inventory.search`, `state: 'ACTIVE'`, сторінки по 20) з `rowSelection` (вибір зберігається між сторінками й пошуками), кнопка «Додати (N)». Мультивибір реалізовано модалкою з таблицею, а не режимом `InventoryItemSelect`: `SearchSelect` одновибірковий, а вибір десятків позицій зручніший у таблиці з галочками (рішення до Д§7).

Поведінка — Д§5:
- Ролі списку — перші колонки з `RolePicker`; заголовок — назва ролі. Вибір заповнює клітинки ролі в цьому рядку з тим самим підтвердженням ручних правок; `rolePicks` пишеться в стан рядка (рухається з `move`).
- Іконки типу й відмінку в заголовках колонок зникають; кнопка майна в діях рядка зникає.
- «Додати кілька» поряд із «Додати рядок», лише коли в списку рівно одна роль `INVENTORY`: для кожної обраної картки — рядок, заповнений через `fillRole`, з `rolePicks[roleId] = item.id`; спершу заповнюються повністю порожні рядки в кінці списку, решта додається.

- [ ] **Step 1: Колонки ролей; видалити `InventoryPickButton`; гейт.**
- [ ] **Step 2: `InventoryItemsPicker` і «Додати кілька»; гейт.**
- [ ] **Step 3: Ручна перевірка:** накладна з 5 позицій через «Додати кілька» (порожній стартовий рядок заповнено, не дубльовано); відомість з роллю особи в списку — кожен рядок своя особа.
- [ ] **Step 4: Ручна перевірка Review Focus 5:** вибрати особу в рядку 2, перемістити рядок вгору — вибір і тексти поїхали разом.
- [ ] **Step 5: Коміт** `feat(document-templates): role columns and bulk inventory rows`

### Task 10: Документація й фінальна перевірка

**Files:**
- Modify: `docs/spec.md` (§8.8 і таблиця рішень — Д§9), `docs/architecture.md` (рішення «Ролі в шаблоні»: налаштування в застосунку, вибір не зберігається, доповнення на старті як виняток із «без міграцій» — сумісна дія над порожніми для нових баз таблицями, ідемпотентна), `docs/status.md` (рядки §8.8: ролі, сторінка налаштування, канали `create-role`/`rename-role`/`delete-role`; кількість каналів; пункт ручного приймання доповнити сценаріями Task 7–9)

- [ ] **Step 1: Оновити три документи; у `spec.md` — теперішній час, без історії.**
- [ ] **Step 2: `grep -rn "Вибрати особу\|Тип поля" docs/spec.md` — лише актуальні згадки.**
- [ ] **Step 3: Гейт `pnpm typecheck && pnpm lint && pnpm test` — чисто; пройти чек-лист «Before marking a step complete» з `CLAUDE.md`.**
- [ ] **Step 4: Коміт** `docs(document-templates): template roles`
