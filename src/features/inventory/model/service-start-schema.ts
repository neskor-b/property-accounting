import { z } from 'zod';
import { todayIsoDate } from './inventory-create-schema';

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * Fast feedback only: `StartInventoryService` revalidates the date independently (design §3.4).
 * ISO dates compare correctly as strings, so no date arithmetic is needed here.
 */
export const serviceStartSchema = z.object({
  servedSince: z
    .string()
    .regex(isoDatePattern, 'Оберіть дату')
    .refine((servedSince) => servedSince <= todayIsoDate(), 'Дата не може бути пізніше сьогодні'),
});

export type ServiceStartValues = z.infer<typeof serviceStartSchema>;
