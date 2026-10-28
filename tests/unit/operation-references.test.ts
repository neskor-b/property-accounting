import { describe, expect, it } from 'vitest';
import type {
  OperationRecord,
  OperationReferenceKind,
  ReferenceState,
} from '../../src/application/operations/ports';
import { checkOperationReferences } from '../../src/application/operations/operation-references';
import type { OperationDraft } from '../../src/domain/operations/operations';

type Reference = { readonly kind: OperationReferenceKind; readonly id: string };

const draft: OperationDraft = {
  operationTypeId: 'issue-to-unit',
  state: 'POSTED',
  operationDate: '2026-08-13',
  note: null,
  basisDocumentIds: ['transfer-document'],
  source: { locationId: 'warehouse', personId: null },
  destination: { locationId: 'unit-a', personId: 'person-a' },
  lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
};

const previous: OperationRecord = {
  id: 'operation-1',
  operationTypeId: draft.operationTypeId,
  primitive: 'TRANSFER',
  state: 'POSTED',
  operationDate: draft.operationDate,
  note: null,
  basisDocumentIds: draft.basisDocumentIds,
  source: draft.source,
  destination: draft.destination,
  lines: draft.lines,
  editedAt: null,
  createdAt: '2026-08-13T10:00:00.000Z',
  updatedAt: '2026-08-13T10:00:00.000Z',
};

/** Every reference is active except the ones listed; records which references were asked about. */
function states(overrides: Readonly<Record<string, ReferenceState>>) {
  const asked: Reference[] = [];
  return {
    asked,
    state: (reference: Reference): ReferenceState => {
      asked.push(reference);
      return overrides[`${reference.kind}:${reference.id}`] ?? 'ACTIVE';
    },
  };
}

describe('checkOperationReferences', () => {
  it('refuses a newly chosen inactive location', () => {
    const { state } = states({ 'LOCATION:unit-a': 'INACTIVE' });

    expect(checkOperationReferences({ state, draft, previous: null })).toEqual({
      ok: false,
      error: {
        code: 'REFERENCE_INACTIVE',
        message: 'Місце зберігання деактивовано',
        referenceType: 'LOCATION',
        referenceId: 'unit-a',
      },
    });
  });

  it('accepts a retained location deactivated since', () => {
    const { state } = states({ 'LOCATION:unit-a': 'INACTIVE' });

    expect(previous.destination?.locationId).toBe(draft.destination?.locationId);
    expect(
      checkOperationReferences({ state, draft: { ...draft, note: 'Змінено' }, previous }),
    ).toEqual({ ok: true, value: undefined });
  });

  it('refuses a missing inventory item', () => {
    const { state } = states({ 'INVENTORY_ITEM:inventory-a': 'MISSING' });

    expect(checkOperationReferences({ state, draft, previous })).toEqual({
      ok: false,
      error: {
        code: 'REFERENCE_NOT_FOUND',
        message: 'Пов’язаний запис не знайдено',
        referenceType: 'INVENTORY_ITEM',
        referenceId: 'inventory-a',
      },
    });
  });

  it('refuses a missing document but ignores its activity', () => {
    const missing = states({ 'DOCUMENT:transfer-document': 'MISSING' });
    const inactive = states({ 'DOCUMENT:transfer-document': 'INACTIVE' });

    expect(checkOperationReferences({ state: missing.state, draft, previous: null })).toEqual({
      ok: false,
      error: {
        code: 'REFERENCE_NOT_FOUND',
        message: 'Пов’язаний запис не знайдено',
        referenceType: 'DOCUMENT',
        referenceId: 'transfer-document',
      },
    });
    expect(checkOperationReferences({ state: inactive.state, draft, previous: null })).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it('checks every basis document after the holders, in identifier order', () => {
    const { state, asked } = states({
      'DOCUMENT:act-b': 'MISSING',
      'DOCUMENT:act-c': 'MISSING',
    });

    expect(
      checkOperationReferences({
        state,
        draft: { ...draft, basisDocumentIds: ['act-c', 'act-a', 'act-b'] },
        previous: null,
      }),
    ).toMatchObject({ ok: false, error: { referenceType: 'DOCUMENT', referenceId: 'act-b' } });
    expect(asked.map((reference) => `${reference.kind}:${reference.id}`)).toEqual([
      'INVENTORY_ITEM:inventory-a',
      'LOCATION:warehouse',
      'LOCATION:unit-a',
      'RESPONSIBLE_PERSON:person-a',
      'DOCUMENT:act-a',
      'DOCUMENT:act-b',
    ]);
  });
});
