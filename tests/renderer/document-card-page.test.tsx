// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/renderer/app/App';
import type {
  AccountingApi,
  DocumentCardDto,
  DocumentSaveDto,
  DocumentTypeDto,
  DocumentTypeStatusDto,
  ReferenceDto,
  Result,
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

const documentType: DocumentTypeDto = {
  id: 'type-1', name: 'Накладна', causesMovement: true,
  requiresNumber: true, requiresDocumentDate: true, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-15T10:00:00.000Z',
};

const routeStatuses: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-1', statusId: 'status-1', statusName: 'Чернетка', statusIsActive: true, sortOrder: 0, isFinal: false },
  { documentTypeId: 'type-1', statusId: 'status-2', statusName: 'Проведено', statusIsActive: true, sortOrder: 1, isFinal: true },
];

// Every card-page test gets this catalog unless it overrides `references`. `documentCard.registerId`
// below points at `registers[0]`, so the form's select shows a real match by default.
const registers: readonly ReferenceDto[] = [
  { id: 'register-1', name: 'Журнал вхідних', isActive: true, createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z' },
];

const documentCard: DocumentCardDto = {
  id: 'document-1', documentTypeId: 'type-1', documentTypeName: 'Накладна', number: 'НК-42',
  documentDate: '2026-08-14', statusId: 'status-1', statusName: 'Чернетка',
  registerId: 'register-1', registerName: 'Журнал вхідних',
  registerEntryNumber: '17', registeredOn: '2026-08-14', isSigned: false, note: null,
  createdAt: '2026-08-14T09:00:00.000Z', updatedAt: '2026-08-14T09:00:00.000Z',
  linkedDocuments: [{
    id: 'document-2', documentTypeId: 'type-1', documentTypeName: 'Накладна', number: 'НК-43',
    documentDate: '2026-08-15', statusId: 'status-2', statusName: 'Проведено',
    registerId: null, registerName: null,
    registerEntryNumber: null, registeredOn: null, isSigned: true, note: null,
    createdAt: '2026-08-15T09:00:00.000Z', updatedAt: '2026-08-15T09:00:00.000Z',
  }],
  linkedOperations: [{
    id: 'operation-1', operationTypeId: 'receipt-external', operationTypeName: 'Надходження ззовні',
    state: 'POSTED', operationDate: '2026-08-14', note: null,
    lines: [{ inventoryItemId: 'inventory-1', inventoryNumber: 'INV-1', inventoryName: 'Ноутбук', unit: 'шт.', quantityMilli: 2500 }],
  }],
};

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
        list: vi.fn(async () => ok({ items: [], total: 0, limit: 20, offset: 0 })),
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

function renderDocumentCard(): void {
  render(<App history={createMemoryHistory({ initialEntries: ['/documents/document-1'] })} />);
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('document card page', () => {
  it('falls back to the documents list when opened with no browsable history', async () => {
    // Catches a production change that leaves the back button inert (or crashes) when the card is
    // the first entry in history, e.g. reached by a direct navigation rather than from the list.
    installApi({ documents: { getCard: vi.fn(async () => ok(documentCard)) } });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('button', { name: 'Назад' }));
    expect(await screen.findByRole('heading', { name: 'Документи' })).toBeTruthy();
  });

  it('shows requisites, registration, links and related operations with the operation type name', async () => {
    // Catches a production change that omits linked records or leaks the raw movement primitive as copy.
    installApi({ documents: { getCard: vi.fn(async () => ok(documentCard)) } });
    renderDocumentCard();

    expect(await screen.findByRole('heading', { name: 'Накладна НК-42' })).toBeTruthy();
    // "Журнал вхідних" appears twice once the register catalog loads: once as the read-only
    // requisite (the bordered Descriptions renders a real `<table>`, so `getByRole('cell', …)`
    // reaches only that value) and once as the form select's own chosen display, found below by
    // its `title` attribute — the Descriptions cell carries no such attribute, so that query is
    // unique to the select.
    expect(await screen.findByRole('cell', { name: 'Журнал вхідних' })).toBeTruthy();
    expect(await screen.findByTitle('Журнал вхідних')).toBeTruthy();
    expect(screen.getByText('НК-43')).toBeTruthy();
    expect(screen.getByText('Надходження ззовні')).toBeTruthy();
    expect(screen.getByText('2,5 шт.')).toBeTruthy();
    expect(screen.queryByText(/INCOMING/)).toBeNull();
  });

  it('renders loading, not-found, and typed error outcomes of the card query', async () => {
    // Catches a production change that leaves the card blank while it loads, renders an empty card
    // for an identifier that no longer exists, or swallows a typed load failure.
    let resolveCard: ((result: Result<DocumentCardDto | null>) => void) | undefined;
    installApi({
      documents: {
        getCard: vi.fn(() => new Promise<Result<DocumentCardDto | null>>((resolve) => { resolveCard = resolve; })),
      },
    });
    renderDocumentCard();

    expect(await screen.findByText('Завантаження картки документа…')).toBeTruthy();
    resolveCard?.(ok(null));
    expect(await screen.findByText('Документ не знайдено')).toBeTruthy();

    cleanup();
    const failingGetCard = vi.fn(async (): Promise<Result<DocumentCardDto | null>> => ({
      ok: false,
      error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
    }));
    installApi({ documents: { getCard: failingGetCard } });
    renderDocumentCard();

    expect(await screen.findByText('Не вдалося завантажити картку документа')).toBeTruthy();
    expect(failingGetCard).toHaveBeenCalledTimes(1);
  });

  it('offers every status of the route, marks the final one, and posts the chosen transition', async () => {
    // Catches a production change that blocks transitions in the renderer and turns a registry of facts into a workflow engine.
    const setStatus = vi.fn(async () => ok({ ...documentCard, statusId: 'status-2', statusName: 'Проведено' }));
    installApi({ documents: { getCard: vi.fn(async () => ok(documentCard)), setStatus } });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Статус документа' }));
    expect(await screen.findByText('Проведено')).toBeTruthy();
    expect(screen.getByLabelText('Завершальний статус')).toBeTruthy();
    await userEvent.click(screen.getByText('Проведено'));
    await waitFor(() => expect(setStatus).toHaveBeenCalledWith('document-1', 'status-2'));
  });

  it('toggles the signed flag without blocking anything else', async () => {
    // Catches a production change that makes the signed flag a precondition instead of a warning.
    const setSigned = vi.fn(async () => ok({ ...documentCard, isSigned: true }));
    installApi({ documents: { getCard: vi.fn(async () => ok(documentCard)), setSigned } });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('switch', { name: 'Підписано' }));
    await waitFor(() => expect(setSigned).toHaveBeenCalledWith({ id: 'document-1', isSigned: true }));
    // No jest-dom in this project (see documents-page.test.tsx's `.disabled` convention); assert
    // the native DOM property directly instead of a `.toBeDisabled()` matcher that isn't installed.
    expect((screen.getByRole('combobox', { name: 'Статус документа' }) as HTMLInputElement).disabled).toBe(false);
  });

  it('requires only the requisites the document type marks as required', async () => {
    // Catches a production change that hard-codes required fields instead of reading the type configuration.
    installApi({
      documents: { getCard: vi.fn(async () => ok({ ...documentCard, number: null })), update: vi.fn(async () => ok({ document: documentCard, warnings: [] })) },
      documentTypes: { list: vi.fn(async () => ok([{ ...documentType, requiresNumber: true, requiresRegister: false }])) },
    });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('button', { name: 'Зберегти зміни' }));
    expect(await screen.findByText('Вкажіть номер документа')).toBeTruthy();
    expect(screen.queryByText('Вкажіть журнал реєстрації')).toBeNull();
  });

  it('sends a cleared optional field as null, not an empty string', async () => {
    // Catches a production change that lets React Hook Form's own empty-string default reach the
    // `update` request instead of the domain's null convention for a blank optional field.
    const update = vi.fn(async () => ok({ document: documentCard, warnings: [] }));
    installApi({ documents: { getCard: vi.fn(async () => ok(documentCard)), update } });
    renderDocumentCard();

    // The select carries a value (see the fixture's `registerId: 'register-1'`), so its own
    // allowClear button is on screen. Ant Design's clear button keeps its built-in English
    // "Clear" accessible name regardless of the app's uk_UA `ConfigProvider` locale — the same
    // gap the pre-existing "Завершеність" clear-button test in documents-page.test.tsx already
    // has to work around; not something this task's register field introduces or is scoped to fix.
    await screen.findByRole('combobox', { name: 'Журнал реєстрації' });
    await userEvent.click(screen.getByLabelText('Clear'));
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

    await waitFor(() => expect(update).toHaveBeenCalledWith('document-1', {
      documentTypeId: 'type-1',
      number: 'НК-42',
      documentDate: '2026-08-14',
      registerId: null,
      registerEntryNumber: '17',
      registeredOn: '2026-08-14',
      note: null,
    }));
  });

  it('renders the register select with every catalog register and disables a deactivated one', async () => {
    // Catches a production change that hides a deactivated register instead of disabling it, or
    // omits an active one — unlike the list filter, the form's select must block choosing a retired
    // register for a fresh requisite.
    const deactivatedRegister: ReferenceDto = {
      id: 'register-9', name: 'Архівний журнал', isActive: false,
      createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
    };
    const cardWithoutRegister = { ...documentCard, registerId: null, registerName: null };
    installApi({
      documents: { getCard: vi.fn(async () => ok(cardWithoutRegister)) },
      references: { list: vi.fn(async () => ok([registers[0], deactivatedRegister])) },
    });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Журнал реєстрації' }));
    expect(await screen.findByTitle('Журнал вхідних')).toBeTruthy();
    const disabledOption = await screen.findByTitle('Архівний журнал');
    expect(disabledOption.getAttribute('aria-disabled')).toBe('true');
  });

  it('shows the placeholder when no register is chosen', async () => {
    // Catches a production change that binds the closed select to the form's own '' "nothing
    // chosen" sentinel instead of null: Ant Design only shows a placeholder for a null/undefined
    // value, so a bound '' silently renders as a real, empty-label selection.
    const cardWithoutRegister = { ...documentCard, registerId: null, registerName: null };
    installApi({ documents: { getCard: vi.fn(async () => ok(cardWithoutRegister)) } });
    renderDocumentCard();

    expect(await screen.findByText('Не вказано')).toBeTruthy();
  });

  it('shows an already-chosen register by name even after its reference record is deactivated', async () => {
    // Catches a production change that blanks or hides the current value once its register is
    // deactivated — rejecting an unchanged, already-stored value would make an old document uneditable.
    const deactivatedRegister: ReferenceDto = {
      id: 'register-9', name: 'Архівний журнал', isActive: false,
      createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
    };
    const cardWithDeactivatedRegister = { ...documentCard, registerId: 'register-9', registerName: 'Архівний журнал' };
    installApi({
      documents: { getCard: vi.fn(async () => ok(cardWithDeactivatedRegister)) },
      references: { list: vi.fn(async () => ok([registers[0], deactivatedRegister])) },
    });
    renderDocumentCard();

    expect(await screen.findByTitle('Архівний журнал')).toBeTruthy();
  });

  it('saves the chosen register as registerId', async () => {
    // Catches a production change that sends the register's display name instead of its id, or omits the field.
    const secondRegister: ReferenceDto = {
      id: 'register-2', name: 'Журнал вихідних', isActive: true,
      createdAt: '2026-08-13T10:00:00.000Z', updatedAt: '2026-08-13T10:00:00.000Z',
    };
    const update = vi.fn(async () => ok({ document: documentCard, warnings: [] }));
    installApi({
      documents: { getCard: vi.fn(async () => ok(documentCard)), update },
      references: { list: vi.fn(async () => ok([registers[0], secondRegister])) },
    });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Журнал реєстрації' }));
    await userEvent.click(await screen.findByTitle('Журнал вихідних'));
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

    await waitFor(() => expect(update).toHaveBeenCalledWith('document-1', expect.objectContaining({ registerId: 'register-2' })));
  });

  it('disables the register select and shows the catalog’s Ukrainian error when it fails to load', async () => {
    // Catches a production change that leaves the register select interactive or silent when its catalog fails to load.
    installApi({
      documents: { getCard: vi.fn(async () => ok(documentCard)) },
      references: {
        list: vi.fn(async (): Promise<Result<readonly ReferenceDto[]>> => ({
          ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
        })),
      },
    });
    renderDocumentCard();

    const registerSelect = await screen.findByRole('combobox', { name: 'Журнал реєстрації' }) as HTMLInputElement;
    await waitFor(() => expect(registerSelect.disabled).toBe(true));
    expect(await screen.findByText('Сховище недоступне')).toBeTruthy();
  });

  it('keeps a status changed while the requisites form is dirty', async () => {
    // Catches a production change that gives the requisites form a second copy of the status or
    // the signature flag: with the form dirty its stale copy never follows the card, and saving
    // the requisites rolls the user's own status change back without saying so.
    const update = vi.fn(async () => ok({ document: documentCard, warnings: [] }));
    const setStatus = vi.fn(async () => ok({ ...documentCard, statusId: 'status-2', statusName: 'Проведено' }));
    // The first fetch renders the draft card; only the refetch after `setStatus` should show
    // "Проведено" — otherwise the dropdown's own selected-value display and its option both
    // carry that text at once, and the click below resolves to two matching elements.
    const getCard = vi
      .fn(async () => ok(documentCard))
      .mockResolvedValueOnce(ok(documentCard))
      .mockResolvedValue(ok({ ...documentCard, statusId: 'status-2', statusName: 'Проведено', updatedAt: '2026-08-14T10:00:00.000Z' }));
    installApi({ documents: { getCard, update, setStatus } });
    renderDocumentCard();

    const noteField = await screen.findByRole('textbox', { name: 'Примітка' });
    await userEvent.type(noteField, 'Уточнення');

    await userEvent.click(screen.getByRole('combobox', { name: 'Статус документа' }));
    await userEvent.click(await screen.findByText('Проведено'));
    await waitFor(() => expect(setStatus).toHaveBeenCalledWith('document-1', 'status-2'));

    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    const [, request] = update.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(request).not.toHaveProperty('statusId');
    expect(request).not.toHaveProperty('isSigned');
    expect(request.note).toBe('Уточнення');
  });

  it('shows a Ukrainian message when the status route fails to load, instead of "no statuses configured"', async () => {
    // Catches a production change that conflates a failed status-route query with a document type
    // that genuinely has no statuses configured, hiding the failure behind an unrelated empty state.
    const listStatuses = vi.fn(async (): Promise<Result<readonly DocumentTypeStatusDto[]>> => ({
      ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
    }));
    installApi({ documents: { getCard: vi.fn(async () => ok(documentCard)) }, documentTypes: { listStatuses } });
    renderDocumentCard();

    expect(await screen.findByText('Сховище недоступне')).toBeTruthy();
    expect(screen.queryByText('Для цього типу не налаштовано статусів')).toBeNull();
  });

  it('shows a Ukrainian message when document types fail to load, instead of loading forever', async () => {
    // Catches a production change that leaves the form stuck on "Завантаження типу документа…"
    // forever after a failed document-types query instead of surfacing the typed failure.
    const list = vi.fn(async (): Promise<Result<readonly DocumentTypeDto[]>> => ({
      ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
    }));
    installApi({ documents: { getCard: vi.fn(async () => ok(documentCard)) }, documentTypes: { list } });
    renderDocumentCard();

    expect(await screen.findByText('Сховище недоступне')).toBeTruthy();
    expect(screen.queryByText('Завантаження типу документа…')).toBeNull();
  });

  it('keeps entered values and shows a Ukrainian message after a failed save', async () => {
    // Catches a production change that resets the form after an expected mutation failure.
    installApi({
      documents: {
        getCard: vi.fn(async () => ok(documentCard)),
        update: vi.fn(async (): Promise<Result<DocumentSaveDto>> => ({ ok: false, error: { code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE', message: 'Статус не належить типу документа' } })),
      },
    });
    renderDocumentCard();

    const noteField = await screen.findByRole('textbox', { name: 'Примітка' });
    await userEvent.type(noteField, 'Чернетка після відмови');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));

    expect(await screen.findByText('Статус не належить типу документа')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Примітка' }) as HTMLInputElement).value).toBe('Чернетка після відмови');
  });

  it('places a mapped save failure as the document-number field help, not the footer alert', async () => {
    // Catches a production change that reports a mapped failure only in the generic footer alert
    // (§9 requires it next to the field that fixes it) or shows it in both places at once.
    installApi({
      documents: {
        getCard: vi.fn(async () => ok(documentCard)),
        update: vi.fn(async (): Promise<Result<DocumentSaveDto>> => ({
          ok: false,
          error: { code: 'DOCUMENT_NUMBER_REQUIRED', message: 'Номер документа є обов’язковим' },
        })),
      },
    });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('button', { name: 'Зберегти зміни' }));
    await screen.findByText('Номер документа є обов’язковим');

    // Exactly one visible instance of the message proves the footer alert (gated on
    // `failedField === null` in DocumentForm.tsx) did not also render it.
    expect(screen.getAllByText('Номер документа є обов’язковим')).toHaveLength(1);

    // Ant Design's Form.Item wires a field to its help text via `aria-describedby`, but only when
    // it clones its immediate child directly; here the immediate child is React Hook Form's
    // `Controller`, so that wiring never reaches the rendered `<input>`. Absent that hook, prove
    // placement the same way InventoryForm's equivalent test does — by DOM containment, not a
    // class-name query: walk up from the accessibly-located input to the `Form.Item`'s control
    // column (three plain `parentElement` hops, no selector), and assert the message is a
    // descendant of that column and not of some other field's.
    const numberField = screen.getByRole('textbox', { name: 'Номер документа' });
    const fieldControlColumn = numberField.parentElement?.parentElement?.parentElement;
    expect(within(fieldControlColumn as HTMLElement).getByText('Номер документа є обов’язковим')).toBeTruthy();
  });

  it('shows the duplicate warning after a successful save without undoing it', async () => {
    // Catches a production change that treats a warning as a failure and hides the saved document.
    installApi({
      documents: {
        getCard: vi.fn(async () => ok(documentCard)),
        update: vi.fn(async (): Promise<Result<DocumentSaveDto>> => ok({
          document: documentCard,
          warnings: [{ code: 'POSSIBLE_DUPLICATE_DOCUMENT', message: 'Можливий дублікат документа' }],
        })),
      },
    });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('button', { name: 'Зберегти зміни' }));
    expect(await screen.findByText('Можливий дублікат документа')).toBeTruthy();
  });

  it('excludes the open document from the link picker', async () => {
    // Catches a production change that lets a document be linked to itself.
    const link = vi.fn(async () => ok(undefined));
    installApi({
      documents: {
        getCard: vi.fn(async () => ok(documentCard)), link,
        list: vi.fn(async () => ok({ items: [documentCard, documentCard.linkedDocuments[0]], total: 2, limit: 20, offset: 0 })),
      },
    });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Зв’язати з документом' }));
    expect(screen.queryByText('НК-42')).toBeNull();
    // documentCard.linkedDocuments[0] (document-2, "НК-43") is both an already-linked document
    // (rendered as a `Link` in "Пов'язані документи") and, per this test's own `list` mock, an
    // offered link-picker candidate — so the plain text "НК-43" is genuinely ambiguous once the
    // dropdown is open. Following the same fix documents-page.test.tsx already established for
    // AntD Select dropdown items (see its "enables the status filter…" test), the actual clickable
    // option carries a `title` attribute equal to its label and the Link does not, so `findByTitle`
    // resolves the option unambiguously without changing what this test verifies.
    await userEvent.click(await screen.findByTitle('НК-43'));
    await waitFor(() => expect(link).toHaveBeenCalledWith({ sourceDocumentId: 'document-1', targetDocumentId: 'document-2' }));
  });

  it('shows a Ukrainian message when a status change fails, leaving the document on its current status', async () => {
    // Catches a production change that silently drops a failed status transition instead of
    // surfacing the typed error the API layer already prepares for this exact channel.
    const setStatus = vi.fn(async (): Promise<Result<DocumentCardDto>> => ({
      ok: false, error: { code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE', message: 'Статус не належить типу документа' },
    }));
    installApi({ documents: { getCard: vi.fn(async () => ok(documentCard)), setStatus } });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Статус документа' }));
    await userEvent.click(await screen.findByText('Проведено'));

    expect(await screen.findByText('Статус не належить типу документа')).toBeTruthy();
    // The card still shows the type's route (nothing crashed or blocked further interaction):
    // a fresh click reopens the same list of statuses the route offers.
    await userEvent.click(screen.getByRole('combobox', { name: 'Статус документа' }));
    expect(await screen.findByText('Проведено')).toBeTruthy();
  });

  it('shows a Ukrainian message when toggling the signed flag fails', async () => {
    // Catches a production change that silently drops a failed `setSigned` call instead of
    // surfacing the typed error the API layer already prepares for this exact channel.
    const setSigned = vi.fn(async (): Promise<Result<DocumentCardDto>> => ({
      ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
    }));
    installApi({ documents: { getCard: vi.fn(async () => ok(documentCard)), setSigned } });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('switch', { name: 'Підписано' }));

    expect(await screen.findByText('Сховище недоступне')).toBeTruthy();
  });

  it('shows a Ukrainian message when linking two documents fails', async () => {
    // Catches a production change that silently drops a failed `link` call instead of
    // surfacing the typed error the API layer already prepares for this exact channel.
    const link = vi.fn(async (): Promise<Result<void>> => ({
      ok: false, error: { code: 'STORAGE_FAILURE', message: 'Сховище недоступне' },
    }));
    installApi({
      documents: {
        getCard: vi.fn(async () => ok(documentCard)), link,
        list: vi.fn(async () => ok({ items: [documentCard, documentCard.linkedDocuments[0]], total: 2, limit: 20, offset: 0 })),
      },
    });
    renderDocumentCard();

    await userEvent.click(await screen.findByRole('combobox', { name: 'Зв’язати з документом' }));
    await userEvent.click(await screen.findByTitle('НК-43'));

    expect(await screen.findByText('Сховище недоступне')).toBeTruthy();
  });

  it('offers to create the first document register from the document card', async () => {
    // Catches a production change that leaves the register field silently empty on a fresh
    // database, where no registration journal exists yet (§8.7).
    // (references.list повертає [] для DOCUMENT_REGISTER; решта моків — як у сусідніх тестах.)
    installApi({
      documents: { getCard: vi.fn(async () => ok(documentCard)) },
      references: { list: vi.fn(async () => ok([])) },
    });
    renderDocumentCard();

    await screen.findByText('Журналів реєстрації ще немає');
    expect(screen.getByRole('button', { name: 'Створити журнал реєстрації' })).toBeTruthy();
  });
});
