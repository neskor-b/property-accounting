/** The explicit transition command alone runs maintenance; ordinary `pnpm test` cannot match this entry. */
export default { test: { include: ['tests/maintenance/*.transition.ts'] } };
