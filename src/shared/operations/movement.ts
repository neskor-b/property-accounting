import { z } from 'zod';
/** The five immutable movement mechanisms available to configurable operation types. */
export const movementPrimitiveSchema = z.enum([
  'INCOMING',
  'TRANSFER',
  'OUTGOING',
  'COMMISSION',
  'DECOMMISSION',
]);
export type MovementPrimitive = z.infer<typeof movementPrimitiveSchema>;
