import type BetterSqlite3 from 'better-sqlite3';
import type {
  OperationKindPolicyDto,
  OperationPolicyRepository,
} from '../../application/ports/operation-policy-repository';
import type { AppError } from '../../application/ports/operation-repository';
import type { OperationKind } from '../../domain/operations';
import { err, ok, type Result } from '../../domain/result';

type OperationKindPolicyRow = Omit<
  OperationKindPolicyDto,
  'basisDocumentRequired'
> & {
  readonly basisDocumentRequired: number;
};

function storageFailure(): AppError {
  return {
    code: 'STORAGE_FAILURE',
    message: 'Не вдалося виконати операцію з даними',
  };
}

function toPolicy(row: OperationKindPolicyRow): OperationKindPolicyDto {
  return { ...row, basisDocumentRequired: row.basisDocumentRequired === 1 };
}

export class SqliteOperationPolicyRepository
  implements OperationPolicyRepository
{
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public find(
    kind: OperationKind,
  ): Result<OperationKindPolicyDto, AppError> {
    try {
      const row = this.sqlite
        .prepare(
          `SELECT kind,
                  basis_document_required AS basisDocumentRequired,
                  updated_at AS updatedAt
           FROM operation_kind_policies
           WHERE kind = ?`,
        )
        .get(kind) as OperationKindPolicyRow | undefined;
      return row ? ok(toPolicy(row)) : err(storageFailure());
    } catch {
      return err(storageFailure());
    }
  }

  public list(): Result<readonly OperationKindPolicyDto[], AppError> {
    try {
      const rows = this.sqlite
        .prepare(
          `SELECT kind,
                  basis_document_required AS basisDocumentRequired,
                  updated_at AS updatedAt
           FROM operation_kind_policies
           ORDER BY kind`,
        )
        .all() as OperationKindPolicyRow[];
      return ok(rows.map(toPolicy));
    } catch {
      return err(storageFailure());
    }
  }

  public setBasisDocumentRequired(
    kind: OperationKind,
    required: boolean,
  ): Result<OperationKindPolicyDto, AppError> {
    try {
      this.sqlite
        .prepare(
          `UPDATE operation_kind_policies
           SET basis_document_required = ?,
               updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE kind = ?`,
        )
        .run(required ? 1 : 0, kind);
      return this.find(kind);
    } catch {
      return err(storageFailure());
    }
  }
}
