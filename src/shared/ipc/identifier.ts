import { z } from 'zod';
/** A non-empty record id accepted at the IPC boundary. */
export const identifierSchema = z.string().min(1);
/** A strict request for a single record. */
export const identifierRequestSchema = z.strictObject({ id: identifierSchema });
