import { describe, expect, it } from 'vitest';
import {
  effectiveStatusId, initialStatusId, selectableStatuses, sortedStatusRoute,
} from '../../src/features/documents/model/document-status-route';
import type { DocumentTypeStatusDto } from '../../src/shared/contracts';

function status(overrides: Partial<DocumentTypeStatusDto>): DocumentTypeStatusDto {
  return {
    documentTypeId: 'type-1', statusId: 'status-1', statusName: 'Оформлено',
    statusIsActive: true, sortOrder: 0, isFinal: false, ...overrides,
  };
}

describe('document-status-route', () => {
  it('sortedStatusRoute returns statuses in order of sortOrder, not input order', () => {
    // Catches a production change that would break the status sequence in forms and views.
    const route = [
      status({ sortOrder: 2, statusId: 'status-2' }),
      status({ sortOrder: 0, statusId: 'status-0' }),
      status({ sortOrder: 1, statusId: 'status-1' }),
    ];
    const sorted = sortedStatusRoute(route);
    expect(sorted.map((s) => s.statusId)).toEqual(['status-0', 'status-1', 'status-2']);
  });

  it('selectableStatuses removes deactivated statuses', () => {
    // Catches a production change that would offer an impossible form field value.
    const route = [
      status({ sortOrder: 0, statusId: 'status-0', statusIsActive: true }),
      status({ sortOrder: 1, statusId: 'status-1', statusIsActive: false }),
      status({ sortOrder: 2, statusId: 'status-2', statusIsActive: true }),
    ];
    const selectable = selectableStatuses(route);
    expect(selectable.map((s) => s.statusId)).toEqual(['status-0', 'status-2']);
  });

  it('initialStatusId returns the first active status in the route', () => {
    // Catches a production change that would break the default choice for a new document.
    const route = [
      status({ sortOrder: 0, statusId: 'status-0', statusIsActive: false }),
      status({ sortOrder: 1, statusId: 'status-1', statusIsActive: true }),
      status({ sortOrder: 2, statusId: 'status-2', statusIsActive: true }),
    ];
    const initial = initialStatusId(route);
    expect(initial).toBe('status-1');
  });

  it('initialStatusId returns empty string when no active statuses exist', () => {
    // Catches a production change that would break the default choice for a route with no selectable statuses.
    const route = [
      status({ sortOrder: 0, statusId: 'status-0', statusIsActive: false }),
      status({ sortOrder: 1, statusId: 'status-1', statusIsActive: false }),
    ];
    const initial = initialStatusId(route);
    expect(initial).toBe('');
  });

  it('effectiveStatusId returns the chosen status if it belongs to the route', () => {
    // Catches a production change that would break the user's choice validation.
    const route = [
      status({ sortOrder: 0, statusId: 'status-0', statusIsActive: true }),
      status({ sortOrder: 1, statusId: 'status-1', statusIsActive: true }),
    ];
    const effective = effectiveStatusId('status-1', route);
    expect(effective).toBe('status-1');
  });

  it('effectiveStatusId returns the default when the chosen status does not belong to the route', () => {
    // Catches a production change that would break the fallback for a status change.
    const route = [
      status({ sortOrder: 0, statusId: 'status-0', statusIsActive: true }),
      status({ sortOrder: 1, statusId: 'status-1', statusIsActive: true }),
    ];
    const effective = effectiveStatusId('status-9', route);
    expect(effective).toBe('status-0');
  });
});
