import { describe, expect, it } from 'vitest';
import {
  inventoryCardSearchParamsSchema,
  toInventoryCardTab,
} from '../../src/features/inventory/model/inventory-card-search-params';

describe('inventory card search params schema', () => {
  it('opens the requisites tab when the URL names no tab', () => {
    // Catches a production change that leaves the card with no active tab on a bare card URL.
    expect(inventoryCardSearchParamsSchema.parse({})).toEqual({ tab: 'edit' });
  });

  it('keeps a known tab from the URL', () => {
    // Catches a production change that ignores the restored tab and always reopens the requisites tab.
    expect(inventoryCardSearchParamsSchema.parse({ tab: 'history' })).toEqual({ tab: 'history' });
  });

  it('falls back to the requisites tab for an unknown tab name', () => {
    // Catches a production change that renders an empty card body for a hand-edited tab parameter.
    expect(inventoryCardSearchParamsSchema.parse({ tab: 'сміття' })).toEqual({ tab: 'edit' });
    expect(toInventoryCardTab('сміття')).toBe('edit');
  });
});
