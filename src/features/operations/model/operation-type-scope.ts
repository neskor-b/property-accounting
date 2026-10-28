import type { OperationTypeDto } from '../../../shared/operation-types/contract';
import type { MovementPrimitive } from '../../../shared/operations/movement';

/** A contextual action narrows types; ordinary creation and editing remain unrestricted. */
export function operationTypesForPrimitive<T extends { readonly primitive: MovementPrimitive }>(
  types: readonly T[],
  primitive: MovementPrimitive | null,
): readonly T[] {
  return primitive === null ? types : types.filter((type) => type.primitive === primitive);
}

/**
 * The mechanism the operation form works under: the chosen type's, else — when the form still
 * holds the operation's own type, which may since have been deactivated and so is missing from
 * `types` — that type's, else the creation scope. `null` until a type or scope decides it.
 */
export function resolveOperationPrimitive(input: {
  readonly types: readonly OperationTypeDto[];
  readonly operationTypeId: string;
  readonly scope: MovementPrimitive | null;
  readonly currentType: { readonly id: string; readonly primitive: MovementPrimitive } | null;
}): MovementPrimitive | null {
  const { types, operationTypeId, scope, currentType } = input;
  const chosen = operationTypesForPrimitive(types, scope).find(
    (type) => type.id === operationTypeId,
  );
  if (chosen !== undefined) return chosen.primitive;
  if (currentType !== null && currentType.id === operationTypeId) return currentType.primitive;
  return scope;
}

export function initialOperationTypeId<
  T extends { readonly id: string; readonly primitive: MovementPrimitive },
>(types: readonly T[], primitive: MovementPrimitive | null, requestedId?: string): string {
  if (primitive === null) return requestedId ?? '';
  const matching = operationTypesForPrimitive(types, primitive);
  if (requestedId && matching.some((type) => type.id === requestedId)) return requestedId;
  return matching.length === 1 ? matching[0].id : '';
}

/** The groups of the operation type picker; the two state mechanisms share one group. */
export const operationTypeCategories: readonly {
  readonly label: string;
  readonly primitives: readonly MovementPrimitive[];
}[] = [
  { label: 'Надходження', primitives: ['INCOMING'] },
  { label: 'Вибуття', primitives: ['OUTGOING'] },
  { label: 'Переміщення', primitives: ['TRANSFER'] },
  { label: 'Стан майна', primitives: ['COMMISSION', 'DECOMMISSION'] },
];
