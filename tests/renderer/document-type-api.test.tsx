// @vitest-environment jsdom

import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDocumentTypes, useDocumentTypeStatuses } from '../../src/features/document-types';
import type { AccountingApi, DocumentTypeDto, DocumentTypeStatusDto, Result } from '../../src/shared/contracts';

const documentType: DocumentTypeDto = {
  id: 'type-1', name: 'Накладна', causesMovement: true,
  requiresNumber: true, requiresDocumentDate: true, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-15T10:00:00.000Z',
};

const routeStatuses: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-1', statusId: 'status-1', statusName: 'Чернетка', statusIsActive: true, sortOrder: 0, isFinal: false },
  { documentTypeId: 'type-1', statusId: 'status-2', statusName: 'Проведено', statusIsActive: true, sortOrder: 1, isFinal: true },
];

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installDocumentTypesApi(documentTypes: Partial<AccountingApi['documentTypes']>): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {}, operations: {}, operationTypes: {}, documents: {},
      documentTypes: { list: vi.fn(), create: vi.fn(), rename: vi.fn(), setRequiredFields: vi.fn(), setCausesMovement: vi.fn(), listStatuses: vi.fn(), setStatusRoute: vi.fn(), setStatusFinality: vi.fn(), deactivate: vi.fn(), ...documentTypes },
      references: {}, data: {},
    } as unknown as AccountingApi,
  });
}

function withQueryClient() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return ({ children }: { readonly children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

afterEach(() => { vi.restoreAllMocks(); });

describe('document types api', () => {
  it('reads active document types only', async () => {
    // Catches a production change that lists inactive types in pickers meant for new documents.
    const list = vi.fn(async () => ok([documentType]));
    installDocumentTypesApi({ list });

    const { result } = renderHook(() => useDocumentTypes(), { wrapper: withQueryClient() });

    await waitFor(() => expect(result.current.data).toEqual([documentType]));
    expect(list).toHaveBeenCalledWith(false);
  });

  it('does not request statuses until a document type is chosen', async () => {
    // Catches a production change that queries the status route with an empty identifier.
    const listStatuses = vi.fn(async () => ok(routeStatuses));
    installDocumentTypesApi({ listStatuses });

    const { rerender, result } = renderHook(
      ({ documentTypeId }: { readonly documentTypeId: string | null }) => useDocumentTypeStatuses(documentTypeId),
      { initialProps: { documentTypeId: null as string | null }, wrapper: withQueryClient() },
    );

    expect(listStatuses).not.toHaveBeenCalled();
    rerender({ documentTypeId: 'type-1' });
    await waitFor(() => expect(result.current.data).toEqual(routeStatuses));
    expect(listStatuses).toHaveBeenCalledWith({ documentTypeId: 'type-1' });
  });

  it('reports a Ukrainian message when the preload rejects unexpectedly', async () => {
    // Catches a production change that leaks a raw preload rejection into the renderer.
    installDocumentTypesApi({ list: vi.fn(async () => Promise.reject(new Error('SQLite details must not reach the renderer'))) });

    const { result } = renderHook(() => useDocumentTypes(), { wrapper: withQueryClient() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe('Не вдалося завантажити типи документів');
  });
});
