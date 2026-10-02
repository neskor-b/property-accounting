import { z } from 'zod';

export const inventoryDocumentLinkSchema = z.object({
  documentId: z.string().min(1, 'Оберіть документ'),
});
