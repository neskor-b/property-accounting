# Final review fix report

Date: 2026-08-26

Worktree: `worktree-operations-journal-and-card`

Scope: the final backend-only testing review wave before merge

## Result

All requested findings were reproduced and corrected. Automated coverage remains backend-only: no renderer, DOM, snapshot or E2E test was added. Production renderer code is covered by TypeScript and ESLint, with the affected mutation ordering and ownership reviewed manually.

## Finding 1 — normative documentation still assumed renderer tests

### Diagnosis

The cited policy documents had already declared a backend-only test command, but six older sentences still promised automated coverage at the UI boundary or described accessible names as test selectors. `docs/status.md` also carried a future renderer-formatter test as technical debt. The local renderer skill additionally said “ten” before a nine-item list, and `inventory-api.ts` claimed its invalidator was not public even though `src/features/inventory/index.ts` exports it.

### Changes

- `docs/rules/renderer.md`: configured forms and accessibility are now explicitly validated by TypeScript, ESLint and manual review; the renderer validation section includes the manual UI pass.
- `CLAUDE.md`: UI-boundary conversion wording now separates static/manual renderer checks from backend arithmetic tests; the manual completion checklist says the same.
- `docs/architecture.md`: the integer-boundary rationale and testing strategy now consistently state backend-only automation plus TypeScript, ESLint and manual UI verification.
- `docs/status.md`: the recorded gate is 14 backend files and 273 tests; the renderer policy includes manual verification, and the `formatInventoryHryvnia` note no longer schedules a renderer test.
- `.claude/skills/renderer-ui/SKILL.md`: “ten” became “nine” and its validation line includes manual UI verification.
- `src/features/inventory/api/inventory-api.ts`: the comment now accurately describes the public, feature-owned invalidator.

### Evidence

The cited lines were inspected with `nl -ba`, and a stale-phrase scan returned no matches:

```text
rg -n "test it without rendering|what tests query|UI boundary and is tested|boundary tested|покривається тестами|без тесту" ...
# no matches
```

`rg --files tests | rg -i 'renderer|dom|e2e|snapshot|tsx'` also returned no files.

## Finding 2 — jsdom remained resolved in the pnpm graph

### Diagnosis

`package.json` no longer declared `jsdom`, and `package-lock.json` had neither a root declaration nor a `node_modules/jsdom` entry. The stale pnpm state still contained all three of the following:

- importer selection `vitest@3.2.4(...)(jsdom@30.0.1)(...)`;
- resolved `jsdom@30.0.1` and its transitive subtree in `pnpm-lock.yaml`;
- `node_modules/jsdom`, which made `pnpm why jsdom` report the package as Vitest's optional peer.

The package originally was direct and was removed in commit `22a1be8`, but that commit left Vitest's resolved optional-peer selection in the pnpm lock. A clean temporary resolution proved Vitest's unavoidable `jsdom: '*'` peer metadata does not require selecting a jsdom snapshot. Regenerating against the existing installed state retained the stale peer, so the final lock was regenerated with `pnpm import` from the unchanged `package-lock.json`; this preserved npm's exact selected versions while pruning jsdom. A frozen pnpm install then pruned the installed module.

### Changes

- `pnpm-lock.yaml`: Vitest no longer selects `jsdom@30.0.1`; the jsdom snapshot and its now-unreachable transitive packages were removed.
- `package.json`: unchanged.
- `package-lock.json`: unchanged.
- local `node_modules`: reconciled with the clean lock; `node_modules/jsdom` is absent.

Vitest's own optional peer declaration (`jsdom: '*'` plus `optional: true`) remains as upstream package metadata. It is not a direct, resolved or installed dependency.

### Evidence

```text
$ pnpm install --frozen-lockfile --ignore-scripts
Lockfile is up to date, resolution step is skipped
Done in 675ms using pnpm v10.28.1

$ node -e '<manifest/package-lock scan>'
{
  "packageJsonDirect": false,
  "packageLockRootDirect": false,
  "packageLockResolved": false
}

$ pnpm why jsdom
# no dependency tree

$ pnpm list jsdom --depth Infinity --json
[{ "name": "property-accounting", "version": "1.0.0", ... }]

$ rg '<resolved-jsdom snapshot patterns>' pnpm-lock.yaml
resolved jsdom snapshots: none

$ test -d node_modules/jsdom
node_modules/jsdom: absent

$ pnpm list vitest --depth 5
devDependencies:
vitest 3.2.4

$ git diff --exit-code -- package-lock.json
# exit 0, no diff
```

## Finding 3 — mutation invalidation matrix was incomplete

### Diagnosis

- `usePostOperationMutation` had no `onSuccess`, so successfully posting from inventory creation left every operation-journal list stale.
- Only posted deletion refreshed inventory/document cards. Drafts also appear in inventory history and document-linked operation reads.
- The cross-feature refresh read `card.data` only after the delete hook had invalidated and refetched the deleted operation detail. That could replace the card with `null` before affected ids were collected.
- Repeated inventory ids would schedule duplicate invalidations.

### Changes

- `src/features/operations/api/operation-api.ts`: posting now invalidates feature-owned operation lists in `onSuccess`. Operation keys remain private.
- `src/features/operations/pages/OperationCardPage.tsx`: both draft and posted deletion snapshot the loaded operation before mutation, then invalidate affected inventory/document cards only after mutation success.
- Inventory ids are deduplicated with `Set` before calling the inventory feature's public invalidator.
- Cross-feature invalidation calls only `invalidateInventory` and `invalidateDocument` from feature public APIs; no foreign query key is imported or constructed.
- Rejection semantics remain ordered: `mutateAsync()` must resolve before cross-feature invalidation, dialog closing or navigation can execute.

No renderer test was added, in accordance with the approved policy.

## Minor backend coverage

`tests/integration/operation-queries.test.ts` now uses real use cases and SQLite adapters to cover:

- a positive `editedOnly` match after editing a posted operation, while retaining the existing negative case;
- TRANSFER card balances for both source and destination holders;
- OUTGOING card balance for the source and `null` for the absent destination.

Focused command:

```text
$ pnpm vitest run tests/integration/operation-queries.test.ts
Test Files  1 passed (1)
Tests       15 passed (15)
```

## Final gates

```text
$ pnpm typecheck
exit 0

$ pnpm lint
exit 0; 0 errors, 1 pre-existing warning:
src/features/inventory/ui/InventoryDetailsFields.tsx:1:15
'Flex' is defined but never used

$ pnpm test
Test Files  14 passed (14)
Tests       273 passed (273)
exit 0

$ git diff --check
exit 0
```

## Files changed

- `.claude/skills/renderer-ui/SKILL.md`
- `CLAUDE.md`
- `docs/architecture.md`
- `docs/rules/renderer.md`
- `docs/status.md`
- `pnpm-lock.yaml`
- `src/features/inventory/api/inventory-api.ts`
- `src/features/operations/api/operation-api.ts`
- `src/features/operations/pages/OperationCardPage.tsx`
- `tests/integration/operation-queries.test.ts`
- `.superpowers/sdd/2026-08-26-backend-only-testing/final-fix-report.md`

## Self-review and concerns

- No renderer/DOM/E2E/snapshot test or test dependency was introduced.
- No raw foreign query key crosses a feature boundary.
- Post/delete failures still prevent subsequent invalidation and navigation.
- `package-lock.json` is unchanged; `pnpm-lock.yaml` preserves its selected direct versions.
- The only remaining gate output is the previously documented unused-`Flex` lint warning outside this fix scope.
- UI interactions remain manual-only by explicit project policy; this wave performed static checks and a source-level ordering/ownership review, not an interactive Electron walkthrough.
