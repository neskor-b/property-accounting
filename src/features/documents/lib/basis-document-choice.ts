import type { PublicError } from '../../../shared/ipc/result';
import type {
  OperationTypeBasisDocumentDto,
  OperationTypeBasisDocumentGroupDto,
} from '../../../shared/operation-types/contract';

/**
 * Form value of the basis block: document type id → chosen document id (`''` — none). One key per
 * type keeps «one document of each type» true by construction. Document type ids are UUIDs, so a
 * key never contains a dot and `basisDocuments.<documentTypeId>` is a valid form path.
 */
export type BasisDocumentChoice = Readonly<Record<string, string>>;

/** The chosen documents, the request's `basisDocumentIds`; empty choices are dropped. */
export function basisDocumentIdsOf(choice: BasisDocumentChoice): string[] {
  return [
    ...new Set(
      Object.values(choice).filter(
        (documentId) => typeof documentId === 'string' && documentId !== '',
      ),
    ),
  ];
}

/**
 * Whether every required type of the operation type has a chosen document — fast feedback only;
 * posting checks the same rule authoritatively.
 */
export function hasRequiredBasisDocuments(
  requirements: readonly OperationTypeBasisDocumentDto[],
  choice: BasisDocumentChoice,
  groups: readonly OperationTypeBasisDocumentGroupDto[] = [],
): boolean {
  return (
    requirements.every(
      (requirement) => !requirement.required || (choice[requirement.documentTypeId] ?? '') !== '',
    ) &&
    groups.every(
      (group) =>
        group.documentTypes.filter((type) => (choice[type.documentTypeId] ?? '') !== '').length ===
        1,
    )
  );
}

/**
 * The choice after the operation type changes: a document whose type the new list also holds stays,
 * every other one is dropped, so it leaves both the form and the request.
 */
export function keepAllowedChoices(
  choice: BasisDocumentChoice,
  requirements: readonly OperationTypeBasisDocumentDto[],
  groups: readonly OperationTypeBasisDocumentGroupDto[] = [],
): BasisDocumentChoice {
  const allowed = new Set([
    ...requirements.map((requirement) => requirement.documentTypeId),
    ...groups.flatMap((group) => group.documentTypes.map((type) => type.documentTypeId)),
  ]);
  return Object.fromEntries(
    Object.entries(choice).filter(
      ([documentTypeId, documentId]) =>
        allowed.has(documentTypeId) && typeof documentId === 'string' && documentId !== '',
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

/** Empty RHF focus/error anchor outside the choice record; never contains a document selection. */
export function basisGroupFieldName(choicePath: string, groupId: string): string {
  return `${choicePath}GroupFields.${groupId}`;
}

/** Form paths named by a basis refusal, or null when the refusal belongs to another field. */
export function basisFailureFields(
  failure: PublicError,
  choicePath: string,
  groups: readonly OperationTypeBasisDocumentGroupDto[] = [],
): readonly string[] | null {
  if (failure.code === 'BASIS_DOCUMENT_GROUP_REQUIRED') {
    return failure.basisGroupIds.map((id) =>
      groups.some((group) => group.id === id) ? basisGroupFieldName(choicePath, id) : choicePath,
    );
  }
  if (failure.code === 'BASIS_DOCUMENT_GROUP_MULTIPLE') {
    return [
      groups.some((group) => group.id === failure.basisGroupId)
        ? basisGroupFieldName(choicePath, failure.basisGroupId)
        : choicePath,
    ];
  }
  const ids = basisFailureDocumentTypeIds(failure);
  return ids === null
    ? null
    : [
        ...new Set(
          ids.map((id) => {
            const group = groups.find((group) =>
              group.documentTypes.some((type) => type.documentTypeId === id),
            );
            return group ? basisGroupFieldName(choicePath, group.id) : `${choicePath}.${id}`;
          }),
        ),
      ];
}
