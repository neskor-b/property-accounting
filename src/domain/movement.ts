/**
 * The complete set of ways a balance can change. Adding a fourth primitive is a
 * specification change, not a feature: user-created operation types choose one
 * of these, they never define new movement behaviour.
 */
export type MovementPrimitive = 'INCOMING' | 'TRANSFER' | 'OUTGOING';

export const movementPrimitives: readonly MovementPrimitive[] = [
  'INCOMING',
  'TRANSFER',
  'OUTGOING',
];

export function isMovementPrimitive(
  value: unknown,
): value is MovementPrimitive {
  return (
    typeof value === 'string' &&
    movementPrimitives.includes(value as MovementPrimitive)
  );
}
