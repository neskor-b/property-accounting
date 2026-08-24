// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BasisDocumentSelect } from '../../src/features/documents';
import type { AccountingApi, DocumentDto, PageDto, Result } from '../../src/shared/contracts';

// Ant Design's Select and Modal probe layout APIs jsdom doesn't implement; stub them the same way
// document-card-page.test.tsx does for its own Select-bearing form.
const getComputedStyleWithoutPseudoElements = window.getComputedStyle;
window.getComputedStyle = ((element: Element) => getComputedStyleWithoutPseudoElements(element)) as typeof window.getComputedStyle;
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
});
class TestResizeObserver {
  public observe(): void { return undefined; }
  public unobserve(): void { return undefined; }
  public disconnect(): void { return undefined; }
}
Object.assign(globalThis, { ResizeObserver: TestResizeObserver });

const invoice: DocumentDto = {
  id: 'document-1', documentTypeId: 'type-1', documentTypeName: 'Накладна-вимога', number: 'НВ-42',
  documentDate: '2026-08-20', statusId: 'status-1', statusName: 'В роботі', registerId: null,
  registerName: null, registerEntryNumber: null, registeredOn: null, isSigned: false, note: null,
  createdAt: '2026-08-20T10:00:00.000Z', updatedAt: '2026-08-20T10:00:00.000Z',
};

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installDocumentsApi(list: AccountingApi['documents']['list']): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {}, operations: {}, operationTypes: {},
      documents: { list }, documentTypes: {}, references: {}, data: {},
    } as unknown as AccountingApi,
  });
}

function BasisField({ allowedDocumentTypeIds }: { readonly allowedDocumentTypeIds: readonly string[] }) {
  const [value, setValue] = useState('');
  return (
    <BasisDocumentSelect
      id="initial-basis-document"
      label="Документ-підстава"
      allowedDocumentTypeIds={allowedDocumentTypeIds}
      value={value}
      onChange={setValue}
      onBlur={() => undefined}
      disabled={false}
    />
  );
}

function renderField(allowedDocumentTypeIds: readonly string[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <BasisField allowedDocumentTypeIds={allowedDocumentTypeIds} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('BasisDocumentSelect', () => {
  it('asks only for documents of the allowed types', async () => {
    // Catches a production change that offers a document the posting would then refuse
    // (§8.2.1: the list narrows to the operation type's allowed basis types).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ok({ items: [invoice], total: 1, limit: 50, offset: 0 }));
    installDocumentsApi(list);

    renderField(['type-1', 'type-2']);

    await waitFor(() =>
      expect(list).toHaveBeenCalledWith({ query: '', documentTypeIds: ['type-1', 'type-2'], limit: 50, offset: 0 }),
    );
  });

  it('says the catalog is empty instead of showing a silent empty dropdown', async () => {
    // Catches a production change that leaves the user before an empty field with no explanation
    // (§8.7).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ok({ items: [], total: 0, limit: 50, offset: 0 }));
    installDocumentsApi(list);

    renderField(['type-1']);

    expect(await screen.findByText('Документів цього типу ще немає')).toBeTruthy();
  });

  it('shows a typed failure instead of a silently empty dropdown', async () => {
    // Catches a production change that swallows a storage failure and leaves the user before an
    // empty field with no explanation (§8.7, mirroring the same branch other queries in this
    // codebase already cover).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'Не вдалося завантажити документи' } }));
    installDocumentsApi(list);

    renderField(['type-1']);

    expect(await screen.findByText('Не вдалося завантажити документи')).toBeTruthy();
  });

  it('explains an operation type with no allowed basis types', async () => {
    // Catches a production change that turns "this type can never be posted with a document" into
    // a field that merely looks broken (§8.7).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ok({ items: [], total: 0, limit: 50, offset: 0 }));
    installDocumentsApi(list);

    renderField([]);

    expect(
      await screen.findByText('Для цього типу операції не налаштовано допустимих типів документів'),
    ).toBeTruthy();
  });
});
