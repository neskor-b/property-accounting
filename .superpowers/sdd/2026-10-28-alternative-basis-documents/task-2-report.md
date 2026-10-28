# Task 2 report

Implemented the approved «Один із переліку» editor and shared operation fields on top of reviewed backend commit `c9b6d91`.

## Owners and public interfaces

- Operation-types owns RHF configuration values, the combined singles/groups editor, preview, list summary and configuration validation. Both card save and create (including the existing quick-create modal) submit `basisDocuments` and `basisDocumentGroups` together. Group ids survive edit/reset; new groups use `crypto.randomUUID()`.
- Documents owns the type-keyed `BasisDocumentChoice`, request conversion, readiness/type-change helpers and shared fields. Actual requests continue to contain unique actual `basisDocumentIds` only.
- New renderer module `documents/ui/BasisDocumentFields/AlternativeBasisRow.tsx` was declared before creation: one alternative requirement's field, picker interaction and RHF focus/error anchor; dependencies are same-feature APIs/creation, shared DTOs, RHF, Ant Design and renderer SearchSelect. Its only export takes three domain props (`id`, `choicePath`, `group`).
- Group selection is derived solely from type-keyed choices. A separately registered empty scalar at `<choicePath>GroupFields.<groupId>` supplies RHF focus/error identity; it never mirrors selection. Operations/inventory Zod output drops it, and the explicit Excel request builder copies only known request parameters. It cannot enter `basisDocumentIdsOf`, which reads only the choice record.
- The documents public failure mapping is now `basisFailureFields`; operation/inventory pass current group context so a type-level refusal for a group member focuses that group's select. The feature-owned option source narrowly exposes `documentTypeIdOf` from loaded/retained options; no shared generic picker API changed.

## Source review evidence

- `operation-types/model/operation-type-create-schema.ts`: 2–50 members, nonblank name up to 200 characters, safe id format, unique ids/types across both sets and total 50. Backend remains authoritative.
- `operation-types/ui/BasisDocumentRulesEditor/BasisDocumentRulesEditor.tsx`: explicit «Додати підставу» menu; separate concrete/alternative semantics; selected members, searchable checklist, name/edit/remove, exact-one explanation, global membership exclusion and capacity. Active types can be added; retained inactive members stay visible. Existing document-type quick creation remains available for concrete bases. Inactive operation type disables editing. Existing shell and form sections remain.
- `OperationTypeBasisDocumentsForm.tsx:30,93`: stable saved group ids and atomic save. Existing follow-saved-record, cancel/reset, dirty state and navigation blocker are retained. `OperationTypeCreateModal.tsx:47,148`: groups included in modal defaults and form values, shared with operation-type quick creation.
- `documents/ui/BasisDocumentFields/AlternativeBasisRow.tsx:55,68,125`: searches actual documents across allowed types; options are grouped by type. Retained selected option, selected-record fetch/error, pagination, search and error state survive source adaptation. Every group field registers a real Select focus ref.
- `AlternativeBasisRow.tsx:68`: only explicit selection/clearing replaces choices of sibling types. No effect changes choices during draft load. Multiple historical group choices are shown individually with explicit removal; after removal leaves one, that actual document becomes the select value.
- `AlternativeBasisRow.tsx:83`: creation actions offer only active allowed types, open the existing document modal with the chosen fixed type and auto-select the newly created actual document. Inactive types still offer existing documents.
- `BasisDocumentFields.tsx:64`: groups and concrete fields share the existing required/optional Ukrainian comparator; historical rows follow. The preview uses that comparator too. Removed configuration types remain labelled/removable. Root stale-configuration errors remain visible and array refusals retain the existing summary notification.
- `basis-document-choice.ts:15,23,44,80`: request ids are deduplicated actual ids; readiness checks exactly one selection per group; explicit operation-type changes retain every compatible choice, including compatible historical conflicts; failures identify group fields without phantom choice keys.
- `operations/ui/OperationHeaderFields`, `inventory/ui/InitialBalanceFields`, `excel-import/ui/ImportSettings`: all three type-change paths pass groups and clear stale basis errors. Existing card-to-form defaults already copy every actual basis and were intentionally retained without filtering; `operation-form-values.ts:29` has no normalization that could lose a historical group conflict.
- `inventory/model/initial-balance-policy.ts` and `excel-import/pages/ImportPage`: readiness consumes groups. Both conditional Excel blocks render for groups even without concrete bases. Import commit refusals map to current receipt/write-off field paths; unknown/stale refusals remain visible through notifications.
- `operations/ui/OperationHeaderFields` resolves retained inactive operation types for field visibility while the choice list remains active-only. Operation form failure context includes retained inactive types.
- Help chapters for accounting setup, daily operations and Excel describe exact-one requirements and both import blocks.
- Repository review: only renderer files changed; no privileged APIs, IPC changes, persistence, arithmetic, balance or transaction changes. Cross-feature imports use public APIs. No extra dependencies, shared generic framework, theme changes, `.ant-*` selectors, renderer tests or manual UI checks.

## Commands and results

- Initial focused `corepack pnpm typecheck`: exit 2, found accidental editor props on `Radio.Group`; fixed.
- Next focused `corepack pnpm typecheck`: exit 0.
- Focused `corepack pnpm lint`: exit 1, React ref rule rejected direct member access on the RHF field object; changed to the established destructured `ref`/`onBlur` pattern. Subsequent lint: exit 0.
- `corepack pnpm exec prettier --write <changed renderer files>`: exit 0.
- Full gate `corepack pnpm typecheck && corepack pnpm lint && corepack pnpm test > .superpowers/sdd/2026-10-28-alternative-basis-documents/task-2-gate.log 2>&1`: exit 0; 142 test files / 1826 backend tests passed. Source review then corrected mixed required-field sorting, which justified a fresh full gate.
- Final exact gate (same command): exit 0; typecheck and lint clean; 142 files / 1826 tests passed, Vitest duration 6.31 s. Test log is at `task-2-gate.log` beside this report.
- `git diff --check`: exit 0.
- `rg -n 'BasisDocumentFields|hasRequiredBasisDocuments|keepAllowedChoices' src/features`: reviewed every consumer; all readiness/type-change/conditional field consumers now pass groups.

## Limitations

Manual UI/backup checks and automated renderer tests were excluded by the task. Interaction verification here is source review plus TypeScript/ESLint; backend policy is covered by the full existing suite. No merge or push.
