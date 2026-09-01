export type DistributionRowLike = {
  readonly children?: readonly unknown[];
};

export function isDistributionParentRow(row: DistributionRowLike): boolean {
  return row.children !== undefined;
}
