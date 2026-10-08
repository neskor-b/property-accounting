import type { GrammaticalGender, IndirectCase, PersonNameParts } from '../../domain/inflection';

export interface Inflector {
  /** `null` when the library cannot tell the gender from the given and patronymic names. */
  detectGender(input: {
    givenName: string | null;
    patronymicName: string | null;
  }): Promise<GrammaticalGender | null>;
  inflectName(
    input: PersonNameParts & { gender: GrammaticalGender; grammaticalCase: IndirectCase },
  ): Promise<PersonNameParts>;
}
