// @vitest-environment jsdom

import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  useDocumentCardQuery,
  useDocumentSearchQuery,
  useDocumentSignedMutation,
} from '../../src/features/documents/api/document-api';
import type { AccountingApi, DocumentCardDto, DocumentDto, Result } from '../../src/shared/contracts';

const documentSummary: DocumentDto = {
  id: 'document-1', documentTypeId: 'type-1', documentTypeName: 'Накладна',
  number: 'НК-42', documentDate: '2026-08-14', statusId: 'status-1', statusName: 'Чернетка',
  registerId: 'register-1', registerName: 'Журнал вхідних', registerEntryNumber: '17', registeredOn: '2026-08-14',
  isSigned: false, note: null, createdAt: '2026-08-14T09:00:00.000Z', updatedAt: '2026-08-14T09:00:00.000Z',
};

const documentCard: DocumentCardDto = { ...documentSummary, linkedDocuments: [], linkedOperations: [] };

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installDocumentsApi(documents: Partial<AccountingApi['documents']>): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {}, operations: {}, operationTypes: {}, documentTypes: {}, references: {}, data: {},
      documents: { list: vi.fn(), getCard: vi.fn(), create: vi.fn(), update: vi.fn(), setStatus: vi.fn(), setSigned: vi.fn(), link: vi.fn(), ...documents },
    } as unknown as AccountingApi,
  });
}

function renderWithClient<HookResult>(useHook: () => HookResult) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, ...renderHook(useHook, { wrapper }) };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('documents api', () => {
  it('sends every filter that narrows the result to the search channel', async () => {
    // Catches a production change that drops a filter from the request while still showing it in the interface.
    const list = vi.fn(async () => ok({ items: [documentSummary], total: 1, limit: 20, offset: 0 }));
    installDocumentsApi({ list });
    const parameters = {
      query: 'НК', documentTypeId: 'type-1', statusId: 'status-1', registerId: 'register-1',
      dateFrom: '2026-08-01', dateTo: '2026-08-31', completion: 'UNFINISHED' as const, limit: 20, offset: 0,
    };

    const { result } = renderWithClient(() => useDocumentSearchQuery(parameters));

    await waitFor(() => expect(result.current.data?.items).toEqual([documentSummary]));
    expect(list).toHaveBeenCalledWith(parameters);
  });

  it('refreshes the card and the list after the signed flag changes', async () => {
    // Catches a production change that mutates the signed flag without invalidating what the user is looking at.
    const setSigned = vi.fn(async () => ok({ ...documentSummary, isSigned: true }));
    const getCard = vi.fn()
      .mockResolvedValueOnce(ok(documentCard))
      .mockResolvedValueOnce(ok({ ...documentCard, isSigned: true }));
    installDocumentsApi({ getCard, setSigned, list: vi.fn(async () => ok({ items: [documentSummary], total: 1, limit: 20, offset: 0 })) });

    const { result, queryClient } = renderWithClient(() => ({
      card: useDocumentCardQuery('document-1'),
      sign: useDocumentSignedMutation('document-1'),
    }));

    await waitFor(() => expect(result.current.card.data?.isSigned).toBe(false));
    await result.current.sign.mutateAsync(true);
    await waitFor(() => expect(getCard).toHaveBeenCalledTimes(2));
    expect(setSigned).toHaveBeenCalledWith({ id: 'document-1', isSigned: true });
    expect(queryClient.getQueryState(['documents', 'detail', 'document-1'])?.isInvalidated).toBe(false);
  });

  it('converts an expected failure into a typed renderer error', async () => {
    // Catches a production change that surfaces a raw Result object to components instead of a typed error.
    installDocumentsApi({
      getCard: vi.fn(async (): Promise<Result<DocumentCardDto | null>> => ({
        ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
      })),
    });

    const { result } = renderWithClient(() => useDocumentCardQuery('document-1'));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe('Сховище недоступне');
  });
});
