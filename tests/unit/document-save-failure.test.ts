import { describe, expect, it } from 'vitest';
import { documentCreateSaveFailureField, documentSaveFailureField } from '../../src/features/documents/model/document-save-failure';

describe('documentSaveFailureField', () => {
  it('points a missing number at the number field', () => {
    // Catches a production change that reports a type-required field as a footer alert (§9).
    expect(documentSaveFailureField('DOCUMENT_NUMBER_REQUIRED')).toBe('number');
  });

  it('points an invalid document date at the date field', () => {
    // Catches a production change that confuses the document date with the registration date.
    expect(documentSaveFailureField('DOCUMENT_DATE_INVALID')).toBe('documentDate');
  });

  it('points an invalid registration date at the registration date field', () => {
    // Catches the same confusion in the other direction.
    expect(documentSaveFailureField('DOCUMENT_REGISTRATION_DATE_INVALID')).toBe('registeredOn');
  });

  it('points a deactivated catalog entry at the register field', () => {
    // Catches a production change that leaves REFERENCE_INACTIVE unplaced on the document form.
    expect(documentSaveFailureField('REFERENCE_INACTIVE')).toBe('registerId');
  });

  it('leaves an unknown code to the general alert', () => {
    // Catches a production change that guesses a field for a storage failure.
    expect(documentSaveFailureField('STORAGE_FAILURE')).toBeNull();
  });

  it('leaves a status refusal to the general alert (the requisites form does not carry status)', () => {
    // Catches a production change that tries to place STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE
    // on the requisites form, where status does not exist.
    expect(documentSaveFailureField('STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE')).toBeNull();
  });
});

describe('documentCreateSaveFailureField', () => {
  it('points a status refusal at the status field', () => {
    // Catches a production change that reports a status refusal as a footer alert (§9).
    expect(documentCreateSaveFailureField('STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE')).toBe('statusId');
  });

  it('points a missing type at the type field', () => {
    // Catches a production change that reports a type refusal as a footer alert.
    expect(documentCreateSaveFailureField('DOCUMENT_TYPE_NOT_FOUND')).toBe('documentTypeId');
  });

  it('inherits the requisites mappings from the edit form', () => {
    // The creation form carries all the requisites fields, so it reuses the entire existing
    // mapping; DOCUMENT_NUMBER_REQUIRED maps to 'number' here just as it does in the edit form.
    expect(documentCreateSaveFailureField('DOCUMENT_NUMBER_REQUIRED')).toBe('number');
  });
});
