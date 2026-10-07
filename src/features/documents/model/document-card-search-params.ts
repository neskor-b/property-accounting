import { z } from 'zod';

export const documentCardTabSchema = z.enum(['details', 'documents', 'operations']);

export type DocumentCardTab = z.infer<typeof documentCardTabSchema>;

// `.default` keeps `search` optional for callers: a link from another screen
// opens the card without naming a tab.
export const documentCardSearchParamsSchema = z.object({
  tab: documentCardTabSchema.catch('details').default('details'),
});

export type DocumentCardSearchParams = z.infer<typeof documentCardSearchParamsSchema>;

// Ant Design hands back the activated tab as a plain string; the narrowing belongs here, not in JSX.
export function toDocumentCardTab(value: string): DocumentCardTab {
  return documentCardTabSchema.catch('details').parse(value);
}
