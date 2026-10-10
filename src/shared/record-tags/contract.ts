import { z } from 'zod';
import { identifierSchema } from '../ipc/identifier';
/** Coarse IPC payload fence; domain label limits remain authoritative. */
export const recordTagsRequestSchema = z.strictObject({
  id: identifierSchema,
  labels: z.array(z.string().max(200)).max(64),
});
