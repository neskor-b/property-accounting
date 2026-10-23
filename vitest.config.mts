import { defineConfig } from 'vitest/config';

/** Restricts the backend suite to this checkout, excluding sibling worktrees and maintenance commands. */
export default defineConfig({
  test: { include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'] },
});
