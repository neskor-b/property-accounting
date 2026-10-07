import type BetterSqlite3 from 'better-sqlite3';
import type {
  ForeignKeyProblemDto,
  StructureCheckDto,
} from '../../application/ports/database-maintenance';

/**
 * The list limit is the same as in the home reminders: the report must fit on
 * the screen, not dump a thousand identical rows (decision 31).
 */
export const MAXIMUM_REPORTED_PROBLEMS = 20;

type IntegrityRow = { readonly integrity_check: string };
type ForeignKeyRow = {
  readonly table: string;
  readonly rowid: number | null;
  readonly parent: string;
  readonly fkid: number;
};

function toForeignKeyProblem(row: ForeignKeyRow): ForeignKeyProblemDto {
  return {
    table: row.table,
    rowId: row.rowid,
    parentTable: row.parent,
    constraintIndex: row.fkid,
  };
}

export function readStructureCheck(sqlite: BetterSqlite3.Database): StructureCheckDto {
  const integrity = sqlite.pragma(
    `integrity_check(${MAXIMUM_REPORTED_PROBLEMS})`,
  ) as IntegrityRow[];
  const pageProblems = integrity
    .map((row) => row.integrity_check)
    .filter((line) => line !== 'ok');

  const foreignKeys = sqlite.pragma('foreign_key_check') as ForeignKeyRow[];

  return {
    pages:
      pageProblems.length === 0
        ? { status: 'OK' }
        : { status: 'CORRUPT', problems: pageProblems },
    references:
      foreignKeys.length === 0
        ? { status: 'OK' }
        : {
            status: 'VIOLATED',
            problems: foreignKeys
              .slice(0, MAXIMUM_REPORTED_PROBLEMS)
              .map(toForeignKeyProblem),
            hasMore: foreignKeys.length > MAXIMUM_REPORTED_PROBLEMS,
          },
  };
}
