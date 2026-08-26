// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app/App';
import type { AccountingApi, OperationCardDto, Result } from '../../src/shared/contracts';

// Ant Design's Drawer, Select and Switch probe layout APIs jsdom doesn't implement; stub them the
// same way operations-page.test.tsx and document-card-page.test.tsx already do.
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

const postedCard: OperationCardDto = {
  id: 'operation-1',
  operationTypeId: 'type-1',
  operationTypeName: 'Початковий залишок',
  primitive: 'INCOMING',
  state: 'POSTED',
  operationDate: '2026-08-10',
  note: null,
  documentId: null,
  documentNumber: null,
  documentTypeName: null,
  sourceLocationName: null,
  sourcePersonName: null,
  destinationLocationName: 'Основний склад',
  destinationPersonName: 'Іваненко І. І.',
  lines: [
    {
      inventoryItemId: 'item-1',
      inventoryNumber: '10-000-001',
      inventoryName: 'Стілець офісний',
      unit: 'шт',
      quantityMilli: 5000,
      sourceBalanceMilli: null,
      destinationBalanceMilli: 12000,
    },
  ],
  editedAt: null,
  createdAt: '2026-08-10T09:00:00.000Z',
  updatedAt: '2026-08-10T09:00:00.000Z',
};

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installApi(overrides: {
  readonly operations?: Partial<AccountingApi['operations']>;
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

describe('картка операції', () => {
  it('показує дату, тип, стан, підставу й рух', async () => {
    installApi({ operations: { getCard: vi.fn(async () => ok(postedCard)) } });
    renderAt('/operations/operation-1');
    expect(await screen.findByRole('heading', { name: /Початковий залишок/ })).toBeTruthy();
    expect(screen.getByText('2026-08-10')).toBeTruthy();
    expect(screen.getByLabelText('Операцію проведено')).toBeTruthy();
    expect(screen.getByText('Основний склад (Іваненко І. І.)')).toBeTruthy();
  });

  it('інвентарний номер рядка є посиланням на картку майна (§8)', async () => {
    installApi({ operations: { getCard: vi.fn(async () => ok(postedCard)) } });
    renderAt('/operations/operation-1');
    const link = await screen.findByRole('link', { name: '10-000-001' });
    expect(link.getAttribute('href')).toContain('/inventory/item-1');
  });

  it('документ-підстава є посиланням на картку документа', async () => {
    installApi({ operations: { getCard: vi.fn(async () => ok({
      ...postedCard,
      documentId: 'document-1',
      documentNumber: 'НК-42',
      documentTypeName: 'Накладна',
    })) } });
    renderAt('/operations/operation-1');
    const link = await screen.findByRole('link', { name: /НК-42/ });
    expect(link.getAttribute('href')).toContain('/documents/document-1');
  });

  it('без підстави показує прочерк, а не порожнє посилання', async () => {
    installApi({ operations: { getCard: vi.fn(async () => ok(postedCard)) } });
    renderAt('/operations/operation-1');
    await screen.findByRole('heading', { name: /Початковий залишок/ });
    expect(screen.queryByRole('link', { name: /Накладна/ })).toBeNull();
  });

  it('редаговану операцію позначено датою останньої зміни (§7.2)', async () => {
    installApi({ operations: { getCard: vi.fn(async () => ok({
      ...postedCard,
      editedAt: '2026-08-20T10:00:00.000Z',
    })) } });
    renderAt('/operations/operation-1');
    expect((await screen.findByLabelText('Операцію редаговано')).textContent).toContain('2026-08-20');
  });

  it('показує кількість рядка й поточний залишок у того боку, який має примітив', async () => {
    installApi({ operations: { getCard: vi.fn(async () => ok(postedCard)) } });
    renderAt('/operations/operation-1');
    expect(await screen.findByText('5 шт')).toBeTruthy();
    expect(screen.getByText('12 шт')).toBeTruthy();
  });

  it('кнопка «Назад» веде до журналу', async () => {
    installApi({ operations: { getCard: vi.fn(async () => ok(postedCard)) } });
    renderAt('/operations/operation-1');
    await userEvent.click(await screen.findByRole('button', { name: /Назад/ }));
    expect(await screen.findByRole('heading', { name: 'Журнал операцій' })).toBeTruthy();
  });

  it('невідома операція пояснює себе, а не показує порожню картку', async () => {
    installApi({ operations: { getCard: vi.fn(async () => ok(null)) } });
    renderAt('/operations/missing');
    expect(await screen.findByText('Операцію не знайдено')).toBeTruthy();
  });

  it('відмова читання показує повідомлення бекенду', async () => {
    const getCard = vi.fn(async (): Promise<Result<OperationCardDto | null>> => ({
      ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
    }));
    installApi({ operations: { getCard } });
    renderAt('/operations/operation-1');
    expect(await screen.findByText('Не вдалося завантажити картку операції')).toBeTruthy();
  });
});
