// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app/App';
import type {
  AccountingApi, DocumentDto, InventorySummaryDto, OperationDto, OperationTypeDto,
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
  it('returns to the inventory list from the back button', async () => {
    // Catches a production change that omits the back button on a screen reached by drilling into
    // a list (docs/rules/renderer.md §6c) or leaves it inert.
    installApi();
    renderAt('/inventory/new');

    await userEvent.click(await screen.findByRole('button', { name: 'Назад' }));

    expect(await screen.findByRole('heading', { name: 'Майно' })).toBeTruthy();
  });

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

const incomingType: OperationTypeDto = {
  id: 'type-1', name: 'Початковий залишок', primitive: 'INCOMING', basisDocumentRequired: false,
  allowedDocumentTypeIds: [], isActive: true, updatedAt: '2026-08-22T10:00:00.000Z',
};

const location: ReferenceDto = {
  id: 'location-1', name: 'Склад №1', isActive: true,
  createdAt: '2026-08-22T10:00:00.000Z', updatedAt: '2026-08-22T10:00:00.000Z',
};

const createdCard: InventorySummaryDto = {
  id: 'inventory-1', inventoryNumber: 'INV-1', name: 'Дріт', unit: 'кг',
  unitPriceMinor: 10_000, bookId: null, bookName: null, sheet: null, isActive: true,
  totalQuantityMilli: 0, totalValueMinor: 0,
  createdAt: '2026-08-22T10:00:00.000Z', updatedAt: '2026-08-22T10:00:00.000Z',
};

const postedOperation = { id: 'operation-1' } as OperationDto;

async function fillCardRequisites(): Promise<void> {
  await userEvent.type(await screen.findByLabelText('Інвентарний номер'), 'INV-1');
  await userEvent.type(screen.getByLabelText('Назва'), 'Дріт');
  await userEvent.type(screen.getByLabelText('Одиниця виміру'), 'кг');
  await userEvent.type(screen.getByLabelText('Ціна за одиницю, грн'), '100,00');
}

async function chooseInitialBalance(): Promise<void> {
  await userEvent.click(screen.getByRole('radio', { name: 'З початковим залишком' }));
  await userEvent.click(await screen.findByRole('combobox', { name: 'Тип операції' }));
  await userEvent.click(await screen.findByTitle('Початковий залишок'));
  await userEvent.click(screen.getByRole('combobox', { name: 'Місце зберігання' }));
  await userEvent.click(await screen.findByTitle('Склад №1'));
}

describe('створення з початковим залишком', () => {
  it('creates the card, then posts the operation, in that order', async () => {
    // Catches a production change that merges two business operations into one request, or sends
    // a fractional quantity as a float instead of integer thousandths (decision 23; §4.3).
    const create = vi.fn(async () => ok(createdCard));
    const post = vi.fn(async () => ok(postedOperation));
    installApi({
      inventory: {
        create,
        getCard: vi.fn(async () => ok({ ...createdCard, holderDistribution: [], operationHistory: [], documents: [] })),
      },
      operations: { post },
      operationTypes: { list: vi.fn(async () => ok([incomingType])) },
      references: { list: vi.fn(async () => ok([location])) },
    });
    renderAt('/inventory/new');

    await fillCardRequisites();
    await chooseInitialBalance();
    await userEvent.type(screen.getByLabelText('Кількість'), '2,5');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти й провести' }));

    await waitFor(() => expect(post).toHaveBeenCalledWith({
      operationTypeId: 'type-1',
      state: 'POSTED',
      operationDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      note: null,
      documentId: null,
      source: null,
      destination: { locationId: 'location-1', personId: null },
      lines: [{ inventoryItemId: 'inventory-1', quantityMilli: 2500 }],
    }));
    expect(create.mock.invocationCallOrder[0]).toBeLessThan(post.mock.invocationCallOrder[0]);
  });

  it('keeps the created card and retries only the posting', async () => {
    // Catches a production change that creates a second card when the user retries a refused
    // posting (decision 23: two transactions, and the card that was saved stays saved).
    const create = vi.fn(async () => ok(createdCard));
    const post = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'REFERENCE_INACTIVE', message: 'Місце зберігання деактивовано' },
      })
      .mockResolvedValueOnce(ok(postedOperation));
    installApi({
      inventory: {
        create,
        getCard: vi.fn(async () => ok({ ...createdCard, holderDistribution: [], operationHistory: [], documents: [] })),
      },
      operations: { post },
      operationTypes: { list: vi.fn(async () => ok([incomingType])) },
      references: { list: vi.fn(async () => ok([location])) },
    });
    renderAt('/inventory/new');

    await fillCardRequisites();
    await chooseInitialBalance();
    await userEvent.type(screen.getByLabelText('Кількість'), '2,5');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти й провести' }));

    expect(await screen.findByText('Місце зберігання деактивовано')).toBeTruthy();
    expect(await screen.findByText('Картку створено')).toBeTruthy();
    expect(screen.queryByLabelText('Інвентарний номер')).toBeNull();
    expect(screen.getByRole('link', { name: 'Перейти до картки' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Повторити проведення' }));

    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('saves a draft even when the type requires a basis document nobody has yet', async () => {
    // Catches a production change that blocks a draft on a basis check the specification defers
    // to posting (decision 22) — the escape §8.7 offers while no suitable document exists.
    const requiresBasis: OperationTypeDto = {
      ...incomingType, basisDocumentRequired: true, allowedDocumentTypeIds: ['doc-type-1'],
    };
    const create = vi.fn(async () => ok(createdCard));
    const post = vi.fn(async () => ok(postedOperation));
    installApi({
      inventory: {
        create,
        getCard: vi.fn(async () => ok({ ...createdCard, holderDistribution: [], operationHistory: [], documents: [] })),
      },
      operations: { post },
      operationTypes: { list: vi.fn(async () => ok([requiresBasis])) },
      references: { list: vi.fn(async () => ok([location])) },
    });
    renderAt('/inventory/new');

    await fillCardRequisites();
    await chooseInitialBalance();
    await userEvent.type(screen.getByLabelText('Кількість'), '1');

    expect((screen.getByRole('button', { name: 'Зберегти й провести' }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти чернетку' }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(expect.objectContaining({ state: 'DRAFT', documentId: null })),
    );
  });

  it('carries the chosen basis document to the posting request, and clears it when the operation type changes', async () => {
    // Catches a production change that drops the selected document on the way to `post` (§15.6's
    // "with a basis document" half), and a regression of finding #2: a document chosen under one
    // operation type must not survive a switch to another type whose allowed types differ, or the
    // card gets created and `PostOperation` then refuses it with BASIS_DOCUMENT_TYPE_NOT_ALLOWED —
    // exactly the refusal the client-side policy in `initial-balance-policy.ts` exists to prevent.
    const requiresDocTypeA: OperationTypeDto = {
      ...incomingType, id: 'type-1', name: 'Початковий залишок',
      basisDocumentRequired: true, allowedDocumentTypeIds: ['doc-type-1'],
    };
    const requiresDocTypeB: OperationTypeDto = {
      ...incomingType, id: 'type-2', name: 'Надлишок',
      basisDocumentRequired: true, allowedDocumentTypeIds: ['doc-type-2'],
    };
    const basisDocument: DocumentDto = {
      id: 'document-1', documentTypeId: 'doc-type-1', documentTypeName: 'Накладна-вимога',
      number: 'НВ-1', documentDate: '2026-08-20', statusId: 'status-1', statusName: 'В роботі',
      registerId: null, registerName: null, registerEntryNumber: null, registeredOn: null,
      isSigned: false, note: null,
      createdAt: '2026-08-20T10:00:00.000Z', updatedAt: '2026-08-20T10:00:00.000Z',
    };
    const create = vi.fn(async () => ok(createdCard));
    const post = vi.fn(async () => ok(postedOperation));
    installApi({
      inventory: {
        create,
        getCard: vi.fn(async () => ok({ ...createdCard, holderDistribution: [], operationHistory: [], documents: [] })),
      },
      operations: { post },
      operationTypes: { list: vi.fn(async () => ok([requiresDocTypeA, requiresDocTypeB])) },
      references: { list: vi.fn(async () => ok([location])) },
      documents: { list: vi.fn(async () => ok({ items: [basisDocument], total: 1, limit: 50, offset: 0 })) },
    });
    renderAt('/inventory/new');

    await fillCardRequisites();
    await chooseInitialBalance();
    await userEvent.click(await screen.findByRole('combobox', { name: 'Документ-підстава' }));
    await userEvent.click(await screen.findByTitle('Накладна-вимога НВ-1 від 2026-08-20'));

    // Switching to a type with a different allowed basis type must clear the stale choice.
    await userEvent.click(screen.getByRole('combobox', { name: 'Тип операції' }));
    await userEvent.click(await screen.findByTitle('Надлишок'));

    expect((screen.getByRole('button', { name: 'Зберегти й провести' }) as HTMLButtonElement).disabled).toBe(true);

    await userEvent.click(screen.getByRole('combobox', { name: 'Документ-підстава' }));
    await userEvent.click(await screen.findByTitle('Накладна-вимога НВ-1 від 2026-08-20'));
    await userEvent.type(screen.getByLabelText('Кількість'), '1');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти й провести' }));

    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.objectContaining({
      operationTypeId: 'type-2',
      documentId: 'document-1',
    })));
  });

  it('explains an empty list of incoming operation types', async () => {
    // Catches a production change that shows an empty dropdown with no explanation on a fresh
    // database (§8.7: the obstacle is visible the moment the field appears).
    installApi({
      operationTypes: { list: vi.fn(async () => ok([] as OperationTypeDto[])) },
      references: { list: vi.fn(async () => ok([location])) },
    });
    renderAt('/inventory/new');

    await fillCardRequisites();
    await userEvent.click(screen.getByRole('radio', { name: 'З початковим залишком' }));

    expect(
      await screen.findByText('Активних типів надходження ще немає. Їх налаштовують в обліковій конфігурації.'),
    ).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Зберегти й провести' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
