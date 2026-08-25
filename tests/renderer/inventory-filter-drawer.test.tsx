// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InventoryFilterDrawer } from '../../src/features/inventory/ui/InventoryFilterDrawer';
import type { InventoryFilterValues } from '../../src/features/inventory/model/inventory-list-filters';
import type { AccountingApi, ReferenceDto, Result } from '../../src/shared/contracts';

// Ant Design's Drawer and Select probe layout APIs jsdom doesn't implement; stub them the same way
// filter-drawer.test.tsx and document-filter-drawer.test.tsx already do.
const getComputedStyleWithoutPseudoElements = window.getComputedStyle;
window.getComputedStyle = ((element: Element) =>
  getComputedStyleWithoutPseudoElements(element)) as typeof window.getComputedStyle;
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }),
});
class TestResizeObserver {
  public observe(): void {
    return undefined;
  }
  public unobserve(): void {
    return undefined;
  }
  public disconnect(): void {
    return undefined;
  }
}
Object.assign(globalThis, { ResizeObserver: TestResizeObserver });

const books: readonly ReferenceDto[] = [
  { id: 'book-1', name: 'Книга №1', isActive: true, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z' },
  { id: 'book-2', name: 'Книга №2', isActive: true, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z' },
];

const locations: readonly ReferenceDto[] = [
  { id: 'location-1', name: 'Основний склад', isActive: true, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z' },
  { id: 'location-9', name: 'Закритий склад', isActive: false, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z' },
];

const persons: readonly ReferenceDto[] = [
  { id: 'person-1', name: 'Іваненко І.І.', isActive: true, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z' },
];

const emptyFilters: InventoryFilterValues = {
  bookId: null,
  sheet: '',
  locationId: null,
  personId: null,
  state: 'ACTIVE',
};

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installApi(): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {},
      operations: {},
      operationTypes: {},
      data: {},
      documents: {},
      documentTypes: {},
      references: {
        list: vi.fn(async (input: { readonly kind: string }) => {
          if (input.kind === 'ACCOUNTING_BOOK') return ok(books);
          if (input.kind === 'LOCATION') return ok(locations);
          if (input.kind === 'RESPONSIBLE_PERSON') return ok(persons);
          return ok([]);
        }),
        create: vi.fn(),
        update: vi.fn(),
        deactivate: vi.fn(),
      },
    } as unknown as AccountingApi,
  });
}

function renderDrawer(filters: InventoryFilterValues, onApply = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <InventoryFilterDrawer filters={filters} onApply={onApply} />
    </QueryClientProvider>,
  );
  return { onApply };
}

async function openDrawer(): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));
  return screen.findByRole('dialog');
}

// A closed Ant Design Select shows its current value as plain text next to a hidden `<input
// role="combobox">`, not as that input's own textContent (an <input> never has any). The
// surrounding `.ant-select-content` carries the same text as its `title` attribute, so reading
// that title is the reliable way to assert what a closed select is currently showing.
function selectedLabel(combobox: HTMLElement): string | null {
  return combobox.closest('.ant-select-content')?.getAttribute('title') ?? null;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('InventoryFilterDrawer', () => {
  it('seeds the draft from the currently-applied filters on open', async () => {
    // Catches a production change that ignores the route-backed `filters` prop and opens the
    // drawer with a blank or stale draft instead of re-seeding from what is currently applied.
    installApi();
    const appliedFilters: InventoryFilterValues = { ...emptyFilters, bookId: 'book-1', sheet: 'A-1' };
    renderDrawer(appliedFilters);

    const dialog = await openDrawer();
    await waitFor(() =>
      expect(selectedLabel(within(dialog).getByRole('combobox', { name: 'Книга обліку' }))).toBe('Книга №1'));
    expect((within(dialog).getByRole('textbox', { name: 'Аркуш' }) as HTMLInputElement).value).toBe('A-1');
  });

  it('clears the draft sheet when the book changes, before Apply is clicked', async () => {
    // Catches a production change that lets a stale sheet for the previous book survive in the
    // open drawer's own draft (docs/rules/renderer.md §6b's live UI-convenience rule, mirroring
    // documents' type→status reset applied to inventory's book→sheet relationship, decision 36).
    installApi();
    const appliedFilters: InventoryFilterValues = { ...emptyFilters, bookId: 'book-1', sheet: 'A-1' };
    renderDrawer(appliedFilters);

    const dialog = await openDrawer();
    await waitFor(() =>
      expect((within(dialog).getByRole('textbox', { name: 'Аркуш' }) as HTMLInputElement).value).toBe('A-1'));

    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Книга обліку' }));
    await userEvent.click(await screen.findByTitle('Книга №2'));

    await waitFor(() =>
      expect((within(dialog).getByRole('textbox', { name: 'Аркуш' }) as HTMLInputElement).value).toBe(''));
  });

  it('hides the sheet field until a book is chosen in the draft', async () => {
    // Catches a production change that shows an always-enabled sheet input instead of gating it on
    // the draft's own book, per §8.2 ("аркуш... доступний лише після вибору книги").
    installApi();
    renderDrawer(emptyFilters);

    const dialog = await openDrawer();
    expect(within(dialog).queryByRole('textbox', { name: 'Аркуш' })).toBeNull();

    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Книга обліку' }));
    await userEvent.click(await screen.findByTitle('Книга №1'));

    expect(await within(dialog).findByRole('textbox', { name: 'Аркуш' })).toBeTruthy();
  });

  it("calls onApply with the draft's current values when Застосувати is clicked", async () => {
    // Catches a production change that applies stale or partial values instead of the edited draft.
    installApi();
    const { onApply } = renderDrawer(emptyFilters);

    const dialog = await openDrawer();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Місце зберігання' }));
    await userEvent.click(await screen.findByTitle('Основний склад'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Застосувати' }));

    expect(onApply).toHaveBeenCalledWith({ ...emptyFilters, locationId: 'location-1' });
  });

  it('offers a deactivated location as a selectable draft option', async () => {
    // Catches a production change that hides or disables a retired location in the filter draft: a
    // location can be deactivated while its inventory remains, and that inventory must stay
    // findable.
    installApi();
    const { onApply } = renderDrawer(emptyFilters);

    const dialog = await openDrawer();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Місце зберігання' }));
    const deactivatedOption = await screen.findByTitle('Закритий склад');
    expect(deactivatedOption.getAttribute('aria-disabled')).not.toBe('true');
    await userEvent.click(deactivatedOption);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Застосувати' }));

    expect(onApply).toHaveBeenCalledWith({ ...emptyFilters, locationId: 'location-9' });
  });

  it('offers exactly the three state options with their Ukrainian labels and updates the draft', async () => {
    // Catches a production change that drops or mislabels one of the three fixed state options, or
    // that fails to write a chosen state back into the draft.
    installApi();
    const { onApply } = renderDrawer(emptyFilters);

    const dialog = await openDrawer();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Стан' }));
    const listbox = await screen.findByRole('listbox');
    expect(within(listbox).getByRole('option', { name: 'Активні' })).toBeTruthy();
    expect(within(listbox).getByRole('option', { name: 'Архівні' })).toBeTruthy();
    expect(within(listbox).getByRole('option', { name: 'Усі' })).toBeTruthy();

    await userEvent.click(within(listbox).getByRole('option', { name: 'Архівні' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Застосувати' }));

    expect(onApply).toHaveBeenCalledWith({ ...emptyFilters, state: 'ARCHIVED' });
  });
});
