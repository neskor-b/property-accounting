import { personActionSearch } from '../../src/features/inventory/model/buildInventoryAllocationRows';
import { UNSELECTED_SHARE } from '../../src/features/operations/model/mechanism-sides';
import { buildOperationFormSchema } from '../../src/features/operations/model/operation-form-schema';
import { operationPostRequest } from '../../src/features/operations/model/operation-post-request';
import { describe, expect, it } from 'vitest';
import {
  initialOperationTypeId,
  operationTypesForPrimitive,
  resolveOperationPrimitive,
} from '../../src/features/operations/model/operation-type-scope';
import { operationFormValuesFromSearch } from '../../src/features/operations/model/operation-form-values';
import {
  shareActionSearch,
  type InventoryAllocationRow,
  type ShareAction,
} from '../../src/features/inventory/model/buildInventoryAllocationRows';

const types = [
  { id: 'transfer-a', primitive: 'TRANSFER' },
  { id: 'transfer-b', primitive: 'TRANSFER' },
  { id: 'outgoing', primitive: 'OUTGOING' },
] as const;

describe('contextual operation type selection', () => {
  it('keeps ordinary creation unrestricted', () => {
    expect(operationTypesForPrimitive(types, null)).toBe(types);
    expect(initialOperationTypeId(types, null)).toBe('');
    expect(initialOperationTypeId(types, null, 'transfer-b')).toBe('transfer-b');
  });
  it('requires an explicit choice between types of the same primitive', () => {
    expect(operationTypesForPrimitive(types, 'TRANSFER').map((type) => type.id)).toEqual([
      'transfer-a',
      'transfer-b',
    ]);
    expect(initialOperationTypeId(types, 'TRANSFER')).toBe('');
    expect(initialOperationTypeId(types, 'TRANSFER', 'transfer-b')).toBe('transfer-b');
  });
  it('selects a sole matching type and rejects mismatched URL types', () => {
    expect(initialOperationTypeId(types, 'OUTGOING')).toBe('outgoing');
    expect(initialOperationTypeId(types, 'OUTGOING', 'transfer-a')).toBe('outgoing');
    expect(initialOperationTypeId(types, 'TRANSFER', 'outgoing')).toBe('');
    expect(initialOperationTypeId(types, 'COMMISSION', 'outgoing')).toBe('');
    expect(operationTypesForPrimitive(types, 'COMMISSION')).toEqual([]);
  });
});

describe('operation primitive resolution', () => {
  it('falls back to the operation’s own deactivated type', () =>
    expect(
      resolveOperationPrimitive({
        types: [],
        operationTypeId: 't1',
        scope: null,
        currentType: { id: 't1', primitive: 'OUTGOING' },
      }),
    ).toBe('OUTGOING'));
  it('uses the scope when no type is chosen', () =>
    expect(
      resolveOperationPrimitive({
        types: [],
        operationTypeId: '',
        scope: 'COMMISSION',
        currentType: null,
      }),
    ).toBe('COMMISSION'));
});

const share: InventoryAllocationRow = {
  key: 'share',
  locationId: 'warehouse',
  locationName: 'Склад',
  personId: 'person',
  personName: 'Особа',
  serviceOperationId: 'launch',
  servedSince: '2026-10-01',
  serviceText: '',
  servicePeriodText: null,
  quantityMilli: 2500,
  valueMinor: 1000,
};
describe('allocation actions preserve source and exact share', () => {
  it.each<ShareAction>(['TRANSFER', 'OUTGOING', 'COMMISSION', 'DECOMMISSION'])(
    '%s fills the existing form without inventing a destination',
    (action) => {
      const selectedShare =
        action === 'COMMISSION' ? { ...share, serviceOperationId: null, personId: null } : share;
      const search = shareActionSearch({ inventoryItemId: 'item', share: selectedShare, action });
      const values = operationFormValuesFromSearch(search, '2026-10-06', '');
      expect(search.returnToInventory).toBe(true);
      expect(search.primitive).toBe(action);
      expect(values).toMatchObject({
        operationTypeId: '',
        sourceLocationId: 'warehouse',
        sourcePersonId: selectedShare.personId ?? '',
        destinationLocationId: '',
        destinationPersonId: '',
        lines: [
          {
            inventoryItemId: 'item',
            serviceOperationId: selectedShare.serviceOperationId ?? '',
            quantity: '2.5',
          },
        ],
      });
    },
  );
});

// A person row deliberately does not choose storage, even if it is the sole share.
describe('person actions require explicit share selection', () => {
  it.each<ShareAction>(['TRANSFER', 'OUTGOING', 'COMMISSION', 'DECOMMISSION'])(
    '%s does not infer a share or quantity',
    (action) => {
      const search = personActionSearch({ inventoryItemId: 'item', holder: share, action });
      expect(search).not.toHaveProperty('serviceOperationId');
      expect(search).not.toHaveProperty('quantityMilli');
      const values = operationFormValuesFromSearch(search, '2026-10-06', 'type');
      expect(values.lines[0]).toEqual({
        inventoryItemId: 'item',
        serviceOperationId: UNSELECTED_SHARE,
        quantity: '',
      });
      const filled = {
        ...values,
        destinationLocationId: 'other',
        lines: [{ ...values.lines[0], quantity: '1' }],
      };
      const schema = buildOperationFormSchema({ primitive: action });
      const pending = schema.safeParse(filled);
      expect(pending.success).toBe(false);
      if (!pending.success) {
        expect(
          pending.error.issues.some(
            (issue) => issue.path.join('.') === 'lines.0.serviceOperationId',
          ),
        ).toBe(true);
      }
      expect(() => operationPostRequest(filled, action, 'POSTED')).toThrow('Оберіть частку майна');
      const chosen = {
        ...filled,
        lines: [
          { ...filled.lines[0], serviceOperationId: action === 'DECOMMISSION' ? 'launch' : '' },
        ],
      };
      expect(schema.safeParse(chosen).success).toBe(true);
      expect(operationPostRequest(chosen, action, 'POSTED').lines[0].serviceOperationId).toBe(
        action === 'DECOMMISSION' ? 'launch' : null,
      );
    },
  );
});
