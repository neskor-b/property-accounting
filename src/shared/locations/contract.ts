import { z } from 'zod';
import { defineChannel } from '../ipc/channel';
import { identifierSchema } from '../ipc/identifier';

const locationUpdateRequestSchema = z.strictObject({
  id: identifierSchema,
  name: z.string(),
  personIds: z.array(identifierSchema).max(500),
});

/** The location card's save: the new name and the desired set of assigned people. */
export type LocationUpdateRequest = z.infer<typeof locationUpdateRequestSchema>;

/** The `locations` namespace of `AccountingApi`. */
export const locationsChannels = {
  update: defineChannel<void>()({
    name: 'accounting:locations:update',
    request: locationUpdateRequestSchema,
  }),
} as const;
