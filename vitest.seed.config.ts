/** `pnpm seed` only: the default include pattern never matches `*.seed.ts`, so `pnpm test` cannot run it. */
export default {
  test: { include: ['tests/seed/*.seed.ts'] },
};
