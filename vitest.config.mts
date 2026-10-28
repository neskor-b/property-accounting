import { defineConfig } from 'vitest/config';

/** Restricts the backend suite to this checkout, excluding sibling worktrees and maintenance commands. */
export default defineConfig({
  test: {
    include: [
      'src/application/**/*.test.ts',
      'src/domain/**/*.test.ts',
      'tests/unit/**/*.test.ts',
      'tests/integration/**/*.test.ts',
    ],
  },
});
