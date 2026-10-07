import type { StructureCheckDto } from '../../ports/database-maintenance';

/**
 * One list of structure problems for two rules: sealing a copy
 * refuses by it, and replacing the database decides by it whether the candidate is fit.
 */
export function structureProblems(structure: StructureCheckDto): readonly string[] {
  const pages = structure.pages.status === 'CORRUPT' ? structure.pages.problems : [];
  const references =
    structure.references.status === 'VIOLATED'
      ? structure.references.problems.map(
          (problem) => `${problem.table} → ${problem.parentTable}`,
        )
      : [];
  return [...pages, ...references];
}
