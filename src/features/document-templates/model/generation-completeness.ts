import type { TemplateFormDto } from '../../../shared/contracts';

type WatchedGenerationValues = {
  readonly fields?: readonly ({ readonly value?: string } | undefined)[];
  readonly lists?: readonly ({
    readonly rows?: readonly ({ readonly cells?: readonly ({ readonly value?: string } | undefined)[] } | undefined)[];
  } | undefined)[];
};

export type GenerationCompleteness = {
  readonly total: number;
  readonly unfilled: readonly string[];
};

const isBlank = (value: string | undefined): boolean => !(value ?? '').trim();

/**
 * Скільки міток шаблону вже отримали значення. Список вважається заповненим,
 * коли в ньому є хоч одна непорожня клітинка. Порожні мітки генерацію не блокують
 * (специфікація §8.8) — це лише підказка перед формуванням.
 */
export function generationCompleteness(
  form: TemplateFormDto,
  values: WatchedGenerationValues,
): GenerationCompleteness {
  const unfilledFields = form.fields.filter((_name, index) => isBlank(values.fields?.[index]?.value));
  const unfilledLists = form.lists
    .filter((_list, index) =>
      !(values.lists?.[index]?.rows ?? []).some((row) => (row?.cells ?? []).some((cell) => !isBlank(cell?.value))))
    .map((list) => list.name);
  return {
    total: form.fields.length + form.lists.length,
    unfilled: [...unfilledFields, ...unfilledLists],
  };
}
