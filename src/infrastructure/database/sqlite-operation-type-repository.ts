import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import type { AppError } from '../../application/ports/operation-repository';
import type {
  CreateOperationTypeInput,
  OperationTypeDto,
  OperationTypeRepository,
} from '../../application/ports/operation-type-repository';
import type { MovementPrimitive } from '../../domain/movement';
import { err, ok, type Result } from '../../domain/result';

type OperationTypeRow = {
  readonly id: string;
  readonly name: string;
  readonly primitive: MovementPrimitive;
  readonly basisDocumentRequired: number;
  readonly isActive: number;
  readonly updatedAt: string;
};

function storageFailure(): AppError {
  return {
    code: 'STORAGE_FAILURE',
    message: 'Не вдалося виконати операцію з даними',
  };
}

function operationTypeNotFound(operationTypeId: string): AppError {
  return {
    code: 'OPERATION_TYPE_NOT_FOUND',
    message: 'Тип операції не знайдено',
    operationTypeId,
  };
}

function operationTypeNameTaken(name: string): AppError {
  return {
    code: 'OPERATION_TYPE_NAME_TAKEN',
    message: 'Тип операції з такою назвою вже існує',
    name,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === 'SQLITE_CONSTRAINT_UNIQUE'
  );
}

function toDto(row: OperationTypeRow): OperationTypeDto {
  return {
    id: row.id,
    name: row.name,
    primitive: row.primitive,
    basisDocumentRequired: row.basisDocumentRequired === 1,
    isActive: row.isActive === 1,
    updatedAt: row.updatedAt,
  };
}

const selectColumns = `id,
  name,
  primitive,
  basis_document_required AS basisDocumentRequired,
  is_active AS isActive,
  updated_at AS updatedAt`;

export class SqliteOperationTypeRepository implements OperationTypeRepository {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public find(operationTypeId: string): Result<OperationTypeDto, AppError> {
    try {
      const row = this.sqlite
        .prepare(
          `SELECT ${selectColumns} FROM operation_types WHERE id = ?`,
        )
        .get(operationTypeId) as OperationTypeRow | undefined;
      return row ? ok(toDto(row)) : err(operationTypeNotFound(operationTypeId));
    } catch {
      return err(storageFailure());
    }
  }

  public list(
    includeInactive: boolean,
  ): Result<readonly OperationTypeDto[], AppError> {
    try {
      const rows = this.sqlite
        .prepare(
          `SELECT ${selectColumns}
           FROM operation_types
           ${includeInactive ? '' : 'WHERE is_active = 1'}
           ORDER BY name`,
        )
        .all() as OperationTypeRow[];
      return ok(rows.map(toDto));
    } catch {
      return err(storageFailure());
    }
  }

  public create(
    input: CreateOperationTypeInput,
  ): Result<OperationTypeDto, AppError> {
    const id = randomUUID();
    try {
      this.sqlite
        .prepare(
          `INSERT INTO operation_types (id, name, primitive, basis_document_required)
           VALUES (?, ?, ?, ?)`,
        )
        .run(id, input.name, input.primitive, input.basisDocumentRequired ? 1 : 0);
    } catch (error) {
      return isUniqueViolation(error)
        ? err(operationTypeNameTaken(input.name))
        : err(storageFailure());
    }
    return this.find(id);
  }

  public rename(
    operationTypeId: string,
    name: string,
  ): Result<OperationTypeDto, AppError> {
    try {
      const result = this.sqlite
        .prepare(
          `UPDATE operation_types
           SET name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?`,
        )
        .run(name, operationTypeId);
      if (result.changes === 0) {
        return err(operationTypeNotFound(operationTypeId));
      }
    } catch (error) {
      return isUniqueViolation(error)
        ? err(operationTypeNameTaken(name))
        : err(storageFailure());
    }
    return this.find(operationTypeId);
  }

  public setBasisDocumentRequired(
    operationTypeId: string,
    required: boolean,
  ): Result<OperationTypeDto, AppError> {
    try {
      const result = this.sqlite
        .prepare(
          `UPDATE operation_types
           SET basis_document_required = ?,
               updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?`,
        )
        .run(required ? 1 : 0, operationTypeId);
      if (result.changes === 0) {
        return err(operationTypeNotFound(operationTypeId));
      }
    } catch {
      return err(storageFailure());
    }
    return this.find(operationTypeId);
  }

  public deactivate(
    operationTypeId: string,
  ): Result<OperationTypeDto, AppError> {
    try {
      const result = this.sqlite
        .prepare(
          `UPDATE operation_types
           SET is_active = 0,
               updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?`,
        )
        .run(operationTypeId);
      if (result.changes === 0) {
        return err(operationTypeNotFound(operationTypeId));
      }
    } catch {
      return err(storageFailure());
    }
    return this.find(operationTypeId);
  }

  public hasPostedOperations(
    operationTypeId: string,
  ): Result<boolean, AppError> {
    try {
      const row = this.sqlite
        .prepare(
          `SELECT 1 FROM operations
           WHERE operation_type_id = ? AND state = 'POSTED'
           LIMIT 1`,
        )
        .get(operationTypeId);
      return ok(row !== undefined);
    } catch {
      return err(storageFailure());
    }
  }
}
