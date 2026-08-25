import { describe, expect, it } from 'vitest';
import {
  documentFilterChips,
  documentFilterPatch,
  documentFiltersFromParams,
  documentSearchRequestFrom,
  type DocumentFilterValues,
} from '../../src/features/documents/model/document-list-filters';
import type { DocumentSearchParams } from '../../src/features/documents/model/document-search-params';

function filterValues(overrides: Partial<DocumentFilterValues> = {}): DocumentFilterValues {
  return {
    documentTypeId: null,
    statusId: null,
    registerId: null,
    dateFrom: '',
    dateTo: '',
    completion: null,
    ...overrides,
  };
}

function searchParams(overrides: Partial<DocumentSearchParams> = {}): DocumentSearchParams {
  return {
    query: '',
    documentTypeId: undefined,
    statusId: undefined,
    registerId: undefined,
    dateFrom: undefined,
    dateTo: undefined,
    completion: undefined,
    page: 1,
    ...overrides,
  };
}

describe('documentFiltersFromParams', () => {
  it('reproduces the route params as filter values, defaulting unset ids and dates', () => {
    // Catches a production change that breaks the route-params-to-filter-values mapping the
    // filters panel and the drawer draft both read.
    const filters = documentFiltersFromParams(searchParams());

    expect(filters).toEqual(filterValues());
  });

  it('carries a set filter straight through', () => {
    const filters = documentFiltersFromParams(
      searchParams({
        documentTypeId: 'type-1',
        statusId: 'status-1',
        registerId: 'register-1',
        dateFrom: '2026-08-01',
        dateTo: '2026-08-20',
        completion: 'FINAL',
      }),
    );

    expect(filters).toEqual(
      filterValues({
        documentTypeId: 'type-1',
        statusId: 'status-1',
        registerId: 'register-1',
        dateFrom: '2026-08-01',
        dateTo: '2026-08-20',
        completion: 'FINAL',
      }),
    );
  });
});

describe('documentSearchRequestFrom', () => {
  it('omits an unset optional filter from the request instead of sending it empty', () => {
    // Catches a production change that sends '' or null filters over IPC instead of leaving
    // them out, which would narrow the search unexpectedly.
    const request = documentSearchRequestFrom(searchParams({ query: 'акт' }), 0);

    expect(request).toEqual({ query: 'акт', limit: 20, offset: 0 });
  });

  it('passes a set date range and the other filters through, wrapping the type id in an array', () => {
    // Catches a production change to the request shape the search query sends over IPC.
    const request = documentSearchRequestFrom(
      searchParams({
        documentTypeId: 'type-1',
        statusId: 'status-1',
        registerId: 'register-1',
        dateFrom: '2026-08-01',
        dateTo: '2026-08-20',
        completion: 'UNFINISHED',
      }),
      40,
    );

    expect(request).toEqual({
      query: '',
      documentTypeIds: ['type-1'],
      statusId: 'status-1',
      registerId: 'register-1',
      dateFrom: '2026-08-01',
      dateTo: '2026-08-20',
      completion: 'UNFINISHED',
      limit: 20,
      offset: 40,
    });
  });
});

describe('documentFilterPatch', () => {
  it('drops a status carried in the draft when the draft has no document type at all', () => {
    // Catches a production change that lets a status survive in the URL for a document type
    // the user no longer has selected — the only shape this function still has to guard against.
    const draft = filterValues({ documentTypeId: null, statusId: 'status-1' });

    const patch = documentFilterPatch(draft);

    expect(patch.documentTypeId).toBeUndefined();
    expect(patch.statusId).toBeUndefined();
  });

  it('passes a freshly chosen type and its matching status through together on a single Apply', () => {
    // Regression test for the bug this single-argument signature fixes: the previous two-argument
    // version compared the draft's type against whatever was *previously applied* on the route and
    // stripped statusId whenever they differed — which included the primary supported case, a user
    // opening the drawer with nothing applied, picking a type and a status together, and clicking
    // Застосувати once (§8.4: status only ever appears once a type is chosen). That silently
    // dropped the status on the very first Apply. `documentFilterPatch` is now a value rule on the
    // draft alone — `DocumentFilterDrawer`'s own type `Select` already resets `statusId` to `null`
    // in the same `setDraft` call as any type change, so a draft with a non-null `documentTypeId`
    // and a `statusId` is always self-consistent by construction, and both must reach the patch.
    const draft = filterValues({ documentTypeId: 'type-1', statusId: 'status-1' });

    const patch = documentFilterPatch(draft);

    expect(patch.documentTypeId).toBe('type-1');
    expect(patch.statusId).toBe('status-1');
  });

  it('keeps the status when the document type is unchanged from a prior apply', () => {
    const draft = filterValues({ documentTypeId: 'type-1', statusId: 'status-2' });

    const patch = documentFilterPatch(draft);

    expect(patch).toEqual({
      documentTypeId: 'type-1',
      statusId: 'status-2',
      registerId: undefined,
      dateFrom: undefined,
      dateTo: undefined,
      completion: undefined,
    });
  });

  it('turns a cleared date field back into undefined, never an empty string', () => {
    // Catches a production change that writes '' back into the route, which would defeat the
    // route schema's own `''` -> `undefined` normalisation and desync the two directions.
    const draft = filterValues({ dateFrom: '', dateTo: '' });

    const patch = documentFilterPatch(draft);

    expect(patch.dateFrom).toBeUndefined();
    expect(patch.dateTo).toBeUndefined();
  });
});

describe('documentFilterChips', () => {
  const names = {
    documentTypeName: (id: string) => ({ 'type-1': 'Накладна-вимога' })[id],
    statusName: (id: string) => ({ 'status-1': 'Чернетка' })[id],
    registerName: (id: string) => ({ 'register-1': '№3' })[id],
  };

  it('produces no chips for default, unset filter values', () => {
    // Catches a production change that renders an empty chip row's worth of chips for nothing.
    expect(documentFilterChips(filterValues(), names)).toEqual([]);
  });

  it('produces a chip with a Ukrainian label and a stable key for an applied filter', () => {
    const chips = documentFilterChips(filterValues({ documentTypeId: 'type-1' }), names);

    expect(chips).toEqual([{ key: 'documentTypeId', label: 'Тип: Накладна-вимога' }]);
  });

  it('produces one chip per applied filter, including a formatted date range and completion', () => {
    const chips = documentFilterChips(
      filterValues({
        documentTypeId: 'type-1',
        statusId: 'status-1',
        registerId: 'register-1',
        dateFrom: '2026-08-01',
        dateTo: '2026-08-20',
        completion: 'UNFINISHED',
      }),
      names,
    );

    expect(chips).toEqual([
      { key: 'documentTypeId', label: 'Тип: Накладна-вимога' },
      { key: 'statusId', label: 'Статус: Чернетка' },
      { key: 'registerId', label: 'Журнал: №3' },
      { key: 'dateRange', label: 'Дата: 01.08.2026 – 20.08.2026' },
      { key: 'completion', label: 'Завершеність: Не завершено' },
    ]);
  });

  it('omits a chip for an id whose display name is not yet known', () => {
    // Catches a production change that would show a raw id (or crash) while a reference list is
    // still loading.
    const chips = documentFilterChips(filterValues({ documentTypeId: 'unknown-type' }), names);

    expect(chips).toEqual([]);
  });
});
