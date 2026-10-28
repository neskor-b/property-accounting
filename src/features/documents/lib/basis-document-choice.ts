import type { PublicError } from '../../../shared/ipc/result';
import type { OperationTypeBasisDocumentDto } from '../../../shared/operation-types/contract';

/**
 * Form value of the basis block: document type id → chosen document id (`''` — none). One key per
 * type keeps «one document of each type» true by construction. Document type ids are UUIDs, so a
 * key never contains a dot and `basisDocuments.<documentTypeId>` is a valid form path.
 */
export type BasisDocumentChoice = Readonly<Record<string, string>>;

/** The chosen documents, the request's `basisDocumentIds`; empty choices are dropped. */
export function basisDocumentIdsOf(choice: BasisDocumentChoice): string[] {
  return Object.values(choice).filter((documentId) => documentId !== '');
}

/**
 * Whether every required type of the operation type has a chosen document — fast feedback only;
 * posting checks the same rule authoritatively.
 */
export function hasRequiredBasisDocuments(
  requirements: readonly OperationTypeBasisDocumentDto[],
  choice: BasisDocumentChoice,
): boolean {
  return requirements.every(
    (requirement) => !requirement.required || (choice[requirement.documentTypeId] ?? '') !== '',
  );
}

/**
 * The choice after the operation type changes: a document whose type the new list also holds stays,
 * every other one is dropped, so it leaves both the form and the request.
 */
export function keepAllowedChoices(
  choice: BasisDocumentChoice,
  requirements: readonly OperationTypeBasisDocumentDto[],
): BasisDocumentChoice {
  const allowed = new Set(requirements.map((requirement) => requirement.documentTypeId));
  return Object.fromEntries(
    Object.entries(choice).filter(
      ([documentTypeId, documentId]) => allowed.has(documentTypeId) && documentId !== '',
    ),
  );
}

/** Document type ids a posting refusal points at; null — the refusal is not about a basis. */
export function basisFailureDocumentTypeIds(failure: PublicError): readonly string[] | null {
  switch (failure.code) {
    case 'BASIS_DOCUMENT_REQUIRED':
      return failure.documentTypeIds;
    case 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED':
    case 'BASIS_DOCUMENT_TYPE_DUPLICATE':
    case 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT':
      return [failure.documentTypeId];
    default:
      return null;
  }
}
