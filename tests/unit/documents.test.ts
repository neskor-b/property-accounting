import { describe, expect, it, vi } from 'vitest';
import { validateDocumentInput, type DocumentInput } from '../../src/domain/documents';
import type { DocumentTypeRequirements } from '../../src/domain/document-types/document-types';
import type {
  DocumentCardDto,
  DocumentDto,
  DocumentRepository,
  DocumentSearch,
  Page,
} from '../../src/application/ports/catalog-repositories';
import type { ReferenceQuery } from '../../src/application/references/reference-query';
import { ManageDocuments } from '../../src/application/use-cases/documents/manage-documents';
import type { DocumentTypeQuery } from '../../src/application/document-types/ports';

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

describe('ManageDocuments.list — normalizeSearch', () => {
  it('deduplicates the identifier filter and keeps an empty one empty', async () => {
    const requests: DocumentSearch[] = [];
    const repository = {
      async list(query: DocumentSearch): Promise<Page<DocumentDto>> {
        requests.push(query);
        return { items: [], total: 0, limit: query.limit ?? 50, offset: query.offset ?? 0 };
      },
    } as unknown as DocumentRepository;
    const service = new ManageDocuments(
      repository,
      { get: async () => null } as unknown as DocumentTypeQuery,
      { get: async () => null } as unknown as ReferenceQuery,
    );

    await service.list({ query: '', ids: ['document-a', 'document-a'] });
    await service.list({ query: '', ids: [] });
    await service.list({ query: '' });

    expect(requests[0]?.ids).toEqual(['document-a']);
    expect(requests[1]?.ids).toEqual([]);
    expect(requests[2]?.ids).toBeUndefined();
  });
});

describe('ManageDocuments.delete', () => {
  function setup(operationCount: number, exists = true) {
    const card: DocumentCardDto = {
      ...input(),
      id: 'document',
      documentTypeName: 'Накладна',
      statusName: 'Оформлено',
      registerName: 'Журнал',
      createdAt: '2026-09-28',
      updatedAt: '2026-09-28',
      tags: [],
      linkedInventoryCount: 0,
      linkedDocuments: [],
      linkedOperations: [],
    };
    const repository = {
      getCard: vi.fn(async () => (exists ? card : null)),
      countReferencingOperations: vi.fn(async () => operationCount),
      delete: vi.fn(async () => ({ ok: true as const, value: undefined })),
    };
    const service = new ManageDocuments(
      repository as unknown as DocumentRepository,
      {} as DocumentTypeQuery,
      {} as ReferenceQuery,
    );
    return { service, repository };
  }

  it('deletes an existing document without operations', async () => {
    const { service, repository } = setup(0);
    expect(await service.delete('document')).toEqual({ ok: true, value: undefined });
    expect(repository.getCard).toHaveBeenCalledWith('document');
    expect(repository.countReferencingOperations).toHaveBeenCalledWith('document');
    expect(repository.delete).toHaveBeenCalledExactlyOnceWith('document');
  });

  it.each([1, 2])(
    'refuses deletion with %i referencing operations, including drafts',
    async (operationCount) => {
      const { service, repository } = setup(operationCount);
      expect(await service.delete('document')).toMatchObject({
        ok: false,
        error: { code: 'DOCUMENT_HAS_OPERATIONS', operationCount },
      });
      expect(repository.delete).not.toHaveBeenCalled();
    },
  );

  it('reports a missing document without attempting deletion', async () => {
    const { service, repository } = setup(0, false);
    expect(await service.delete('missing')).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'DOCUMENT', recordId: 'missing' },
    });
    expect(repository.countReferencingOperations).not.toHaveBeenCalled();
    expect(repository.delete).not.toHaveBeenCalled();
  });
});
