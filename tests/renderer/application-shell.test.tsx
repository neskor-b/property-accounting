// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app/App';
import type { AccountingApi, InventoryCardDto, Result } from '../../src/shared/contracts';

const copyInventoryNumber = vi.fn(async () => undefined);

beforeAll(() => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copyInventoryNumber } });
});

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
      references: { list: vi.fn(async () => ok([])), create: vi.fn(), update: vi.fn(), deactivate: vi.fn() },
      data: {},
    } as unknown as AccountingApi,
  });
}

// Only the "navigates to Documents from its menu item" test below needs a working `documents`
// and `documentTypes` API (the list screen queries both); every other test in this file exercises
// inventory or menu-only behaviour and is unaffected by `installAccountingApi`'s empty `documents: {}`.
function installAccountingApiWithDocuments(): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: { search: vi.fn(), getCard: vi.fn(), create: vi.fn(), update: vi.fn(), archive: vi.fn() },
      operations: {},
      documents: {
        list: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })),
        getCard: vi.fn(), create: vi.fn(), update: vi.fn(), setStatus: vi.fn(), setSigned: vi.fn(), link: vi.fn(),
      },
      documentTypes: {
        list: vi.fn(async () => ok([])),
        listStatuses: vi.fn(async () => ok([])),
        create: vi.fn(), rename: vi.fn(), setRequiredFields: vi.fn(), setCausesMovement: vi.fn(),
        setStatusRoute: vi.fn(), setStatusFinality: vi.fn(), deactivate: vi.fn(),
      },
      references: {},
      data: {},
    } as unknown as AccountingApi,
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('application shell navigation', () => {
  it('marks the item matching the current route as selected without naming feature paths in the shell', async () => {
    // Catches a production change that reintroduces a hard-coded path comparison in the shell.
    installAccountingApi({ search: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })) });
    render(<App history={createMemoryHistory({ initialEntries: ['/inventory'] })} />);

    const inventoryItem = await screen.findByRole('menuitem', { name: 'Майно' });
    expect(inventoryItem.className).toContain('ant-menu-item-selected');
    expect(screen.getByRole('menuitem', { name: 'Головна' }).className).not.toContain('ant-menu-item-selected');
  });

  it('navigates to a feature from its menu item', async () => {
    // Catches a production change that renders a menu item with no route behind it.
    installAccountingApi({ search: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })) });
    render(<App history={createMemoryHistory({ initialEntries: ['/'] })} />);

    await userEvent.click(await screen.findByRole('menuitem', { name: 'Майно' }));
    expect(await screen.findByRole('searchbox', { name: 'Інвентарний номер або найменування' })).toBeTruthy();
  });

  it('navigates to Documents from its menu item', async () => {
    // Catches a production change that leaves "Документи" wired to a route with no working screen
    // behind it — acceptance criterion 1 requires the menu item to open the document list.
    installAccountingApiWithDocuments();
    render(<App history={createMemoryHistory({ initialEntries: ['/'] })} />);

    await userEvent.click(await screen.findByRole('menuitem', { name: 'Документи' }));
    expect(await screen.findByRole('searchbox', { name: 'Номер документа або номер запису в журналі' })).toBeTruthy();
  });

  it('keeps items without a screen visible and inert', async () => {
    // Catches a production change that hides planned sections or navigates to a route that does not exist yet.
    // "Операції" is no longer one of these: task 13 gave it a real journal screen (see
    // "navigates to the journal from its menu item" below), so only the remaining unbuilt sections
    // ("Довідники", "Дані") are exercised as inert here.
    installAccountingApi({});
    render(<App history={createMemoryHistory({ initialEntries: ['/'] })} />);

    for (const label of ['Головна', 'Майно', 'Операції', 'Документи', 'Довідники', 'Дані']) {
      expect(await screen.findByRole('menuitem', { name: label })).toBeTruthy();
    }
    await userEvent.click(screen.getByRole('menuitem', { name: 'Довідники' }));
    expect(screen.getByRole('heading', { name: 'Облік майна' })).toBeTruthy();
  });

  it('navigates to the journal from its menu item', async () => {
    // Catches a production change that leaves "Операції" wired to a route with no working screen
    // behind it, now that task 13 gives it the journal screen. `installAccountingApi`'s `operations:
    // {}` has no `list`, which the journal screen needs, so this test installs its own full object
    // instead (mirrors installAccountingApiWithDocuments's reason for existing above).
    Object.defineProperty(window, 'accountingApi', {
      configurable: true,
      value: {
        inventory: { search: vi.fn(), getCard: vi.fn(), create: vi.fn(), update: vi.fn(), archive: vi.fn() },
        operations: { list: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })), getCard: vi.fn() },
        operationTypes: { list: vi.fn(async () => ok([])) },
        documents: {},
        references: { list: vi.fn(async () => ok([])), create: vi.fn(), update: vi.fn(), deactivate: vi.fn() },
        data: {},
      } as unknown as AccountingApi,
    });
    render(<App history={createMemoryHistory({ initialEntries: ['/'] })} />);

    await userEvent.click(await screen.findByRole('menuitem', { name: 'Операції' }));
    expect(await screen.findByRole('heading', { name: 'Журнал операцій' })).toBeTruthy();
  });

  it('navigates back to the inventory list from a card page, not just from the list itself', async () => {
    // Catches a production change that treats any path under the section as "already selected" and
    // makes the click a no-op — the section-wide prefix match used for highlighting must not also
    // gate navigation, or clicking "Майно" from a card would leave the user stuck on the card.
    const card: InventoryCardDto = {
      id: 'inventory-1', inventoryNumber: 'INV-1', name: 'Ноутбук', unit: 'шт.',
      unitPriceMinor: 100_00, bookId: null, bookName: null, sheet: null, isActive: true,
      totalQuantityMilli: 1000, totalValueMinor: 100_00, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
      holderDistribution: [], operationHistory: [], documents: [],
    };
    installAccountingApi({
      search: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })),
      getCard: vi.fn(async () => ok(card)),
    });
    render(<App history={createMemoryHistory({ initialEntries: ['/inventory/inventory-1'] })} />);

    await screen.findByRole('heading', { name: 'Ноутбук' });
    await userEvent.click(screen.getByRole('menuitem', { name: 'Майно' }));
    expect(await screen.findByRole('searchbox', { name: 'Інвентарний номер або найменування' })).toBeTruthy();
  });
});
