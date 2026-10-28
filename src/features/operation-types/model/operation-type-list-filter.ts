import { z } from 'zod';
import type { MovementPrimitive } from '../../../shared/operations/movement';

/**
 * The mechanism filter of the operation types list: one option per movement mechanism, plus both
 * state mechanisms together, plus «all». The settings route validates its search params with it.
 */
export const operationTypeMechanismFilterSchema = z.enum([
  'ALL',
  'INCOMING',
  'TRANSFER',
  'OUTGOING',
  'STATE',
]);

export type OperationTypeMechanismFilter = z.infer<typeof operationTypeMechanismFilterSchema>;

/** The list's applied filter, as the settings route holds it. */
export type OperationTypeListFilter = {
  readonly mechanism: OperationTypeMechanismFilter;
  readonly showInactive: boolean;
};

const options: Readonly<
  Record<
    OperationTypeMechanismFilter,
    { readonly label: string; readonly matches: (primitive: MovementPrimitive) => boolean }
  >
> = {
  ALL: { label: 'Усі', matches: () => true },
  INCOMING: { label: 'Надходження', matches: (primitive) => primitive === 'INCOMING' },
  TRANSFER: { label: 'Переміщення', matches: (primitive) => primitive === 'TRANSFER' },
  OUTGOING: { label: 'Вибуття', matches: (primitive) => primitive === 'OUTGOING' },
  STATE: {
    label: 'Стан майна',
    matches: (primitive) => primitive === 'COMMISSION' || primitive === 'DECOMMISSION',
  },
};

/** The filter options in display order, each with its label and how many of `primitives` it keeps. */
export function mechanismFilterOptions(primitives: readonly MovementPrimitive[]) {
  return operationTypeMechanismFilterSchema.options.map((value) => ({
    value,
    label: options[value].label,
    count: primitives.filter(options[value].matches).length,
  }));
}

/** Whether a type with this mechanism passes the mechanism filter. */
export function matchesMechanismFilter(
  filter: OperationTypeMechanismFilter,
  primitive: MovementPrimitive,
): boolean {
  return options[filter].matches(primitive);
}
