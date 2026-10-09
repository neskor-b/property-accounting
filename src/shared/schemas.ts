import { z } from 'zod';

/** A non-empty record id, as every request schema validates it. */
export const identifierSchema = z.string().min(1);

export const movementPrimitiveSchema = z.enum([
  'INCOMING',
  'TRANSFER',
  'OUTGOING',
  'COMMISSION',
  'DECOMMISSION',
]);

export const identifierRequestSchema = z.strictObject({ id: identifierSchema });

/**
 * A coarse fence against an absurd payload, not a business rule: the authoritative limits
 * 24 and 6 live in the domain and are returned as typed codes.
 */
export const recordTagsRequestSchema = z.strictObject({
  id: identifierSchema,
  labels: z.array(z.string().max(200)).max(64),
});

export const dataCreateDatabaseRequestSchema = z.strictObject({
  createBackup: z.boolean(),
});

export type IdentifierRequest = z.infer<typeof identifierRequestSchema>;
export type RecordTagsRequest = z.infer<typeof recordTagsRequestSchema>;
export type DataCreateDatabaseRequest = z.infer<typeof dataCreateDatabaseRequestSchema>;

export type MovementPrimitive = z.infer<typeof movementPrimitiveSchema>;
