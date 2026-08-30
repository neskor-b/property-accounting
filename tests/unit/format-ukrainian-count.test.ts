import { describe, expect, it } from 'vitest';
import { formatUkrainianCount } from '../../src/features/inventory/lib/formatUkrainianCount';

describe('formatUkrainianCount', () => {
  const operationForms = {
    one: 'операція',
    few: 'операції',
    many: 'операцій',
    other: 'операції',
  } as const;

  it.each([
    [1, '1 операція'],
    [2, '2 операції'],
    [4, '4 операції'],
    [5, '5 операцій'],
    [21, '21 операція'],
  ])('formats %s with the matching Ukrainian plural form', (count, expected) => {
    expect(formatUkrainianCount(count, operationForms)).toBe(expected);
  });
});
