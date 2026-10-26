import { describe, expect, it } from 'vitest';
import {
  orderDistributionGroups,
  orderRelationshipGroups,
} from '../../src/shared/home/balance-analytics';
import type {
  HomeDistributionRowDto,
  HomeRelationshipChildDto,
  HomeRelationshipGroupDto,
} from '../../src/shared/home/contract';

function row(key: string, name: string, valueMinor: number, positionCount: number) {
  return {
    key,
    name,
    referenceId: key,
    valueMinor,
    positionCount,
  } satisfies HomeDistributionRowDto;
}

function child(key: string, valueMinor: number): HomeRelationshipChildDto {
  return { key, name: key, referenceId: key, valueMinor, positionCount: 1, isMissing: false };
}

function parent(
  key: string,
  input: { relatedCount: number; positionCount: number; valueMinor: number },
  children: readonly HomeRelationshipChildDto[] = [],
): HomeRelationshipGroupDto {
  return { key, name: key, referenceId: key, isMissing: false, children, ...input };
}

describe('orderDistributionGroups', () => {
  const groups = [
    row('b', 'Бета', 100, 5),
    row('a', 'Альфа', 100, 2),
    row('c', 'Гама', 300, 1),
    row('a2', 'Альфа', 100, 9),
  ];

  it('orders distribution groups by the metric, then name, then key', () => {
    expect(orderDistributionGroups(groups, 'VALUE').map((group) => group.key)).toEqual([
      'c',
      'a',
      'a2',
      'b',
    ]);
    expect(orderDistributionGroups(groups, 'POSITIONS').map((group) => group.key)).toEqual([
      'a2',
      'b',
      'a',
      'c',
    ]);
  });

  it('does not mutate input', () => {
    const before = groups.map((group) => group.key);
    orderDistributionGroups(groups, 'VALUE');
    expect(groups.map((group) => group.key)).toEqual(before);
  });
});

describe('orderRelationshipGroups', () => {
  const groups = [
    parent('x', { relatedCount: 1, positionCount: 9, valueMinor: 100 }),
    parent('y', { relatedCount: 3, positionCount: 1, valueMinor: 200 }),
    parent('z', { relatedCount: 2, positionCount: 5, valueMinor: 300 }, [
      child('small', 100),
      child('large', 300),
    ]),
  ];

  it('orders relationship parents by sort and children by value', () => {
    expect(orderRelationshipGroups(groups, 'RELATIONS').map((group) => group.key)).toEqual([
      'y',
      'z',
      'x',
    ]);
    expect(orderRelationshipGroups(groups, 'POSITIONS').map((group) => group.key)).toEqual([
      'x',
      'z',
      'y',
    ]);
    const byValue = orderRelationshipGroups(groups, 'VALUE');
    expect(byValue.map((group) => group.key)).toEqual(['z', 'y', 'x']);
    expect(byValue[0]?.children.map((entry) => entry.key)).toEqual(['large', 'small']);
  });

  it('does not mutate input', () => {
    const children = groups[2]?.children.map((entry) => entry.key);
    orderRelationshipGroups(groups, 'VALUE');
    expect(groups.map((group) => group.key)).toEqual(['x', 'y', 'z']);
    expect(groups[2]?.children.map((entry) => entry.key)).toEqual(children);
  });
});
