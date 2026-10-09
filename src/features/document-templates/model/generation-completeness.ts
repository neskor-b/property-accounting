import type { TemplateFormDto } from '../../../shared/document-templates/contract';

type WatchedGenerationValues = {
  readonly fields?: readonly ({ readonly value?: string } | undefined)[];
  readonly lists?: readonly (
    | {
        readonly rows?: readonly (
          { readonly cells?: readonly ({ readonly value?: string } | undefined)[] } | undefined
        )[];
      }
    | undefined
  )[];
};

export type GenerationCompleteness = {
  readonly total: number;
  readonly unfilled: readonly string[];
};

const isBlank = (value: string | undefined): boolean => !(value ?? '').trim();

/**
 * How many template labels have already received a value. A list counts as filled
 * when it has at least one non-empty cell. Empty labels do not block generation
 * (specification §8.8); this is only a hint before generating.
 */
export function generationCompleteness(
  form: TemplateFormDto,
  values: WatchedGenerationValues,
): GenerationCompleteness {
  const unfilledFields = form.fields.filter((_name, index) =>
    isBlank(values.fields?.[index]?.value),
  );
  const unfilledLists = form.lists
    .filter(
      (_list, index) =>
        !(values.lists?.[index]?.rows ?? []).some((row) =>
          (row?.cells ?? []).some((cell) => !isBlank(cell?.value)),
        ),
    )
    .map((list) => list.name);
  return {
    total: form.fields.length + form.lists.length,
    unfilled: [...unfilledFields, ...unfilledLists],
  };
}
