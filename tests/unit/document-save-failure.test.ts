import { describe, expect, it } from 'vitest';
import { documentSaveFailureField } from '../../src/features/documents/model/document-save-failure';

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
});
