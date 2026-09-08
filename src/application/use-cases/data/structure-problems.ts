import type { StructureCheckDto } from '../../ports/database-maintenance';

/**
 * Один перелік проблем структури для двох правил: запечатування копії
 * відмовляє за ним, заміна бази за ним же вирішує, чи придатний кандидат.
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
