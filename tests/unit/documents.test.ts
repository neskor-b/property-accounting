import { describe, expect, it, vi } from 'vitest';
import { validateDocumentInput, type DocumentInput } from '../../src/domain/documents/documents';
import type { DocumentTypeRequirements } from '../../src/domain/document-types/document-types';
import { ok } from '../../src/domain/result';
import { DocumentCommands } from '../../src/application/documents/document-commands';
import { DocumentQueries } from '../../src/application/documents/document-queries';
import type {
  DocumentListQuery,
  DocumentReader,
  DocumentWriter,
} from '../../src/application/documents/ports';
import type { DocumentTypeQuery } from '../../src/application/document-types/ports';
import type { TransactionRunner } from '../../src/application/transaction-runner';
import type { DocumentDto } from '../../src/shared/documents/contract';

const everythingRequired: DocumentTypeRequirements = {
  requiresNumber: true,
  requiresDocumentDate: true,
  requiresRegister: true,
  requiresRegisterEntryNumber: true,
};

const nothingRequired: DocumentTypeRequirements = {
  requiresNumber: false,
  requiresDocumentDate: false,
  requiresRegister: false,
  requiresRegisterEntryNumber: false,
};

function input(overrides: Partial<DocumentInput> = {}): DocumentInput {
  return {
    documentTypeId: 'demand-invoice',
    number: '17',
    documentDate: '2026-08-14',
    statusId: 'drafted',
    registerId: 'register-outgoing',
    registerEntryNumber: '17/б',
    registeredOn: '2026-08-14',
    isSigned: false,
    note: null,
    ...overrides,
  };
}

describe('document requisites', () => {
  it('accepts a fully filled document', () => {
    expect(validateDocumentInput(input(), everythingRequired).ok).toBe(true);
  });

  it('normalizes blank optional text to null', () => {
    const result = validateDocumentInput(
      input({ note: '   ', registerId: null, registerEntryNumber: null, registeredOn: null }),
      nothingRequired,
    );
    expect(result).toMatchObject({ ok: true, value: { note: null, registerId: null } });
  });

  it('requires the number only when the type requires it', () => {
    expect(validateDocumentInput(input({ number: null }), everythingRequired)).toEqual({
      ok: false,
      error: { code: 'DOCUMENT_NUMBER_REQUIRED', message: 'Номер документа є обов’язковим' },
    });
    expect(validateDocumentInput(input({ number: null }), nothingRequired).ok).toBe(true);
  });

  it('requires the document date only when the type requires it', () => {
    expect(validateDocumentInput(input({ documentDate: null }), everythingRequired)).toEqual({
      ok: false,
      error: { code: 'DOCUMENT_DATE_REQUIRED', message: 'Дата документа є обов’язковою' },
    });
    expect(validateDocumentInput(input({ documentDate: null }), nothingRequired).ok).toBe(true);
  });

  it('requires the register and the entry number when the type requires them', () => {
    expect(validateDocumentInput(input({ registerId: null }), everythingRequired)).toEqual({
      ok: false,
      error: { code: 'DOCUMENT_REGISTER_REQUIRED', message: 'Журнал реєстрації є обов’язковим' },
    });
    expect(validateDocumentInput(input({ registerEntryNumber: '  ' }), everythingRequired)).toEqual(
      {
        ok: false,
        error: {
          code: 'DOCUMENT_REGISTER_ENTRY_REQUIRED',
          message: 'Номер запису в журналі є обов’язковим',
        },
      },
    );
  });

  it('still rejects a malformed date even when the date is optional', () => {
    expect(validateDocumentInput(input({ documentDate: '14.08.2026' }), nothingRequired)).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_DATE_INVALID',
        message: 'Дата документа має бути календарною датою у форматі YYYY-MM-DD',
      },
    });
  });

  it('still rejects a malformed registration date', () => {
    expect(validateDocumentInput(input({ registeredOn: '2026-13-01' }), nothingRequired)).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_REGISTRATION_DATE_INVALID',
        message: 'Дата реєстрації має бути календарною датою у форматі YYYY-MM-DD',
      },
    });
  });
});

describe('DocumentQueries.list — normalizeSearch', () => {
  it('deduplicates the identifier filter and keeps an empty one empty', async () => {
    const requests: DocumentListQuery[] = [];
    const reader: DocumentReader = {
      list: (query) => {
        requests.push(query);
        return ok({ items: [], total: 0, limit: query.limit, offset: query.offset });
      },
      getCard: () => ok(null),
    };
    const queries = new DocumentQueries(reader);

    await queries.list({ query: '', ids: ['document-a', 'document-a'] });
    await queries.list({ query: '', ids: [] });
    await queries.list({ query: '' });

    expect(requests[0]?.ids).toEqual(['document-a']);
    expect(requests[1]?.ids).toEqual([]);
    expect(requests[2]?.ids).toBeUndefined();
  });

  it('clamps the page bounds', async () => {
    const requests: DocumentListQuery[] = [];
    const queries = new DocumentQueries({
      list: (query) => {
        requests.push(query);
        return ok({ items: [], total: 0, limit: query.limit, offset: query.offset });
      },
      getCard: () => ok(null),
    });

    await queries.list({ query: ' x ', limit: 200, offset: 0 });
    await queries.list({ query: '' });

    expect(requests.map(({ query, limit, offset }) => [query, limit, offset])).toEqual([
      ['x', 200, 0],
      ['', 50, 0],
    ]);
  });
});

const storedDocument: DocumentDto = {
  id: 'document',
  documentTypeId: 'invoice',
  documentTypeName: 'Накладна',
  number: '1',
  documentDate: '2026-09-28',
  statusId: 'drafted',
  statusName: 'Оформлено',
  registerId: 'register-old',
  registerName: 'Журнал',
  registerEntryNumber: null,
  registeredOn: null,
  isSigned: false,
  note: null,
  createdAt: '2026-09-28',
  updatedAt: '2026-09-28',
  tags: [],
};

type WriterOverrides = {
  readonly document?: DocumentDto | null;
  readonly operationCount?: number;
  readonly register?: { readonly isActive: boolean } | null;
  readonly statusAllowed?: boolean;
  readonly statusActivity?: { readonly typeActive: boolean; readonly statusActive: boolean };
  readonly duplicate?: boolean;
  readonly linked?: boolean;
};

function setup(overrides: WriterOverrides = {}) {
  const document = overrides.document === undefined ? storedDocument : overrides.document;
  const writer = {
    find: vi.fn(() => document),
    findRegister: vi.fn(() => (overrides.register === undefined ? null : overrides.register)),
    findStatusRoute: vi.fn(() =>
      overrides.statusAllowed === false
        ? null
        : (overrides.statusActivity ?? { typeActive: true, statusActive: true }),
    ),
    hasDuplicate: vi.fn(() => overrides.duplicate ?? false),
    countReferencingOperations: vi.fn(() => overrides.operationCount ?? 0),
    isLinked: vi.fn(() => overrides.linked ?? false),
    insert: vi.fn(),
    update: vi.fn(),
    setStatus: vi.fn(),
    setSigned: vi.fn(),
    delete: vi.fn(),
    link: vi.fn(),
    unlink: vi.fn(),
  } satisfies DocumentWriter<string>;
  const transactions: TransactionRunner<string> = {
    run: async ({ work }) => work('transaction'),
  };
  const documentTypes: DocumentTypeQuery = {
    find: () =>
      ok({
        id: 'invoice',
        name: 'Накладна',
        causesMovement: true,
        ...nothingRequired,
        isActive: true,
        updatedAt: '2026-09-28',
      }),
    findByDocument: () => {
      throw new Error('not used');
    },
  };
  const commands = new DocumentCommands(transactions, writer, documentTypes, {
    createId: () => 'new-document',
  });
  return { commands, writer };
}

const details = {
  documentTypeId: 'invoice',
  number: '1',
  documentDate: '2026-09-28',
  registerId: null,
  registerEntryNumber: null,
  registeredOn: null,
  note: null,
};

describe('DocumentCommands.delete', () => {
  it('deletes an existing document without operations', async () => {
    const { commands, writer } = setup();
    expect(await commands.delete({ id: 'document' })).toEqual({ ok: true, value: undefined });
    expect(writer.delete).toHaveBeenCalledExactlyOnceWith('transaction', { id: 'document' });
  });

  it.each([1, 2])(
    'refuses deletion with %i referencing operations, including drafts',
    async (operationCount) => {
      const { commands, writer } = setup({ operationCount });
      expect(await commands.delete({ id: 'document' })).toMatchObject({
        ok: false,
        error: { code: 'DOCUMENT_HAS_OPERATIONS', operationCount },
      });
      expect(writer.delete).not.toHaveBeenCalled();
    },
  );

  it('reports a missing document without attempting deletion', async () => {
    const { commands, writer } = setup({ document: null });
    expect(await commands.delete({ id: 'missing' })).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'DOCUMENT', recordId: 'missing' },
    });
    expect(writer.countReferencingOperations).not.toHaveBeenCalled();
    expect(writer.delete).not.toHaveBeenCalled();
  });
});

describe('DocumentCommands register check (decision 4)', () => {
  it('refuses a newly chosen deactivated register', async () => {
    const { commands, writer } = setup({ register: { isActive: false } });
    const result = await commands.update({
      id: 'document',
      request: { ...details, registerId: 'register-new' },
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'REFERENCE_INACTIVE', referenceId: 'register-new' },
    });
    expect(writer.update).not.toHaveBeenCalled();
  });

  it('refuses a newly chosen register that does not exist', async () => {
    const { commands } = setup({ register: null });
    expect(
      await commands.update({
        id: 'document',
        request: { ...details, registerId: 'register-new' },
      }),
    ).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'DOCUMENT_REGISTER' },
    });
  });

  it('keeps the register the document already has even if it was deactivated since', async () => {
    const { commands, writer } = setup({ register: { isActive: false } });
    const result = await commands.update({
      id: 'document',
      request: { ...details, registerId: 'register-old' },
    });
    expect(result.ok).toBe(true);
    expect(writer.findRegister).not.toHaveBeenCalled();
    expect(writer.update).toHaveBeenCalledOnce();
  });
});

describe('DocumentCommands status and duplicates', () => {
  it('retains an inactive status while editing unrelated requisites', async () => {
    const { commands, writer } = setup({
      statusActivity: { typeActive: true, statusActive: false },
    });
    expect(await commands.update({ id: 'document', request: details })).toMatchObject({ ok: true });
    expect(writer.update).toHaveBeenCalledOnce();
  });
  it('refuses a newly selected inactive status before writing', async () => {
    const { commands, writer } = setup({
      statusActivity: { typeActive: true, statusActive: false },
    });
    expect(await commands.setStatus({ id: 'document', statusId: 'closed' })).toMatchObject({
      ok: false,
      error: { code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE' },
    });
    expect(writer.setStatus).not.toHaveBeenCalled();
  });
  it('refuses an inactive type even when retaining its status', async () => {
    const { commands, writer } = setup({
      statusActivity: { typeActive: false, statusActive: false },
    });
    expect(await commands.update({ id: 'document', request: details })).toMatchObject({
      ok: false,
      error: { code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE' },
    });
    expect(writer.update).not.toHaveBeenCalled();
  });

  it('refuses a status outside the type route before writing', async () => {
    const { commands, writer } = setup({ statusAllowed: false });
    expect(
      await commands.create({ ...details, statusId: 'closed', isSigned: false }),
    ).toMatchObject({ ok: false, error: { code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE' } });
    expect(writer.insert).not.toHaveBeenCalled();
  });

  it('saves a likely duplicate with a warning', async () => {
    const { commands, writer } = setup({ duplicate: true });
    const result = await commands.create({ ...details, statusId: 'drafted', isSigned: false });
    expect(result).toMatchObject({
      ok: true,
      value: { warnings: [{ code: 'POSSIBLE_DUPLICATE_DOCUMENT' }] },
    });
    expect(writer.insert).toHaveBeenCalledOnce();
  });

  it('refuses a blank status without touching the writer', async () => {
    const { commands, writer } = setup();
    expect(await commands.setStatus({ id: 'document', statusId: '  ' })).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_STATUS_REQUIRED' },
    });
    expect(writer.find).not.toHaveBeenCalled();
  });
});

describe('DocumentCommands links', () => {
  const pair = { sourceDocumentId: 'a', targetDocumentId: 'b' };

  it('refuses linking a document to itself', async () => {
    const { commands, writer } = setup();
    expect(await commands.link({ sourceDocumentId: 'a', targetDocumentId: 'a' })).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_LINK_INVALID' },
    });
    expect(writer.link).not.toHaveBeenCalled();
  });

  it('refuses a pair that is already linked', async () => {
    const { commands, writer } = setup({ linked: true });
    expect(await commands.link(pair)).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_ALREADY_LINKED' },
    });
    expect(writer.link).not.toHaveBeenCalled();
  });

  it('refuses linking when either document is missing', async () => {
    const { commands, writer } = setup({ document: null });
    expect(await commands.link(pair)).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_NOT_FOUND', recordId: 'a' },
    });
    expect(await commands.unlink(pair)).toMatchObject({ ok: false });
    expect(writer.link).not.toHaveBeenCalled();
    expect(writer.unlink).not.toHaveBeenCalled();
  });
});
