import type {
  HomeRelationshipGroupDto,
  HomeRelationshipsDto,
} from '../../../shared/home/contract';
import type { HomeSelection } from './home-search-params';

export type HomeRelationshipSort = HomeSelection['relationshipSort'];

function compareNameAndKey(
  left: Pick<HomeRelationshipGroupDto, 'name' | 'key'>,
  right: Pick<HomeRelationshipGroupDto, 'name' | 'key'>,
): number {
  return left.name.localeCompare(right.name, 'uk-UA') || left.key.localeCompare(right.key);
}

/** Sorts one relationship DTO deterministically and clamps its parent-group page. */
export function getRelationshipPresentation(input: {
  readonly relationships: HomeRelationshipsDto;
  readonly sort: HomeRelationshipSort;
  readonly page: number;
}): {
  readonly sortedGroups: readonly HomeRelationshipGroupDto[];
  readonly page: number;
} {
  const parentValue = (group: HomeRelationshipGroupDto) => {
    switch (input.sort) {
      case 'RELATIONS':
        return group.relatedCount;
      case 'POSITIONS':
        return group.positionCount;
      case 'VALUE':
        return group.valueMinor;
    }
  };
  const sortedGroups = input.relationships.groups
    .map((group) => ({
      ...group,
      children: [...group.children].sort(
        (left, right) => right.valueMinor - left.valueMinor || compareNameAndKey(left, right),
      ),
    }))
    .sort(
      (left, right) => parentValue(right) - parentValue(left) || compareNameAndKey(left, right),
    );
  return {
    sortedGroups,
    page: Math.min(input.page, Math.max(1, Math.ceil(sortedGroups.length / 10))),
  };
}
