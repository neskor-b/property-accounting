import { describe, expect, it } from 'vitest';
import { mechanismTexts } from '../../src/features/operations/model/mechanism-texts';

describe('mechanismTexts', () => {
  it('names the posting action per mechanism', () => {
    expect(mechanismTexts('COMMISSION').postAction).toBe('Провести введення в експлуатацію');
    expect(mechanismTexts('DECOMMISSION').postAction).toBe('Провести повернення на зберігання');
    expect(mechanismTexts('TRANSFER').postAction).toBe('Провести операцію');
  });
  it('shows balance sides that the mechanism has', () => {
    expect(mechanismTexts('TRANSFER').balanceSides.map((s) => s.holder)).toEqual([
      'SOURCE',
      'DESTINATION',
    ]);
    expect(mechanismTexts('OUTGOING').balanceSides.map((s) => s.holder)).toEqual(['SOURCE']);
    expect(mechanismTexts('INCOMING').balanceSides.map((s) => s.holder)).toEqual(['DESTINATION']);
    expect(mechanismTexts(null).balanceSides).toEqual([]);
  });
  it('explains a missing eligible share only for state mechanisms', () => {
    expect(mechanismTexts('COMMISSION').emptyHolderMessage).toBe(
      'У вибраного тримача немає майна на зберіганні.',
    );
    expect(mechanismTexts('TRANSFER').emptyHolderMessage).toBe(
      'У вибраного джерела немає доступного майна.',
    );
    expect(mechanismTexts('TRANSFER').noEligibleShareMessage).toBeNull();
  });
  it('labels the date field of state mechanisms', () => {
    expect(mechanismTexts('COMMISSION').dateLabel).toBe('Дата введення в експлуатацію');
    expect(mechanismTexts('INCOMING').dateLabel).toBe('Дата операції');
  });
});
