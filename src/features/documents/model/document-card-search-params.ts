import { z } from 'zod';

export const documentCardTabSchema = z.enum(['details', 'documents', 'operations']);

export type DocumentCardTab = z.infer<typeof documentCardTabSchema>;

// `.default` лишає `search` необов'язковим для викликачів: посилання з іншого екрана
// відкриває картку, не називаючи вкладки.
export const documentCardSearchParamsSchema = z.object({
  tab: documentCardTabSchema.catch('details').default('details'),
});

export type DocumentCardSearchParams = z.infer<typeof documentCardSearchParamsSchema>;

// Ant Design віддає активовану вкладку звичайним рядком; звуження належить сюди, не JSX.
export function toDocumentCardTab(value: string): DocumentCardTab {
  return documentCardTabSchema.catch('details').parse(value);
}
