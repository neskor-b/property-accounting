import { describe, expect, it } from 'vitest';
import { inventorySaveFailureField } from '../../src/features/inventory/model/inventory-save-failure';

describe('inventorySaveFailureField', () => {
  it('points a duplicate inventory number at the field that carries it', () => {
    // Catches a production change that reports a number conflict as a footer alert, leaving the
    // user to guess which of six fields to change (§9).
    expect(inventorySaveFailureField('ACTIVE_INVENTORY_NUMBER_EXISTS')).toBe('inventoryNumber');
  });

  it('points an invalid price at the price field', () => {
    // Catches a production change that drops INVENTORY_PRICE_INVALID from the mapping when the
    // backend adds a neighbouring code.
    expect(inventorySaveFailureField('INVENTORY_PRICE_INVALID')).toBe('unitPrice');
  });

  it('points a deactivated catalog entry at the book field', () => {
    // Catches a production change that leaves REFERENCE_INACTIVE unplaced, which is the one
    // failure a user cannot diagnose from the message alone — two catalogs could be meant.
    expect(inventorySaveFailureField('REFERENCE_INACTIVE')).toBe('bookId');
  });

  it('leaves an unknown code to the general alert', () => {
    // Catches a production change that guesses a field for a storage failure, attaching a
    // technical message to an innocent input.
    expect(inventorySaveFailureField('STORAGE_FAILURE')).toBeNull();
  });
});
