// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InventoryCardPage } from '../../src/features/inventory';
import { App } from '../../src/renderer/app/App';
import type { AccountingApi, InventoryCardDto, InventorySummaryDto, Result } from '../../src/shared/contracts';

const longInventoryNumber = '0000000000000000000000000000042';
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

const inventoryItems: readonly InventorySummaryDto[] = [
  {
    id: 'inventory-1', inventoryNumber: longInventoryNumber, name: 'Ноутбук', unit: 'шт.',
    unitPriceMinor: 152_500, bookNumber: 'Книга-7', sheet: 'Аркуш-12', isActive: true,
    totalQuantity: 2, totalValueMinor: 305_000, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
  },
  {
    id: 'inventory-2', inventoryNumber: 'INV-2', name: 'Принтер', unit: 'шт.',
    unitPriceMinor: 8_000, bookNumber: 'Книга-2', sheet: 'Аркуш-4', isActive: true,
    totalQuantity: 1, totalValueMinor: 8_000, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
  },
];

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installAccountingApi(inventory: Partial<AccountingApi['inventory']>): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {
        search: vi.fn(),
        getCard: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        archive: vi.fn(),
        ...inventory,
      },
      operations: {},
      documents: {},
      references: {},
      data: {},
    } as AccountingApi,
  });
}

function renderInventorySearch(): void {
  window.history.pushState({}, '', '/inventory');
  render(<App />);
}

afterEach(() => {
  cleanup();
  window.history.pushState({}, '', '/');
  vi.restoreAllMocks();
});

describe('inventory search page', () => {
  it('debounces searches by number, name, book, and sheet before replacing the results', async () => {
    // Catches a production change that searches immediately or omits the typed query from the request.
    const search = vi.fn(async ({ query }: { readonly query: string }) => ok({
      items: inventoryItems.filter((entry) => [entry.inventoryNumber, entry.name, entry.bookNumber, entry.sheet]
        .some((searchableValue) => searchableValue?.toLowerCase().includes(query.toLowerCase()))),
      total: 1, limit: 20, offset: 0,
    }));
    installAccountingApi({ search });
    renderInventorySearch();

    const searchField = await screen.findByRole('searchbox', { name: 'Пошук майна' });
    await userEvent.type(searchField, 'Аркуш-12');
    expect(search).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(search).toHaveBeenCalledWith({ query: 'Аркуш-12', limit: 20, offset: 0 }));
    expect(await screen.findByText(longInventoryNumber)).toBeTruthy();
    expect(screen.queryByText('Принтер')).toBeNull();
  });

  it('renders loading, empty, and typed error outcomes without retrying a failed search', async () => {
    // Catches a production change that hides query lifecycle outcomes or silently retries storage failures.
    let resolveSearch: ((result: Result<{ readonly items: readonly InventorySummaryDto[]; readonly total: number; readonly limit: number; readonly offset: number }>) => void) | undefined;
    const search = vi.fn(() => new Promise<Result<{ readonly items: readonly InventorySummaryDto[]; readonly total: number; readonly limit: number; readonly offset: number }>>((resolve) => { resolveSearch = resolve; }));
    installAccountingApi({ search });
    renderInventorySearch();

    expect(await screen.findByText('Завантаження майна…')).toBeTruthy();
    resolveSearch?.(ok({ items: [], total: 0, limit: 20, offset: 0 }));
    expect(await screen.findByText('Майно не знайдено')).toBeTruthy();

    const errorSearch = vi.fn(async (): Promise<Result<{ readonly items: readonly InventorySummaryDto[]; readonly total: number; readonly limit: number; readonly offset: number }>> => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' } }));
    installAccountingApi({ search: errorSearch });
    await userEvent.type(screen.getByRole('searchbox', { name: 'Пошук майна' }), 'помилка');
    expect(await screen.findByText('Сховище недоступне')).toBeTruthy();
  });

  it('requests the next page when table pagination changes', async () => {
    // Catches a production change that changes the visual page but retains the first-page query offset.
    const search: AccountingApi['inventory']['search'] = vi.fn(async ({ offset = 0 }) => ok({
      items: offset === 20 ? [inventoryItems[1]] : [inventoryItems[0]], total: 21, limit: 20, offset,
    }));
    installAccountingApi({ search });
    renderInventorySearch();

    expect(await screen.findByText(longInventoryNumber)).toBeTruthy();
    await userEvent.click(screen.getByTitle('Наступна сторінка'));
    await waitFor(() => expect(search).toHaveBeenLastCalledWith({ query: '', limit: 20, offset: 20 }));
    expect(await screen.findByText('Принтер')).toBeTruthy();
  });

  it('keeps a long inventory number as text in the table and clipboard', async () => {
    // Catches a production change that coerces inventory identifiers to numbers and loses leading zeroes.
    const clipboardWrite = vi.fn(() => true);
    document.execCommand = clipboardWrite;
    installAccountingApi({ search: vi.fn(async () => ok({ items: [inventoryItems[0]], total: 1, limit: 20, offset: 0 })) });
    renderInventorySearch();

    const inventoryNumber = await screen.findByText(longInventoryNumber);
    fireEvent.click(inventoryNumber);
    expect(clipboardWrite).toHaveBeenCalledWith('copy');
  });

  it('does not navigate from Enter or Space pressed on the nested copy control', async () => {
    // Catches a production change where row keyboard handling treats nested interactive controls as row activation.
    const getCard = vi.fn(async () => ok(inventoryCard));
    installAccountingApi({ search: vi.fn(async () => ok({ items: [inventoryItems[0]], total: 1, limit: 20, offset: 0 })), getCard });
    renderInventorySearch();

    const copyButton = await screen.findByRole('button', { name: longInventoryNumber });
    copyButton.focus();
    await userEvent.keyboard('{Enter}{Space}');
    expect(getCard).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/inventory');
  });
});

const inventoryCard: InventoryCardDto = {
  ...inventoryItems[0],
  holderDistribution: [{ locationId: 'location-1', locationName: 'Кабінет 21', personId: 'person-1', personName: 'Олена Коваль', quantity: 2 }],
  operationHistory: [{ id: 'operation-1', kind: 'RECEIPT', state: 'POSTED', operationDate: '2026-08-12', quantity: 2, documentId: 'document-1', note: 'Надходження' }],
  documents: [{ id: 'document-1', documentTypeId: 'type-1', documentTypeName: 'Накладна', number: 'НК-42', documentDate: '2026-08-12', statusId: 'status-1', statusName: 'Проведено', note: 'Первинний документ' }],
};

function renderInventoryCard(): void {
  window.history.pushState({}, '', '/inventory/inventory-1');
  render(<App />);
}

function renderRefreshableInventoryCard(): QueryClient {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <InventoryCardPage inventoryId="inventory-1" />
    </QueryClientProvider>,
  );
  return queryClient;
}

function DashboardSummaryObserver({ loadDashboardSummary }: { readonly loadDashboardSummary: () => Promise<string> }) {
  const dashboardSummary = useQuery({
    queryKey: ['dashboard', 'summary'],
    queryFn: loadDashboardSummary,
    staleTime: Infinity,
  });
  return <output aria-label="Підсумок панелі">{dashboardSummary.data ?? 'Завантаження панелі'}</output>;
}

function renderInventoryCardWithObservedDashboard(
  loadDashboardSummary: () => Promise<string>,
): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <DashboardSummaryObserver loadDashboardSummary={loadDashboardSummary} />
      <InventoryCardPage inventoryId="inventory-1" />
    </QueryClientProvider>,
  );
}

describe('inventory card page', () => {
  it('refreshes the observed dashboard summary after saving an inventory edit', async () => {
    // Catches a production change that bypasses dashboard invalidation in the real edit mutation flow.
    const updatedCard = { ...inventoryCard, unitPriceMinor: 200_000, totalValueMinor: 400_000, updatedAt: '2026-08-13T11:00:00.000Z' };
    const loadDashboardSummary = vi.fn()
      .mockResolvedValueOnce('Поточна вартість: 3 050,00 ₴')
      .mockResolvedValueOnce('Поточна вартість: 4 000,00 ₴');
    installAccountingApi({
      getCard: vi.fn().mockResolvedValueOnce(ok(inventoryCard)).mockResolvedValueOnce(ok(updatedCard)),
      update: vi.fn(async () => ok(updatedCard)),
    });
    renderInventoryCardWithObservedDashboard(loadDashboardSummary);

    await waitFor(() => expect(screen.getByLabelText('Підсумок панелі').textContent).toBe('Поточна вартість: 3 050,00 ₴'));
    const priceField = await screen.findByRole('spinbutton', { name: 'Ціна за одиницю, грн' });
    await userEvent.clear(priceField);
    await userEvent.type(priceField, '2000');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

    await waitFor(() => expect(screen.getByLabelText('Підсумок панелі').textContent).toBe('Поточна вартість: 4 000,00 ₴'));
    expect(loadDashboardSummary).toHaveBeenCalledTimes(2);
  });

  it('renders authoritative properties, balances, holders, operation history, and documents', async () => {
    // Catches a production change that omits linked accounting records or renders a stale derived card.
    installAccountingApi({ getCard: vi.fn(async () => ok(inventoryCard)) });
    renderInventoryCard();

    expect(await screen.findByText(longInventoryNumber)).toBeTruthy();
    expect(screen.getByText('2 шт.')).toBeTruthy();
    expect(screen.getByText(/3\s*050,00/)).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: 'Розподіл' }));
    expect(await screen.findByText(/Кабінет 21/)).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: 'Історія операцій' }));
    expect(await screen.findByText(/Надходження/)).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: 'Документи' }));
    expect(await screen.findByText(/НК-42/)).toBeTruthy();
  });

  it('retains entered values after a typed update failure', async () => {
    // Catches a production change that resets RHF state after an expected mutation failure.
    const update: AccountingApi['inventory']['update'] = vi.fn(async (): Promise<Result<InventorySummaryDto>> => ({
      ok: false,
      error: { code: 'ACTIVE_INVENTORY_NUMBER_EXISTS', message: 'Номер вже використовується' },
    }));
    installAccountingApi({ getCard: vi.fn(async () => ok(inventoryCard)), update });
    renderInventoryCard();

    const nameField = await screen.findByRole('textbox', { name: 'Назва' });
    await userEvent.clear(nameField);
    await userEvent.type(nameField, 'Оновлена назва');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));
    expect(await screen.findByText('Номер вже використовується')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Назва' }) as HTMLInputElement).value).toBe('Оновлена назва');
  });

  it('shows Ukrainian validation and does not update when price is empty', async () => {
    // Catches a production change that forwards empty InputNumber values or exposes a default English Zod error.
    const update = vi.fn(async () => ok(inventoryItems[0]));
    installAccountingApi({ getCard: vi.fn(async () => ok(inventoryCard)), update });
    renderInventoryCard();

    const priceField = await screen.findByRole('spinbutton', { name: 'Ціна за одиницю, грн' });
    await userEvent.clear(priceField);
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));
    expect(await screen.findByText('Вкажіть коректну ціну')).toBeTruthy();
    expect(update).not.toHaveBeenCalled();
  });

  it('shows Ukrainian validation and does not update when minor units exceed a safe integer', async () => {
    // Catches a production change that rounds an unsafe minor-unit price and sends it through the IPC boundary.
    const update = vi.fn(async () => ok(inventoryItems[0]));
    installAccountingApi({ getCard: vi.fn(async () => ok(inventoryCard)), update });
    renderInventoryCard();

    const priceField = await screen.findByRole('spinbutton', { name: 'Ціна за одиницю, грн' });
    await userEvent.clear(priceField);
    await userEvent.type(priceField, '90071992547410');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));
    expect(await screen.findByText('Ціна занадто велика')).toBeTruthy();
    expect(update).not.toHaveBeenCalled();
  });

  it('keeps a dirty form intact after a background card refresh', async () => {
    // Catches a production change that remounts the form from a timestamp key and discards unsaved edits.
    const refreshedCard = { ...inventoryCard, updatedAt: '2026-08-13T11:00:00.000Z' };
    const getCard = vi.fn()
      .mockResolvedValueOnce(ok(inventoryCard))
      .mockResolvedValueOnce(ok(refreshedCard));
    installAccountingApi({ getCard });
    const queryClient = renderRefreshableInventoryCard();

    const nameField = await screen.findByRole('textbox', { name: 'Назва' });
    await userEvent.clear(nameField);
    await userEvent.type(nameField, 'Чернетка без збереження');
    await queryClient.invalidateQueries({ queryKey: ['inventory', 'detail', 'inventory-1'] });
    await waitFor(() => expect(getCard).toHaveBeenCalledTimes(2));
    expect((screen.getByRole('textbox', { name: 'Назва' }) as HTMLInputElement).value).toBe('Чернетка без збереження');
  });

  it('uses a Ukrainian operation kind label when history has no note', async () => {
    // Catches a production change that leaks the raw application enum as renderer copy.
    const cardWithUnnamedReceipt = { ...inventoryCard, operationHistory: [{ ...inventoryCard.operationHistory[0], note: null, kind: 'RECEIPT' as const }] };
    installAccountingApi({ getCard: vi.fn(async () => ok(cardWithUnnamedReceipt)) });
    renderInventoryCard();

    await userEvent.click(await screen.findByRole('tab', { name: 'Історія операцій' }));
    expect(await screen.findByText(/Надходження/)).toBeTruthy();
    expect(screen.queryByText(/RECEIPT/)).toBeNull();
  });

  it('sends all editable text fields and reloads API-calculated value after a successful update', async () => {
    // Catches a production change that omits a field, coerces the inventory number, or locally recalculates card totals.
    const updatedCard = {
      ...inventoryCard,
      name: 'Авторитетна назва',
      unitPriceMinor: 200_000,
      totalValueMinor: 400_000,
      updatedAt: '2026-08-13T11:00:00.000Z',
    };
    const getCard = vi.fn()
      .mockResolvedValueOnce(ok(inventoryCard))
      .mockResolvedValueOnce(ok(updatedCard));
    const update = vi.fn(async () => ok(updatedCard));
    installAccountingApi({ getCard, update });
    renderInventoryCard();

    const nameField = await screen.findByRole('textbox', { name: 'Назва' });
    await userEvent.clear(nameField);
    await userEvent.type(nameField, 'Оновлений ноутбук');
    expect((nameField as HTMLInputElement).value).toBe('Оновлений ноутбук');
    const priceField = screen.getByRole('spinbutton', { name: 'Ціна за одиницю, грн' });
    await userEvent.clear(priceField);
    await userEvent.type(priceField, '2000');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

    await waitFor(() => expect(update).toHaveBeenCalledWith('inventory-1', {
      inventoryNumber: longInventoryNumber, name: 'Оновлений ноутбук', unit: 'шт.', unitPriceMinor: 200_000, bookNumber: 'Книга-7', sheet: 'Аркуш-12',
    }));
    expect(await screen.findByText(/4\s*000,00/)).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Назва' }) as HTMLInputElement).value).toBe('Авторитетна назва');
    expect(screen.getByText('2 шт.')).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: 'Історія операцій' }));
    expect(await screen.findByText(/Надходження/)).toBeTruthy();
  });
});
