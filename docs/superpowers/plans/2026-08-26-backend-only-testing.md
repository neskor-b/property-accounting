# Backend-only Testing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove all automated renderer and E2E tests and make the project gate run only backend business-logic tests.

**Architecture:** Vitest remains the backend test runner. The default test command explicitly selects `tests/unit` and `tests/integration`; frontend-oriented unit tests are removed even when they currently live under `tests/unit`. TypeScript and ESLint continue to validate all production code, including renderer code.

**Tech Stack:** TypeScript, Vitest, pnpm, npm lockfile, ESLint.

**Spec:** `docs/superpowers/specs/2026-08-26-backend-only-testing-design.md`

## Global Constraints

- Automated tests cover only `src/domain/**`, `src/application/**`, backend adapters, SQLite, composition and IPC.
- Do not retain or add component, DOM, snapshot, renderer-hook, browser or Electron E2E tests.
- Keep `pnpm typecheck` and `pnpm lint` over the entire production tree.
- Preserve both `pnpm-lock.yaml` and `package-lock.json` because both are tracked by the repository.
- Do not change production behavior while changing the test policy.

---

### Task 1: Remove frontend test suites and tooling

**Files:**
- Delete: `tests/renderer/`
- Delete: `tests/e2e/app-launch.spec.ts`
- Delete: `playwright.config.ts`
- Delete frontend unit tests: `deletion-consequences`, `document-create-schema`, `document-form-schema`, `document-list-filters`, `document-save-failure`, `document-status-route`, `initial-balance-policy`, `inventory-card-search-params`, `inventory-create-schema`, `inventory-form-request`, `inventory-list-filters`, `inventory-save-failure`, `inventory-search-params`, `operation-list-filters`, `operation-save-failure`, `operation-search-params`, and `parse-quantity` under `tests/unit/`.
- Modify: `package.json`
- Modify: `pnpm-lock.yaml`
- Modify: `package-lock.json`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: current test layout and dependency manifests.
- Produces: `pnpm test` as the only automated test entry point, scoped to backend tests.

- [ ] **Step 1: Record the current backend baseline**

Run:

```bash
pnpm vitest run tests/unit/accounting.test.ts tests/unit/document-types.test.ts tests/unit/documents.test.ts tests/unit/manage-inventory-search.test.ts tests/unit/movement.test.ts tests/unit/quantity.test.ts tests/unit/view-operations.test.ts tests/integration --passWithNoTests
```

Expected: all selected backend unit and integration tests pass before deletion.

- [ ] **Step 2: Delete UI test assets**

Delete the exact renderer, E2E, Playwright config and frontend-unit files listed in this task. Confirm that no remaining test imports frontend code:

```bash
rg -n "src/features|src/renderer|@testing-library|playwright|jsdom" tests
```

Expected: no matches.

- [ ] **Step 3: Narrow scripts and remove UI dependencies**

Set the script exactly to:

```json
"test": "vitest run tests/unit tests/integration --passWithNoTests"
```

Remove `test:e2e` and these dev dependencies:

```text
@playwright/test
@testing-library/react
@testing-library/user-event
electron-playwright-helpers
jsdom
```

Use `pnpm remove -D` so `package.json` and `pnpm-lock.yaml` stay synchronized. Then refresh the npm lock without lifecycle scripts:

```bash
npm install --package-lock-only --ignore-scripts
```

Remove `playwright-report/` and `test-results/` ignore entries if they have no remaining producer.

- [ ] **Step 4: Verify and commit the mechanics**

Run `pnpm test`. Expected: only `tests/unit` and `tests/integration` are collected and all pass.

```bash
git add package.json pnpm-lock.yaml package-lock.json .gitignore tests playwright.config.ts
git commit -m "test: keep only backend business-logic coverage"
```

---

### Task 2: Make repository rules unambiguous

**Files:**
- Modify: `CLAUDE.md`
- Modify: `.claude/skills/renderer-ui/SKILL.md`
- Modify: `docs/rules/renderer.md`
- Modify: `docs/architecture.md`
- Modify: `docs/status.md`

**Interfaces:**
- Consumes: backend-only `pnpm test` from Task 1.
- Produces: normative instructions that prohibit future renderer/E2E tests and describe the new gate.

- [ ] **Step 1: Update top-level contributor rules**

In `CLAUDE.md`, change the Tests stack entry to `Vitest (backend only)`; route cross-module backend checks to `tests/integration`; remove `pnpm test:e2e`; preserve the three-command gate; and state that renderer receives TypeScript/ESLint validation but no automated tests.

- [ ] **Step 2: Update renderer-specific rules**

In `.claude/skills/renderer-ui/SKILL.md` and `docs/rules/renderer.md`, replace Testing Library/jsdom guidance with:

```markdown
- Do not create renderer, DOM, snapshot or E2E tests.
- Keep business rules out of renderer. Put testable rules in domain/application and cover them with backend tests.
- Validate renderer changes with `pnpm typecheck` and `pnpm lint`.
```

Keep existing renderer architecture and accessibility rules unchanged.

- [ ] **Step 3: Update architecture and status**

In `docs/architecture.md`, explain backend-only automated coverage and its accepted UI risks. Remove references that cite deleted renderer files as verification evidence.

In `docs/status.md`, replace the obsolete 601-test/flakiness paragraph with the actual backend-only gate result and record that renderer/E2E coverage was intentionally removed by project policy.

- [ ] **Step 4: Scan and commit repository rules**

Run:

```bash
rg -n "Testing Library|Playwright|jsdom|test:e2e|tests/renderer|tests/e2e|renderer.*тест" CLAUDE.md .claude docs package.json
```

Expected: matches occur only where the new strategy explicitly says those tests are prohibited or removed.

```bash
git add CLAUDE.md .claude/skills/renderer-ui/SKILL.md docs/rules/renderer.md docs/architecture.md docs/status.md docs/superpowers/specs/2026-08-26-backend-only-testing-design.md
git commit -m "docs: require backend-only automated testing"
```

---

### Task 3: Final gate, close the plan and integrate

**Files:**
- Delete: `docs/superpowers/plans/2026-08-26-backend-only-testing.md`

**Interfaces:**
- Consumes: backend-only runner and updated rules.
- Produces: a green feature branch fast-forwarded into `main`.

- [ ] **Step 1: Run the complete project gate**

```bash
pnpm typecheck && pnpm lint && pnpm test
```

Expected: TypeScript succeeds; ESLint has zero errors; every collected backend test passes; no renderer/E2E test is collected.

- [ ] **Step 2: Verify repository shape**

```bash
test ! -d tests/renderer
test ! -d tests/e2e
test ! -f playwright.config.ts
rg -n "src/features|src/renderer|@testing-library|playwright|jsdom" tests package.json
```

Expected: all `test !` checks succeed and `rg` returns no matches.

- [ ] **Step 3: Remove the completed plan and commit closure**

```bash
git rm docs/superpowers/plans/2026-08-26-backend-only-testing.md
git commit -m "docs: close the backend-only testing plan"
```

- [ ] **Step 4: Fast-forward `main` and verify the merged result**

From the main worktree:

```bash
git checkout main
git merge --ff-only worktree-operations-journal-and-card
pnpm typecheck && pnpm lint && pnpm test
```

Expected: fast-forward merge succeeds and the merged backend-only gate is green.

- [ ] **Step 5: Clean up the linked worktree and branch**

Only after the merged gate succeeds:

```bash
git worktree remove .claude/worktrees/operations-journal-and-card
git worktree prune
git branch -d worktree-operations-journal-and-card
```
