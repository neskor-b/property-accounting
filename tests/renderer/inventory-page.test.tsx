// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app/App';
import type { AccountingApi, InventoryCardDto, InventorySummaryDto, Result } from '../../src/shared/contracts';

const copyInventoryNumber = vi.fn(async () => undefined);

beforeAll(() => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copyInventoryNumber } });
});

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
    totalQuantityMilli: 2000, totalValueMinor: 305_000, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
  },
  {
    id: 'inventory-2', inventoryNumber: 'INV-2', name: 'Принтер', unit: 'шт.',
    unitPriceMinor: 8_000, bookNumber: 'Книга-2', sheet: 'Аркуш-4', isActive: true,
    totalQuantityMilli: 1000, totalValueMinor: 8_000, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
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
  render(<App history={createMemoryHistory({ initialEntries: ['/inventory'] })} />);
}

afterEach(() => {
  cleanup();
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
    expect(errorSearch).toHaveBeenCalledTimes(1);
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

  it('restores the typed query and page when returning from a card', async () => {
    // Catches a production change that keeps list state in the component and empties the filter on back navigation.
    const search: AccountingApi['inventory']['search'] = vi.fn(async ({ offset = 0 }) => ok({
      items: offset === 20 ? [inventoryItems[1]] : [inventoryItems[0]], total: 21, limit: 20, offset,
    }));
    installAccountingApi({ search, getCard: vi.fn(async () => ok(inventoryCard)) });
    const history = createMemoryHistory({ initialEntries: ['/inventory'] });
    render(<App history={history} />);

    await userEvent.type(await screen.findByRole('searchbox', { name: 'Пошук майна' }), 'Ноутбук');
    // `history.location.search` is the raw query string (`@tanstack/history`'s ParsedPath), not a parsed object.
    await waitFor(() => expect(Object.fromEntries(new URLSearchParams(history.location.search))).toMatchObject({ query: 'Ноутбук' }));
    // The debounced query change clears the previous page's total while the new search is in flight,
    // so the pagination control briefly disappears; `findByTitle` waits for it to come back.
    await userEvent.click(await screen.findByTitle('Наступна сторінка'));
    await waitFor(() => expect(search).toHaveBeenLastCalledWith({ query: 'Ноутбук', limit: 20, offset: 20 }));

    await userEvent.click(await screen.findByText('Принтер'));
    expect(await screen.findByRole('heading', { name: 'Ноутбук' })).toBeTruthy();
    history.back();

    expect(((await screen.findByRole('searchbox', { name: 'Пошук майна' })) as HTMLInputElement).value).toBe('Ноутбук');
    await waitFor(() => expect(search).toHaveBeenLastCalledWith({ query: 'Ноутбук', limit: 20, offset: 20 }));
  });

  it('preserves the active filter when the Майно nav item is clicked while already on the list', async () => {
    // Catches a production change that force-navigates to default search params on the already-mounted list route.
    const search = vi.fn(async () => ok({ items: [inventoryItems[0]], total: 1, limit: 20, offset: 0 }));
    installAccountingApi({ search });
    renderInventorySearch();

    await userEvent.type(await screen.findByRole('searchbox', { name: 'Пошук майна' }), 'Ноутбук');
    await waitFor(() => expect(search).toHaveBeenLastCalledWith({ query: 'Ноутбук', limit: 20, offset: 0 }));
    const searchCallsBeforeNavClick = search.mock.calls.length;

    await userEvent.click(screen.getByRole('menuitem', { name: 'Майно' }));

    expect(search).toHaveBeenCalledTimes(searchCallsBeforeNavClick);
    expect(((screen.getByRole('searchbox', { name: 'Пошук майна' })) as HTMLInputElement).value).toBe('Ноутбук');
  });

  it('keeps a long inventory number as text in the table and clipboard', async () => {
    // Catches a production change that coerces inventory identifiers to numbers and loses leading zeroes.
    installAccountingApi({ search: vi.fn(async () => ok({ items: [inventoryItems[0]], total: 1, limit: 20, offset: 0 })) });
    renderInventorySearch();

    const inventoryNumber = await screen.findByText(longInventoryNumber);
    fireEvent.click(inventoryNumber);
    expect(copyInventoryNumber).toHaveBeenCalledWith(longInventoryNumber);
  });

  it('does not navigate from Enter or Space pressed on the nested copy control', async () => {
    // Catches a production change where row keyboard handling treats nested interactive controls as row activation.
    const getCard = vi.fn(async () => ok(inventoryCard));
    installAccountingApi({ search: vi.fn(async () => ok({ items: [inventoryItems[0]], total: 1, limit: 20, offset: 0 })), getCard });
    renderInventorySearch();

    const copyButton = await screen.findByRole('button', { name: `Скопіювати інвентарний номер ${longInventoryNumber}` });
    copyButton.focus();
    await userEvent.keyboard('{Enter}{Space}');
    expect(getCard).not.toHaveBeenCalled();
    expect(screen.getByRole('searchbox', { name: 'Пошук майна' })).toBeTruthy();
  });
});

const inventoryCard: InventoryCardDto = {
  ...inventoryItems[0],
  holderDistribution: [{ locationId: 'location-1', locationName: 'Кабінет 21', personId: 'person-1', personName: 'Олена Коваль', quantityMilli: 2000 }],
  operationHistory: [{ id: 'operation-1', operationTypeId: 'receipt-external', operationTypeName: 'Надходження ззовні', state: 'POSTED', operationDate: '2026-08-12', quantityMilli: 2000, documentId: 'document-1', note: 'Надходження', editedAt: null }],
  documents: [{ id: 'document-1', documentTypeId: 'type-1', documentTypeName: 'Накладна', number: 'НК-42', documentDate: '2026-08-12', statusId: 'status-1', statusName: 'Проведено', note: 'Первинний документ' }],
};

function renderInventoryCard(): void {
  render(<App history={createMemoryHistory({ initialEntries: ['/inventory/inventory-1'] })} />);
}

function createTestQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

function renderRefreshableInventoryCard(): QueryClient {
  const queryClient = createTestQueryClient();
  render(
    <App
      history={createMemoryHistory({ initialEntries: ['/inventory/inventory-1'] })}
      queryClient={queryClient}
    />,
  );
  return queryClient;
}

function InventoryListObserver({ loadInventoryList }: { readonly loadInventoryList: () => Promise<string> }) {
  const inventoryList = useQuery({
    queryKey: ['inventory', 'list', { query: '', limit: 20, offset: 0 }],
    queryFn: loadInventoryList,
    staleTime: Infinity,
  });
  return <output aria-label="Підсумок списку">{inventoryList.data ?? 'Завантаження списку'}</output>;
}

function renderInventoryCardWithObservedInventoryList(
  loadInventoryList: () => Promise<string>,
): void {
  const queryClient = createTestQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <InventoryListObserver loadInventoryList={loadInventoryList} />
      <App
        history={createMemoryHistory({ initialEntries: ['/inventory/inventory-1'] })}
        queryClient={queryClient}
      />
    </QueryClientProvider>,
  );
}

describe('inventory card page', () => {
  it('opens the tab named by the URL and records a tab switch in the route', async () => {
    // Catches a production change that keeps the active tab in component state and loses it on back navigation.
    installAccountingApi({ getCard: vi.fn(async () => ok(inventoryCard)) });
    const history = createMemoryHistory({ initialEntries: ['/inventory/inventory-1?tab=history'] });
    render(<App history={history} />);

    expect(await screen.findByText(/Надходження/)).toBeTruthy();

    await userEvent.click(screen.getByRole('tab', { name: 'Розподіл' }));
    expect(await screen.findByText(/Кабінет 21/)).toBeTruthy();
    expect(history.location.search).toContain('tab=holders');
  });

  it('refreshes the observed inventory list after saving an inventory edit', async () => {
    // Catches a production change that saves an item without refreshing the list the user came from.
    const updatedCard = { ...inventoryCard, unitPriceMinor: 200_000, totalValueMinor: 400_000, updatedAt: '2026-08-13T11:00:00.000Z' };
    const loadInventoryList = vi.fn()
      .mockResolvedValueOnce('Кількість позицій: 1')
      .mockResolvedValueOnce('Кількість позицій: 2');
    installAccountingApi({
      getCard: vi.fn().mockResolvedValueOnce(ok(inventoryCard)).mockResolvedValueOnce(ok(updatedCard)),
      update: vi.fn(async () => ok(updatedCard)),
    });
    renderInventoryCardWithObservedInventoryList(loadInventoryList);

    await waitFor(() => expect(screen.getByLabelText('Підсумок списку').textContent).toBe('Кількість позицій: 1'));
    const priceField = await screen.findByRole('textbox', { name: 'Ціна за одиницю, грн' });
    await userEvent.clear(priceField);
    await userEvent.type(priceField, '2000');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

    await waitFor(() => expect(screen.getByLabelText('Підсумок списку').textContent).toBe('Кількість позицій: 2'));
    expect(loadInventoryList).toHaveBeenCalledTimes(2);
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

  it('renders loading, not-found, and typed error outcomes of the card query', async () => {
    // Catches a production change that leaves the card blank while it loads, renders an empty card
    // for an identifier that no longer exists, or swallows a typed load failure.
    let resolveCard: ((result: Result<InventoryCardDto | null>) => void) | undefined;
    installAccountingApi({
      getCard: vi.fn(() => new Promise<Result<InventoryCardDto | null>>((resolve) => { resolveCard = resolve; })),
    });
    renderInventoryCard();

    expect(await screen.findByText('Завантаження картки майна…')).toBeTruthy();
    resolveCard?.(ok(null));
    expect(await screen.findByText('Картку майна не знайдено')).toBeTruthy();

    cleanup();
    const failingGetCard = vi.fn(async (): Promise<Result<InventoryCardDto | null>> => ({
      ok: false,
      error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
    }));
    installAccountingApi({ getCard: failingGetCard });
    renderInventoryCard();

    expect(await screen.findByText('Не вдалося завантажити картку майна')).toBeTruthy();
    expect(failingGetCard).toHaveBeenCalledTimes(1);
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

  it('retains its draft and shows a safe Ukrainian message when preload rejects unexpectedly', async () => {
    // Catches a production change that leaks an unknown preload rejection or loses RHF draft state.
    installAccountingApi({
      getCard: vi.fn(async () => ok(inventoryCard)),
      update: vi.fn(async () => Promise.reject(new Error('SQLite details must not reach the renderer'))),
    });
    renderInventoryCard();

    const nameField = await screen.findByRole('textbox', { name: 'Назва' });
    await userEvent.clear(nameField);
    await userEvent.type(nameField, 'Чернетка після відмови');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));
    expect(await screen.findByText('Не вдалося зберегти зміни')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Назва' }) as HTMLInputElement).value).toBe('Чернетка після відмови');
  });

  it('displays and submits Number.MAX_SAFE_INTEGER minor units without losing cents', async () => {
    // Catches a production change that converts exact integer cents through floating-point hryvnia values.
    const maxSafePriceCard = {
      ...inventoryCard,
      unitPriceMinor: Number.MAX_SAFE_INTEGER,
      totalValueMinor: Number.MAX_SAFE_INTEGER,
      updatedAt: '2026-08-13T12:00:00.000Z',
    };
    const update = vi.fn(async () => ok(maxSafePriceCard));
    installAccountingApi({ getCard: vi.fn(async () => ok(maxSafePriceCard)), update });
    renderInventoryCard();

    expect(await screen.findByText(/90\s*071\s*992\s*547\s*409,91/)).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Ціна за одиницю, грн' }) as HTMLInputElement).value).toBe('90071992547409.91');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('inventory-1', expect.objectContaining({ unitPriceMinor: Number.MAX_SAFE_INTEGER })));
  });

  it('shows Ukrainian validation and does not update when price is empty', async () => {
    // Catches a production change that forwards empty InputNumber values or exposes a default English Zod error.
    const update = vi.fn(async () => ok(inventoryItems[0]));
    installAccountingApi({ getCard: vi.fn(async () => ok(inventoryCard)), update });
    renderInventoryCard();

    const priceField = await screen.findByRole('textbox', { name: 'Ціна за одиницю, грн' });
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

    const priceField = await screen.findByRole('textbox', { name: 'Ціна за одиницю, грн' });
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

  it('labels history with the operation type name rather than the raw primitive', async () => {
    // Catches a production change that leaks the raw movement primitive as renderer copy.
    const cardWithUnnamedReceipt = { ...inventoryCard, operationHistory: [{ ...inventoryCard.operationHistory[0], note: null }] };
    installAccountingApi({ getCard: vi.fn(async () => ok(cardWithUnnamedReceipt)) });
    renderInventoryCard();

    await userEvent.click(await screen.findByRole('tab', { name: 'Історія операцій' }));
    expect(await screen.findByText(/Надходження ззовні/)).toBeTruthy();
    expect(screen.queryByText(/INCOMING/)).toBeNull();
  });

  it('renders a fractional balance with a Ukrainian decimal comma', async () => {
    const fractionalCard = { ...inventoryCard, unit: 'кг', totalQuantityMilli: 2500 };
    installAccountingApi({ getCard: vi.fn(async () => ok(fractionalCard)) });
    renderInventoryCard();

    expect(await screen.findByText('2,5 кг')).toBeTruthy();
  });

  it('sends all editable text fields and reloads API-calculated value after a successful update', async () => {
    // Catches a production change that omits a field, coerces the inventory number, or locally recalculates card totals.
    const updatedCard = {
      ...inventoryCard,
      inventoryNumber: '0000000000000000000000000000043',
      name: 'Авторитетна назва',
      unit: 'компл.',
      unitPriceMinor: 200_000,
      bookNumber: 'Книга-8',
      sheet: 'Аркуш-13',
      totalValueMinor: 400_000,
      updatedAt: '2026-08-13T11:00:00.000Z',
    };
    const getCard = vi.fn()
      .mockResolvedValueOnce(ok(inventoryCard))
      .mockResolvedValueOnce(ok(updatedCard));
    const update = vi.fn(async () => ok(updatedCard));
    installAccountingApi({ getCard, update });
    renderInventoryCard();

    const inventoryNumberField = await screen.findByRole('textbox', { name: 'Інвентарний номер' });
    await userEvent.clear(inventoryNumberField);
    await userEvent.type(inventoryNumberField, '0000000000000000000000000000043');
    const nameField = screen.getByRole('textbox', { name: 'Назва' });
    await userEvent.clear(nameField);
    await userEvent.type(nameField, 'Оновлений ноутбук');
    expect((nameField as HTMLInputElement).value).toBe('Оновлений ноутбук');
    const unitField = screen.getByRole('textbox', { name: 'Одиниця виміру' });
    await userEvent.clear(unitField);
    await userEvent.type(unitField, 'компл.');
    const priceField = screen.getByRole('textbox', { name: 'Ціна за одиницю, грн' });
    await userEvent.clear(priceField);
    await userEvent.type(priceField, '2000');
    const bookField = screen.getByRole('textbox', { name: 'Номер книги' });
    await userEvent.clear(bookField);
    await userEvent.type(bookField, 'Книга-8');
    const sheetField = screen.getByRole('textbox', { name: 'Аркуш' });
    await userEvent.clear(sheetField);
    await userEvent.type(sheetField, 'Аркуш-13');
    expect(screen.getByText('Зв’язки та кількість залишаються незмінними; нова ціна перераховує поточну вартість.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

    await waitFor(() => expect(update).toHaveBeenCalledWith('inventory-1', {
      inventoryNumber: '0000000000000000000000000000043', name: 'Оновлений ноутбук', unit: 'компл.', unitPriceMinor: 200_000, bookNumber: 'Книга-8', sheet: 'Аркуш-13',
    }));
    expect(await screen.findByText(/4\s*000,00/)).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Назва' }) as HTMLInputElement).value).toBe('Авторитетна назва');
    expect(screen.getByText('2 компл.')).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: 'Історія операцій' }));
    expect(await screen.findByText(/Надходження/)).toBeTruthy();
  });
});

describe('production renderer routing', () => {
  it('keeps the packaged index path while resolving inventory list and card routes from the hash', async () => {
    // Catches a production change that uses pathname routing and makes file:// packaged navigation resolve index.html as an app route.
    window.history.replaceState({}, '', '/packaged/.vite/renderer/main_window/index.html#/inventory');
    installAccountingApi({
      search: vi.fn(async () => ok({ items: [inventoryItems[0]], total: 1, limit: 20, offset: 0 })),
      getCard: vi.fn(async () => ok(inventoryCard)),
    });
    const rootElement = document.createElement('div');
    rootElement.id = 'root';
    document.body.append(rootElement);

    await import('../../src/renderer/index');

    expect(await screen.findByRole('searchbox', { name: 'Пошук майна' })).toBeTruthy();
    expect(window.location.pathname).toBe('/packaged/.vite/renderer/main_window/index.html');
    fireEvent.click(await screen.findByText('Ноутбук'));
    expect(await screen.findByRole('heading', { name: 'Ноутбук' })).toBeTruthy();
    expect(window.location.pathname).toBe('/packaged/.vite/renderer/main_window/index.html');
    expect(window.location.hash).toBe('#/inventory/inventory-1?tab=edit');
  });
});
