import type { GrammaticalGender } from '../../domain/inflection';

export type PersonAttributeDto = {
  readonly id: string;
  readonly name: string;
  readonly sortOrder: number;
  readonly isActive: boolean;
  readonly showInTable: boolean;
};

export type ResponsiblePersonDto = {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly updatedAt: string;
  readonly gender: GrammaticalGender | null;
  /** Every assignment, including those to deactivated locations, ordered by location id. */
  readonly locationIds: readonly string[];
  readonly attributeValues: readonly { readonly attributeId: string; readonly value: string }[];
};

/** Screen read: a person with gender and attribute values in one query. */
export interface ResponsiblePeopleQueries {
  list(input: { includeInactive: boolean }): readonly ResponsiblePersonDto[];
}
