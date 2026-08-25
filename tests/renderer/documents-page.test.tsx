// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { PointerEventsCheckLevel } from '@testing-library/user-event';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app/App';
import type { AccountingApi, DocumentDto, DocumentTypeDto, DocumentTypeStatusDto, ReferenceDto, Result } from '../../src/shared/contracts';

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

const documentType: DocumentTypeDto = {
  id: 'type-1', name: 'Накладна', causesMovement: true,
  requiresNumber: true, requiresDocumentDate: true, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-15T10:00:00.000Z',
};

const routeStatuses: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-1', statusId: 'status-1', statusName: 'Чернетка', statusIsActive: true, sortOrder: 0, isFinal: false },
  { documentTypeId: 'type-1', statusId: 'status-2', statusName: 'Проведено', statusIsActive: true, sortOrder: 1, isFinal: true },
];

// Every document-registers filter test gets this catalog unless it overrides `references`; the
// filter must show the deactivated register too, so a document on a retired register stays findable.
const registers: readonly ReferenceDto[] = [
  { id: 'register-1', name: 'Журнал вхідних', isActive: true, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z' },
  { id: 'register-2', name: 'Журнал вихідних', isActive: true, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z' },
];

const documents: readonly DocumentDto[] = [
  {
    id: 'document-1', documentTypeId: 'type-1', documentTypeName: 'Накладна', number: 'НК-42',
    documentDate: '2026-08-14', statusId: 'status-1', statusName: 'Чернетка',
    registerId: 'register-1', registerName: 'Журнал вхідних',
    registerEntryNumber: '17', registeredOn: '2026-08-14', isSigned: false, note: null,
    createdAt: '2026-08-14T09:00:00.000Z', updatedAt: '2026-08-14T09:00:00.000Z',
  },
  {
    id: 'document-2', documentTypeId: 'type-1', documentTypeName: 'Накладна', number: null,
    documentDate: null, statusId: 'status-2', statusName: 'Проведено',
    registerId: null, registerName: null,
    registerEntryNumber: null, registeredOn: null, isSigned: true, note: null,
    createdAt: '2026-08-13T09:00:00.000Z', updatedAt: '2026-08-13T09:00:00.000Z',
  },
];

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installApi(overrides: {
  readonly documents?: Partial<AccountingApi['documents']>;
  readonly documentTypes?: Partial<AccountingApi['documentTypes']>;
  readonly references?: Partial<AccountingApi['references']>;
}): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: { search: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })), getCard: vi.fn() },
      operations: {}, operationTypes: {}, data: {},
      documents: {
        list: vi.fn(async () => ok({ items: documents, total: documents.length, limit: 20, offset: 0 })),
        getCard: vi.fn(), create: vi.fn(), update: vi.fn(), setStatus: vi.fn(), setSigned: vi.fn(), link: vi.fn(),
        ...overrides.documents,
      },
      documentTypes: {
        list: vi.fn(async () => ok([documentType])),
        listStatuses: vi.fn(async () => ok(routeStatuses)),
        create: vi.fn(), rename: vi.fn(), setRequiredFields: vi.fn(), setCausesMovement: vi.fn(),
        setStatusRoute: vi.fn(), setStatusFinality: vi.fn(), deactivate: vi.fn(),
        ...overrides.documentTypes,
      },
      references: {
        list: vi.fn(async () => ok(registers)),
        create: vi.fn(), update: vi.fn(), deactivate: vi.fn(),
        ...overrides.references,
      },
    } as unknown as AccountingApi,
  });
}

function renderDocumentsPage(): void {
  render(<App history={createMemoryHistory({ initialEntries: ['/documents'] })} />);
}

// jsdom never fires real `transitionend`/`animationend` events, so Ant Design's exit motion (its
// close animation) never reaches the step where it unmounts the drawer on its own; nudge it along
// by dispatching both event kinds on every element mid-motion until the dialog is gone. Mirrors
// filter-drawer.test.tsx's own helper for the same reason.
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

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('documents list page', () => {
  it('has no back button on the list itself', async () => {
    // Catches a production change that puts a back button on a top-level list screen, where there
    // is no parent screen to return to.
    installApi({});
    renderDocumentsPage();

    await screen.findByRole('heading', { name: 'Документи' });
    expect(screen.queryByRole('button', { name: 'Назад' })).toBeNull();
  });

  it('opens the creation screen from the list', async () => {
    // Catches a production change that leaves the only creation path unreachable from the list.
    installApi({});
    renderDocumentsPage();

    await userEvent.click(await screen.findByRole('link', { name: 'Створити документ' }));

    expect(await screen.findByRole('heading', { name: 'Створення документа' })).toBeTruthy();
  });

  it('offers the first document from an empty, unfiltered list', async () => {
    // Catches a production change that turns the empty documents list back into a dead end.
    const list = vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 }));
    installApi({ documents: { list } });
    renderDocumentsPage();

    await userEvent.click(await screen.findByRole('link', { name: 'Створити перший документ' }));

    expect(await screen.findByRole('heading', { name: 'Створення документа' })).toBeTruthy();
  });

  it('debounces the text search and omits empty filters from the request', async () => {
    // Catches a production change that searches on every keystroke or sends empty strings the strict IPC schema rejects.
    const list = vi.fn(async () => ok({ items: documents, total: 2, limit: 20, offset: 0 }));
    installApi({ documents: { list } });
    renderDocumentsPage();

    const searchField = await screen.findByRole('searchbox', { name: 'Номер документа або номер запису в журналі' });
    await userEvent.type(searchField, 'НК');
    expect(list).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: 'НК', limit: 20, offset: 0 }));
  });

  it('enables the status filter only after a type is chosen and resets it when the type changes', async () => {
    // Catches a production change that keeps a status from another type's route and silently returns nothing.
    const list = vi.fn(async () => ok({ items: documents, total: 2, limit: 20, offset: 0 }));
    installApi({
      documents: { list },
      documentTypes: { list: vi.fn(async () => ok([documentType, { ...documentType, id: 'type-2', name: 'Акт' }])) },
    });
    renderDocumentsPage();

    // The status filter has nothing to offer before a type is chosen, so it is absent rather
    // than a disabled combobox (§8.4: "поки тип не обрано, фільтр статусу недоступний").
    const dialog = await openFilterDrawer();
    await within(dialog).findByRole('combobox', { name: 'Тип документа' });
    expect(within(dialog).queryByRole('combobox', { name: 'Статус' })).toBeNull();
    // AntD Select renders a hidden a11y-mirror element with role="option" whose text is the raw
    // value, not the label (it exists only for screen-reader announcements and has no click
    // handler); the real, clickable dropdown item carries no ARIA role but does carry a `title`
    // attribute equal to the label. `getByTitle` also matches this file's existing pagination
    // convention (`getByTitle('Наступна сторінка')`) and, unlike `findByText`, does not collide
    // with the table's own "Накладна"/"Проведено" cell text.
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Накладна'));
    await userEvent.click(await within(dialog).findByRole('combobox', { name: 'Статус' }));
    await userEvent.click(await screen.findByTitle('Проведено'));
    await applyFilters(dialog);
    // Picking a type and a status that matches it together, then clicking Застосувати once, must
    // carry both through in the same navigation — the primary supported combination (§8.4: status
    // only ever appears once a type is chosen, so this is the first and most common way to set it).
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', documentTypeIds: ['type-1'], statusId: 'status-2', limit: 20, offset: 0 }));

    const reopened = await openFilterDrawer();
    await userEvent.click(within(reopened).getByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Акт'));
    await applyFilters(reopened);
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', documentTypeIds: ['type-2'], limit: 20, offset: 0 }));
  });

  it('sends the register filter as its own field', async () => {
    // Catches a production change that folds the register into the free-text query.
    const list = vi.fn(async () => ok({ items: [documents[0]], total: 1, limit: 20, offset: 0 }));
    installApi({ documents: { list } });
    renderDocumentsPage();

    const dialog = await openFilterDrawer();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Журнал реєстрації' }));
    await userEvent.click(await screen.findByTitle('Журнал вхідних'));
    await applyFilters(dialog);
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', registerId: 'register-1', limit: 20, offset: 0 }));
  });

  it('offers a deactivated register as a selectable filter option, unlike the form', async () => {
    // Catches a production change that hides or disables a retired register in the filter: a
    // register can be deactivated while its documents remain, and those documents must stay findable.
    const deactivatedRegister: ReferenceDto = {
      id: 'register-9', name: 'Архівний журнал', isActive: false,
      createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
    };
    const list = vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 }));
    installApi({
      documents: { list },
      references: { list: vi.fn(async () => ok([registers[0], deactivatedRegister])) },
    });
    renderDocumentsPage();

    const dialog = await openFilterDrawer();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Журнал реєстрації' }));
    const deactivatedOption = await screen.findByTitle('Архівний журнал');
    expect(deactivatedOption.getAttribute('aria-disabled')).not.toBe('true');
    await userEvent.click(deactivatedOption);
    await applyFilters(dialog);
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', registerId: 'register-9', limit: 20, offset: 0 }));
  });

  it('sends the date range and completion filters and drops them once cleared', async () => {
    // Catches a production change that drops the date-range or completion filter from §5.1's six
    // filters, or that lets a cleared filter linger in the request as an empty string instead of
    // being omitted (the strict IPC schema rejects an empty string but accepts an absent field).
    const list = vi.fn(async () => ok({ items: documents, total: 2, limit: 20, offset: 0 }));
    installApi({ documents: { list } });
    renderDocumentsPage();

    const dialog = await openFilterDrawer();
    await userEvent.type(within(dialog).getByPlaceholderText('Дата з'), '2026-08-01{Enter}');
    await userEvent.type(within(dialog).getByPlaceholderText('Дата до'), '2026-08-31{Enter}');
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Завершеність' }));
    await userEvent.click(await screen.findByTitle('Не завершено'));
    await applyFilters(dialog);
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({
      query: '', dateFrom: '2026-08-01', dateTo: '2026-08-31', completion: 'UNFINISHED', limit: 20, offset: 0,
    }));

    // AntD only shows the range picker's clear button on hover, backed by `pointer-events: none`
    // the rest of the time; jsdom does not reliably resolve that hover-driven style in time for
    // user-event's own pointer-events guard, so this click skips that guard rather than the
    // hover interaction it exists to protect against real accidental clicks on hidden controls.
    const reopened = await openFilterDrawer();
    const clearButton = within(reopened).getByLabelText('Очистити');
    await userEvent.click(clearButton, { pointerEventsCheck: PointerEventsCheckLevel.Never });
    await applyFilters(reopened);
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({
      query: '', completion: 'UNFINISHED', limit: 20, offset: 0,
    }));
  });

  it('renders missing number and date as a dash and shows the signed flag', async () => {
    // Catches a production change that renders "null" for requisites the document type does not require.
    installApi({});
    renderDocumentsPage();

    expect(await screen.findByText('НК-42')).toBeTruthy();
    const secondRow = screen.getAllByRole('row')[2];
    expect(secondRow.textContent).toContain('—');
    expect(screen.getByLabelText('Документ підписано')).toBeTruthy();
  });

  it('shows a Ukrainian message inside the filters drawer when document types fail to load', async () => {
    // Catches a production change that leaves the type filter silently empty instead of surfacing
    // a failed document-types query the filters drawer depends on.
    const list = vi.fn(async (): Promise<Result<readonly DocumentTypeDto[]>> => ({
      ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
    }));
    installApi({ documentTypes: { list } });
    renderDocumentsPage();

    const dialog = await openFilterDrawer();
    expect(await within(dialog).findByText('Сховище недоступне')).toBeTruthy();
  });

  it('renders loading, empty and typed error outcomes without retrying', async () => {
    // Catches a production change that hides query lifecycle outcomes or silently retries storage failures.
    const list = vi.fn(async (): Promise<Result<{ readonly items: readonly DocumentDto[]; readonly total: number; readonly limit: number; readonly offset: number }>> => ({
      ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
    }));
    installApi({ documents: { list } });
    renderDocumentsPage();

    expect(await screen.findByText('Сховище недоступне')).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('requests the next page and returns to the first page when a filter changes', async () => {
    // Catches a production change that leaves the user on a stale offset after narrowing the result.
    const list = vi.fn(async ({ offset = 0 }: { readonly offset?: number }) => ok({
      items: offset === 20 ? [documents[1]] : [documents[0]], total: 21, limit: 20, offset,
    }));
    installApi({ documents: { list } });
    renderDocumentsPage();

    expect(await screen.findByText('НК-42')).toBeTruthy();
    await userEvent.click(screen.getByTitle('Наступна сторінка'));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', limit: 20, offset: 20 }));

    const dialog = await openFilterDrawer();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Журнал реєстрації' }));
    await userEvent.click(await screen.findByTitle('Журнал вхідних'));
    await applyFilters(dialog);
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', registerId: 'register-1', limit: 20, offset: 0 }));
  });

  it('opens the document card from a row', async () => {
    // Catches a production change that breaks navigation from the list to the card, or that keeps
    // filters and page in the component instead of the route and loses them on the way back.
    const list = vi.fn(async ({ offset = 0 }: { readonly offset?: number }) => ok({
      items: offset === 20 ? [documents[1]] : [documents[0]], total: 21, limit: 20, offset,
    }));
    // Returns the card matching the requested id (rather than a fixed document) so this test can
    // prove the id the route reads from the URL is the same one used to fetch the card — the
    // acceptance criterion is that the card's address *contains* the document's identifier, not
    // merely that some card renders after a click.
    const getCard = vi.fn(async (id: string) => ok({
      ...(documents.find((candidate) => candidate.id === id) ?? documents[1]),
      linkedDocuments: [], linkedOperations: [],
    }));
    installApi({ documents: { list, getCard } });
    const history = createMemoryHistory({ initialEntries: ['/documents'] });
    render(<App history={history} />);

    const dialog = await openFilterDrawer();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Журнал реєстрації' }));
    await userEvent.click(await screen.findByTitle('Журнал вхідних'));
    await applyFilters(dialog);
    await waitFor(() => expect(Object.fromEntries(new URLSearchParams(history.location.search))).toMatchObject({ registerId: 'register-1' }));
    await userEvent.click(screen.getByTitle('Наступна сторінка'));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', registerId: 'register-1', limit: 20, offset: 20 }));

    await userEvent.click(screen.getAllByRole('row')[1]);
    expect(await screen.findByRole('heading', { name: 'Накладна' })).toBeTruthy();
    expect(history.location.pathname).toBe('/documents/document-2');
    expect(getCard).toHaveBeenCalledWith('document-2');
    history.back();

    // `history.back()` updates `history.location` synchronously, but the router's own
    // subscription re-renders the route tree on a later tick. The register filter now lives in a
    // closed drawer's draft rather than an always-visible select, so proving the route's restored
    // value actually reaches the drawer means reopening it and reading its seeded display.
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', registerId: 'register-1', limit: 20, offset: 20 }));
    const reopenedAfterBack = await openFilterDrawer();
    await waitFor(() => {
      expect(within(reopenedAfterBack).getByTitle('Журнал вхідних')).toBeTruthy();
    });
  });

  it('distinguishes an empty database from an empty search result', async () => {
    // Catches a production change that shows "Документи не знайдено" on a fresh database, telling
    // a user who searched for nothing that their search failed (§8.7).
    const list = vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 }));
    installApi({ documents: { list } });
    renderDocumentsPage();

    await screen.findByText('Документів ще немає');
    expect(screen.queryByText('Документи не знайдено')).toBeNull();
  });

  it('explains an empty result caused by filters and offers to clear them', async () => {
    // Catches a production change that shows the same "нічого не знайдено" for a filtered and an
    // unfiltered empty result, making "why is this list empty" unanswerable on screen (§8.7).
    const list = vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 }));
    installApi({ documents: { list } });
    render(<App history={createMemoryHistory({ initialEntries: ['/documents?statusId=status-1'] })} />);

    await screen.findByText('За застосованими фільтрами документів немає');
    await userEvent.click(screen.getByRole('button', { name: 'Скинути фільтри' }));

    await waitFor(() => expect(window.location.hash).not.toContain('statusId'));
  });

  it('applies several changed filters from the drawer in exactly one navigation', async () => {
    // Catches a production change that turns Застосувати into more than one navigation (e.g. one
    // `navigate` call per changed field) instead of merging every changed value into a single
    // history entry, as required by docs/rules/renderer.md §6b's "one navigation" rule for Apply.
    const list = vi.fn(async () => ok({ items: documents, total: 2, limit: 20, offset: 0 }));
    installApi({ documents: { list } });
    const history = createMemoryHistory({ initialEntries: ['/documents'] });
    render(<App history={history} />);
    await screen.findByText('НК-42');
    const entriesBeforeApply = history.length;

    const dialog = await openFilterDrawer();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Журнал реєстрації' }));
    await userEvent.click(await screen.findByTitle('Журнал вхідних'));
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Завершеність' }));
    await userEvent.click(await screen.findByTitle('Не завершено'));
    await applyFilters(dialog);

    await waitFor(() => expect(list).toHaveBeenLastCalledWith({
      query: '', registerId: 'register-1', completion: 'UNFINISHED', limit: 20, offset: 0,
    }));
    expect(history.length).toBe(entriesBeforeApply + 1);
  });

  it('removes only the closed chip\'s own filter, leaving the other applied filter untouched', async () => {
    // Catches a production change that clears every applied filter (or the wrong one) when only a
    // single chip's close control is used, instead of routing that one chip's key to `clearFilter`.
    const list = vi.fn(async () => ok({ items: documents, total: 2, limit: 20, offset: 0 }));
    installApi({ documents: { list } });
    render(<App history={createMemoryHistory({
      initialEntries: ['/documents?registerId=register-1&completion=UNFINISHED'],
    })} />);

    await waitFor(() => expect(list).toHaveBeenLastCalledWith({
      query: '', registerId: 'register-1', completion: 'UNFINISHED', limit: 20, offset: 0,
    }));
    await screen.findByText('Журнал: Журнал вхідних');
    await screen.findByText('Завершеність: Не завершено');

    // Chip order is fixed and stable (documentFilterChips: type, status, register, date, completion),
    // so with only a register and a completion filter applied, the register chip is the first "Видалити".
    const closeButtons = screen.getAllByRole('button', { name: 'Видалити' });
    await userEvent.click(closeButtons[0]);

    await waitFor(() => expect(list).toHaveBeenLastCalledWith({
      query: '', completion: 'UNFINISHED', limit: 20, offset: 0,
    }));
    expect(screen.queryByText('Журнал: Журнал вхідних')).toBeNull();
    expect(screen.getByText('Завершеність: Не завершено')).toBeTruthy();
  });

  it('clears every applied filter and returns to the first page via Скинути все', async () => {
    // Catches a production change that only clears some filters, or clears them without resetting
    // the page, leaving the user on a stale offset with no filter left on screen to explain it.
    const list = vi.fn(async ({ offset = 0 }: { readonly offset?: number }) => ok({
      items: offset === 20 ? [documents[1]] : [documents[0]], total: 21, limit: 20, offset,
    }));
    installApi({ documents: { list } });
    render(<App history={createMemoryHistory({
      initialEntries: ['/documents?registerId=register-1&page=2'],
    })} />);

    await waitFor(() => expect(list).toHaveBeenLastCalledWith({
      query: '', registerId: 'register-1', limit: 20, offset: 20,
    }));
    await screen.findByText('Журнал: Журнал вхідних');

    await userEvent.click(screen.getByRole('button', { name: 'Скинути все' }));

    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ query: '', limit: 20, offset: 0 }));
    expect(screen.queryByText('Журнал: Журнал вхідних')).toBeNull();
  });
});
