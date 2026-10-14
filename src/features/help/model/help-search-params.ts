import { z } from 'zod';

// The open topic lives in the route so that a link from a step, the history arrows and a reload
// all land on the same instruction. An unknown or missing id is resolved by `findHelpTopic`.
export const helpSearchParamsSchema = z.object({
  topic: z.string().catch('').default(''),
});

export type HelpSearchParams = z.infer<typeof helpSearchParamsSchema>;
