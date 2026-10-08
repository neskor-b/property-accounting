import {
  applyLetterCase,
  joinTokens,
  recognizePersonName,
  splitWords,
  type GrammaticalCase,
  type GrammaticalGender,
  type IndirectCase,
  type PersonNameParts,
  type TextToken,
} from '../../../domain/inflection';
import { err, ok, type Result } from '../../../domain/result';
import type { Inflector } from '../../ports/inflector';

export type InflectionTarget = 'PERSON_NAME' | 'PHRASE';
export type InflectionWarning = 'GENDER_UNKNOWN' | 'NAME_NOT_RECOGNIZED';
export type InflectionRequest = {
  text: string;
  grammaticalCase: GrammaticalCase;
  as: InflectionTarget;
  gender: GrammaticalGender | null;
};
export type InflectedValue = { text: string; warning: InflectionWarning | null };
export type InflectionFailure = {
  code: 'INFLECTION_FAILED';
  message: 'Не вдалося відмінити значення';
};

const inflectionFailed: InflectionFailure = {
  code: 'INFLECTION_FAILED',
  message: 'Не вдалося відмінити значення',
};

/** Pure text transformation: no database, no transaction. */
export class InflectTemplateValues {
  public constructor(private readonly inflector: Inflector) {}

  public async inflect(
    requests: readonly InflectionRequest[],
  ): Promise<Result<readonly InflectedValue[], InflectionFailure>> {
    try {
      const values: InflectedValue[] = [];
      for (const request of requests) values.push(await this.inflectOne(request));
      return ok(values);
    } catch {
      return err(inflectionFailed);
    }
  }

  private async inflectOne(request: InflectionRequest): Promise<InflectedValue> {
    if (request.grammaticalCase === 'NOMINATIVE' || request.text.trim() === '')
      return { text: request.text, warning: null };
    const tokens = splitWords(request.text);
    const grammaticalCase = request.grammaticalCase;
    return request.as === 'PHRASE'
      ? { text: await this.inflectPhrase({ tokens, grammaticalCase }), warning: null }
      : this.inflectPersonName({
          tokens,
          text: request.text,
          grammaticalCase,
          gender: request.gender,
        });
  }

  private async inflectPhrase(input: {
    tokens: readonly TextToken[];
    grammaticalCase: IndirectCase;
  }): Promise<string> {
    const inflected: TextToken[] = [];
    for (const token of input.tokens) {
      if (token.kind !== 'WORD') {
        inflected.push(token);
        continue;
      }
      const name = await this.inflector.inflectName({
        gender: 'MASCULINE',
        grammaticalCase: input.grammaticalCase,
        familyName: token.text,
        givenName: null,
        patronymicName: null,
      });
      inflected.push({
        kind: 'WORD',
        text: applyLetterCase({ pattern: token.text, word: name.familyName }),
      });
    }
    return joinTokens(inflected);
  }

  private async inflectPersonName(input: {
    tokens: readonly TextToken[];
    text: string;
    grammaticalCase: IndirectCase;
    gender: GrammaticalGender | null;
  }): Promise<InflectedValue> {
    const parts = recognizePersonName(input.tokens);
    if (parts === null) return { text: input.text, warning: 'NAME_NOT_RECOGNIZED' };
    const gender = input.gender ?? (await this.inflector.detectGender(parts));
    const name = await this.inflector.inflectName({
      ...parts,
      gender: gender ?? 'MASCULINE',
      grammaticalCase: input.grammaticalCase,
    });
    return {
      text: replaceNameWords({ tokens: input.tokens, original: parts, inflected: name }),
      warning: gender === null ? 'GENDER_UNKNOWN' : null,
    };
  }
}

function replaceNameWords(input: {
  tokens: readonly TextToken[];
  original: PersonNameParts;
  inflected: PersonNameParts;
}): string {
  const replacements = [
    [input.original.familyName, input.inflected.familyName],
    [input.original.givenName, input.inflected.givenName],
    [input.original.patronymicName, input.inflected.patronymicName],
  ].filter((pair): pair is [string, string] => pair[0] !== null && pair[1] !== null);
  let next = 0;
  return joinTokens(
    input.tokens.map((token) => {
      if (token.kind !== 'WORD') return token;
      const [pattern, word] = replacements[next++];
      return { kind: 'WORD', text: applyLetterCase({ pattern, word }) };
    }),
  );
}
