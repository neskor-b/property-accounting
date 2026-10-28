import type { BasisDocumentRule } from '../../../shared/operation-types/contract';

/**
 * The basis order of a type's list (spec §6.2): required rules first, then by document type name,
 * then by id. The renderer twin of `basisDocumentOrderBy` for a list that is not saved yet; see
 * `docs/architecture.md`, «Порядок підстав». `documentTypeName` returns the type's name, or an
 * empty string for an id the caller does not know.
 */
export function compareBasisRules(
  left: BasisDocumentRule,
  right: BasisDocumentRule,
  documentTypeName: (id: string) => string,
): number {
  if (left.required !== right.required) return left.required ? -1 : 1;
  // Code-unit comparison, as SQLite's default BINARY collation orders the twin.
  return (
    compareCodeUnits(
      documentTypeName(left.documentTypeId),
      documentTypeName(right.documentTypeId),
    ) || compareCodeUnits(left.documentTypeId, right.documentTypeId)
  );
}

function compareCodeUnits(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}
