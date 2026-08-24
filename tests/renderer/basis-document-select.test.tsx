// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BasisDocumentSelect } from '../../src/features/documents';
import type {
  AccountingApi, DocumentDto, DocumentTypeDto, DocumentTypeStatusDto, PageDto, Result,
} from '../../src/shared/contracts';

// Ant Design's Select and Modal probe layout APIs jsdom doesn't implement; stub them the same way
// document-card-page.test.tsx does for its own Select-bearing form.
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

// jsdom never fires real `transitionend`/`animationend` events, so Ant Design's exit motion (its
// close animation) never reaches the step where it unmounts the modal on its own; nudge it along
// by dispatching both event kinds on every element mid-motion until the dialog is gone. Mirrors
// reference-select.test.tsx's own helper for the same reason.
async function closeModalMotion(): Promise<void> {
  await waitFor(() => {
    document.querySelectorAll('.ant-zoom, .ant-fade').forEach((element) => {
      fireEvent.transitionEnd(element);
      fireEvent.animationEnd(element);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

const invoice: DocumentDto = {
  id: 'document-1', documentTypeId: 'type-1', documentTypeName: 'Накладна-вимога', number: 'НВ-42',
  documentDate: '2026-08-20', statusId: 'status-1', statusName: 'В роботі', registerId: null,
  registerName: null, registerEntryNumber: null, registeredOn: null, isSigned: false, note: null,
  createdAt: '2026-08-20T10:00:00.000Z', updatedAt: '2026-08-20T10:00:00.000Z',
};

const documentTypeSimple: DocumentTypeDto = {
  id: 'type-1', name: 'Тип 1', causesMovement: false,
  requiresNumber: false, requiresDocumentDate: false, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-20T10:00:00.000Z',
};
const documentTypeOther: DocumentTypeDto = {
  id: 'type-2', name: 'Тип 2', causesMovement: false,
  requiresNumber: false, requiresDocumentDate: false, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-20T10:00:00.000Z',
};
const statusForSimple: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-1', statusId: 'status-1', statusName: 'Чернетка', statusIsActive: true, sortOrder: 0, isFinal: false },
];

const documentTypeNumberRequired: DocumentTypeDto = {
  id: 'type-num', name: 'Акт списання', causesMovement: false,
  requiresNumber: true, requiresDocumentDate: false, requiresRegister: false, requiresRegisterEntryNumber: false,
  isActive: true, updatedAt: '2026-08-20T10:00:00.000Z',
};
const statusForNumberRequired: readonly DocumentTypeStatusDto[] = [
  { documentTypeId: 'type-num', statusId: 'status-only', statusName: 'Чернетка', statusIsActive: true, sortOrder: 0, isFinal: false },
];

const createdDocument: DocumentDto = {
  id: 'document-created-1', documentTypeId: 'type-1', documentTypeName: 'Тип 1', number: null,
  documentDate: null, statusId: 'status-1', statusName: 'Чернетка', registerId: null, registerName: null,
  registerEntryNumber: null, registeredOn: null, isSigned: false, note: null,
  createdAt: '2026-08-24T10:00:00.000Z', updatedAt: '2026-08-24T10:00:00.000Z',
};

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installDocumentsApi(
  list: AccountingApi['documents']['list'],
  extra: {
    readonly create?: AccountingApi['documents']['create'];
    readonly documentTypes?: Partial<AccountingApi['documentTypes']>;
  } = {},
): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {}, operations: {}, operationTypes: {},
      documents: {
        list, create: extra.create ?? vi.fn(), getCard: vi.fn(), update: vi.fn(), setStatus: vi.fn(),
        setSigned: vi.fn(), link: vi.fn(),
      },
      documentTypes: {
        list: vi.fn(async () => ok([])),
        listStatuses: vi.fn(async () => ok([])),
        create: vi.fn(), rename: vi.fn(), setRequiredFields: vi.fn(), setCausesMovement: vi.fn(),
        setStatusRoute: vi.fn(), setStatusFinality: vi.fn(), deactivate: vi.fn(),
        ...extra.documentTypes,
      },
      references: {}, data: {},
    } as unknown as AccountingApi,
  });
}

function BasisField({
  allowedDocumentTypeIds,
  disabled = false,
}: { readonly allowedDocumentTypeIds: readonly string[]; readonly disabled?: boolean }) {
  const [value, setValue] = useState('');
  return (
    <>
      <BasisDocumentSelect
        id="initial-basis-document"
        label="Документ-підстава"
        allowedDocumentTypeIds={allowedDocumentTypeIds}
        value={value}
        onChange={setValue}
        onBlur={() => undefined}
        disabled={disabled}
      />
      {/* The field is controlled by React Hook Form in production; this output stands in for that
          one responsibility only, so the test still observes the value the form would receive. */}
      <output aria-label="Обраний документ-підстава">{value}</output>
    </>
  );
}

function renderField(allowedDocumentTypeIds: readonly string[], options: { readonly disabled?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <BasisField allowedDocumentTypeIds={allowedDocumentTypeIds} disabled={options.disabled} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('BasisDocumentSelect', () => {
  it('asks only for documents of the allowed types', async () => {
    // Catches a production change that offers a document the posting would then refuse
    // (§8.2.1: the list narrows to the operation type's allowed basis types).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ok({ items: [invoice], total: 1, limit: 50, offset: 0 }));
    installDocumentsApi(list);

    renderField(['type-1', 'type-2']);

    await waitFor(() =>
      expect(list).toHaveBeenCalledWith({ query: '', documentTypeIds: ['type-1', 'type-2'], limit: 50, offset: 0 }),
    );
  });

  it('says the catalog is empty instead of showing a silent empty dropdown', async () => {
    // Catches a production change that leaves the user before an empty field with no explanation
    // (§8.7).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ok({ items: [], total: 0, limit: 50, offset: 0 }));
    installDocumentsApi(list);

    renderField(['type-1']);

    expect(await screen.findByText('Документів цього типу ще немає')).toBeTruthy();
  });

  it('shows a typed failure instead of a silently empty dropdown', async () => {
    // Catches a production change that swallows a storage failure and leaves the user before an
    // empty field with no explanation (§8.7, mirroring the same branch other queries in this
    // codebase already cover).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ({ ok: false, error: { code: 'STORAGE_FAILURE', message: 'Не вдалося завантажити документи' } }));
    installDocumentsApi(list);

    renderField(['type-1']);

    expect(await screen.findByText('Не вдалося завантажити документи')).toBeTruthy();
  });

  it('explains an operation type with no allowed basis types', async () => {
    // Catches a production change that turns "this type can never be posted with a document" into
    // a field that merely looks broken (§8.7).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ok({ items: [], total: 0, limit: 50, offset: 0 }));
    installDocumentsApi(list);

    renderField([]);

    expect(
      await screen.findByText('Для цього типу операції не налаштовано допустимих типів документів'),
    ).toBeTruthy();
  });

  it('creates a basis document from the field and selects it immediately', async () => {
    // Catches a production change that makes the user leave an unsaved form to register a paper
    // (§8.7).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ok({ items: [], total: 0, limit: 50, offset: 0 }));
    const create = vi.fn(async () => ok({ document: createdDocument, warnings: [] }));
    installDocumentsApi(list, {
      create,
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeSimple])),
        listStatuses: vi.fn(async () => ok(statusForSimple)),
      },
    });

    renderField(['type-1']);
    await screen.findByText('Документів цього типу ще немає');

    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Тип 1'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Створити документ' }));

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ documentTypeId: 'type-1' })));
    await closeModalMotion();
    expect(screen.getByLabelText('Обраний документ-підстава').textContent).toBe('document-created-1');
    expect(screen.getByTitle('Тип 1 без номера від без дати')).toBeTruthy();
  });

  it('drops a locally created document from the field once its type is no longer allowed', async () => {
    // Catches a production change that keeps a document created under one operation type
    // selectable after the user switches to an operation type that does not allow that type — the
    // posting would refuse it, but the field would still offer it (mirrors the modal's own
    // narrowing, tested above under "decision 22", but for the merged `createdEntries` list).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ok({ items: [], total: 0, limit: 50, offset: 0 }));
    const create = vi.fn(async () => ok({ document: createdDocument, warnings: [] }));
    installDocumentsApi(list, {
      create,
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeSimple])),
        listStatuses: vi.fn(async () => ok(statusForSimple)),
      },
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <BasisField allowedDocumentTypeIds={['type-1']} />
      </QueryClientProvider>,
    );
    await screen.findByText('Документів цього типу ще немає');

    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Тип 1'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Створити документ' }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    await closeModalMotion();
    expect(screen.getByTitle('Тип 1 без номера від без дати')).toBeTruthy();

    rerender(
      <QueryClientProvider client={client}>
        <BasisField allowedDocumentTypeIds={['type-2']} />
      </QueryClientProvider>,
    );
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith({ query: '', documentTypeIds: ['type-2'], limit: 50, offset: 0 }));

    // The closed field's own display keeps showing the previously chosen value's cached label —
    // that is `rc-select`'s own display cache for the current value, unrelated to this fix — so
    // the meaningful check is the dropdown's actual option list, not that cached display text.
    await userEvent.click(screen.getByRole('combobox', { name: 'Документ-підстава' }));
    expect(screen.queryByRole('option', { name: 'Тип 1 без номера від без дати' })).toBeNull();
    expect(await screen.findByText('Документів цього типу ще немає')).toBeTruthy();
  });

  it('offers only the operation type\'s allowed document types inside the creation modal', async () => {
    // Catches a production change that offers a basis type the posting would then refuse
    // (decision 22).
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ok({ items: [], total: 0, limit: 50, offset: 0 }));
    installDocumentsApi(list, {
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeSimple, documentTypeOther])),
        listStatuses: vi.fn(async () => ok(statusForSimple)),
      },
    });

    renderField(['type-1']);
    await screen.findByText('Документів цього типу ще немає');

    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Тип документа' }));

    expect(await screen.findByTitle('Тип 1')).toBeTruthy();
    expect(screen.queryByTitle('Тип 2')).toBeNull();
  });

  it('offers no creation action when the operation type allows no document type at all', async () => {
    // §8.7: nothing could be created that the posting would accept, so no create action is shown
    // next to the existing "no allowed types" sentence.
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ok({ items: [], total: 0, limit: 50, offset: 0 }));
    installDocumentsApi(list);

    renderField([]);

    expect(
      await screen.findByText('Для цього типу операції не налаштовано допустимих типів документів'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Створити документ' })).toBeNull();
  });

  it('offers no creation action when the field itself is disabled', async () => {
    // Catches a production change that lets a locked field still open a modal that creates and
    // selects a document — the one effect `disabled` exists to prevent.
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ok({ items: [], total: 0, limit: 50, offset: 0 }));
    installDocumentsApi(list, {
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeSimple])),
        listStatuses: vi.fn(async () => ok(statusForSimple)),
      },
    });

    renderField(['type-1'], { disabled: true });
    await screen.findByText('Документів цього типу ще немає');

    expect(screen.queryByRole('button', { name: 'Створити документ' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the modal open with the entered number when the save is refused', async () => {
    // §9, mirroring ReferenceSelect: a refusal keeps the modal open with what the user entered.
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ok({ items: [], total: 0, limit: 50, offset: 0 }));
    const create = vi.fn(async () => ({
      ok: false as const,
      error: {
        code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE' as const,
        message: 'Цей статус недоступний для обраного типу документа',
      },
    }));
    installDocumentsApi(list, {
      create,
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeNumberRequired])),
        listStatuses: vi.fn(async () => ok(statusForNumberRequired)),
      },
    });

    renderField(['type-num']);
    await screen.findByText('Документів цього типу ще немає');

    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Акт списання'));
    await userEvent.type(await screen.findByLabelText('Номер документа'), 'НК-77');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Створити документ' }));

    expect(await screen.findByText('Цей статус недоступний для обраного типу документа')).toBeTruthy();
    expect((screen.getByLabelText('Номер документа') as HTMLInputElement).value).toBe('НК-77');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('shows a duplicate warning inside the modal without closing it automatically', async () => {
    // Same rule as the main creation screen: a possible duplicate is reported after saving and
    // does not close the modal on its own — the user chooses the created document explicitly.
    const list = vi.fn(async (): Promise<Result<PageDto<DocumentDto>>> =>
      ok({ items: [], total: 0, limit: 50, offset: 0 }));
    const create = vi.fn(async () => ok({
      document: createdDocument,
      warnings: [{ code: 'POSSIBLE_DUPLICATE_DOCUMENT' as const, message: 'Можливий дублікат документа' as const }],
    }));
    installDocumentsApi(list, {
      create,
      documentTypes: {
        list: vi.fn(async () => ok([documentTypeSimple])),
        listStatuses: vi.fn(async () => ok(statusForSimple)),
      },
    });

    renderField(['type-1']);
    await screen.findByText('Документів цього типу ще немає');

    await userEvent.click(screen.getByRole('button', { name: 'Створити документ' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Тип документа' }));
    await userEvent.click(await screen.findByTitle('Тип 1'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Створити документ' }));

    expect(await screen.findByText('Можливий дублікат документа')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByLabelText('Обраний документ-підстава').textContent).toBe('');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Обрати цей документ' }));

    await closeModalMotion();
    expect(screen.getByLabelText('Обраний документ-підстава').textContent).toBe('document-created-1');
  });
});
