# Alternative Basis Documents Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Додати погоджений «Один із переліку» поруч з окремими підставами в налаштуваннях і всіх формах операцій.

**Architecture:** Зберегти чинні окремі вимоги; додати конфігураційні переліки та їхніх членів міграцією 12→13. Домен перевіряє рівно одну підставу кожного переліку при проведенні; операції зберігають лише документні звʼязки, як зараз. Редактор і спільні поля відображають нові переліки; усі споживачі використовують той самий DTO.

**Tech Stack:** TypeScript, Electron, SQLite/better-sqlite3, React19, Ant Design6, RHF, Zod, TanStack Router/Query, Vitest backend only.

**Spec:** `docs/superpowers/specs/2026-10-28-alternative-basis-documents-design.md`, approved design https://p.superdesign.dev/draft/76a72727-59b5-4f93-8027-a6751acc60a5

## Global Constraints

- User approved design and explicitly requested implementation; continue the supplied subagent method without another design-approval pause.
- «Один із переліку» requires exactly one actual document from 2–50 allowed types. Independent single required/optional bases remain supported; multiple independent groups allowed.
- Each document type belongs to exactly one configured requirement; at most 50 distinct types across singles and groups. No new dependencies.
- Draft checks existence and at most one document per type; posting revalidates current singles/groups, including posted updates/import/initial balances. Group counts are posting policy, not draft shape.
- Existing operations, pair links, balance arithmetic and transaction ownership remain unchanged. Changes in configuration do not rewrite past operations.
- Inactive retained document types permitted; new inactive members rejected. Inactive operation type editor read-only.
- Every new IPC nested object strict; common sender validation remains. Public failures retain group/type ids needed to identify fields. Unknown failures stay typed.
- No renderer tests or manual checks; required gate before commits: `corepack pnpm typecheck && corepack pnpm lint && corepack pnpm test`.
- Read CLAUDE.md and zone rules before edits. State owner/responsibility/zone/dependencies/API before creating source modules. English interface comments, Ukrainian UI using ʼ, max7 props, theme tokens, no .ant-* selectors.
- Worktree `.worktrees/alternative-basis-documents`, branch `feat/alternative-basis-documents`, base18997c4. No merge/push; commit as user without AI attribution. Preserve main checkout's uncommitted design artifacts.

## Review Focus

1. Two different allowed types from the same group: posting refused atomically; draft allowed. Domain and SQLite regression Task1.
2. One type occurs in a single and a group or two groups: configuration rejected before any write; backend contract/command regression Task1.
3. Existing stamp12 populated DB migrates without losing singles/operations; baseline equivalence and restore/backend tests Task1.
4. Draft has removed group member or conflicting historical bases: no silent loss on form load, visible removal/error; source review Task2 and backend current-config regression Task1.
5. Fifty total types distributed across groups and singles fit config and operation/import contracts; fifty-first rejected, empty/one-member group rejected. Contract regression Task1.

---

### Task 1: Configuration, migration and authoritative posting

**Files:**
- Modify: `docs/spec.md`, `docs/architecture.md` to match approved design before behavior changes.
- Modify: `src/shared/operation-types/{contract,basis-document-policy}.ts`, `src/shared/ipc/result.ts`, `src/main/ipc/secure-handler.ts`.
- Modify: `src/domain/operations/basis-documents.ts`, `src/application/operations/operation-commands.ts`, `src/application/operation-types/{operation-type-commands,ports,failures}.ts`.
- Modify: `src/infrastructure/database/{create-schema,schema-migrations}.ts`, `src/infrastructure/database/operation-types/{select-operation-types,sqlite-operation-type-writer}.ts`, `src/infrastructure/database/operations/select-basis-documents.ts` and concrete reference/deletion usage readers as discovered by targeted search.
- Tests: `src/domain/operations/basis-documents.test.ts` (colocated new rule tests), `tests/integration/{operation-types,operation-basis-documents,schema-migrations,basis-document-contract-capacity,ipc-handlers}.test.ts`, existing relevant backup/import/initial-balance tests and fixture builders.

**Interfaces:**
- Retain `BasisDocumentRule = {documentTypeId:string; required:boolean}`.
- Add `BasisDocumentGroupRule = {id:string; name:string; documentTypeIds:readonly string[]}` and `OperationTypeBasisDocumentGroupDto = {id:string; name:string; documentTypes: readonly {documentTypeId:string;documentTypeName:string;documentTypeIsActive:boolean}[]}` in shared/operation-types/contract.ts.
- `OperationTypeDto.basisDocumentGroups: readonly OperationTypeBasisDocumentGroupDto[]` always present. Create/setBasisDocuments requests add optional `basisDocumentGroups: readonly BasisDocumentGroupRule[]`; omission means empty list, not preserve. Final renderer always supplies it.
- Domain: add `BasisDocumentGroupRequirement = {id:string; name:string; documentTypeIds:readonly string[]}`; extend `checkBasisDocumentsForPosting` input with optional `groups:readonly BasisDocumentGroupRequirement[]`. Shape unchanged. Flatten allowed types across singles/groups; each group must have count1.
- Failures: `BASIS_DOCUMENT_GROUP_REQUIRED` with `basisGroupIds:readonly string[]`, `BASIS_DOCUMENT_GROUP_MULTIPLE` with `basisGroupId:string` and `documentTypeIds:readonly string[]`. Messages name every missing group/violating group. PublicError and secure-handler preserve payload, existing type error payload unchanged. Configuration duplicate type/group id returns typed `BASIS_DOCUMENT_CONFIGURATION_INVALID` with useful Ukrainian message; main schemas also reject duplicates.
- Writer replaceBasisDocuments input adds required `basisDocumentGroups`. Validate all members and complete configuration before first write. Retained inactive eligibility uses union of current singles/group members.
- DB: `operation_type_basis_groups(operation_type_id,id,name)` composite PK(operation_type_id,id), FK operation type cascade. `operation_type_basis_group_types(operation_type_id,group_id,document_type_id)` composite FK groups cascade, FK document type, PK(operation_type_id,document_type_id). No column duplication in existing operation relations. New baseline and migrationfrom12, stamp13.
- Reads sort groups/members by Ukrainian name/id; selected docs whose types are in groups count as required in shared existing basis order. Document-type deletion/usage sees group memberships and names the owning operation type once.

- [ ] **Step 1:** Read approved design/spec/rules; update spec to remove prohibition on alternatives and document exact cardinality, boundaries and migration architecture.
- [ ] **Step 2:** Write failing backend tests: required group accepts each of A/B/C separately, refuses empty and A+B, coexists with required D and optional E; multiple groups independent; draft conflict saves but posting rejects atomically including posted update; removed member refuses current-config posting; pair links unchanged.
- [ ] **Step 3:** Run focused tests and record meaningful RED, then implement domain/configuration/contracts/migration/read/deletion changes. Contract tests: repeats across requirements, repeated group id, blankname, groupsize0/1, total50 pass/51 fail. Command tests prove no partial writes and inactive retention/new inactive refusal.
- [ ] **Step 4:** Prove populated stamp12 migration and baseline schema parity, foreign-key integrity, backup backend migration path; initial balance/import honor group rules atomically. IPC payload tests preserve group ids and strict schemas.
- [ ] **Step 5:** Run focused tests green; make minimal renderer compile adjustments for new mandatory DTO field where needed (Task2 completes UI), no compatibility wrappers or fake derived single requirements. Full gate and user-authored commit `feat(operations): enforce alternative basis requirements`. Report exact commands/results.

### Task 2: Approved editor and shared operation fields

**Files:**
- Modify: `src/features/operation-types/{model/operation-type-create-schema.ts,lib/basis-document-order.ts,ui/BasisDocumentRulesEditor/*,ui/OperationTypeBasisDocumentsForm/*,ui/OperationTypeCreateModal/*,ui/BasisDocumentsCell/*}` and actual quick-create modal path if different.
- Modify: `src/features/documents/{lib/basis-document-choice.ts,ui/BasisDocumentFields/*,ui/BasisDocumentSelect/*,api/document-api.ts,index.ts}`.
- Modify: operation/inventory field-failure modules, card→form defaults and type-change adapters, initial-balance readiness, Excel ImportSettings/ImportPage and help text owning these capabilities.
- Create only if needed: colocated focused editor row/alternative-group selector components and feature-owned model helpers; declare owner/API before creating, no global grab-bag.

**Interfaces:**
- Consume Task1 exact group DTO/rule/failure shapes.
- Both create/card forms submit singles + basisDocumentGroups together. Stable group ids retained through edit; fresh group UUID comes from standard crypto.randomUUID, not privileged API.
- Retain `BasisDocumentChoice` as document-type-id→document-id if practical; every existing request still emits unique actual `basisDocumentIds`. Alternative field replaces other choices of its group on user selection, not on draft load. If changing form representation is necessary, update ALL consumers in same change and document ownership; no duplicate derived state or effect synchronization.
- `hasRequiredBasisDocuments`/`keepAllowedChoices` accept groups as optional third argument or clear typed object, updated in every readiness/type-change caller. Must check exactly1 per group, preserve compatible types and historical drafts, and not leak UI group keys into document ids.
- `BasisDocumentFields` receives groups alongside singles; every displayed field registers real RHF focus ref. Group required/multiple failures identify group field; stale configuration errors still visible. Array field mapping remains narrow and keeps existing typed refusals.
- Alternative picker searches actual documents across allowed types, groups result options by type, one selected value. Existing single picker unchanged in behavior. Quick document creation lets user choose an active allowed type; inactive types only select existing. New documents auto-select as before.

- [ ] **Step 1:** Build unified editor matching approved mock: «Додати підставу» chooses «Конкретний тип документа» or «Один із переліку»; group name, searchable checklist, selected members, clear exact-one explanation, edit/remove; visible single required/optional rules; exclude already used types.
- [ ] **Step 2:** Add preview/summary, save/cancel/dirty behavior, read-only inactive state, quick-create support, list display without hiding alternative semantics or widening public feature APIs unnecessarily.
- [ ] **Step 3:** Shared fields render one select per alternative requirement; preserve existing singles and historical removals; correct RHF focus/error mapping. Guard no duplicate document-type memberships, no silent dropping historical excess until explicit user action.
- [ ] **Step 4:** Wire operation/new/edit/draft, initial balances, both conditional Excel blocks and their readiness/type-change paths. Update relevant help text. No new automated renderer tests and no manual checks.
- [ ] **Step 5:** Typecheck/lint, code-review against design and relevant failure paths; full gate and commit `feat(ui): configure and choose one basis from a list`. Report exact gate, changed owners/APIs, and limitations.

### Task 3: Final documentation and consistency

**Files:** `docs/{status,spec,architecture}.md`, executed plan deletion.

**Interfaces:** Consumes Task1+Task2 working configuration, validation and UI.

- [ ] **Step 1:** Update status/help followups honestly; ensure spec/design match actual behavior, no stale assertion that alternative bases are unsupported. Check references/readers/templates and selection summaries still see every selected basis.
- [ ] **Step 2:** Review architecture checklist using code, not running manual UI checks; check no stale callers or duplicated rules and source imports still meet zone boundaries. Verify migrated groups do not rewrite operations.
- [ ] **Step 3:** Delete this executed plan, retain design doc and execution evidence; full gate then commit `docs: alternative basis documents are implemented`.
