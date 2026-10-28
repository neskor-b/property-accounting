import { z } from 'zod';
import { operationTypeMechanismFilterSchema } from '../../operation-types';

// The nine sections of §8.5 in the spec order: two type constructors, then seven catalogs. The default
// tab is `operation-types`, the first section of the §8.5 list. The screen already has both constructor
// tabs, `operation-types` and `document-types`, each with its own panel.
export const settingsTabSchema = z.enum([
  'operation-types',
  'document-types',
  'locations',
  'persons',
  'statuses',
  'books',
  'categories',
  'sources',
  'registers',
]);

export type SettingsTab = z.infer<typeof settingsTabSchema>;

// `.default` keeps `search` optional for callers: a link to the settings screen
// does not have to name a tab.
// `query` is the search by name in the active tab; it lives in the route so that going back with the history arrow
// from a person or document type card restores the list as it was left.
export const settingsSearchParamsSchema = z.object({
  tab: settingsTabSchema.catch('operation-types').default('operation-types'),
  query: z.string().catch('').default(''),
  page: z.number().int().positive().catch(1).default(1),
  pageSize: z
    .union([z.literal(10), z.literal(20), z.literal(50), z.literal(100)])
    .catch(20)
    .default(20),
  // The operation types tab's own filter; other tabs ignore it and a tab switch resets it.
  mechanism: operationTypeMechanismFilterSchema.catch('ALL').default('ALL'),
  showInactive: z.boolean().catch(true).default(true),
});

export type SettingsSearchParams = z.infer<typeof settingsSearchParamsSchema>;

// Ant Design hands back the activated tab as a plain string; the narrowing belongs here, not in JSX.
export function toSettingsTab(value: string): SettingsTab {
  return settingsTabSchema.catch('operation-types').parse(value);
}
