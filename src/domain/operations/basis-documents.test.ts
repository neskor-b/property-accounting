import { describe, expect, it } from 'vitest';
import { checkBasisDocumentsForPosting } from './basis-documents';

const groups = [{ id: 'transfer', name: 'Документ на передачу', documentTypeIds: ['a', 'b', 'c'] }];
const chosen = (documentTypeId: string) => ({
  documentId: `doc-${documentTypeId}`,
  documentTypeId,
  documentTypeCanBeBasis: true,
});

describe('alternative basis requirements', () => {
  it.each(['a', 'b', 'c'])(
    'accepts %s as the only alternative beside required and optional singles',
    (id) => {
      expect(
        checkBasisDocumentsForPosting({
          requirements: [
            { documentTypeId: 'd', required: true },
            { documentTypeId: 'e', required: false },
          ],
          groups,
          documents: [chosen(id), chosen('d')],
        }),
      ).toEqual({ ok: true, value: undefined });
    },
  );
  it('reports all missing groups by id and name', () => {
    const result = checkBasisDocumentsForPosting({
      requirements: [],
      groups: [...groups, { id: 'other', name: 'Наказ', documentTypeIds: ['d', 'e'] }],
      documents: [],
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'BASIS_DOCUMENT_GROUP_REQUIRED', basisGroupIds: ['transfer', 'other'] },
    });
    if (!result.ok) {
      expect(result.error.message).toContain('Документ на передачу');
      expect(result.error.message).toContain('Наказ');
    }
  });
  it('refuses two alternative documents with their types and group id', () => {
    expect(
      checkBasisDocumentsForPosting({
        requirements: [],
        groups,
        documents: [chosen('a'), chosen('b')],
      }),
    ).toMatchObject({
      ok: false,
      error: {
        code: 'BASIS_DOCUMENT_GROUP_MULTIPLE',
        basisGroupId: 'transfer',
        documentTypeIds: ['a', 'b'],
      },
    });
  });
  it('checks each group independently', () => {
    expect(
      checkBasisDocumentsForPosting({
        requirements: [],
        groups: [...groups, { id: 'other', name: 'Наказ', documentTypeIds: ['d', 'e'] }],
        documents: [chosen('b'), chosen('e')],
      }).ok,
    ).toBe(true);
  });
  it('refuses a removed member against current configuration', () => {
    expect(
      checkBasisDocumentsForPosting({ requirements: [], groups, documents: [chosen('old')] }),
    ).toMatchObject({
      ok: false,
      error: { code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED', documentTypeId: 'old' },
    });
  });
});
