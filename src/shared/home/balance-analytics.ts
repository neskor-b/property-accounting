import type {
  HomeDistributionDimension,
  HomeDistributionMetric,
  HomeDistributionRowDto,
  HomeRelationshipGroupDto,
  HomeRelationshipSort,
} from './contract';

/**
 * The rules the balance-analytics screen and its Excel export share, so the file lists groups in
 * the order and under the names the screen shows. Every function is pure and returns new arrays;
 * an input is never mutated. Ties are broken by name (`uk-UA`), then by key, so the order is stable.
 */

/** The dimension label is shared by selection controls, chart titles and file headings. */
export const homeDimensionLabels: Record<HomeDistributionDimension, string> = {
  SOURCE: 'Джерело надходження',
  CATEGORY: 'Категорія майна',
  BOOK: 'Книга обліку',
  LOCATION: 'Місце зберігання',
  PERSON: 'Відповідальна особа',
  SERVICE: 'Стан експлуатації',
};

/** Overlapping position counts cannot be summed or represented as sectors of a whole. */
export function hasOverlappingPositions(dimension: HomeDistributionDimension): boolean {
  return dimension === 'LOCATION' || dimension === 'PERSON' || dimension === 'SERVICE';
}

function compareNameAndKey(
  left: Pick<HomeRelationshipGroupDto, 'name' | 'key'>,
  right: Pick<HomeRelationshipGroupDto, 'name' | 'key'>,
): number {
  return left.name.localeCompare(right.name, 'uk-UA') || left.key.localeCompare(right.key);
}

/** Descending by the chosen metric. */
export function orderDistributionGroups(
  groups: readonly HomeDistributionRowDto[],
  metric: HomeDistributionMetric,
): HomeDistributionRowDto[] {
  const value = (group: HomeDistributionRowDto) =>
    metric === 'VALUE' ? group.valueMinor : group.positionCount;
  return [...groups].sort(
    (left, right) => value(right) - value(left) || compareNameAndKey(left, right),
  );
}

/** Parents descending by `sort`, each parent's children descending by value. */
export function orderRelationshipGroups(
  groups: readonly HomeRelationshipGroupDto[],
  sort: HomeRelationshipSort,
): HomeRelationshipGroupDto[] {
  const parentValue = (group: HomeRelationshipGroupDto) => {
    switch (sort) {
      case 'RELATIONS':
        return group.relatedCount;
      case 'POSITIONS':
        return group.positionCount;
      case 'VALUE':
        return group.valueMinor;
    }
  };
  return groups
    .map((group) => ({
      ...group,
      children: [...group.children].sort(
        (left, right) => right.valueMinor - left.valueMinor || compareNameAndKey(left, right),
      ),
    }))
    .sort(
      (left, right) => parentValue(right) - parentValue(left) || compareNameAndKey(left, right),
    );
}
