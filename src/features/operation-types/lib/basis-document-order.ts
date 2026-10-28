import type { BasisDocumentRule } from '../../../shared/operation-types/contract';
import { compareBasisDocuments } from '../../../shared/operation-types/basis-document-order';

/** Unsaved basis rules in the shared Ukrainian basis order; unknown names use an empty string. */
export function compareBasisRules(
  left: BasisDocumentRule,
  right: BasisDocumentRule,
  documentTypeName: (id: string) => string,
): number {
  return compareBasisDocuments(
    { ...left, documentTypeName: documentTypeName(left.documentTypeId) },
    { ...right, documentTypeName: documentTypeName(right.documentTypeId) },
  );
}
