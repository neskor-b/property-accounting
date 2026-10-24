import type { InventoryFilterOptionDto } from '../../../shared/inventory/contract';
import type { ReferenceDto } from '../../../shared/references/contract';

/** The id, or `'MISSING'` for the missing-reference entry — the same sentinel the drawer already
 * uses for an unset book/category/source/person. */
const missingOptionValue = 'MISSING';

/** One selectable value of a filter field's `Select`, as plain data. `label` is the plain text to
 * show; `muted` marks an entry the current selection leaves no cards for — the caller building
 * `Select`'s `options` decides how to render that (e.g. wrapping `label` in `Typography.Text`).
 * `searchText` carries the plain name `showSearch`'s `optionFilterProp` must point at. */
export type InventoryFilterSelectOption = {
  readonly value: string;
  readonly label: string;
  readonly muted: boolean;
  readonly searchText: string;
};

/** The options one inventory filter field's `Select` renders: a flat catalog before counts are
 * known, or two groups once they are (see `groupFilterOptions`). */
export type FilterSelectOptions = readonly (
  | InventoryFilterSelectOption
  | { readonly label: string; readonly options: readonly InventoryFilterSelectOption[] }
)[];

function referenceOption(value: string, name: string): InventoryFilterSelectOption {
  return { value, label: name, muted: false, searchText: name };
}

/**
 * Builds one filter field's `Select` options from its reference catalog and, once computed, the
 * card counts the current selection leaves for each value.
 *
 * `counts === undefined` (not yet computed, or the count failed): a flat catalog in `references`
 * order, with the missing-reference entry first when `missingLabel !== null`, no counts shown —
 * the panel's existing behaviour before any count exists.
 *
 * `counts` given: two groups — an untitled one holding every value with `cardCount > 0` (the
 * missing entry first, when present), labelled `` `${name} (${cardCount})` ``; and, only when
 * something is left over, `Немає в поточній вибірці` holding the rest, muted and without a count.
 * A reference absent from `counts` reads as `cardCount === 0` (`contract.ts`). An empty group is
 * never returned.
 */
export function groupFilterOptions(input: {
  readonly references: readonly ReferenceDto[];
  readonly counts: readonly InventoryFilterOptionDto[] | undefined;
  readonly missingLabel: string | null;
}): FilterSelectOptions {
  const { references, counts, missingLabel } = input;

  if (counts === undefined) {
    return [
      ...(missingLabel !== null ? [referenceOption(missingOptionValue, missingLabel)] : []),
      ...references.map((reference) => referenceOption(reference.id, reference.name)),
    ];
  }

  const cardCountByReferenceId = new Map(
    counts.map((count) => [count.referenceId, count.cardCount]),
  );
  const inSelection: InventoryFilterSelectOption[] = [];
  const rest: InventoryFilterSelectOption[] = [];

  function place(value: string, name: string, referenceId: string | null): void {
    const cardCount = cardCountByReferenceId.get(referenceId) ?? 0;
    if (cardCount > 0) {
      inSelection.push({
        value,
        label: `${name} (${cardCount})`,
        muted: false,
        searchText: name,
      });
    } else {
      rest.push({ value, label: name, muted: true, searchText: name });
    }
  }

  if (missingLabel !== null) {
    place(missingOptionValue, missingLabel, null);
  }
  for (const reference of references) {
    place(reference.id, reference.name, reference.id);
  }

  return [
    ...inSelection,
    ...(rest.length > 0 ? [{ label: 'Немає в поточній вибірці', options: rest }] : []),
  ];
}
