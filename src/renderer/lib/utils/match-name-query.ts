// Апостроф у ПІБ і назвах набирають щонайменше чотирма символами (' ’ ʼ `), тож пошук
// зводить їх до одного: «Мар'яна» має знаходити «Мар’яна», набрану з іншої розкладки.
const apostrophes = /['’ʼ`]/g;

function normalizeName(value: string): string {
  return value.replace(apostrophes, "'").replace(/\s+/g, ' ').trim().toLocaleLowerCase('uk');
}

// Частковий збіг без урахування регістру (специфікація §8); порожній запит пропускає все.
export function matchesNameQuery(name: string, query: string): boolean {
  const normalizedQuery = normalizeName(query);
  return normalizedQuery === '' || normalizeName(name).includes(normalizedQuery);
}
