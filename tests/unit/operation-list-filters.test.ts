import { describe, expect, it } from 'vitest';
import {
  operationFilterChips,
  operationFilterPatch,
  operationFiltersFromParams,
  operationJournalRequestFrom,
  type OperationFilterValues,
} from '../../src/features/operations/model/operation-list-filters';
import type { OperationSearchParams } from '../../src/features/operations/model/operation-search-params';

const emptyRoute: OperationSearchParams = { page: 1 };

const noNames = { operationTypeName: () => undefined };
const names = {
  operationTypeName: (id: string) => (id === 'initial-balance' ? 'Початковий залишок' : undefined),
};

const unset: OperationFilterValues = {
  operationTypeId: null,
  dateFrom: '',
  dateTo: '',
  state: null,
  editedOnly: false,
};

describe('operationFiltersFromParams', () => {
  it('порожній маршрут дає повністю незадану чернетку', () => {
    expect(operationFiltersFromParams(emptyRoute)).toEqual(unset);
  });
});

describe('operationJournalRequestFrom', () => {
  it('відсутній стан у маршруті стає ALL у запиті', () => {
    expect(operationJournalRequestFrom(emptyRoute, 0).state).toBe('ALL');
  });

  it('незаданий фільтр не потрапляє в запит як порожній рядок', () => {
    const request = operationJournalRequestFrom(emptyRoute, 0);
    expect(request).not.toHaveProperty('operationTypeId');
    expect(request).not.toHaveProperty('dateFrom');
    expect(request).not.toHaveProperty('editedOnly');
  });

  it('несе розмір сторінки й зсув', () => {
    const request = operationJournalRequestFrom(emptyRoute, 40);
    expect(request.limit).toBe(20);
    expect(request.offset).toBe(40);
  });

  it('задані фільтри доїжджають без змін', () => {
    const request = operationJournalRequestFrom(
      { page: 1, operationTypeId: 'initial-balance', dateFrom: '2026-08-01', state: 'DRAFT', editedOnly: true },
      0,
    );
    expect(request).toMatchObject({
      operationTypeId: 'initial-balance',
      dateFrom: '2026-08-01',
      state: 'DRAFT',
      editedOnly: true,
    });
  });
});

describe('operationFilterPatch', () => {
  it('порожні значення чернетки стають undefined, а не порожнім рядком', () => {
    expect(operationFilterPatch(unset)).toEqual({
      operationTypeId: undefined,
      dateFrom: undefined,
      dateTo: undefined,
      state: undefined,
      editedOnly: undefined,
    });
  });

  it('editedOnly=false не записується в маршрут', () => {
    expect(operationFilterPatch({ ...unset, editedOnly: false }).editedOnly).toBeUndefined();
    expect(operationFilterPatch({ ...unset, editedOnly: true }).editedOnly).toBe(true);
  });
});

describe('operationFilterChips', () => {
  it('без застосованих фільтрів чіпів немає', () => {
    expect(operationFilterChips(unset, names)).toEqual([]);
  });

  it('тип операції без відомої назви чіпа не дає', () => {
    expect(operationFilterChips({ ...unset, operationTypeId: 'initial-balance' }, noNames)).toEqual([]);
  });

  it('називає тип, стан, діапазон дат і ознаку редагування у сталому порядку', () => {
    const chips = operationFilterChips(
      {
        operationTypeId: 'initial-balance',
        dateFrom: '2026-08-01',
        dateTo: '2026-08-31',
        state: 'DRAFT',
        editedOnly: true,
      },
      names,
    );
    expect(chips.map((chip) => chip.label)).toEqual([
      'Тип: Початковий залишок',
      'Стан: Чернетки',
      'Дата: 01.08.2026 – 31.08.2026',
      'Лише редаговані',
    ]);
    expect(chips.map((chip) => chip.key)).toEqual([
      'operationTypeId',
      'state',
      'dateRange',
      'editedOnly',
    ]);
  });

  it('однобічний діапазон дат показує многокрапку', () => {
    expect(operationFilterChips({ ...unset, dateFrom: '2026-08-01' }, names)[0].label)
      .toBe('Дата: 01.08.2026 – …');
  });
});
