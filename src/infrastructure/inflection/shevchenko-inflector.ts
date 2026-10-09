import * as shevchenko from 'shevchenko';
import { InflectorError, type Inflector } from '../../application/document-templates/ports';
import type { GrammaticalGender, IndirectCase, PersonNameParts } from '../../domain/inflection';

const genders: Record<GrammaticalGender, shevchenko.GrammaticalGender> = {
  MASCULINE: shevchenko.GrammaticalGender.MASCULINE,
  FEMININE: shevchenko.GrammaticalGender.FEMININE,
};

const inflectIn = {
  GENITIVE: shevchenko.inGenitive,
  DATIVE: shevchenko.inDative,
  ACCUSATIVE: shevchenko.inAccusative,
  ABLATIVE: shevchenko.inAblative,
  LOCATIVE: shevchenko.inLocative,
  VOCATIVE: shevchenko.inVocative,
} satisfies Record<IndirectCase, unknown>;

async function libraryCall<Value>(call: () => Promise<Value>): Promise<Value> {
  try {
    return await call();
  } catch (error) {
    throw new InflectorError({ cause: error });
  }
}

/** The only module that imports `shevchenko`; absent name parts are never passed to it. */
export class ShevchenkoInflector implements Inflector {
  async detectGender(input: {
    givenName: string | null;
    patronymicName: string | null;
  }): Promise<GrammaticalGender | null> {
    if (input.givenName === null && input.patronymicName === null) return null;
    const detected = await libraryCall(() =>
      shevchenko.detectGender({
        ...(input.givenName === null ? {} : { givenName: input.givenName }),
        ...(input.patronymicName === null ? {} : { patronymicName: input.patronymicName }),
      }),
    );
    if (detected === shevchenko.GrammaticalGender.MASCULINE) return 'MASCULINE';
    if (detected === shevchenko.GrammaticalGender.FEMININE) return 'FEMININE';
    return null;
  }

  async inflectName(
    input: PersonNameParts & { gender: GrammaticalGender; grammaticalCase: IndirectCase },
  ): Promise<PersonNameParts> {
    const inflected = await libraryCall(() =>
      inflectIn[input.grammaticalCase]({
        gender: genders[input.gender],
        familyName: input.familyName,
        ...(input.givenName === null ? {} : { givenName: input.givenName }),
        ...(input.patronymicName === null ? {} : { patronymicName: input.patronymicName }),
      }),
    );
    return {
      familyName: inflected.familyName ?? input.familyName,
      givenName: input.givenName === null ? null : (inflected.givenName ?? input.givenName),
      patronymicName:
        input.patronymicName === null ? null : (inflected.patronymicName ?? input.patronymicName),
    };
  }
}
