// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app/App';
import type {
  AccountingApi, DocumentCardDto, DocumentDto, DocumentTypeDto, DocumentTypeStatusDto, Result,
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

// A type that requires only its number, so behaviour 1 exercises exactly one requisite flag
// (§5.2) instead of coupling it to a type that happens to require several.
const documentTypeNumberRequired: DocumentTypeDto = {
  id: 'type-number', name: 'Акт списання', causesMovement: false,
  requiresNumber: true, requiresDocumentDate: false, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-20T10:00:00.000Z',
};

const simpleRoute: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-number', statusId: 'status-only', statusName: 'Чернетка', statusIsActive: true, sortOrder: 0, isFinal: false },
];

const documentTypeFull: DocumentTypeDto = {
  id: 'type-full', name: 'Накладна', causesMovement: true,
  requiresNumber: true, requiresDocumentDate: true, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-20T10:00:00.000Z',
};

const routeFull: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-full', statusId: 'status-draft', statusName: 'Чернетка', statusIsActive: true, sortOrder: 0, isFinal: false },
  { documentTypeId: 'type-full', statusId: 'status-final', statusName: 'Проведено', statusIsActive: true, sortOrder: 1, isFinal: true },
];

const savedDocument: DocumentDto = {
  id: 'document-9', documentTypeId: 'type-full', documentTypeName: 'Накладна', number: 'НК-100',
  documentDate: '2026-08-20', statusId: 'status-draft', statusName: 'Чернетка',
  registerId: null, registerName: null, registerEntryNumber: null, registeredOn: null,
  isSigned: false, note: null,
  createdAt: '2026-08-20T10:00:00.000Z', updatedAt: '2026-08-20T10:00:00.000Z',
};

const savedDocumentCard: DocumentCardDto = { ...savedDocument, linkedDocuments: [], linkedOperations: [] };

// Behaviour 3's route: a deactivated status precedes two active ones, matching the plan's own
// example ([{sortOrder:0, deactivated}, {sortOrder:1, «оформлено»}, {sortOrder:2, «передано»}]).
const documentTypeNoRequirements: DocumentTypeDto = {
  id: 'type-route', name: 'Заявка', causesMovement: false,
  requiresNumber: false, requiresDocumentDate: false, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-20T10:00:00.000Z',
};

const routeWithDeactivatedFirst: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-route', statusId: 'status-cancelled', statusName: 'Скасовано', statusIsActive: false, sortOrder: 0, isFinal: false },
  { documentTypeId: 'type-route', statusId: 'status-registered', statusName: 'оформлено', statusIsActive: true, sortOrder: 1, isFinal: false },
  { documentTypeId: 'type-route', statusId: 'status-handed', statusName: 'передано', statusIsActive: true, sortOrder: 2, isFinal: false },
];

const documentTypeA: DocumentTypeDto = {
  id: 'type-a', name: 'Тип А', causesMovement: false,
  requiresNumber: false, requiresDocumentDate: false, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-20T10:00:00.000Z',
};
const documentTypeB: DocumentTypeDto = {
  id: 'type-b', name: 'Тип Б', causesMovement: false,
  requiresNumber: false, requiresDocumentDate: false, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-20T10:00:00.000Z',
};
const routeA: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-a', statusId: 'a-default', statusName: 'Стан А1', statusIsActive: true, sortOrder: 0, isFinal: false },
  { documentTypeId: 'type-a', statusId: 'a-second', statusName: 'Стан А2', statusIsActive: true, sortOrder: 1, isFinal: false },
];
const routeB: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-b', statusId: 'b-default', statusName: 'Стан Б1', statusIsActive: true, sortOrder: 0, isFinal: false },
];

const documentTypeNoActiveStatus: DocumentTypeDto = {
  id: 'type-none', name: 'Без статусів', causesMovement: false,
  requiresNumber: false, requiresDocumentDate: false, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-20T10:00:00.000Z',
};
const routeAllInactive: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-none', statusId: 'status-archived', statusName: 'Архів', statusIsActive: false, sortOrder: 0, isFinal: false },
];

function installApi(overrides: {
  readonly documents?: Partial<AccountingApi['documents']>;
  readonly documentTypes?: Partial<AccountingApi['documentTypes']>;
  readonly references?: Partial<AccountingApi['references']>;
} = {}): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: { search: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })), getCard: vi.fn() },
      operations: {}, operationTypes: {}, data: {},
      documents: {
        list: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })),
        getCard: vi.fn(async () => ok(null)), create: vi.fn(), update: vi.fn(), setStatus: vi.fn(), setSigned: vi.fn(), link: vi.fn(),
        ...overrides.documents,
      },
      documentTypes: {
        list: vi.fn(async () => ok([])),
        listStatuses: vi.fn(async () => ok([])),
        create: vi.fn(), rename: vi.fn(), setRequiredFields: vi.fn(), setCausesMovement: vi.fn(),
        setStatusRoute: vi.fn(), setStatusFinality: vi.fn(), deactivate: vi.fn(),
        ...overrides.documentTypes,
      },
      references: {
        list: vi.fn(async () => ok([])),
        create: vi.fn(), update: vi.fn(), deactivate: vi.fn(),
        ...overrides.references,
      },
    } as unknown as AccountingApi,
  });
}

function renderAt(path: string) {
  return render(<App history={createMemoryHistory({ initialEntries: [path] })} />);
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('document creation form', () => {
  it('requires a requisite only when the chosen type marks it required', async () => {
    // Catches a production change that hard-codes which requisites are required instead of
    // reading the type (§5.2).
    const create = vi.fn();
    installApi({
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeNumberRequired])),
        listStatuses: vi.fn(async () => ok(simpleRoute)),
      },
      documents: { create },
    });
    renderAt('/documents/new');

    await userEvent.click(await screen.findByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Акт списання'));
    await userEvent.click(await screen.findByRole('button', { name: 'Створити документ' }));

    expect(await screen.findByText('Вкажіть номер документа')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });

  it('sends the chosen type, entered requisites and the route default status, then opens the new card', async () => {
    // Catches a production change that loses what the user actually entered on the way to the
    // request, or sends an empty optional field as '' instead of null (§9).
    const create = vi.fn(async () => ok({ document: savedDocument, warnings: [] }));
    const getCard = vi.fn(async (id: string) => ok(id === savedDocument.id ? savedDocumentCard : null));
    installApi({
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeFull])),
        listStatuses: vi.fn(async () => ok(routeFull)),
      },
      documents: { create, getCard },
    });
    renderAt('/documents/new');

    await userEvent.click(await screen.findByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Накладна'));
    await userEvent.type(await screen.findByLabelText('Номер документа'), 'НК-100');
    await userEvent.type(screen.getByLabelText('Дата документа'), '20.08.2026{Tab}');
    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));

    await waitFor(() => expect(create).toHaveBeenCalledWith({
      documentTypeId: 'type-full',
      number: 'НК-100',
      documentDate: '2026-08-20',
      registerId: null,
      registerEntryNumber: null,
      registeredOn: null,
      note: null,
      statusId: 'status-draft',
      isSigned: false,
    }));
    expect(create).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('heading', { name: 'Накладна НК-100' })).toBeTruthy();
  });

  it("defaults the status to the route's first active entry and lets the user override it", async () => {
    // Catches a production change that hard-codes the first status of a route instead of the
    // first selectable one (§5.5).
    const create = vi.fn(async () => ok({
      document: { ...savedDocument, documentTypeId: 'type-route', documentTypeName: 'Заявка', statusId: 'status-handed', statusName: 'передано', number: null, documentDate: null },
      warnings: [],
    }));
    installApi({
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeNoRequirements])),
        listStatuses: vi.fn(async () => ok(routeWithDeactivatedFirst)),
      },
      documents: { create },
    });
    renderAt('/documents/new');

    await userEvent.click(await screen.findByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Заявка'));

    expect(await screen.findByText('оформлено')).toBeTruthy();
    expect(screen.queryByText('Скасовано')).toBeNull();

    await userEvent.click(screen.getByRole('combobox', { name: 'Статус документа' }));
    await userEvent.click(await screen.findByText('передано'));
    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));

    await waitFor(() => expect(create).toHaveBeenCalledWith({
      documentTypeId: 'type-route',
      number: null,
      documentDate: null,
      registerId: null,
      registerEntryNumber: null,
      registeredOn: null,
      note: null,
      statusId: 'status-handed',
      isSigned: false,
    }));
  });

  it('re-selects the status when the document type changes instead of keeping a status foreign to the new route', async () => {
    // Catches a production change that lets a document be saved with a status from a foreign
    // type (§5.5).
    const create = vi.fn(async () => ok({ document: savedDocument, warnings: [] }));
    const listStatuses = vi.fn(async (request: { documentTypeId: string }) =>
      ok(request.documentTypeId === 'type-a' ? routeA : routeB));
    installApi({
      documentTypes: { list: vi.fn(async () => ok([documentTypeA, documentTypeB])), listStatuses },
      documents: { create },
    });
    renderAt('/documents/new');

    await userEvent.click(await screen.findByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Тип А'));
    await userEvent.click(await screen.findByRole('combobox', { name: 'Статус документа' }));
    await userEvent.click(await screen.findByText('Стан А2'));

    await userEvent.click(screen.getByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Тип Б'));

    expect(await screen.findByText('Стан Б1')).toBeTruthy();
    expect(screen.queryByText('Стан А2')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({
      documentTypeId: 'type-b',
      statusId: 'b-default',
    })));
  });

  it('explains a type with no active status and disables the submit', async () => {
    // §8.7: an obstacle visible before the save is shown at the moment the field appears.
    const create = vi.fn();
    installApi({
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeNoActiveStatus])),
        listStatuses: vi.fn(async () => ok(routeAllInactive)),
      },
      documents: { create },
    });
    renderAt('/documents/new');

    await userEvent.click(await screen.findByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Без статусів'));

    expect(await screen.findByText('Для цього типу не налаштовано жодного активного статусу')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Створити документ' }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));
    expect(create).not.toHaveBeenCalled();
  });

  it('shows a loading indicator instead of "Типів документів ще немає" while types are pending', async () => {
    // Catches a production change that reads `documentTypes.data` before the query resolves and
    // reports an empty configuration that isn't actually known yet (§8.7 is about an obstacle that
    // is real, not one asserted before the data has loaded).
    let resolveTypes: ((result: Result<readonly DocumentTypeDto[]>) => void) | undefined;
    const list = vi.fn(() => new Promise<Result<readonly DocumentTypeDto[]>>((resolve) => { resolveTypes = resolve; }));
    installApi({ documentTypes: { list } });
    renderAt('/documents/new');

    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(screen.queryByText('Типів документів ще немає')).toBeNull();
    resolveTypes?.(ok([]));
    expect(await screen.findByText('Типів документів ще немає')).toBeTruthy();
  });

  it('shows a sentence with no action when there are no document types', async () => {
    // Catches a production change that turns an empty configuration into a dead-end form instead
    // of an explanatory sentence (§8.7).
    const create = vi.fn();
    installApi({ documentTypes: { list: vi.fn(async () => ok([])) }, documents: { create } });
    renderAt('/documents/new');

    expect(await screen.findByText('Типів документів ще немає')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Тип документа' })).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('places a save refusal next to its own field and keeps the entered number', async () => {
    // §9, docs/rules/renderer.md §5: a failed save never resets the form and names the place of
    // correction.
    const create = vi.fn(async () => ({
      ok: false as const,
      error: { code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE' as const, message: 'Цей статус недоступний для обраного типу документа' },
    }));
    installApi({
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeNumberRequired])),
        listStatuses: vi.fn(async () => ok(simpleRoute)),
      },
      documents: { create },
    });
    renderAt('/documents/new');

    await userEvent.click(await screen.findByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Акт списання'));
    await userEvent.type(await screen.findByLabelText('Номер документа'), 'НК-77');
    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));

    expect(await screen.findByText('Цей статус недоступний для обраного типу документа')).toBeTruthy();
    expect((screen.getByLabelText('Номер документа') as HTMLInputElement).value).toBe('НК-77');
  });

  it('shows a duplicate warning and keeps the user on the creation screen', async () => {
    // Catches a production change that navigates away from a duplicate warning the user never sees (§9).
    const create = vi.fn(async () => ok({
      document: savedDocument,
      warnings: [{ code: 'POSSIBLE_DUPLICATE_DOCUMENT' as const, message: 'Можливий дублікат документа' as const }],
    }));
    const getCard = vi.fn(async (id: string) => ok(id === savedDocument.id ? savedDocumentCard : null));
    installApi({
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeFull])),
        listStatuses: vi.fn(async () => ok(routeFull)),
      },
      documents: { create, getCard },
    });
    renderAt('/documents/new');

    await userEvent.click(await screen.findByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Накладна'));
    await userEvent.type(await screen.findByLabelText('Номер документа'), 'НК-100');
    await userEvent.type(screen.getByLabelText('Дата документа'), '20.08.2026{Tab}');
    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));

    expect(await screen.findByText('Можливий дублікат документа')).toBeTruthy();
    expect(await screen.findByText('Документ створено')).toBeTruthy();
    expect(await screen.findByRole('link', { name: 'Перейти до картки' })).toBeTruthy();
    // Should still be on the creation page, not navigated away
    expect(screen.queryByRole('heading', { name: 'Накладна НК-100' })).toBeNull();
  });

  it('does not offer a cancellation action for the duplicate warning', async () => {
    // §9: the warning does not propose cancellation; the document is already saved.
    const create = vi.fn(async () => ok({
      document: savedDocument,
      warnings: [{ code: 'POSSIBLE_DUPLICATE_DOCUMENT' as const, message: 'Можливий дублікат документа' as const }],
    }));
    installApi({
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeFull])),
        listStatuses: vi.fn(async () => ok(routeFull)),
      },
      documents: { create },
    });
    renderAt('/documents/new');

    await userEvent.click(await screen.findByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Накладна'));
    await userEvent.type(await screen.findByLabelText('Номер документа'), 'НК-100');
    await userEvent.type(screen.getByLabelText('Дата документа'), '20.08.2026{Tab}');
    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));

    await screen.findByText('Можливий дублікат документа');
    expect(screen.queryByRole('button', { name: /Скасувати|Видалити/ })).toBeNull();
  });

  it('locks the register field too once a document is saved with a warning', async () => {
    // Catches a production change where Ant Design's `customDisabled ?? disabled` merge lets an
    // explicit `disabled={false}` on `ReferenceSelect` (once its catalog loads) win over the
    // ancestor `Form`'s own `disabled` lock — leaving "Журнал реєстрації" interactive while every
    // other field in the saved-with-warning phase is correctly greyed out.
    const create = vi.fn(async () => ok({
      document: savedDocument,
      warnings: [{ code: 'POSSIBLE_DUPLICATE_DOCUMENT' as const, message: 'Можливий дублікат документа' as const }],
    }));
    installApi({
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeFull])),
        listStatuses: vi.fn(async () => ok(routeFull)),
      },
      documents: { create },
    });
    renderAt('/documents/new');

    await userEvent.click(await screen.findByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Накладна'));
    await userEvent.type(await screen.findByLabelText('Номер документа'), 'НК-100');
    await userEvent.type(screen.getByLabelText('Дата документа'), '20.08.2026{Tab}');
    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));

    await screen.findByText('Можливий дублікат документа');
    // No jest-dom in this project (see documents-page.test.tsx's `.disabled` convention); assert
    // the native DOM property directly instead of a `.toBeDisabled()` matcher that isn't installed.
    expect((screen.getByRole('combobox', { name: 'Журнал реєстрації' }) as HTMLInputElement).disabled).toBe(true);
  });

  it('prevents creating a second document when a warning is displayed', async () => {
    // Catches a production change that lets one submit create two documents (decision 23's structure).
    const create = vi.fn(async () => ok({
      document: savedDocument,
      warnings: [{ code: 'POSSIBLE_DUPLICATE_DOCUMENT' as const, message: 'Можливий дублікат документа' as const }],
    }));
    installApi({
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeFull])),
        listStatuses: vi.fn(async () => ok(routeFull)),
      },
      documents: { create },
    });
    renderAt('/documents/new');

    await userEvent.click(await screen.findByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Накладна'));
    await userEvent.type(await screen.findByLabelText('Номер документа'), 'НК-100');
    await userEvent.type(screen.getByLabelText('Дата документа'), '20.08.2026{Tab}');
    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));

    await screen.findByText('Можливий дублікат документа');
    expect(screen.queryByRole('button', { name: 'Створити документ' })).toBeNull();
    expect(create).toHaveBeenCalledTimes(1);
  });
});
