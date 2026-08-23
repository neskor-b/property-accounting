// @vitest-environment jsdom

import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useOperationTypes } from '../../src/features/operation-types';
import type { OperationTypeDto, Result } from '../../src/shared/contracts';

const incoming: OperationTypeDto = {
  id: 'type-1', name: 'Початковий залишок', primitive: 'INCOMING',
  basisDocumentRequired: false, allowedDocumentTypeIds: [], isActive: true,
  updatedAt: '2026-08-13T10:00:00.000Z',
};

function wrapper({ children }: { readonly children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useOperationTypes', () => {
  it('asks the boundary for active types only', async () => {
    // Catches a production change that offers a deactivated operation type in the creation form
    // (spec §8.2.1 lists active types).
    const list = vi.fn(async (): Promise<Result<readonly OperationTypeDto[]>> => ({ ok: true, value: [incoming] }));
    Object.defineProperty(window, 'accountingApi', { configurable: true, value: { operationTypes: { list } } });

    const { result } = renderHook(() => useOperationTypes(), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual([incoming]));
    expect(list).toHaveBeenCalledWith(false);
  });

  it('surfaces a refusal as a Ukrainian renderer error', async () => {
    // Catches a production change that leaks a transport Result into a component.
    const list = vi.fn(async (): Promise<Result<readonly OperationTypeDto[]>> => ({
      ok: false, error: { code: 'STORAGE_FAILURE', message: 'База недоступна' },
    }));
    Object.defineProperty(window, 'accountingApi', { configurable: true, value: { operationTypes: { list } } });

    const { result } = renderHook(() => useOperationTypes(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe('База недоступна');
  });
});
