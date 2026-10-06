import { describe, expect, it } from 'vitest';
import { mechanismCopy } from '../../src/features/operations/model/mechanism-copy';

describe('mechanismCopy', () => {
  it('names the posting action per mechanism', () => {
    expect(mechanismCopy('COMMISSION').postAction).toBe('Провести введення в експлуатацію');
    expect(mechanismCopy('DECOMMISSION').postAction).toBe('Провести повернення на зберігання');
    expect(mechanismCopy('TRANSFER').postAction).toBe('Провести операцію');
  });
  it('shows balance sides that the mechanism has', () => {
    expect(mechanismCopy('TRANSFER').balanceSides.map((s) => s.holder)).toEqual(['SOURCE', 'DESTINATION']);
    expect(mechanismCopy('OUTGOING').balanceSides.map((s) => s.holder)).toEqual(['SOURCE']);
    expect(mechanismCopy('INCOMING').balanceSides.map((s) => s.holder)).toEqual(['DESTINATION']);
    expect(mechanismCopy(null).balanceSides).toEqual([]);
  });
  it('explains a missing eligible share only for state mechanisms', () => {
    expect(mechanismCopy('COMMISSION').emptyHolderMessage).toBe('У вибраного тримача немає майна на зберіганні.');
    expect(mechanismCopy('TRANSFER').emptyHolderMessage).toBe('У вибраного джерела немає доступного майна.');
    expect(mechanismCopy('TRANSFER').noEligibleShareMessage).toBeNull();
  });
  it('labels the date field of state mechanisms', () => {
    expect(mechanismCopy('COMMISSION').dateLabel).toBe('Дата введення в експлуатацію');
    expect(mechanismCopy('INCOMING').dateLabel).toBe('Дата операції');
  });
});
