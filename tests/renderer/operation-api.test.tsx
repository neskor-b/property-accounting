// @vitest-environment jsdom

import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePostOperationMutation } from '../../src/features/operations';
import { RendererError } from '../../src/renderer/lib/invoke-accounting-api';
import type { PostedOperationDto, Result } from '../../src/shared/contracts';
import type { OperationPostRequest } from '../../src/shared/schemas';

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
