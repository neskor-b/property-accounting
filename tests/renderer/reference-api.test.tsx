// @vitest-environment jsdom

import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useReferenceOptions } from '../../src/features/references';
import { useCreateReference } from '../../src/features/references/api/reference-api';
import type { AccountingApi, ReferenceDto, Result } from '../../src/shared/contracts';

const location: ReferenceDto = {
  id: 'location-1', name: 'Склад №1', isActive: true,
  createdAt: '2026-08-15T10:00:00.000Z', updatedAt: '2026-08-15T10:00:00.000Z',
};

const book: ReferenceDto = {
  id: 'book-1', name: 'Книга обліку №1', isActive: true,
  createdAt: '2026-08-15T10:00:00.000Z', updatedAt: '2026-08-15T10:00:00.000Z',
};

const register: ReferenceDto = {
  id: 'register-1', name: 'Реєстр видаткових накладних', isActive: true,
  createdAt: '2026-08-15T10:00:00.000Z', updatedAt: '2026-08-15T10:00:00.000Z',
};

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installReferencesApi(references: Partial<AccountingApi['references']>): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {}, operations: {}, operationTypes: {}, documents: {}, documentTypes: {},
      references: { list: vi.fn(), create: vi.fn(), update: vi.fn(), deactivate: vi.fn(), ...references },
      data: {},
    } as unknown as AccountingApi,
  });
}

function withQueryClient() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return {
    queryClient,
    Wrapper: ({ children }: { readonly children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('reference api', () => {
  it('reads a reference catalog including inactive entries', async () => {
    // Catches a production change that drops includeInactive, hiding a deactivated
    // book/register that is still the current value on an existing card or document.
    const list = vi.fn(async () => ok([location]));
    installReferencesApi({ list });

    const { result } = renderHook(() => useReferenceOptions('LOCATION'), { wrapper: withQueryClient().Wrapper });

    await waitFor(() => expect(result.current.data).toEqual([location]));
    expect(list).toHaveBeenCalledWith({ kind: 'LOCATION', includeInactive: true });
  });

  it('reports a Ukrainian message when the preload rejects unexpectedly', async () => {
    // Catches a production change that leaks a raw preload rejection into the renderer.
    installReferencesApi({ list: vi.fn(async () => Promise.reject(new Error('SQLite details must not reach the renderer'))) });

    const { result } = renderHook(() => useReferenceOptions('STATUS'), { wrapper: withQueryClient().Wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe('Не вдалося завантажити довідник');
  });

  it('separates the cache by kind so books and registers never share an entry', async () => {
    // Catches a production change that drops `kind` from the query key, which would let
    // ACCOUNTING_BOOK and DOCUMENT_REGISTER options collide in the cache.
    const list = vi.fn(async (request: { kind: string }) =>
      ok(request.kind === 'ACCOUNTING_BOOK' ? [book] : [register]));
    installReferencesApi({ list });
    const { queryClient, Wrapper } = withQueryClient();

    const books = renderHook(() => useReferenceOptions('ACCOUNTING_BOOK'), { wrapper: Wrapper });
    await waitFor(() => expect(books.result.current.data).toEqual([book]));

    const registers = renderHook(() => useReferenceOptions('DOCUMENT_REGISTER'), { wrapper: Wrapper });
    await waitFor(() => expect(registers.result.current.data).toEqual([register]));

    expect(list).toHaveBeenCalledTimes(2);
    expect(queryClient.getQueryData(['references', 'list', 'ACCOUNTING_BOOK'])).toEqual([book]);
    expect(queryClient.getQueryData(['references', 'list', 'DOCUMENT_REGISTER'])).toEqual([register]);
  });

  it('creates a catalog entry and refreshes only its own kind', async () => {
    // Catches a production change that invalidates every reference kind, or none, after a create —
    // the first refetches four catalogs nobody looked at, the second leaves the new book invisible
    // in the field that just created it.
    const created: ReferenceDto = {
      id: 'book-2', name: 'Книга обліку №2', isActive: true,
      createdAt: '2026-08-19T10:00:00.000Z', updatedAt: '2026-08-19T10:00:00.000Z',
    };
    const list = vi.fn(async (request: { kind: string }) =>
      ok(request.kind === 'ACCOUNTING_BOOK' ? [book] : [register]));
    const create = vi.fn(async () => ok(created));
    installReferencesApi({ list, create });
    const { queryClient, Wrapper } = withQueryClient();

    const books = renderHook(() => useReferenceOptions('ACCOUNTING_BOOK'), { wrapper: Wrapper });
    const registers = renderHook(() => useReferenceOptions('DOCUMENT_REGISTER'), { wrapper: Wrapper });
    await waitFor(() => expect(books.result.current.data).toEqual([book]));
    await waitFor(() => expect(registers.result.current.data).toEqual([register]));

    const creation = renderHook(() => useCreateReference('ACCOUNTING_BOOK'), { wrapper: Wrapper });
    await act(async () => { await creation.result.current.mutateAsync('Книга обліку №2'); });

    expect(create).toHaveBeenCalledWith({ kind: 'ACCOUNTING_BOOK', name: 'Книга обліку №2' });
    expect(queryClient.getQueryState(['references', 'list', 'ACCOUNTING_BOOK'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['references', 'list', 'DOCUMENT_REGISTER'])?.isInvalidated).toBe(false);
  });

  it('surfaces the backend refusal for an empty name', async () => {
    // Catches a production change that swallows REFERENCE_NAME_REQUIRED, leaving the modal to
    // close as if a nameless catalog entry had been created.
    installReferencesApi({
      create: vi.fn(async () => ({
        ok: false as const,
        error: { code: 'REFERENCE_NAME_REQUIRED' as const, message: "Назва довідникового запису є обов'язковою" },
      })),
    });

    const { result } = renderHook(() => useCreateReference('ACCOUNTING_BOOK'), { wrapper: withQueryClient().Wrapper });

    await expect(result.current.mutateAsync('   ')).rejects.toThrow("Назва довідникового запису є обов'язковою");
  });
});
