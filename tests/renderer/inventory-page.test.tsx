// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app/App';
import type { AccountingApi, InventoryCardDto, InventorySummaryDto, ReferenceDto, Result } from '../../src/shared/contracts';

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

// The default accounting-book catalog every card-page test gets unless it overrides `references`.
// `inventoryCard.bookId` below points at `books[0]`, so the form's select shows a real match by default.
const books: readonly ReferenceDto[] = [
  {
    id: 'book-1', name: 'Книга-7', isActive: true,
    createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
  },
  {
    id: 'book-2', name: 'Книга-8', isActive: true,
    createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
  },
];

const deactivatedBook: ReferenceDto = {
  id: 'book-9', name: 'Архівна книга', isActive: false,
  createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
};

// Filter-chip tests need a location and a person the drawer can offer, alongside the books above.
// `installAccountingApi`'s default `references.list` returns `books` for every kind (the shape the
// pre-existing book-select tests in this file already rely on), so those tests pass a dispatching
// `list` via `referencesByKind` instead of the plain default.
const locations: readonly ReferenceDto[] = [
  { id: 'location-1', name: 'Основний склад', isActive: true, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z' },
];

const persons: readonly ReferenceDto[] = [
  { id: 'person-1', name: 'Іваненко І.І.', isActive: true, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z' },
];

function referencesByKind(): Partial<AccountingApi['references']> {
  return {
    list: vi.fn(async (input: { readonly kind: string }) => {
      if (input.kind === 'ACCOUNTING_BOOK') return ok(books);
      if (input.kind === 'LOCATION') return ok(locations);
      if (input.kind === 'RESPONSIBLE_PERSON') return ok(persons);
      return ok([]);
    }),
  };
}

const inventoryItems: readonly InventorySummaryDto[] = [
  {
    id: 'inventory-1', inventoryNumber: longInventoryNumber, name: 'Ноутбук', unit: 'шт.',
    unitPriceMinor: 152_500, bookId: 'book-1', bookName: 'Книга-7', sheet: 'Аркуш-12', isActive: true,
    totalQuantityMilli: 2000, totalValueMinor: 305_000, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
  },
  {
    id: 'inventory-2', inventoryNumber: 'INV-2', name: 'Принтер', unit: 'шт.',
    unitPriceMinor: 8_000, bookId: 'book-2', bookName: 'Книга-8', sheet: 'Аркуш-4', isActive: true,
    totalQuantityMilli: 1000, totalValueMinor: 8_000, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
  },
];

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installAccountingApi(
  inventory: Partial<AccountingApi['inventory']>,
  references: Partial<AccountingApi['references']> = {},
): void {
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
      references: {
        list: vi.fn(async () => ok(books)),
        create: vi.fn(),
        update: vi.fn(),
        deactivate: vi.fn(),
        ...references,
      },
      data: {},
    } as unknown as AccountingApi,
  });
}

function renderInventorySearch(): void {
  render(<App history={createMemoryHistory({ initialEntries: ['/inventory'] })} />);
}

const searchFieldLabel = 'Інвентарний номер або найменування';

// jsdom never fires real `transitionend`/`animationend` events, so Ant Design's exit motion (its
// close animation) never reaches the step where it unmounts the drawer on its own; nudge it along
// by dispatching both event kinds on every element mid-motion until the dialog is gone. Mirrors
// documents-page.test.tsx's own helper for the same reason.
async function closeDrawerMotion(): Promise<void> {
  await waitFor(() => {
    document.querySelectorAll('.ant-drawer, .ant-zoom, .ant-fade').forEach((element) => {
      fireEvent.transitionEnd(element);
      fireEvent.animationEnd(element);
    });
    if (screen.queryByRole('dialog') !== null) {
      throw new Error('Drawer still in DOM');
    }
  });
}

async function openFilterDrawer(): Promise<HTMLElement> {
  await userEvent.click(await screen.findByRole('button', { name: 'Фільтри' }));
  return screen.findByRole('dialog');
}

async function applyFilters(dialog: HTMLElement): Promise<void> {
  await userEvent.click(within(dialog).getByRole('button', { name: 'Застосувати' }));
  await closeDrawerMotion();
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('inventory search page', () => {
  it('debounces the search and sends the typed query, matching only number and name', async () => {
    // Catches a production change that searches immediately, omits the typed query from the
    // request, or widens matching back to a field outside §8.2's "інвентарний номер і
    // найменування... більше пошук нічого не приймає".
    const search = vi.fn(async ({ query }: { readonly query: string }) => ok({
      items: inventoryItems.filter((entry) => [entry.inventoryNumber, entry.name]
        .some((searchableValue) => searchableValue.toLowerCase().includes(query.toLowerCase()))),
      total: 1, limit: 20, offset: 0,
    }));
    installAccountingApi({ search });
    renderInventorySearch();

    const searchField = await screen.findByRole('searchbox', { name: searchFieldLabel });
    await userEvent.type(searchField, 'Ноутбук');
    expect(search).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(search).toHaveBeenCalledWith({ query: 'Ноутбук', limit: 20, offset: 0 }));
    expect(await screen.findByText(longInventoryNumber)).toBeTruthy();
    expect(screen.queryByText('Принтер')).toBeNull();
  });

  it('no longer matches inventory by a book name, because book left the search scope', async () => {
    // Catches a production change that reintroduces book as an inventory search field
    // (plan decision 3 / specification decision 26: an attribute is a filter, never a search field).
    const search = vi.fn(async ({ query }: { readonly query: string }) => ok({
      items: inventoryItems.filter((entry) => [entry.inventoryNumber, entry.name]
        .some((searchableValue) => searchableValue.toLowerCase().includes(query.toLowerCase()))),
      total: 0, limit: 20, offset: 0,
    }));
    installAccountingApi({ search });
    renderInventorySearch();

    await userEvent.type(await screen.findByRole('searchbox', { name: searchFieldLabel }), inventoryItems[0].bookName ?? '');
    await waitFor(() => expect(search).toHaveBeenCalledWith({ query: inventoryItems[0].bookName, limit: 20, offset: 0 }));
    expect(await screen.findByText('Майно не знайдено')).toBeTruthy();
  });

  it('renders loading, empty, and typed error outcomes without retrying a failed search', async () => {
    // Catches a production change that hides query lifecycle outcomes or silently retries storage failures.
    let resolveSearch: ((result: Result<{ readonly items: readonly InventorySummaryDto[]; readonly total: number; readonly limit: number; readonly offset: number }>) => void) | undefined;
    const search = vi.fn(() => new Promise<Result<{ readonly items: readonly InventorySummaryDto[]; readonly total: number; readonly limit: number; readonly offset: number }>>((resolve) => { resolveSearch = resolve; }));
    installAccountingApi({ search });
    renderInventorySearch();

    expect(await screen.findByText('Завантаження майна…')).toBeTruthy();
    resolveSearch?.(ok({ items: [], total: 0, limit: 20, offset: 0 }));
    // The query is still empty here, so an empty result reads as an empty database (§8.7), not a
    // failed search — that distinction has its own test above.
    expect(await screen.findByText('Майна ще немає')).toBeTruthy();

    const errorSearch = vi.fn(async (): Promise<Result<{ readonly items: readonly InventorySummaryDto[]; readonly total: number; readonly limit: number; readonly offset: number }>> => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' } }));
    installAccountingApi({ search: errorSearch });
    await userEvent.type(screen.getByRole('searchbox', { name: searchFieldLabel }), 'помилка');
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

  it('resets the query and page to their defaults when returning from a card', async () => {
    // `BackButton` always navigates to its fixed `fallbackTo` route with no search params (it no
    // longer prefers `history.back()`), so a card's "Назад" deliberately drops the list's typed
    // query and page rather than restoring them. Catches a production change that quietly
    // reintroduces state restoration, or that fails to reset to the schema's defaults.
    const search: AccountingApi['inventory']['search'] = vi.fn(async ({ offset = 0 }) => ok({
      items: offset === 20 ? [inventoryItems[1]] : [inventoryItems[0]], total: 21, limit: 20, offset,
    }));
    installAccountingApi({ search, getCard: vi.fn(async () => ok(inventoryCard)) });
    const history = createMemoryHistory({ initialEntries: ['/inventory'] });
    render(<App history={history} />);

    await userEvent.type(await screen.findByRole('searchbox', { name: searchFieldLabel }), 'Ноутбук');
    // `history.location.search` is the raw query string (`@tanstack/history`'s ParsedPath), not a parsed object.
    await waitFor(() => expect(Object.fromEntries(new URLSearchParams(history.location.search))).toMatchObject({ query: 'Ноутбук' }));
    // The debounced query change clears the previous page's total while the new search is in flight,
    // so the pagination control briefly disappears; `findByTitle` waits for it to come back.
    await userEvent.click(await screen.findByTitle('Наступна сторінка'));
    await waitFor(() => expect(search).toHaveBeenLastCalledWith({ query: 'Ноутбук', limit: 20, offset: 20 }));

    await userEvent.click(await screen.findByText('Принтер'));
    expect(await screen.findByRole('heading', { name: 'Ноутбук' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Назад' }));

    expect(((await screen.findByRole('searchbox', { name: searchFieldLabel })) as HTMLInputElement).value).toBe('');
    await waitFor(() => expect(search).toHaveBeenLastCalledWith({ query: '', limit: 20, offset: 0 }));
  });

  it('has no back button on the list itself', async () => {
    // Catches a production change that puts a back button on a top-level list screen, where there
    // is no parent screen to return to.
    installAccountingApi({ search: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })) });
    renderInventorySearch();

    await screen.findByRole('heading', { name: 'Майно' });
    expect(screen.queryByRole('button', { name: 'Назад' })).toBeNull();
  });

  it('preserves the active filter when the Майно nav item is clicked while already on the list', async () => {
    // Catches a production change that force-navigates to default search params on the already-mounted list route.
    const search = vi.fn(async () => ok({ items: [inventoryItems[0]], total: 1, limit: 20, offset: 0 }));
    installAccountingApi({ search });
    renderInventorySearch();

    await userEvent.type(await screen.findByRole('searchbox', { name: searchFieldLabel }), 'Ноутбук');
    await waitFor(() => expect(search).toHaveBeenLastCalledWith({ query: 'Ноутбук', limit: 20, offset: 0 }));
    const searchCallsBeforeNavClick = search.mock.calls.length;

    await userEvent.click(screen.getByRole('menuitem', { name: 'Майно' }));

    expect(search).toHaveBeenCalledTimes(searchCallsBeforeNavClick);
    expect(((screen.getByRole('searchbox', { name: searchFieldLabel })) as HTMLInputElement).value).toBe('Ноутбук');
  });

  it('keeps a long inventory number as text in the table and clipboard', async () => {
    // Catches a production change that coerces inventory identifiers to numbers and loses leading zeroes.
    installAccountingApi({ search: vi.fn(async () => ok({ items: [inventoryItems[0]], total: 1, limit: 20, offset: 0 })) });
    renderInventorySearch();

    expect(await screen.findByText(longInventoryNumber)).toBeTruthy();
    await userEvent.click(
      screen.getByRole('button', { name: `Скопіювати інвентарний номер ${longInventoryNumber}` }),
    );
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
    expect(screen.getByRole('searchbox', { name: searchFieldLabel })).toBeTruthy();
  });

  it('shows the book name in the table column, with a dash when no book is set', async () => {
    // Catches a production change that keeps the removed `bookNumber` column or blanks a null book instead of a dash.
    const itemWithoutBook: InventorySummaryDto = { ...inventoryItems[1], id: 'inventory-3', bookId: null, bookName: null };
    installAccountingApi({ search: vi.fn(async () => ok({ items: [inventoryItems[0], itemWithoutBook], total: 2, limit: 20, offset: 0 })) });
    renderInventorySearch();

    // The book and sheet now render as one column's text (`bookName/ sheet`), each side falling
    // back to a dash on its own.
    expect(await screen.findByText('Книга-7/ Аркуш-12')).toBeTruthy();
    expect(screen.getByText('—/ Аркуш-4')).toBeTruthy();
  });

  it('distinguishes an empty database from an empty search result', async () => {
    // Catches a production change that greets a first-run user with "Майно не знайдено" (§8.7).
    installAccountingApi({ search: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })) });
    renderInventorySearch();

    await screen.findByText('Майна ще немає');
    expect(screen.queryByText('Майно не знайдено')).toBeNull();
  });

  it('explains an empty result caused by filters and offers to clear them', async () => {
    // Catches a production change that shows the same "нічого не знайдено" for a filtered and an
    // unfiltered empty result, making "why is this list empty" unanswerable on screen (§8.7).
    const search = vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 }));
    installAccountingApi({ search });
    render(<App history={createMemoryHistory({ initialEntries: ['/inventory?state=ALL'] })} />);

    await screen.findByText('За застосованими фільтрами майна немає');
    expect(screen.queryByText('Майна ще немає')).toBeNull();
    expect(screen.queryByText('Майно не знайдено')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Скинути фільтри' }));

    await waitFor(() => expect(window.location.hash).not.toContain('state=ALL'));
  });

  it('shows an Архівна tag on an inactive item and no tag on an active one', async () => {
    // Catches a production change that leaves archived and active rows indistinguishable once the
    // "Архівні" / "Усі" filter surfaces both kinds of rows in the same table (§7.4, §15.13).
    const archivedItem: InventorySummaryDto = { ...inventoryItems[1], id: 'inventory-3', isActive: false };
    installAccountingApi({
      search: vi.fn(async () => ok({ items: [inventoryItems[0], archivedItem], total: 2, limit: 20, offset: 0 })),
    });
    render(<App history={createMemoryHistory({ initialEntries: ['/inventory?state=ALL'] })} />);

    await screen.findByText('Ноутбук');
    // Exactly one archived tag for the one inactive row; the active row's name renders unadorned.
    expect(screen.getAllByLabelText('Архівна картка')).toHaveLength(1);
    const activeRow = screen.getByText('Ноутбук').closest('tr') as HTMLElement;
    expect(within(activeRow).queryByLabelText('Архівна картка')).toBeNull();
    const archivedRow = screen.getByText('Принтер').closest('tr') as HTMLElement;
    expect(within(archivedRow).getByLabelText('Архівна картка')).toBeTruthy();
  });

  it('applies several changed filters from the drawer in exactly one navigation', async () => {
    // Catches a production change that turns Застосувати into more than one navigation (e.g. one
    // `navigate` call per changed field) instead of merging every changed value into a single
    // history entry, as required by docs/rules/renderer.md §6b's "one navigation" rule for Apply.
    const search = vi.fn(async () => ok({ items: inventoryItems, total: 2, limit: 20, offset: 0 }));
    installAccountingApi({ search }, referencesByKind());
    const history = createMemoryHistory({ initialEntries: ['/inventory'] });
    render(<App history={history} />);
    await screen.findByText('Ноутбук');
    const entriesBeforeApply = history.length;

    const dialog = await openFilterDrawer();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Місце зберігання' }));
    await userEvent.click(await screen.findByTitle('Основний склад'));
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Відповідальна особа' }));
    await userEvent.click(await screen.findByTitle('Іваненко І.І.'));
    await applyFilters(dialog);

    await waitFor(() => expect(search).toHaveBeenLastCalledWith({
      query: '', locationId: 'location-1', personId: 'person-1', limit: 20, offset: 0,
    }));
    expect(history.length).toBe(entriesBeforeApply + 1);
  });

  it("removes only the closed chip's own filter, leaving the other applied filter untouched", async () => {
    // Catches a production change that clears every applied filter (or the wrong one) when only a
    // single chip's close control is used, instead of routing that one chip's key to `clearFilter`.
    const search = vi.fn(async () => ok({ items: inventoryItems, total: 2, limit: 20, offset: 0 }));
    installAccountingApi({ search }, referencesByKind());
    render(<App history={createMemoryHistory({
      initialEntries: ['/inventory?locationId=location-1&personId=person-1'],
    })} />);

    await waitFor(() => expect(search).toHaveBeenLastCalledWith({
      query: '', locationId: 'location-1', personId: 'person-1', limit: 20, offset: 0,
    }));
    await screen.findByText('Склад: Основний склад');
    await screen.findByText('Особа: Іваненко І.І.');

    // Chip order is fixed and stable (inventoryFilterChips: book, sheet, location, person, state),
    // so with only a location and a person filter applied, the location chip is the first "Видалити".
    const closeButtons = screen.getAllByRole('button', { name: 'Видалити' });
    await userEvent.click(closeButtons[0]);

    await waitFor(() => expect(search).toHaveBeenLastCalledWith({
      query: '', personId: 'person-1', limit: 20, offset: 0,
    }));
    expect(screen.queryByText('Склад: Основний склад')).toBeNull();
    expect(screen.getByText('Особа: Іваненко І.І.')).toBeTruthy();
  });

  it('clears every applied filter and returns to the first page via Скинути все', async () => {
    // Catches a production change that only clears some filters, or clears them without resetting
    // the page, leaving the user on a stale offset with no filter left on screen to explain it.
    const search = vi.fn(async ({ offset = 0 }: { readonly offset?: number }) => ok({
      items: offset === 20 ? [inventoryItems[1]] : [inventoryItems[0]], total: 21, limit: 20, offset,
    }));
    installAccountingApi({ search }, referencesByKind());
    render(<App history={createMemoryHistory({
      initialEntries: ['/inventory?locationId=location-1&page=2'],
    })} />);

    await waitFor(() => expect(search).toHaveBeenLastCalledWith({
      query: '', locationId: 'location-1', limit: 20, offset: 20,
    }));
    await screen.findByText('Склад: Основний склад');

    await userEvent.click(screen.getByRole('button', { name: 'Скинути все' }));

    await waitFor(() => expect(search).toHaveBeenLastCalledWith({ query: '', limit: 20, offset: 0 }));
    expect(screen.queryByText('Склад: Основний склад')).toBeNull();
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

// Clicking the trigger opens Popconfirm's own popup, whose OK button carries the same accessible
// name as the trigger ("Архівувати" — Popconfirm's okText). The confirm click always targets the
// last (innermost) match. jsdom never fires the `transitionend` Popconfirm's exit motion waits for
// (documents-page.test.tsx and this file's own `closeDrawerMotion` hit the identical limitation for
// Drawer), so the popup's own DOM removal is not asserted here — only the mutation call and its
// effects are.
async function confirmArchive(): Promise<void> {
  await userEvent.click(await screen.findByRole('button', { name: 'Архівувати' }));
  const confirmButtons = await screen.findAllByRole('button', { name: 'Архівувати' });
  await userEvent.click(confirmButtons[confirmButtons.length - 1]);
}

describe('inventory card page', () => {
  it('falls back to the inventory list when opened with no browsable history', async () => {
    // Catches a production change that leaves the back button inert (or crashes) when the card is
    // the first entry in history, e.g. reached by a direct navigation rather than from the list.
    installAccountingApi({ getCard: vi.fn(async () => ok(inventoryCard)) });
    renderInventoryCard();

    await userEvent.click(await screen.findByRole('button', { name: 'Назад' }));
    expect(await screen.findByRole('heading', { name: 'Майно' })).toBeTruthy();
  });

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

  it('places a mapped save failure as the inventory-number field help, not the footer alert', async () => {
    // Catches a production change that reports a mapped failure only in the generic footer alert
    // (§9 requires it next to the field that fixes it) or shows it in both places at once.
    const update: AccountingApi['inventory']['update'] = vi.fn(async (): Promise<Result<InventorySummaryDto>> => ({
      ok: false,
      error: { code: 'ACTIVE_INVENTORY_NUMBER_EXISTS', message: 'Номер вже використовується' },
    }));
    installAccountingApi({ getCard: vi.fn(async () => ok(inventoryCard)), update });
    renderInventoryCard();

    await userEvent.click(await screen.findByRole('button', { name: 'Зберегти зміни' }));
    await screen.findByText('Номер вже використовується');

    // Exactly one visible instance of the message proves the footer alert (gated on
    // `failedField === null` in InventoryForm.tsx) did not also render it.
    expect(screen.getAllByText('Номер вже використовується')).toHaveLength(1);

    // Ant Design's Form.Item wires a field to its help text via `aria-describedby`, but only when
    // it clones its immediate child directly; here the immediate child is React Hook Form's
    // `Controller`, so that wiring never reaches the rendered `<input>` (verified: no
    // `aria-describedby` appears on it). Absent that hook, prove placement the same way — by DOM
    // containment, not a class-name query: walk up from the accessibly-located input to the
    // `Form.Item`'s control column (three plain `parentElement` hops, no selector), and assert the
    // message is a descendant of that column and not of some other field's.
    const inventoryNumberField = screen.getByRole('textbox', { name: 'Інвентарний номер' });
    const fieldControlColumn = inventoryNumberField.parentElement?.parentElement?.parentElement;
    expect(within(fieldControlColumn as HTMLElement).getByText('Номер вже використовується')).toBeTruthy();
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
    // Only the unit price is pushed to the unsafe extreme here (the total value keeps its own
    // fixture amount) so the formatted string this test looks for identifies one `Statistic`
    // (the price) and not two — InventorySummary renders unit price and total value as separate
    // statistics, and giving both the same value would make them collide on the same text.
    const maxSafePriceCard = {
      ...inventoryCard,
      unitPriceMinor: Number.MAX_SAFE_INTEGER,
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
    const sheetField = screen.getByRole('textbox', { name: 'Аркуш' });
    await userEvent.clear(sheetField);
    await userEvent.type(sheetField, 'Аркуш-13');
    expect(screen.getByText('Зв’язки та кількість залишаються незмінними; нова ціна перераховує поточну вартість.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

    await waitFor(() => expect(update).toHaveBeenCalledWith('inventory-1', {
      inventoryNumber: '0000000000000000000000000000043', name: 'Оновлений ноутбук', unit: 'компл.', unitPriceMinor: 200_000, bookId: 'book-1', sheet: 'Аркуш-13',
    }));
    expect(await screen.findByText(/4\s*000,00/)).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Назва' }) as HTMLInputElement).value).toBe('Авторитетна назва');
    expect(screen.getByText('2 компл.')).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: 'Історія операцій' }));
    expect(await screen.findByText(/Надходження/)).toBeTruthy();
  });

  it('renders the book select with every catalog book and disables a deactivated one', async () => {
    // Catches a production change that hides a deactivated book instead of disabling it, or omits an active one.
    // The card has no book chosen, so the dropdown's own option titles are the only match for each name —
    // a currently-selected value would carry the same title on its own display element too.
    const cardWithoutBook = { ...inventoryCard, bookId: null, bookName: null };
    installAccountingApi(
      { getCard: vi.fn(async () => ok(cardWithoutBook)) },
      { list: vi.fn(async () => ok([books[0], deactivatedBook])) },
    );
    renderInventoryCard();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Книга обліку' }));
    expect(await screen.findByTitle('Книга-7')).toBeTruthy();
    const disabledOption = await screen.findByTitle('Архівна книга');
    expect(disabledOption.getAttribute('aria-disabled')).toBe('true');
  });

  it('shows the placeholder when no book is chosen', async () => {
    // Catches a production change that binds the closed select to the form's own '' "nothing chosen"
    // sentinel instead of null: Ant Design only shows a placeholder for a null/undefined value, so a
    // bound '' silently renders as a real, empty-label selection and the placeholder never appears.
    const cardWithoutBook = { ...inventoryCard, bookId: null, bookName: null };
    installAccountingApi({ getCard: vi.fn(async () => ok(cardWithoutBook)) });
    renderInventoryCard();

    expect(await screen.findByText('Не вказано')).toBeTruthy();
  });

  it('shows an already-chosen book by name even after its reference record is deactivated', async () => {
    // Catches a production change that blanks or hides the current value once its book is deactivated —
    // rejecting an unchanged, already-stored value would make an old card's price uneditable (plan decision 4).
    const cardWithDeactivatedBook = { ...inventoryCard, bookId: 'book-9', bookName: 'Архівна книга' };
    installAccountingApi(
      { getCard: vi.fn(async () => ok(cardWithDeactivatedBook)) },
      { list: vi.fn(async () => ok([books[0], deactivatedBook])) },
    );
    renderInventoryCard();

    // Queried by text, not opened: the closed select renders only its own selection display, so this
    // uniquely finds the current value without also matching the (not yet mounted) dropdown option.
    expect(await screen.findByText('Архівна книга')).toBeTruthy();
  });

  it('saves the chosen book as bookId', async () => {
    // Catches a production change that sends the book's display name instead of its id, or omits the field.
    const updatedCard = { ...inventoryCard, bookId: 'book-2', bookName: 'Книга-8', updatedAt: '2026-08-13T11:00:00.000Z' };
    const getCard = vi.fn().mockResolvedValueOnce(ok(inventoryCard)).mockResolvedValueOnce(ok(updatedCard));
    const update = vi.fn(async () => ok(updatedCard));
    installAccountingApi({ getCard, update });
    renderInventoryCard();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Книга обліку' }));
    await userEvent.click(await screen.findByTitle('Книга-8'));
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

    await waitFor(() => expect(update).toHaveBeenCalledWith('inventory-1', expect.objectContaining({ bookId: 'book-2' })));
  });

  it('disables the book select and shows the catalog’s Ukrainian error when it fails to load', async () => {
    // Catches a production change that leaves the book select interactive or silent when its catalog fails to load.
    installAccountingApi(
      { getCard: vi.fn(async () => ok(inventoryCard)) },
      { list: vi.fn(async (): Promise<Result<readonly ReferenceDto[]>> => ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' } })) },
    );
    renderInventoryCard();

    const bookSelect = await screen.findByRole('combobox', { name: 'Книга обліку' }) as HTMLInputElement;
    await waitFor(() => expect(bookSelect.disabled).toBe(true));
    expect(await screen.findByText('Сховище недоступне')).toBeTruthy();
  });

  it('requires the Popconfirm’s own confirmation step before archiving', async () => {
    // Catches a production change that archives immediately on click instead of going through
    // Popconfirm — a native confirm()/alert() is banned, and so is skipping the confirmation step.
    const archive = vi.fn(async () => ok(undefined));
    installAccountingApi({ getCard: vi.fn(async () => ok(inventoryCard)), archive });
    renderInventoryCard();

    await userEvent.click(await screen.findByRole('button', { name: 'Архівувати' }));
    expect(archive).not.toHaveBeenCalled();

    const confirmButtons = await screen.findAllByRole('button', { name: 'Архівувати' });
    await userEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() => expect(archive).toHaveBeenCalledWith('inventory-1'));
  });

  it('archives successfully, hides the action on the now-archived card, and refreshes the observed inventory list', async () => {
    // Catches a production change that skips targeted invalidation after archiving (a bare
    // invalidateQueries() is banned) or leaves the archive action visible on an archived card.
    const archivedCard = { ...inventoryCard, isActive: false, updatedAt: '2026-08-13T12:00:00.000Z' };
    const getCard = vi.fn()
      .mockResolvedValueOnce(ok(inventoryCard))
      .mockResolvedValueOnce(ok(archivedCard));
    const archive = vi.fn(async () => ok(undefined));
    const loadInventoryList = vi.fn()
      .mockResolvedValueOnce('Кількість позицій: 1')
      .mockResolvedValueOnce('Кількість позицій: 0');
    installAccountingApi({ getCard, archive });
    renderInventoryCardWithObservedInventoryList(loadInventoryList);

    await waitFor(() => expect(screen.getByLabelText('Підсумок списку').textContent).toBe('Кількість позицій: 1'));
    await confirmArchive();

    await waitFor(() => expect(screen.getByLabelText('Підсумок списку').textContent).toBe('Кількість позицій: 0'));
    // The whole action — trigger and popup alike — is gone once the refetched card is inactive,
    // proving the card-level Archive action is unavailable once a card is already archived.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Архівувати' })).toBeNull());
  });

  it('shows the typed refusal for a nonzero balance and leaves the card active with no navigation', async () => {
    // Catches a production change that navigates away on a refused archive or hides why it failed —
    // §8.7's "the obstacle is explained after the fact and names the reason" contract, for exactly
    // the refusal §7.4 requires: an active card with a nonzero balance cannot be archived.
    const archive = vi.fn(async (): Promise<Result<void>> => ({
      ok: false,
      error: {
        code: 'INVENTORY_ARCHIVE_NONZERO_BALANCE',
        message: 'Картку неможливо архівувати: залишок ненульовий. Спочатку спишіть майно до нульового залишку.',
      },
    }));
    installAccountingApi({ getCard: vi.fn(async () => ok(inventoryCard)), archive });
    const history = createMemoryHistory({ initialEntries: ['/inventory/inventory-1'] });
    render(<App history={history} />);

    await confirmArchive();

    expect(await screen.findByText('Картку неможливо архівувати: залишок ненульовий. Спочатку спишіть майно до нульового залишку.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Ноутбук' })).toBeTruthy();
    // The card's own edit form is still mounted and shows the loaded values unchanged — the page was
    // never replaced or reset, and the route itself never moved away from this card.
    expect((screen.getByRole('textbox', { name: 'Назва' }) as HTMLInputElement).value).toBe(inventoryCard.name);
    expect(history.location.pathname).toBe('/inventory/inventory-1');
  });

  it('hides the archive action once the card is already archived', async () => {
    // Catches a production change that offers archiving an already-archived card — meaningless, and
    // decision 33 rules out a symmetric "unarchive" action for this task too.
    const archivedCard = { ...inventoryCard, isActive: false };
    installAccountingApi({ getCard: vi.fn(async () => ok(archivedCard)) });
    renderInventoryCard();

    await screen.findByRole('heading', { name: 'Ноутбук' });
    expect(screen.queryByRole('button', { name: 'Архівувати' })).toBeNull();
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

    expect(await screen.findByRole('searchbox', { name: searchFieldLabel })).toBeTruthy();
    expect(window.location.pathname).toBe('/packaged/.vite/renderer/main_window/index.html');
    fireEvent.click(await screen.findByText('Ноутбук'));
    expect(await screen.findByRole('heading', { name: 'Ноутбук' })).toBeTruthy();
    expect(window.location.pathname).toBe('/packaged/.vite/renderer/main_window/index.html');
    // Opening a card from a list row carries the list's own search params along and lands on
    // the "Розподіл" (holders) tab rather than the route's bare default of "edit" (InventoryTable's
    // `openInventoryCard`), so the resolved hash reflects both. `state` rides along too: it is a
    // `.default('ACTIVE')` route param (task 12), not `.optional()`, so it always serialises into
    // the URL alongside `page`.
    expect(window.location.hash).toBe('#/inventory/inventory-1?query=&state=ACTIVE&page=1&tab=holders');
  });

  it('offers to create the first accounting book from the inventory card', async () => {
    // Catches a production change that leaves the card book field silently empty on a fresh database.
    const cardWithoutBook = { ...inventoryCard, bookId: null, bookName: null };
    installAccountingApi(
      { getCard: vi.fn(async () => ok(cardWithoutBook)) },
      { list: vi.fn(async () => ok([])) },
    );
    renderInventoryCard();

    expect(await screen.findByText('Книг обліку ще немає')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Створити книгу обліку' })).toBeTruthy();
  });

});
