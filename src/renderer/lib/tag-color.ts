/**
 * `green` and `orange` already mean «Проведено» and «Чернетка», `red` reads as an error, and
 * `volcano` and `lime` are easily mistaken for orange and green, so they are not in the palette.
 * Two different tags may share a colour: the colour helps recognition, it does not encode a
 * value.
 */
const palette = ['magenta', 'gold', 'cyan', 'blue', 'geekblue', 'purple'] as const;

export type TagColor = (typeof palette)[number];

export function tagColor(label: string): TagColor {
  let hash = 0;
  for (const character of label.toLocaleLowerCase('uk-UA')) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 1_000_000_007;
  }
  return palette[hash % palette.length] ?? palette[0];
}
