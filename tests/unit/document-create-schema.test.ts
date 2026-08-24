import { describe, expect, it } from 'vitest';
import {
  buildDocumentCreateSchema,
  documentCreateDefaults,
  documentCreateValuesToRequest,
} from '../../src/features/documents/model/document-create-schema';
import { documentFormValuesToRequest } from '../../src/features/documents/model/document-form-schema';
import type { DocumentTypeDto } from '../../src/shared/contracts';

function documentType(requirements: Partial<DocumentTypeDto> = {}): DocumentTypeDto {
  return {
    id: 'type-1', name: 'Накладна', causesMovement: true,
    requiresNumber: false, requiresDocumentDate: false, requiresRegister: false, requiresRegisterEntryNumber: false,
    isActive: true, updatedAt: '2026-08-15T10:00:00.000Z',
    ...requirements,
  };
}

const emptyForm = {
  documentTypeId: 'type-1', number: '', documentDate: '',
  registerId: '', registerEntryNumber: '', registeredOn: '', note: '', statusId: '',
};

describe('document create schema', () => {
  it('requires a document number when the type requires it, and accepts a blank one otherwise', () => {
    // Catches a production change that stops reading the requirement off the type before creation.
    const requiredSchema = buildDocumentCreateSchema(documentType({ requiresNumber: true }));
    const optionalSchema = buildDocumentCreateSchema(documentType({ requiresNumber: false }));

    const requiredParsed = requiredSchema.safeParse(emptyForm);
    const optionalParsed = optionalSchema.safeParse(emptyForm);

    expect(requiredParsed.success).toBe(false);
    expect(requiredParsed.error?.issues[0]?.message).toBe('Вкажіть номер документа');
    expect(optionalParsed.success).toBe(true);
  });

  it('turns blank optional text into null, not an empty string', () => {
    // Catches a production change that sends '' where the IPC contract expects null (§6.1).
    const schema = buildDocumentCreateSchema(documentType());

    const parsed = schema.parse({ ...emptyForm, note: '  ' });

    expect(parsed.note).toBeNull();
    expect(parsed.registerId).toBeNull();
  });

  it('rejects an empty documentTypeId', () => {
    // Catches a production change that lets the create form submit without a chosen type.
    const schema = buildDocumentCreateSchema(documentType());

    const parsed = schema.safeParse({ ...emptyForm, documentTypeId: '' });

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.some((issue) => issue.message === 'Оберіть тип документа')).toBe(true);
  });

  it('maps parsed values onto the create request, with the given status and isSigned false', () => {
    // Catches a production change that reads the status off the form instead of the caller, or
    // resurrects the signature flag on the creation path (§5.3).
    const values = {
      documentTypeId: 'type-1', number: 'НК-42', documentDate: '2026-08-14',
      registerId: null, registerEntryNumber: null, registeredOn: null, note: null,
    };

    const request = documentCreateValuesToRequest(values, 'status-2');

    expect(request).toEqual({
      ...documentFormValuesToRequest(values),
      statusId: 'status-2',
      isSigned: false,
    });
  });

  it('gives empty fields and no chosen status as defaults', () => {
    // Catches a production change that pre-selects a status the user never chose.
    const defaults = documentCreateDefaults();

    expect(defaults).toEqual({
      documentTypeId: '', number: '', documentDate: '',
      registerId: '', registerEntryNumber: '', registeredOn: '', note: '', statusId: '',
    });
  });

  it('requires no requisite before a type is chosen, but still rejects an empty documentTypeId', () => {
    // Catches a production change that requires a requisite before the type that governs it is known (§5.2).
    const schema = buildDocumentCreateSchema(null);

    const withType = schema.safeParse(emptyForm);
    const withoutType = schema.safeParse({ ...emptyForm, documentTypeId: '' });

    expect(withType.success).toBe(true);
    expect(withoutType.success).toBe(false);
    expect(withoutType.error?.issues.map((issue) => issue.message)).toEqual(['Оберіть тип документа']);
  });
});
