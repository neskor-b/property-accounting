/**
 * The rule for an operation's basis documents. An operation may carry several
 * basis documents, at most one per document type. `checkBasisDocumentShape`
 * applies to every save, drafts included; `checkBasisDocumentsForPosting`
 * adds the type-level rules that only posting enforces. Both return a typed
 * failure and never throw; the first violated rule wins, except missing
 * required types, which are reported together in requirement order.
 */
import { err, ok, type Result } from '../result';

/** One entry of an operation type's basis list. */
export type BasisRequirement = { readonly documentTypeId: string; readonly required: boolean };

/** Exactly one document of these types is required when posting. */
export type BasisDocumentGroupRequirement = {
  readonly id: string;
  readonly name: string;
  readonly documentTypeIds: readonly string[];
};

/** A document chosen as a basis, with what the rule needs to know about its type. */
export type ChosenBasisDocument = {
  readonly documentId: string;
  readonly documentTypeId: string;
  readonly documentTypeCanBeBasis: boolean;
};

export type BasisDocumentsError =
  | {
      readonly code: 'BASIS_DOCUMENT_GROUP_REQUIRED';
      readonly message: string;
      readonly basisGroupIds: readonly string[];
    }
  | {
      readonly code: 'BASIS_DOCUMENT_GROUP_MULTIPLE';
      readonly message: string;
      readonly basisGroupId: string;
      readonly documentTypeIds: readonly string[];
    }
  | {
      readonly code: 'BASIS_DOCUMENT_TYPE_DUPLICATE';
      readonly message: string;
      readonly documentTypeId: string;
    }
  | {
      readonly code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT';
      readonly message: string;
      readonly documentTypeId: string;
    }
  | {
      readonly code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED';
      readonly message: string;
      readonly documentTypeId: string;
    }
  | {
      readonly code: 'BASIS_DOCUMENT_REQUIRED';
      readonly message: string;
      readonly documentTypeIds: readonly string[];
    };

/** Any save, draft included: at most one document of each type. */
export function checkBasisDocumentShape(
  documents: readonly ChosenBasisDocument[],
): Result<void, Extract<BasisDocumentsError, { code: 'BASIS_DOCUMENT_TYPE_DUPLICATE' }>> {
  const seen = new Set<string>();
  for (const document of documents) {
    if (seen.has(document.documentTypeId)) {
      return err({
        code: 'BASIS_DOCUMENT_TYPE_DUPLICATE',
        message: 'В операції може бути лише один документ кожного типу',
        documentTypeId: document.documentTypeId,
      });
    }
    seen.add(document.documentTypeId);
  }
  return ok(undefined);
}

/** Posting: shape, then each document in input order (can be a basis, then allowed), then every missing required type at once. */
export function checkBasisDocumentsForPosting(input: {
  readonly requirements: readonly BasisRequirement[];
  readonly groups?: readonly BasisDocumentGroupRequirement[];
  readonly documents: readonly ChosenBasisDocument[];
}): Result<void, BasisDocumentsError> {
  const shape = checkBasisDocumentShape(input.documents);
  if (!shape.ok) return shape;

  const groups = input.groups ?? [];
  const allowedTypeIds = new Set([
    ...input.requirements.map((requirement) => requirement.documentTypeId),
    ...groups.flatMap((group) => group.documentTypeIds),
  ]);
  for (const document of input.documents) {
    if (!document.documentTypeCanBeBasis) {
      return err({
        code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT',
        message: 'Для цього типу документа вимкнено можливість бути підставою операції',
        documentTypeId: document.documentTypeId,
      });
    }
    if (!allowedTypeIds.has(document.documentTypeId)) {
      return err({
        code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED',
        message: 'Цей тип документа не є допустимою підставою для цього типу операції',
        documentTypeId: document.documentTypeId,
      });
    }
  }

  const chosenTypeIds = new Set(input.documents.map((document) => document.documentTypeId));
  const missing = input.requirements
    .filter((requirement) => requirement.required && !chosenTypeIds.has(requirement.documentTypeId))
    .map((requirement) => requirement.documentTypeId);
  if (missing.length > 0) {
    return err({
      code: 'BASIS_DOCUMENT_REQUIRED',
      message: 'Не додано обовʼязковий документ-підставу',
      documentTypeIds: missing,
    });
  }
  const missingGroups = groups.filter(
    (group) => !group.documentTypeIds.some((id) => chosenTypeIds.has(id)),
  );
  if (missingGroups.length > 0)
    return err({
      code: 'BASIS_DOCUMENT_GROUP_REQUIRED',
      message: `Не додано документ-підставу: ${missingGroups.map((group) => group.name).join(', ')}`,
      basisGroupIds: missingGroups.map((group) => group.id),
    });
  for (const group of groups) {
    const documentTypeIds = group.documentTypeIds.filter((id) => chosenTypeIds.has(id));
    if (documentTypeIds.length > 1)
      return err({
        code: 'BASIS_DOCUMENT_GROUP_MULTIPLE',
        message: `Для «${group.name}» потрібен рівно один документ`,
        basisGroupId: group.id,
        documentTypeIds,
      });
  }
  return ok(undefined);
}
