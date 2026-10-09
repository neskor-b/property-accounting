import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { PageDto } from '../../src/shared/contracts';

import type { DocumentDto } from '../../src/shared/documents/contract';
import {
  excludeDocumentOptionPage,
  invalidateDocument,
} from '../../src/features/documents/api/document-api';
import {
  nextSearchSelectPageOffset,
  resolveSearchSelectSelection,
  searchSelectErrorMessage,
  searchSelectOptionState,
} from '../../src/renderer/lib/components/SearchSelect/use-search-select-source';

function document(id: string): DocumentDto {
  return {
    id,
    documentTypeId: 'type-1',
    documentTypeName: 'Тип',
    number: id,
    documentDate: '2026-08-30',
    statusId: 'status-1',
    statusName: 'Статус',
    registerId: null,
    registerName: null,
    registerEntryNumber: null,
    registeredOn: null,
    isSigned: false,
    note: null,
    createdAt: '2026-08-30T00:00:00.000Z',
    updatedAt: '2026-08-30T00:00:00.000Z',
    tags: [],
  };
}

describe('document query invalidation', () => {
  it('invalidates document summaries after a document mutation', async () => {
    const queryClient = new QueryClient();
    const summaryKey = ['documents', 'summary', 'document-1'] as const;
    queryClient.setQueryData(summaryKey, { id: 'document-1' });

    await invalidateDocument(queryClient, 'document-1');

    expect(queryClient.getQueryState(summaryKey)?.isInvalidated).toBe(true);
  });
});

describe('SearchSelect selected summaries', () => {
  it('exposes an externally batched selected-summary failure for Ukrainian error feedback', () => {
    const error = new Error('Не вдалося завантажити документи');
    const selection = resolveSearchSelectSelection<DocumentDto>(
      { kind: 'provided', option: null, error },
      null,
      null,
      (item) => ({ value: item.id, label: item.number ?? item.id }),
    );

    expect(searchSelectErrorMessage(null, selection.error)).toBe(
      'Не вдалося завантажити документи',
    );
  });

  it('retains an out-of-result selected option without counting it as a loaded result', () => {
    const loadedOptions = [
      { value: 'document-1', label: 'Документ 1' },
      { value: 'document-2', label: 'Документ 2' },
    ];
    const selectedOption = { value: 'document-archived', label: 'Архівний документ' };

    expect(searchSelectOptionState(loadedOptions, selectedOption.value, selectedOption)).toEqual({
      options: [selectedOption, ...loadedOptions],
      loadedResultCount: 2,
    });
  });
});

describe('document self-exclusion pagination', () => {
  it('keeps the raw next offset while reporting the visible total', () => {
    const firstServerPage: PageDto<DocumentDto> = {
      items: Array.from({ length: 20 }, (_, index) => document(`document-${index}`)),
      total: 21,
      limit: 20,
      offset: 0,
    };
    const firstPage = excludeDocumentOptionPage(firstServerPage, 'document-0', true);

    expect(firstPage.items.map(({ id }) => id)).toEqual(
      Array.from({ length: 19 }, (_, index) => `document-${index + 1}`),
    );
    expect(firstPage.total).toBe(20);
    expect(nextSearchSelectPageOffset(firstPage, [firstPage])).toBe(20);

    const secondServerPage: PageDto<DocumentDto> = {
      items: [document('document-20')],
      total: 21,
      limit: 20,
      offset: 20,
    };
    const secondPage = excludeDocumentOptionPage(secondServerPage, 'document-0', true);

    expect(secondPage.items.map(({ id }) => id)).toEqual(['document-20']);
    expect(secondPage.total).toBe(20);
    expect(nextSearchSelectPageOffset(secondPage, [firstPage, secondPage])).toBeUndefined();
  });

  it('ends paging when a source that drops records reports no server page after this one', () => {
    // The page dropped records, so the visible count is less than `total`: without an explicit end the field
    // would ask for the "next" page from the visible offset and read the same cards a second time.
    const lastPage = { items: ['card-1'], total: 3, nextOffset: null };

    expect(nextSearchSelectPageOffset(lastPage, [lastPage])).toBeUndefined();
  });

  it('does not lower the total when the self document misses the current search', () => {
    const serverPage: PageDto<DocumentDto> = {
      items: [document('document-1')],
      total: 1,
      limit: 20,
      offset: 0,
    };

    expect(excludeDocumentOptionPage(serverPage, 'document-0', false)).toMatchObject({
      items: [document('document-1')],
      total: 1,
    });
  });
});
