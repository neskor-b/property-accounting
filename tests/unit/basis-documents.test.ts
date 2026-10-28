import { describe, expect, it } from 'vitest';
import {
  checkBasisDocumentShape,
  checkBasisDocumentsForPosting,
  type ChosenBasisDocument,
} from '../../src/domain/operations/basis-documents';

function chosen(documentTypeId: string, overrides: Partial<ChosenBasisDocument> = {}): ChosenBasisDocument {
  return {
    documentId: `doc-${documentTypeId}`,
    documentTypeId,
    documentTypeCanBeBasis: true,
    ...overrides,
  };
}

describe('basis documents rule', () => {
  it('accepts no documents when nothing is required', () => {
    expect(checkBasisDocumentsForPosting({ requirements: [], documents: [] })).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it('refuses two documents of one type, also for a draft', () => {
    const result = checkBasisDocumentShape([chosen('A'), chosen('A', { documentId: 'second' })]);
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'BASIS_DOCUMENT_TYPE_DUPLICATE', documentTypeId: 'A' },
    });
  });

  it('lists every missing required type in requirement order', () => {
    const result = checkBasisDocumentsForPosting({
      requirements: [
        { documentTypeId: 'A', required: true },
        { documentTypeId: 'B', required: false },
        { documentTypeId: 'C', required: true },
      ],
      documents: [chosen('B')],
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'BASIS_DOCUMENT_REQUIRED', documentTypeIds: ['A', 'C'] },
    });
  });

  it('refuses a document whose type cannot be a basis before checking the list', () => {
    const result = checkBasisDocumentsForPosting({
      requirements: [],
      documents: [chosen('A', { documentTypeCanBeBasis: false })],
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT', documentTypeId: 'A' },
    });
  });

  it('refuses a document of a type outside the list', () => {
    const result = checkBasisDocumentsForPosting({
      requirements: [{ documentTypeId: 'A', required: false }],
      documents: [chosen('Z')],
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED', documentTypeId: 'Z' },
    });
  });

  it('accepts required and optional documents together', () => {
    const result = checkBasisDocumentsForPosting({
      requirements: [
        { documentTypeId: 'A', required: true },
        { documentTypeId: 'B', required: false },
      ],
      documents: [chosen('B'), chosen('A')],
    });
    expect(result.ok).toBe(true);
  });
});
