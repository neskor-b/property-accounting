// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentFilterDrawer } from '../../src/features/documents/ui/DocumentFilterDrawer';
import type { DocumentFilterValues } from '../../src/features/documents/model/useDocumentSearch';
import type {
  AccountingApi,
  DocumentTypeDto,
  DocumentTypeStatusDto,
  ReferenceDto,
  Result,
} from '../../src/shared/contracts';

// Ant Design's Drawer and Select probe layout APIs jsdom doesn't implement; stub them the same way
// filter-drawer.test.tsx and documents-page.test.tsx already do.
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

const invoiceType: DocumentTypeDto = {
  id: 'type-1',
  name: 'Накладна',
  causesMovement: true,
  requiresNumber: true,
  requiresDocumentDate: true,
  requiresRegister: false,
  requiresRegisterEntryNumber: false,
  isActive: true,
  updatedAt: '2026-08-15T10:00:00.000Z',
};

const actType: DocumentTypeDto = {
  id: 'type-2',
  name: 'Акт',
  causesMovement: false,
  requiresNumber: false,
  requiresDocumentDate: false,
  requiresRegister: false,
  requiresRegisterEntryNumber: false,
  isActive: true,
  updatedAt: '2026-08-15T10:00:00.000Z',
};

const invoiceStatuses: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-1', statusId: 'status-1', statusName: 'Чернетка', statusIsActive: true, sortOrder: 0, isFinal: false },
];

const registers: readonly ReferenceDto[] = [
  { id: 'register-1', name: 'Журнал вхідних', isActive: true, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z' },
  { id: 'register-9', name: 'Архівний журнал', isActive: false, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z' },
];

const emptyFilters: DocumentFilterValues = {
  documentTypeId: null,
  statusId: null,
  registerId: null,
  dateFrom: '',
  dateTo: '',
  completion: null,
};

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installApi(overrides: {
  readonly documentTypes?: Partial<AccountingApi['documentTypes']>;
  readonly references?: Partial<AccountingApi['references']>;
} = {}): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {},
      operations: {},
      operationTypes: {},
      data: {},
      documents: {},
      documentTypes: {
        list: vi.fn(async () => ok([invoiceType, actType])),
        listStatuses: vi.fn(async (input: { readonly documentTypeId: string }) =>
          ok(input.documentTypeId === 'type-1' ? invoiceStatuses : [])),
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

function renderDrawer(filters: DocumentFilterValues, onApply = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <DocumentFilterDrawer filters={filters} onApply={onApply} />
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

describe('DocumentFilterDrawer', () => {
  it('seeds the draft from the currently-applied filters on open, discarding an unapplied edit', async () => {
    // Catches a production change that keeps an abandoned draft across drawer sessions instead of
    // re-seeding from the route-backed `filters` prop every time the drawer opens.
    installApi();
    const appliedFilters: DocumentFilterValues = { ...emptyFilters, documentTypeId: 'type-1', statusId: 'status-1' };
    renderDrawer(appliedFilters);

    const dialog = await openDrawer();
    await waitFor(() =>
      expect(selectedLabel(within(dialog).getByRole('combobox', { name: 'Тип документа' }))).toBe('Накладна'));
    await waitFor(() =>
      expect(selectedLabel(within(dialog).getByRole('combobox', { name: 'Статус' }))).toBe('Чернетка'));

    // Edit the draft, then abandon it via Скасувати instead of applying it.
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Журнал реєстрації' }));
    await userEvent.click(await screen.findByTitle('Журнал вхідних'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Скасувати' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const reopened = await openDrawer();
    // Re-seeded from `appliedFilters`, which never had a register selected.
    expect(selectedLabel(within(reopened).getByRole('combobox', { name: 'Журнал реєстрації' }))).not.toBe('Журнал вхідних');
    await waitFor(() =>
      expect(selectedLabel(within(reopened).getByRole('combobox', { name: 'Тип документа' }))).toBe('Накладна'));
  });

  it('clears the draft status when the document type changes, before Apply is clicked', async () => {
    // Catches a production change that lets a stale status for the previous type survive in the
    // open drawer's own draft (docs/rules/renderer.md §6b's live UI-convenience rule). This is what
    // keeps every draft self-consistent by construction, which is exactly what lets
    // `documentFilterPatch` (document-list-filters.ts) treat "no type at all" as the only draft
    // shape it still has to guard against, rather than comparing against what was previously
    // applied.
    installApi();
    const appliedFilters: DocumentFilterValues = { ...emptyFilters, documentTypeId: 'type-1', statusId: 'status-1' };
    renderDrawer(appliedFilters);

    const dialog = await openDrawer();
    await waitFor(() =>
      expect(selectedLabel(within(dialog).getByRole('combobox', { name: 'Статус' }))).toBe('Чернетка'));

    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Акт'));

    await waitFor(() =>
      expect(selectedLabel(within(dialog).getByRole('combobox', { name: 'Статус' }))).not.toBe('Чернетка'));
  });

  it('calls onApply with the draft\'s current values when Застосувати is clicked', async () => {
    // Catches a production change that applies stale or partial values instead of the edited draft.
    installApi();
    const { onApply } = renderDrawer(emptyFilters);

    const dialog = await openDrawer();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Журнал реєстрації' }));
    await userEvent.click(await screen.findByTitle('Журнал вхідних'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Застосувати' }));

    expect(onApply).toHaveBeenCalledWith({ ...emptyFilters, registerId: 'register-1' });
  });

  it('offers a deactivated register as a selectable draft option', async () => {
    // Catches a production change that hides or disables a retired register in the filter draft: a
    // register can be deactivated while its documents remain, and those documents must stay findable.
    installApi();
    const { onApply } = renderDrawer(emptyFilters);

    const dialog = await openDrawer();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Журнал реєстрації' }));
    const deactivatedOption = await screen.findByTitle('Архівний журнал');
    expect(deactivatedOption.getAttribute('aria-disabled')).not.toBe('true');
    await userEvent.click(deactivatedOption);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Застосувати' }));

    expect(onApply).toHaveBeenCalledWith({ ...emptyFilters, registerId: 'register-9' });
  });

  it('hides the status field until a document type is chosen in the draft', async () => {
    // Catches a production change that shows a disabled status combobox with nothing to offer
    // instead of omitting it entirely (matches the old DocumentFilters.tsx behavior).
    installApi();
    renderDrawer(emptyFilters);

    const dialog = await openDrawer();
    expect(within(dialog).queryByRole('combobox', { name: 'Статус' })).toBeNull();

    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Накладна'));

    expect(await within(dialog).findByRole('combobox', { name: 'Статус' })).toBeTruthy();
  });
});
