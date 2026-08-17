import { describe, expect, it } from 'vitest';
import {
  buildDocumentFormSchema,
  documentFormDefaults,
  documentFormValuesToRequest,
} from '../../src/features/documents/model/document-form-schema';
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
  documentTypeId: 'type-1', number: '', documentDate: '', statusId: 'status-1',
  registerName: '', registerEntryNumber: '', registeredOn: '', isSigned: false, note: '',
};

describe('document form schema', () => {
  it('requires exactly the requisites the document type marks as required', () => {
    // Catches a production change that hard-codes required requisites instead of reading them from configuration.
    const schema = buildDocumentFormSchema(documentType({
      requiresNumber: true, requiresDocumentDate: true, requiresRegister: true, requiresRegisterEntryNumber: true,
    }));

    const parsed = schema.safeParse(emptyForm);

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((issue) => issue.message).sort()).toEqual([
      'Вкажіть дату документа',
      'Вкажіть журнал реєстрації',
      'Вкажіть номер документа',
      'Вкажіть номер запису в журналі',
    ].sort());
  });

  it('accepts an empty form when the type requires nothing and turns blanks into null', () => {
    // Catches a production change that sends empty strings where the IPC contract expects null.
    const schema = buildDocumentFormSchema(documentType());

    const parsed = schema.parse({ ...emptyForm, note: '  ' });

    expect(parsed).toEqual({
      documentTypeId: 'type-1', number: null, documentDate: null, statusId: 'status-1',
      registerName: null, registerEntryNumber: null, registeredOn: null, isSigned: false, note: null,
    });
  });

  it('rejects whitespace as a value for a required requisite', () => {
    // Catches a production change that accepts spaces as a document number and stores a blank requisite.
    const schema = buildDocumentFormSchema(documentType({ requiresNumber: true }));

    const parsed = schema.safeParse({ ...emptyForm, number: '   ' });

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe('Вкажіть номер документа');
  });

  it('trims stored values and rejects a malformed date', () => {
    // Catches a production change that forwards untrimmed text or a free-form date to the IPC boundary.
    const schema = buildDocumentFormSchema(documentType({ requiresNumber: true, requiresDocumentDate: true }));

    const parsed = schema.parse({ ...emptyForm, number: ' НК-42 ', documentDate: '2026-08-14' });
    const malformed = schema.safeParse({ ...emptyForm, number: 'НК-42', documentDate: '14.08.2026' });

    expect(parsed.number).toBe('НК-42');
    expect(malformed.success).toBe(false);
    expect(malformed.error?.issues[0]?.message).toBe('Вкажіть дату у форматі РРРР-ММ-ДД');
  });

  it('fills the form from an existing document and keeps nulls as empty text', () => {
    // Catches a production change that renders "null" in an input or loses a saved requisite when editing.
    const defaults = documentFormDefaults({
      id: 'document-1', documentTypeId: 'type-1', documentTypeName: 'Накладна',
      number: 'НК-42', documentDate: '2026-08-14', statusId: 'status-2', statusName: 'Проведено',
      registerName: null, registerEntryNumber: null, registeredOn: null, isSigned: true, note: 'Примітка',
      createdAt: '2026-08-14T09:00:00.000Z', updatedAt: '2026-08-14T09:00:00.000Z',
    }, 'type-1');

    expect(defaults).toEqual({
      documentTypeId: 'type-1', number: 'НК-42', documentDate: '2026-08-14', statusId: 'status-2',
      registerName: '', registerEntryNumber: '', registeredOn: '', isSigned: true, note: 'Примітка',
    });
  });

  it('maps parsed values onto the create request shape', () => {
    // Catches a production change that sends a field the strict IPC schema does not declare.
    const request = documentFormValuesToRequest({
      documentTypeId: 'type-1', number: 'НК-42', documentDate: '2026-08-14', statusId: 'status-1',
      registerName: null, registerEntryNumber: null, registeredOn: null, isSigned: false, note: null,
    });

    expect(Object.keys(request).sort()).toEqual([
      'documentDate', 'documentTypeId', 'isSigned', 'note', 'number', 'registerEntryNumber', 'registerName', 'registeredOn', 'statusId',
    ]);
  });
});
