import { describe, expect, it } from 'vitest';
import type { OperationTypeDto } from '../../src/shared/contracts';
import {
  canPostInitialBalance,
  incomingOperationTypes,
} from '../../src/features/inventory/model/initial-balance-policy';

function operationType(overrides: Partial<OperationTypeDto> = {}): OperationTypeDto {
  return {
    id: 'type-1', name: 'Початковий залишок', primitive: 'INCOMING', basisDocumentRequired: false,
    allowedDocumentTypeIds: [], isActive: true, updatedAt: '2026-08-22T10:00:00.000Z', ...overrides,
  };
}

describe('incomingOperationTypes', () => {
  it('keeps only active types that bring property in', () => {
    // Catches a production change that offers a write-off as a way to put property on the books
    // (§8.2.1: active types with the INCOMING primitive).
    const types = [
      operationType(),
      operationType({ id: 'type-2', primitive: 'OUTGOING' }),
      operationType({ id: 'type-3', isActive: false }),
    ];

    expect(incomingOperationTypes(types).map(({ id }) => id)).toEqual(['type-1']);
  });
});

describe('canPostInitialBalance', () => {
  it('refuses to post a type that requires a basis document while none is chosen', () => {
    // Catches a production change that creates the card, then fails the posting for a reason the
    // screen already knew (decision 23 makes that state cheap, not free).
    expect(canPostInitialBalance({
      operationType: operationType({ basisDocumentRequired: true, allowedDocumentTypeIds: ['doc-type-1'] }),
      documentId: '',
    })).toBe(false);
    expect(canPostInitialBalance({
      operationType: operationType({ basisDocumentRequired: true, allowedDocumentTypeIds: ['doc-type-1'] }),
      documentId: 'document-1',
    })).toBe(true);
  });

  it('refuses a type that requires a basis but allows no document type at all', () => {
    // Catches a production change that offers "save and post" for a configuration where posting
    // can never succeed (§5.1).
    expect(canPostInitialBalance({
      operationType: operationType({ basisDocumentRequired: true, allowedDocumentTypeIds: [] }),
      documentId: '',
    })).toBe(false);
  });

  it('allows posting without a document when the type does not require one', () => {
    // Catches a production change that makes every initial balance wait for a paper (§15.6).
    expect(canPostInitialBalance({ operationType: operationType(), documentId: '' })).toBe(true);
  });

  it('refuses while no type is chosen', () => {
    // Catches a production change that posts an operation with no type.
    expect(canPostInitialBalance({ operationType: null, documentId: '' })).toBe(false);
  });
});
