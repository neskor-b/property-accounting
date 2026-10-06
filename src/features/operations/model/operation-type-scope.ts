import type { MovementPrimitive } from '../../../shared/schemas';

/** A contextual action narrows types; ordinary creation and editing remain unrestricted. */
export function operationTypesForPrimitive<T extends { readonly primitive: MovementPrimitive }>(
  types: readonly T[],
  primitive: MovementPrimitive | null,
): readonly T[] {
  return primitive === null ? types : types.filter((type) => type.primitive === primitive);
}

export function initialOperationTypeId<
  T extends { readonly id: string; readonly primitive: MovementPrimitive },
>(types: readonly T[], primitive: MovementPrimitive | null, requestedId?: string): string {
  if (primitive === null) return requestedId ?? '';
  const matching = operationTypesForPrimitive(types, primitive);
  if (requestedId && matching.some((type) => type.id === requestedId)) return requestedId;
  return matching.length === 1 ? matching[0].id : '';
}
