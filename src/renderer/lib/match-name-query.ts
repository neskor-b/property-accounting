// An apostrophe in full names and titles is typed with at least four characters (' ’ ʼ `), so the search
// reduces them to one: «Мар'яна» must find «Мар’яна» typed in another keyboard layout.
const apostrophes = /['’ʼ`]/g;

function normalizeName(value: string): string {
  return value.replace(apostrophes, "'").replace(/\s+/g, ' ').trim().toLocaleLowerCase('uk');
}

// Case-insensitive partial match (specification §8); an empty query lets everything through.
export function matchesNameQuery(name: string, query: string): boolean {
  const normalizedQuery = normalizeName(query);
  return normalizedQuery === '' || normalizeName(name).includes(normalizedQuery);
}
