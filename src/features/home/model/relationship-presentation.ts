import { orderRelationshipGroups } from '../../../shared/home/balance-analytics';
import type {
  HomeRelationshipGroupDto,
  HomeRelationshipSort,
  HomeRelationshipsDto,
} from '../../../shared/home/contract';

/** Sorts one relationship DTO deterministically and clamps its parent-group page. */
export function getRelationshipPresentation(input: {
  readonly relationships: HomeRelationshipsDto;
  readonly sort: HomeRelationshipSort;
  readonly page: number;
}): {
  readonly sortedGroups: readonly HomeRelationshipGroupDto[];
  readonly page: number;
} {
  const sortedGroups = orderRelationshipGroups(input.relationships.groups, input.sort);
  return {
    sortedGroups,
    page: Math.min(input.page, Math.max(1, Math.ceil(sortedGroups.length / 10))),
  };
}
