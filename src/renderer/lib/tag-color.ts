/**
 * `green` і `orange` уже означають «Проведено» і «Чернетка», `red` читається як
 * помилка, а `volcano` і `lime` з розгону читаються за orange і green — тому їх
 * у палітрі немає. Збіг кольору в двох різних позначок допустимий: колір
 * допомагає впізнавати, а не кодує значення.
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
