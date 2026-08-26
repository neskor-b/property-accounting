// @vitest-environment jsdom

import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePostOperationMutation } from '../../src/features/operations';
import {
  useDeleteDraftOperationMutation,
  useDeletePostedOperationMutation,
  useOperationCardQuery,
  useOperationJournalQuery,
} from '../../src/features/operations/api/operation-api';
import { RendererError } from '../../src/renderer/lib/invoke-accounting-api';
import type {
  AccountingApi,
  OperationJournalRowDto,
  PageDto,
  PostedOperationDto,
  Result,
} from '../../src/shared/contracts';
import type { OperationPostRequest } from '../../src/shared/schemas';

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installApi(overrides: { operations?: Partial<AccountingApi['operations']> }): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {}, operationTypes: {}, documents: {}, documentTypes: {}, references: {}, data: {},
      operations: {
        post: vi.fn(), update: vi.fn(), deleteDraft: vi.fn(), deletePosted: vi.fn(),
        setBasisDocument: vi.fn(), list: vi.fn(), getCard: vi.fn(),
        ...overrides.operations,
      },
    } as unknown as AccountingApi,
  });
}

const journalRow: OperationJournalRowDto = {
  id: 'operation-1', operationTypeId: 'initial-balance', operationTypeName: 'Початковий залишок',
  primitive: 'INCOMING', state: 'POSTED', operationDate: '2026-08-10',
  documentId: null, documentNumber: null, documentTypeName: null,
  sourceLocationName: null, sourcePersonName: null,
  destinationLocationName: 'Основний склад', destinationPersonName: 'Іваненко І. І.',
  lineCount: 2, editedAt: null,
};

const request: OperationPostRequest = {
  operationTypeId: 'type-1',
  state: 'POSTED',
  operationDate: '2026-08-22',
  note: null,
  documentId: null,
  source: null,
  destination: { locationId: 'location-1', personId: null },
  lines: [{ inventoryItemId: 'inventory-1', quantityMilli: 1500 }],
};

function wrapper({ children }: { readonly children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('usePostOperationMutation', () => {
  it('hands the request to the boundary unchanged', async () => {
    // Catches a production change that reshapes quantities or holders on their way to the use case.
    const posted: PostedOperationDto = {
      id: 'operation-1', operationTypeId: 'type-1', primitive: 'INCOMING', state: 'POSTED',
      operationDate: '2026-08-22', note: null, documentId: null, source: null,
      destination: { locationId: 'location-1', personId: null },
      lines: request.lines, editedAt: null, createdAt: '2026-08-22T10:00:00.000Z',
      updatedAt: '2026-08-22T10:00:00.000Z',
    } as PostedOperationDto;
    const post = vi.fn(async (): Promise<Result<PostedOperationDto>> => ({ ok: true, value: posted }));
    Object.defineProperty(window, 'accountingApi', { configurable: true, value: { operations: { post } } });

    const { result } = renderHook(() => usePostOperationMutation(), { wrapper });
    await result.current.mutateAsync(request);

    expect(post).toHaveBeenCalledWith(request);
  });

  it('rejects with a typed renderer error carrying the refusal code', async () => {
    // Catches a production change that drops the code the creation form needs to place the
    // refusal next to the field that fixes it (§9).
    const post = vi.fn(async (): Promise<Result<PostedOperationDto>> => ({
      ok: false,
      error: { code: 'BASIS_DOCUMENT_REQUIRED', message: 'Для проведення операції потрібен документ-підстава' },
    }));
    Object.defineProperty(window, 'accountingApi', { configurable: true, value: { operations: { post } } });

    const { result } = renderHook(() => usePostOperationMutation(), { wrapper });
    const failure = await result.current.mutateAsync(request).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(RendererError);
    expect((failure as RendererError).publicError.code).toBe('BASIS_DOCUMENT_REQUIRED');
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe('журнал і картка операцій', () => {
  it('журнал повертає сторінку рядків', async () => {
    const list = vi.fn(async () => ok({ items: [journalRow], total: 1, limit: 20, offset: 0 }));
    installApi({ operations: { list } });
    const { result } = renderHook(() => useOperationJournalQuery({ state: 'ALL', limit: 20, offset: 0 }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.items).toEqual([journalRow]);
    expect(list).toHaveBeenCalledWith({ state: 'ALL', limit: 20, offset: 0 });
  });

  it('відмова журналу приходить як RendererError з публічним кодом', async () => {
    installApi({
      operations: {
        list: vi.fn(async (): Promise<Result<PageDto<OperationJournalRowDto>>> => ({
          ok: false,
          error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
        })),
      },
    });
    const { result } = renderHook(() => useOperationJournalQuery({ state: 'ALL', limit: 20, offset: 0 }), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(RendererError);
    expect(result.current.error?.message).toBe('Сховище недоступне');
  });

  it('картка операції повертає null для невідомого ідентифікатора', async () => {
    installApi({ operations: { getCard: vi.fn(async () => ok(null)) } });
    const { result } = renderHook(() => useOperationCardQuery('missing'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it('видалення чернетки викликає свій канал', async () => {
    const deleteDraft = vi.fn(async () => ok(undefined));
    installApi({ operations: { deleteDraft } });
    const { result } = renderHook(() => useDeleteDraftOperationMutation('operation-1'), { wrapper });
    await result.current.mutateAsync();
    expect(deleteDraft).toHaveBeenCalledWith('operation-1');
  });

  it('видалення проведеної викликає свій канал', async () => {
    const deletePosted = vi.fn(async () => ok(undefined));
    installApi({ operations: { deletePosted } });
    const { result } = renderHook(() => useDeletePostedOperationMutation('operation-1'), { wrapper });
    await result.current.mutateAsync();
    expect(deletePosted).toHaveBeenCalledWith('operation-1');
  });
});
