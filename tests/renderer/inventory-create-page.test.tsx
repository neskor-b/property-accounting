// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app/App';
import type {
  AccountingApi, DocumentDto, InventorySummaryDto, OperationTypeDto,
  PageDto, ReferenceDto, Result,
} from '../../src/shared/contracts';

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

const emptyPage: PageDto<InventorySummaryDto> = { items: [], total: 0, limit: 20, offset: 0 };

function installApi(overrides: {
  readonly inventory?: Partial<AccountingApi['inventory']>;
  readonly operations?: Partial<AccountingApi['operations']>;
  readonly operationTypes?: Partial<AccountingApi['operationTypes']>;
  readonly documents?: Partial<AccountingApi['documents']>;
  readonly references?: Partial<AccountingApi['references']>;
} = {}): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {
        search: vi.fn(async () => ok(emptyPage)),
        getCard: vi.fn(async () => ok(null)),
        create: vi.fn(),
        update: vi.fn(),
        archive: vi.fn(),
        ...overrides.inventory,
      },
      operations: { post: vi.fn(), ...overrides.operations },
      operationTypes: { list: vi.fn(async () => ok([] as OperationTypeDto[])), ...overrides.operationTypes },
      documents: {
        list: vi.fn(async () => ok({ items: [] as DocumentDto[], total: 0 })),
        ...overrides.documents,
      },
      documentTypes: {},
      references: {
        list: vi.fn(async () => ok([] as ReferenceDto[])),
        create: vi.fn(),
        ...overrides.references,
      },
      data: {},
    } as unknown as AccountingApi,
  });
}

function renderAt(path: string) {
  return render(<App history={createMemoryHistory({ initialEntries: [path] })} />);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('вхід у створення майна', () => {
  it('opens the creation screen from the inventory list', async () => {
    // Catches a production change that leaves the application with no path to create property at
    // all (§8.2.1: one entry, the "Створити майно" action on the list).
    installApi();
    renderAt('/inventory');

    await userEvent.click(await screen.findByRole('link', { name: 'Створити майно' }));

    expect(await screen.findByRole('heading', { name: 'Створення майна', level: 1 })).toBeTruthy();
  });

  it('offers the first card from an empty list', async () => {
    // Catches a production change that turns the empty list back into a dead end (§8.7: an empty
    // list is a sentence and an action, not an empty table).
    installApi();
    renderAt('/inventory');

    await userEvent.click(await screen.findByRole('link', { name: 'Створити першу картку' }));

    expect(await screen.findByRole('heading', { name: 'Створення майна', level: 1 })).toBeTruthy();
  });
});

describe('збереження лише картки', () => {
  it('sends the requisites exactly as typed and opens the new card', async () => {
    // Catches a production change that loses digits of a long inventory number or turns kopiykas
    // into a float on the way to the boundary (§9, §4.2).
    const created: InventorySummaryDto = {
      id: 'inventory-1', inventoryNumber: '0000000000000000000000000000042', name: 'Ноутбук',
      unit: 'шт.', unitPriceMinor: 152_500, bookId: null, bookName: null, sheet: null,
      isActive: true, totalQuantityMilli: 0, totalValueMinor: 0,
      createdAt: '2026-08-22T10:00:00.000Z', updatedAt: '2026-08-22T10:00:00.000Z',
    };
    const create = vi.fn(async () => ok(created));
    installApi({
      inventory: {
        create,
        getCard: vi.fn(async () => ok({ ...created, holderDistribution: [], operationHistory: [], documents: [] })),
      },
    });
    renderAt('/inventory/new');

    await userEvent.type(await screen.findByLabelText('Інвентарний номер'), '0000000000000000000000000000042');
    await userEvent.type(screen.getByLabelText('Назва'), 'Ноутбук');
    await userEvent.type(screen.getByLabelText('Одиниця виміру'), 'шт.');
    await userEvent.type(screen.getByLabelText('Ціна за одиницю, грн'), '1525,00');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти картку' }));

    await waitFor(() => expect(create).toHaveBeenCalledWith({
      inventoryNumber: '0000000000000000000000000000042',
      name: 'Ноутбук',
      unit: 'шт.',
      unitPriceMinor: 152_500,
      bookId: null,
      sheet: null,
    }));
    expect(await screen.findByRole('heading', { name: 'Ноутбук', level: 1 })).toBeTruthy();
  });

  it('keeps the entered values and names the field when the card is refused', async () => {
    // Catches a production change that clears the form on refusal or hides which field fixes it
    // (§9: a failed save never resets the form and names the place of correction).
    const create = vi.fn(async () => ({
      ok: false as const,
      error: { code: 'ACTIVE_INVENTORY_NUMBER_EXISTS' as const, message: 'Такий інвентарний номер уже існує' },
    }));
    installApi({ inventory: { create } });
    renderAt('/inventory/new');

    await userEvent.type(await screen.findByLabelText('Інвентарний номер'), 'INV-1');
    await userEvent.type(screen.getByLabelText('Назва'), 'Ноутбук');
    await userEvent.type(screen.getByLabelText('Одиниця виміру'), 'шт.');
    await userEvent.type(screen.getByLabelText('Ціна за одиницю, грн'), '10,00');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти картку' }));

    expect(await screen.findByText('Такий інвентарний номер уже існує')).toBeTruthy();
    expect((screen.getByLabelText('Інвентарний номер') as HTMLInputElement).value).toBe('INV-1');
  });
});
