const basisListRefusals: ReadonlySet<string> = new Set([
  'DOCUMENT_TYPE_NOT_FOUND',
  'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT',
  'DOCUMENT_TYPE_INACTIVE',
]);

/**
 * The form field a refusal of the basis list lands on, for `useSaveFailure`: a document type the
 * list cannot hold puts the message under the editor; any other code returns `null`.
 */
export function basisDocumentsFieldFor(code: string): 'basisDocuments' | null {
  return basisListRefusals.has(code) ? 'basisDocuments' : null;
}
