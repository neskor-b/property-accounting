/** A card as the similar-name check sees it: identity, number for ordering, and the name. */
export type NamedCard = {
  readonly id: string;
  readonly nomenclatureNumber: string;
  readonly name: string;
};

/** Two or more cards whose names normalize to the same text. */
export type SimilarNameGroup = {
  readonly cards: readonly NamedCard[];
};

const apostrophes = /['’ʼ`]/gu;
const notLettersOrDigits = /[^\p{L}\p{N}]+/gu;

/**
 * The form in which two card names are compared: lower case, apostrophes dropped (so «Об'єкт» and
 * «Обєкт» meet), every other run of punctuation or spaces collapsed to one space, edges trimmed.
 * Digits stay, so «А1» and «А2» differ. A name of punctuation only becomes an empty string.
 */
export function normalizeCardName(name: string): string {
  return name
    .toLocaleLowerCase('uk-UA')
    .replace(apostrophes, '')
    .replace(notLettersOrDigits, ' ')
    .trim();
}

/**
 * Groups of two or more cards with equal normalized names, ordered by that name, the cards of a
 * group by nomenclature number. A name that normalizes to nothing joins no group.
 */
export function groupSimilarNames(cards: readonly NamedCard[]): SimilarNameGroup[] {
  const byName = new Map<string, NamedCard[]>();
  for (const card of cards) {
    const key = normalizeCardName(card.name);
    if (key === '') continue;
    byName.set(key, [...(byName.get(key) ?? []), card]);
  }
  return [...byName.entries()]
    .filter(([, members]) => members.length >= 2)
    .sort(([left], [right]) => left.localeCompare(right, 'uk'))
    .map(([, members]) => ({
      cards: [...members].sort((left, right) =>
        left.nomenclatureNumber.localeCompare(right.nomenclatureNumber, 'uk'),
      ),
    }));
}
