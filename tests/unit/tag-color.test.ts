import { afterEach, describe, expect, it, vi } from 'vitest';
import { tagColor } from '../../src/renderer/lib/utils/tag-color';

const semanticColours = ['green', 'orange', 'red', 'volcano', 'lime'];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('колір позначки', () => {
  it('дає той самий колір на той самий текст', () => {
    expect(tagColor('чекаємо накладну')).toBe(tagColor('чекаємо накладну'));
  });

  it('не залежить від регістру', () => {
    expect(tagColor('Терміново')).toBe(tagColor('терміново'));
  });

  it('згортає регістр явно за українською локаллю', () => {
    const lowerCase = vi.spyOn(String.prototype, 'toLocaleLowerCase');

    tagColor('I');

    expect(lowerCase).toHaveBeenCalledWith('uk-UA');
  });

  it('використовує фіксовану несемантичну палітру', () => {
    expect(['', 'a', 'b', 'c', 'd', 'e'].map(tagColor)).toEqual([
      'magenta',
      'gold',
      'cyan',
      'blue',
      'geekblue',
      'purple',
    ]);
  });

  it('хешує символ поза BMP як одну кодову точку', () => {
    expect(tagColor('😀')).toBe('geekblue');
  });

  it('ніколи не бере колір, який уже щось означає', () => {
    const labels = Array.from({ length: 200 }, (_, index) => `позначка ${index}`);
    for (const label of labels) {
      expect(semanticColours).not.toContain(tagColor(label));
    }
  });

  it('розводить різні тексти по палітрі', () => {
    const labels = Array.from({ length: 60 }, (_, index) => `тег ${index}`);
    const used = new Set(labels.map((label) => tagColor(label)));
    expect(used.size).toBeGreaterThan(1);
  });

  it('не падає на порожньому рядку', () => {
    expect(typeof tagColor('')).toBe('string');
  });
});
