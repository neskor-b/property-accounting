import { describe, expect, it } from 'vitest';
import { operationSaveFailureField } from '../../src/features/inventory/model/operation-save-failure';

describe('operationSaveFailureField', () => {
  it('points every basis-document refusal at the basis field', () => {
    // Catches a production change that leaves the user reading "this document is not allowed"
    // without saying which field fixes it (§9).
    expect(operationSaveFailureField('BASIS_DOCUMENT_REQUIRED')).toBe('documentId');
    expect(operationSaveFailureField('BASIS_DOCUMENT_TYPE_NOT_ALLOWED')).toBe('documentId');
    expect(operationSaveFailureField('DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT')).toBe('documentId');
    expect(operationSaveFailureField('DOCUMENT_NOT_FOUND')).toBe('documentId');
  });

  it('points quantity and destination refusals at their own fields', () => {
    // Catches a production change that hides a quantity refusal in the footer alert.
    expect(operationSaveFailureField('QUANTITY_NOT_POSITIVE')).toBe('quantity');
    expect(operationSaveFailureField('QUANTITY_TOO_LARGE')).toBe('quantity');
    expect(operationSaveFailureField('DESTINATION_REQUIRED')).toBe('locationId');
    expect(operationSaveFailureField('OPERATION_DATE_INVALID')).toBe('operationDate');
  });

  it('leaves an ambiguous refusal to the general alert', () => {
    // Catches a production change that guesses a field for a code that cannot name one:
    // PublicError carries {code, message} only, so REFERENCE_INACTIVE cannot say whether the
    // location or the responsible person is the deactivated one.
    expect(operationSaveFailureField('REFERENCE_INACTIVE')).toBeNull();
    expect(operationSaveFailureField('STORAGE_FAILURE')).toBeNull();
  });
});
