// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app/App';
import type { AccountingApi, Result } from '../../src/shared/contracts';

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
      references: {},
      data: {},
    } as AccountingApi,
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
    expect(await screen.findByRole('searchbox', { name: 'Пошук майна' })).toBeTruthy();
  });

  it('keeps items without a screen visible and inert', async () => {
    // Catches a production change that hides planned sections or navigates to a route that does not exist yet.
    installAccountingApi({});
    render(<App history={createMemoryHistory({ initialEntries: ['/'] })} />);

    for (const label of ['Головна', 'Майно', 'Операції', 'Документи', 'Довідники', 'Дані']) {
      expect(await screen.findByRole('menuitem', { name: label })).toBeTruthy();
    }
    await userEvent.click(screen.getByRole('menuitem', { name: 'Операції' }));
    expect(screen.getByRole('heading', { name: 'Облік майна' })).toBeTruthy();
  });
});
