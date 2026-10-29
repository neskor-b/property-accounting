import { defineConfig } from 'vitest/config';

/** Restricts the backend suite to this checkout, excluding sibling worktrees and maintenance commands. */
export default defineConfig({
  test: {
    // Integration tests open real SQLite files and run migrations; on the loaded Windows CI runner a single test can exceed the 5 s default.
    testTimeout: 30_000,
    include: [
      'src/application/**/*.test.ts',
      'src/domain/**/*.test.ts',
      'tests/unit/**/*.test.ts',
      'tests/integration/**/*.test.ts',
    ],
  },
});
