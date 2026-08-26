// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app/App';
import type { AccountingApi, OperationCardDto, OperationJournalRowDto, Result } from '../../src/shared/contracts';
import type { OperationJournalRequest } from '../../src/shared/schemas';

// Ant Design's Drawer, Select and Switch probe layout APIs jsdom doesn't implement; stub them the
// same way documents-page.test.tsx and operation-filter-drawer.test.tsx already do.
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

const postedRow: OperationJournalRowDto = {
  id: 'operation-1',
  operationTypeId: 'type-1',
  operationTypeName: 'Початковий залишок',
  primitive: 'INCOMING',
  state: 'POSTED',
  operationDate: '2026-08-20',
  documentId: null,
  documentNumber: null,
  documentTypeName: null,
  sourceLocationName: null,
  sourcePersonName: null,
  destinationLocationName: 'Склад №1',
  destinationPersonName: null,
  lineCount: 2,
  editedAt: null,
};

const editedRow: OperationJournalRowDto = {
  ...postedRow,
  id: 'operation-2',
  editedAt: '2026-08-20T10:00:00.000Z',
};

function cardFor(row: OperationJournalRowDto): OperationCardDto {
  return {
    id: row.id,
    operationTypeId: row.operationTypeId,
    operationTypeName: row.operationTypeName,
    primitive: row.primitive,
    state: row.state,
    operationDate: row.operationDate,
    note: null,
    documentId: row.documentId,
    documentNumber: row.documentNumber,
    documentTypeName: row.documentTypeName,
    sourceLocationName: row.sourceLocationName,
    sourcePersonName: row.sourcePersonName,
    destinationLocationName: row.destinationLocationName,
    destinationPersonName: row.destinationPersonName,
    lines: [],
    editedAt: row.editedAt,
    createdAt: '2026-08-20T09:00:00.000Z',
    updatedAt: '2026-08-20T09:00:00.000Z',
  };
}

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installApi(overrides: {
  readonly operations?: Partial<AccountingApi['operations']>;
  readonly operationTypes?: Partial<AccountingApi['operationTypes']>;
} = {}): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {
        search: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })),
        getCard: vi.fn(), create: vi.fn(), update: vi.fn(), archive: vi.fn(),
      },
      operations: {
        post: vi.fn(), update: vi.fn(), deleteDraft: vi.fn(), deletePosted: vi.fn(), setBasisDocument: vi.fn(),
        list: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })),
        getCard: vi.fn(async () => ok(null)),
        ...overrides.operations,
      },
      operationTypes: {
        list: vi.fn(async () => ok([])),
        create: vi.fn(), rename: vi.fn(), setBasisDocumentRequired: vi.fn(),
        setAllowedDocumentTypes: vi.fn(), deactivate: vi.fn(),
        ...overrides.operationTypes,
      },
      documents: {}, documentTypes: {}, references: {}, data: {},
    } as unknown as AccountingApi,
  });
}

function renderAt(path: string): void {
  render(<App history={createMemoryHistory({ initialEntries: [path] })} />);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('operations journal page', () => {
  it('показує рядки журналу з кількістю позицій і позначкою «редаговано»', async () => {
    // postedRow and editedRow share the same operation type name (only editedAt differs), so both
    // this and the position-count assertion must match all occurrences rather than a single one.
    installApi({ operations: { list: vi.fn(async () => ok({ items: [postedRow, editedRow], total: 2, limit: 20, offset: 0 })) } });
    renderAt('/operations');
    expect(await screen.findAllByText('Початковий залишок')).toHaveLength(2);
    expect(screen.getAllByText('2 позиції')).toHaveLength(2);
    expect(screen.getByLabelText('Операцію редаговано')).toBeTruthy();
  });

  it('рядок журналу не містить інвентарних номерів (§8, рішення 43)', async () => {
    installApi({ operations: { list: vi.fn(async () => ok({ items: [postedRow], total: 1, limit: 20, offset: 0 })) } });
    renderAt('/operations');
    await screen.findByText('Початковий залишок');
    expect(screen.queryByText('10-000-001')).toBeNull();
  });

  it('пошукового поля немає взагалі (§8.3)', async () => {
    installApi({ operations: { list: vi.fn(async () => ok({ items: [postedRow], total: 1, limit: 20, offset: 0 })) } });
    renderAt('/operations');
    await screen.findByText('Початковий залишок');
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('за замовчуванням просить усі стани: чернетка має бути видимою', async () => {
    const list = vi.fn(async ({ offset = 0 }: OperationJournalRequest) => ok({ items: [], total: 0, limit: 20, offset }));
    installApi({ operations: { list } });
    renderAt('/operations');
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(list.mock.calls[0][0]).toMatchObject({ state: 'ALL', limit: 20, offset: 0 });
  });

  it('застосований фільтр їде в маршрут і повертається чіпом', async () => {
    const list = vi.fn(async ({ offset = 0 }: OperationJournalRequest) => ok({ items: [], total: 0, limit: 20, offset }));
    installApi({ operations: { list } });
    renderAt('/operations');
    await userEvent.click(await screen.findByRole('button', { name: 'Фільтри' }));
    await userEvent.click(await screen.findByLabelText('Лише редаговані'));
    await userEvent.click(screen.getByRole('button', { name: 'Застосувати' }));
    // The closing drawer's own "Лише редаговані" switch label carries the same text as the chip
    // this apply produces, and jsdom never finishes the drawer's exit motion (no closeDrawerMotion
    // wait resolves that here — the drawer keeps its role="dialog" attribute during the whole exit
    // motion in this component, unlike documents-page.test.tsx's drawer), so the chip is
    // disambiguated by its own `.ant-tag` element rather than by waiting the drawer away.
    expect(await screen.findByText('Лише редаговані', { selector: '.ant-tag' })).toBeTruthy();
    await waitFor(() => expect(list.mock.calls.at(-1)?.[0]).toMatchObject({ editedOnly: true, offset: 0 }));
  });

  it('«Скинути все» знімає фільтри й повертає на першу сторінку', async () => {
    const list = vi.fn(async ({ offset = 0 }: OperationJournalRequest) => ok({ items: [], total: 0, limit: 20, offset }));
    installApi({ operations: { list } });
    renderAt('/operations?editedOnly=true&page=2');
    await userEvent.click(await screen.findByRole('button', { name: 'Скинути все' }));
    await waitFor(() => expect(list.mock.calls.at(-1)?.[0]).toMatchObject({ state: 'ALL', offset: 0 }));
    expect(list.mock.calls.at(-1)?.[0]).not.toHaveProperty('editedOnly');
  });

  it('порожній журнал без фільтрів веде на створення майна: іншого шляху ще немає', async () => {
    installApi({ operations: { list: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })) } });
    renderAt('/operations');
    expect(await screen.findByText('Операцій ще немає')).toBeTruthy();
    const link = screen.getByRole('link', { name: /разом із карткою майна/ });
    expect(link.getAttribute('href')).toContain('/inventory/new');
  });

  it('порожній журнал під фільтрами каже саме це й пропонує їх скинути', async () => {
    installApi({ operations: { list: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })) } });
    renderAt('/operations?state=DRAFT');
    expect(await screen.findByText('За застосованими фільтрами операцій немає')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Скинути фільтри' })).toBeTruthy();
  });

  it('кнопки «Створити операцію» в 7a немає (рішення 42)', async () => {
    installApi({ operations: { list: vi.fn(async () => ok({ items: [postedRow], total: 1, limit: 20, offset: 0 })) } });
    renderAt('/operations');
    await screen.findByText('Початковий залишок');
    expect(screen.queryByRole('button', { name: /Створити операцію/ })).toBeNull();
  });

  it('відмова журналу показує повідомлення бекенду', async () => {
    const list = vi.fn(async (): Promise<Result<{
      readonly items: readonly OperationJournalRowDto[];
      readonly total: number;
      readonly limit: number;
      readonly offset: number;
    }>> => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' } }));
    installApi({ operations: { list } });
    renderAt('/operations');
    expect(await screen.findByText('Сховище недоступне')).toBeTruthy();
  });

  it('клік по рядку відкриває картку операції', async () => {
    installApi({ operations: {
      list: vi.fn(async () => ok({ items: [postedRow], total: 1, limit: 20, offset: 0 })),
      getCard: vi.fn(async () => ok(cardFor(postedRow))),
    } });
    renderAt('/operations');
    await userEvent.click(await screen.findByText('Початковий залишок'));
    expect(await screen.findByRole('heading', { name: /Початковий залишок/ })).toBeTruthy();
  });

  it('пункт навігації «Операції» веде на журнал', async () => {
    installApi({ operations: { list: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })) } });
    renderAt('/');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Операції' }));
    expect(await screen.findByRole('heading', { name: 'Журнал операцій' })).toBeTruthy();
  });
});
