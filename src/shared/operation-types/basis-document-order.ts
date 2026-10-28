type BasisOrderEntry = {
  readonly documentTypeId: string;
  readonly documentTypeName: string;
  /** null — a historical type no longer in the operation type's basis list. */
  readonly required: boolean | null;
};

/**
 * Required, optional, then historical bases; within each group Ukrainian alphabetical order,
 * ignoring letter case. Equal collation names use exact spelling, then id, for a total order.
 * Shared by SQL readers and unsaved renderer lists; inputs are never mutated.
 */
export function compareBasisDocuments(left: BasisOrderEntry, right: BasisOrderEntry): number {
  const rank = (required: boolean | null) => (required === null ? 2 : required ? 0 : 1);
  const group = rank(left.required) - rank(right.required);
  if (group !== 0) return group;
  const alphabetical = left.documentTypeName.localeCompare(right.documentTypeName, 'uk', {
    sensitivity: 'base',
  });
  return (
    alphabetical ||
    compareExact(left.documentTypeName, right.documentTypeName) ||
    compareExact(left.documentTypeId, right.documentTypeId)
  );
}

function compareExact(left: string, right: string): number {
  return left === right ? 0 : left < right ? -1 : 1;
}
