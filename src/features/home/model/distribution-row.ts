import type { HomeDashboardDto } from '../../../shared/home/contract';

export type DistributionRowLike = {
  readonly children?: readonly unknown[];
};

export function isDistributionParentRow(row: DistributionRowLike): boolean {
  return row.children !== undefined;
}

export function filterDistributionRowsWithProperty(
  rows: HomeDashboardDto['valueByLocation'],
): HomeDashboardDto['valueByLocation'] {
  return rows
    .filter((location) => location.positionCount > 0)
    .map((location) => ({
      ...location,
      children: location.children.filter((person) => person.positionCount > 0),
    }));
}
