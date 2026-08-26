// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OperationFilterDrawer } from '../../src/features/operations/ui/OperationFilterDrawer';
import type { OperationFilterValues } from '../../src/features/operations/model/operation-list-filters';
import type { AccountingApi, OperationTypeDto, Result } from '../../src/shared/contracts';

// Ant Design's Drawer and Select probe layout APIs jsdom doesn't implement; stub them the same way
// document-filter-drawer.test.tsx and inventory-filter-drawer.test.tsx already do.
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

const incomingType: OperationTypeDto = {
  id: 'type-1',
  name: 'Початковий залишок',
  primitive: 'INCOMING',
  basisDocumentRequired: false,
  allowedDocumentTypeIds: [],
  isActive: true,
  updatedAt: '2026-08-13T10:00:00.000Z',
};

const writeOffType: OperationTypeDto = {
  id: 'type-2',
  name: 'Списання',
  primitive: 'OUTGOING',
  basisDocumentRequired: false,
  allowedDocumentTypeIds: [],
  isActive: false,
  updatedAt: '2026-08-13T10:00:00.000Z',
};

const unset: OperationFilterValues = {
  operationTypeId: null,
  dateFrom: '',
  dateTo: '',
  state: null,
  editedOnly: false,
};

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installApi(overrides: { readonly operationTypes?: Partial<AccountingApi['operationTypes']> } = {}): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {},
      operations: {},
      data: {},
      documents: {},
      documentTypes: {},
      references: {},
      operationTypes: {
        list: vi.fn(async () => ok([incomingType, writeOffType])),
        create: vi.fn(),
        rename: vi.fn(),
        setBasisDocumentRequired: vi.fn(),
        setAllowedDocumentTypes: vi.fn(),
        deactivate: vi.fn(),
        ...overrides.operationTypes,
      },
    } as unknown as AccountingApi,
  });
}

function wrapper({ children }: { readonly children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

// No jest-dom in this project (see document-card-page.test.tsx's `.disabled` convention): a closed
// Ant Design Select shows its current value as the `title` of its surrounding
// `.ant-select-content`, not as the hidden `<input role="combobox">`'s own textContent — that
// input never has any (document-filter-drawer.test.tsx's `selectedLabel` helper, mirrored here).
function selectedLabel(combobox: HTMLElement): string | null {
  return combobox.closest('.ant-select-content')?.getAttribute('title') ?? null;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('OperationFilterDrawer', () => {
  it('засіває чернетку із застосованих фільтрів при відкритті, а не ефектом', async () => {
    installApi();
    render(<OperationFilterDrawer filters={{ ...unset, state: 'DRAFT' }} onApply={vi.fn()} />, { wrapper });
    await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(selectedLabel(within(dialog).getByRole('combobox', { name: 'Стан' }))).toBe('Чернетки'));
  });

  it('«Застосувати» віддає цілу чернетку одним викликом', async () => {
    installApi();
    const onApply = vi.fn();
    render(<OperationFilterDrawer filters={unset} onApply={onApply} />, { wrapper });
    await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));
    await userEvent.click(await screen.findByLabelText('Лише редаговані'));
    await userEvent.click(screen.getByRole('button', { name: 'Застосувати' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith({ ...unset, editedOnly: true });
  });

  it('«Скасувати» не застосовує нічого', async () => {
    installApi();
    const onApply = vi.fn();
    render(<OperationFilterDrawer filters={unset} onApply={onApply} />, { wrapper });
    await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));
    await userEvent.click(await screen.findByLabelText('Лише редаговані'));
    await userEvent.click(screen.getByRole('button', { name: 'Скасувати' }));
    expect(onApply).not.toHaveBeenCalled();
  });

  it('деактивований тип операції лишається в переліку: його історію треба бачити', async () => {
    installApi();
    render(<OperationFilterDrawer filters={unset} onApply={vi.fn()} />, { wrapper });
    await userEvent.click(screen.getByRole('button', { name: 'Фільтри' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Тип операції' }));
    const deactivatedOption = await screen.findByTitle('Списання (архівний)');
    expect(deactivatedOption.getAttribute('aria-disabled')).not.toBe('true');
  });
});
