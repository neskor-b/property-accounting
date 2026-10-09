import { describe, expect, it } from 'vitest';
import { normalizeDocumentTypeName, validateStatusRoute } from '../../src/domain/document-types/document-types';

describe('document type name', () => {
  it('trims the name', () => {
    expect(normalizeDocumentTypeName('  Акт списання  ')).toEqual({
      ok: true,
      value: 'Акт списання',
    });
  });

  it('rejects a name that is empty after normalization', () => {
    expect(normalizeDocumentTypeName('   ')).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_TYPE_NAME_REQUIRED',
        message: 'Назва типу документа є обов’язковою',
      },
    });
  });
});

describe('status route', () => {
  it('keeps the given order', () => {
    expect(validateStatusRoute(['drafted', 'closed'])).toEqual({
      ok: true,
      value: ['drafted', 'closed'],
    });
  });

  it('rejects the same status twice', () => {
    expect(validateStatusRoute(['drafted', 'drafted'])).toEqual({
      ok: false,
      error: {
        code: 'DUPLICATE_STATUS_CONFIGURATION',
        message: 'Статус не можна додати до типу документа двічі',
      },
    });
  });

  it('rejects an empty route', () => {
    expect(validateStatusRoute([])).toEqual({
      ok: false,
      error: {
        code: 'STATUS_ROUTE_REQUIRED',
        message: 'Тип документа має мати щонайменше один статус',
      },
    });
  });
});
