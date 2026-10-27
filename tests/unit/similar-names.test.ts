import { describe, expect, it } from 'vitest';
import { groupSimilarNames, normalizeCardName } from '../../src/domain/data-quality/similar-names';

const card = (id: string, nomenclatureNumber: string, name: string) => ({
  id,
  nomenclatureNumber,
  name,
});

describe('normalizeCardName', () => {
  it('ignores case, punctuation, surrounding and repeated spaces', () => {
    expect(normalizeCardName('Стіл')).toBe('стіл');
    expect(normalizeCardName('  стіл ')).toBe('стіл');
    expect(normalizeCardName('Стіл.')).toBe('стіл');
    expect(normalizeCardName('Стіл   письмовий,  дерев’яний')).toBe('стіл письмовий деревяний');
  });

  it('drops apostrophes so that spelling variants of one word meet', () => {
    expect(normalizeCardName("Об'єкт")).toBe(normalizeCardName('Обєкт'));
    expect(normalizeCardName('Об’єкт')).toBe(normalizeCardName('Обʼєкт'));
  });

  it('keeps digits, so numbered items stay different', () => {
    expect(normalizeCardName('Бронежилет А1')).not.toBe(normalizeCardName('Бронежилет А2'));
  });

  it('turns a name of punctuation only into an empty string', () => {
    expect(normalizeCardName(' - . ')).toBe('');
  });
});

describe('groupSimilarNames', () => {
  it('groups cards of equal normalized names and orders cards by nomenclature number', () => {
    const groups = groupSimilarNames([
      card('b', 'N-2', 'стіл '),
      card('a', 'N-1', 'Стіл'),
      card('c', 'N-3', 'Стіл.'),
      card('d', 'N-4', 'Крісло'),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.cards.map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });

  it('leaves a name that occurs once and numbered variants alone', () => {
    expect(
      groupSimilarNames([card('a', 'N-1', 'Бронежилет А1'), card('b', 'N-2', 'Бронежилет А2')]),
    ).toEqual([]);
  });

  it('never groups names that normalize to nothing', () => {
    expect(groupSimilarNames([card('a', 'N-1', '-'), card('b', 'N-2', '.')])).toEqual([]);
  });

  it('orders groups by normalized name', () => {
    const groups = groupSimilarNames([
      card('1', 'N-1', 'Яблуко'),
      card('2', 'N-2', 'яблуко'),
      card('3', 'N-3', 'Ґанок'),
      card('4', 'N-4', 'ґанок'),
      card('5', 'N-5', 'Абажур'),
      card('6', 'N-6', 'абажур'),
    ]);

    expect(groups.map((group) => group.cards[0]?.name.toLocaleLowerCase('uk-UA'))).toEqual([
      'абажур',
      'ґанок',
      'яблуко',
    ]);
  });
});
