import type { DocumentDto } from '../../../shared/documents/contract';

/** How a document is named wherever it is picked or shown as an applied choice: the field, the
 * filter chip and the export heading (the last one formats it in the backend). */
export function formatDocumentLabel(
  document: Pick<DocumentDto, 'documentTypeName' | 'number' | 'documentDate'>,
): string {
  const label = `${document.documentTypeName} · ${document.number ?? 'Без номера'}`;
  return document.documentDate ? `${label} · ${document.documentDate}` : label;
}
