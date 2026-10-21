/**
 * When a list that grows with the accounting data is rendered row by row and
 * when only its visible rows. A list of at most `LONG_LIST_THRESHOLD` rows is
 * left exactly as it is; the policy owns the threshold and the body height so
 * no screen carries its own.
 */

export const LONG_LIST_THRESHOLD = 100;
export const LONG_LIST_HEIGHT = 420;

export function isLongList(rowCount: number): boolean {
  return rowCount > LONG_LIST_THRESHOLD;
}

/**
 * `virtual` and `scroll` for an Ant Design `Table` whose rows grow with the
 * data. The body scrolls from `scrollFromRowCount` rows (a table that already
 * scrolls earlier keeps doing so) and is virtualized above the threshold.
 */
export function longTableProps(table: {
  readonly rowCount: number;
  readonly scrollX?: number;
  readonly scrollFromRowCount?: number;
  readonly bodyHeight?: number;
}): { virtual: boolean; scroll: { x?: number; y?: number } } {
  const scrollFromRowCount = table.scrollFromRowCount ?? LONG_LIST_THRESHOLD;
  const bodyHeight = table.bodyHeight ?? LONG_LIST_HEIGHT;
  return {
    virtual: isLongList(table.rowCount),
    scroll: {
      x: table.scrollX,
      y: table.rowCount > scrollFromRowCount ? bodyHeight : undefined,
    },
  };
}
