import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import type { AppError } from '../../application/ports/operation-repository';
import type {
  CreateDocumentTypeInput,
  DocumentTypeDto,
  DocumentTypeRepository,
  DocumentTypeStatusDto,
} from '../../application/ports/document-type-repository';
import type { DocumentTypeRequirements } from '../../domain/document-types';
import { err, ok, type Result } from '../../domain/result';

type DocumentTypeRow = {
  readonly id: string;
  readonly name: string;
  readonly causesMovement: 0 | 1;
  readonly requiresNumber: 0 | 1;
  readonly requiresDocumentDate: 0 | 1;
  readonly requiresRegister: 0 | 1;
  readonly requiresRegisterEntryNumber: 0 | 1;
  readonly isActive: 0 | 1;
  readonly updatedAt: string;
};

type DocumentTypeStatusRow = {
  readonly documentTypeId: string;
  readonly statusId: string;
  readonly statusName: string;
  readonly statusIsActive: 0 | 1;
  readonly sortOrder: number;
  readonly isFinal: 0 | 1;
};

function storageFailure(): AppError {
  return {
    code: 'STORAGE_FAILURE',
    message: 'Не вдалося виконати операцію з даними',
  };
}

function documentTypeNotFound(documentTypeId: string): AppError {
  return {
    code: 'DOCUMENT_TYPE_NOT_FOUND',
    message: 'Тип документа не знайдено',
    documentTypeId,
  };
}

function documentTypeNameTaken(name: string): AppError {
  return {
    code: 'DOCUMENT_TYPE_NAME_TAKEN',
    message: 'Тип документа з такою назвою вже існує',
    name,
  };
}

function documentNotFound(documentId: string): AppError {
  return {
    code: 'DOCUMENT_NOT_FOUND',
    message: 'Документ не знайдено',
    documentId,
  };
}

function statusConfigurationNotFound(): AppError {
  return {
    code: 'STATUS_CONFIGURATION_NOT_FOUND',
    message: 'Статус не знайдено',
  };
}

function statusConfigurationInUse(): AppError {
  return {
    code: 'STATUS_CONFIGURATION_IN_USE',
    message: 'Статус використовується документом і не може бути прибраний',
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

function toDto(row: DocumentTypeRow): DocumentTypeDto {
  return {
    id: row.id,
    name: row.name,
    causesMovement: row.causesMovement === 1,
    requiresNumber: row.requiresNumber === 1,
    requiresDocumentDate: row.requiresDocumentDate === 1,
    requiresRegister: row.requiresRegister === 1,
    requiresRegisterEntryNumber: row.requiresRegisterEntryNumber === 1,
    isActive: row.isActive === 1,
    updatedAt: row.updatedAt,
  };
}

function toStatusDto(row: DocumentTypeStatusRow): DocumentTypeStatusDto {
  return {
    documentTypeId: row.documentTypeId,
    statusId: row.statusId,
    statusName: row.statusName,
    statusIsActive: row.statusIsActive === 1,
    sortOrder: row.sortOrder,
    isFinal: row.isFinal === 1,
  };
}

const selectColumns = `id,
  name,
  causes_movement AS causesMovement,
  requires_number AS requiresNumber,
  requires_document_date AS requiresDocumentDate,
  requires_register AS requiresRegister,
  requires_register_entry_number AS requiresRegisterEntryNumber,
  is_active AS isActive,
  updated_at AS updatedAt`;

const selectStatusColumns = `document_type_statuses.document_type_id AS documentTypeId,
       document_type_statuses.status_id AS statusId,
       statuses.name AS statusName,
       statuses.is_active AS statusIsActive,
       document_type_statuses.sort_order AS sortOrder,
       document_type_statuses.is_final AS isFinal`;

export class SqliteDocumentTypeRepository implements DocumentTypeRepository {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public find(documentTypeId: string): Result<DocumentTypeDto, AppError> {
    try {
      const row = this.sqlite
        .prepare(`SELECT ${selectColumns} FROM document_types WHERE id = ?`)
        .get(documentTypeId) as DocumentTypeRow | undefined;
      return row ? ok(toDto(row)) : err(documentTypeNotFound(documentTypeId));
    } catch {
      return err(storageFailure());
    }
  }

  public findByDocument(documentId: string): Result<DocumentTypeDto, AppError> {
    try {
      const row = this.sqlite
        .prepare(
          `SELECT document_types.id,
                  document_types.name,
                  document_types.causes_movement AS causesMovement,
                  document_types.requires_number AS requiresNumber,
                  document_types.requires_document_date AS requiresDocumentDate,
                  document_types.requires_register AS requiresRegister,
                  document_types.requires_register_entry_number AS requiresRegisterEntryNumber,
                  document_types.is_active AS isActive,
                  document_types.updated_at AS updatedAt
           FROM document_types
           JOIN documents ON documents.document_type_id = document_types.id
           WHERE documents.id = ?`,
        )
        .get(documentId) as DocumentTypeRow | undefined;
      return row ? ok(toDto(row)) : err(documentNotFound(documentId));
    } catch {
      return err(storageFailure());
    }
  }

  public list(
    includeInactive: boolean,
  ): Result<readonly DocumentTypeDto[], AppError> {
    try {
      const rows = this.sqlite
        .prepare(
          `SELECT ${selectColumns}
           FROM document_types
           ${includeInactive ? '' : 'WHERE is_active = 1'}
           ORDER BY name`,
        )
        .all() as DocumentTypeRow[];
      return ok(rows.map(toDto));
    } catch {
      return err(storageFailure());
    }
  }

  public create(
    input: CreateDocumentTypeInput,
  ): Result<DocumentTypeDto, AppError> {
    const id = randomUUID();
    try {
      this.sqlite
        .prepare(
          `INSERT INTO document_types (
             id, name, causes_movement,
             requires_number, requires_document_date,
             requires_register, requires_register_entry_number
           ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.name,
          input.causesMovement ? 1 : 0,
          input.requirements.requiresNumber ? 1 : 0,
          input.requirements.requiresDocumentDate ? 1 : 0,
          input.requirements.requiresRegister ? 1 : 0,
          input.requirements.requiresRegisterEntryNumber ? 1 : 0,
        );
    } catch (error) {
      return isUniqueViolation(error)
        ? err(documentTypeNameTaken(input.name))
        : err(storageFailure());
    }
    return this.find(id);
  }

  public rename(
    documentTypeId: string,
    name: string,
  ): Result<DocumentTypeDto, AppError> {
    try {
      const result = this.sqlite
        .prepare(
          `UPDATE document_types
           SET name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?`,
        )
        .run(name, documentTypeId);
      if (result.changes === 0) {
        return err(documentTypeNotFound(documentTypeId));
      }
    } catch (error) {
      return isUniqueViolation(error)
        ? err(documentTypeNameTaken(name))
        : err(storageFailure());
    }
    return this.find(documentTypeId);
  }

  public setRequirements(
    documentTypeId: string,
    requirements: DocumentTypeRequirements,
  ): Result<DocumentTypeDto, AppError> {
    try {
      const result = this.sqlite
        .prepare(
          `UPDATE document_types
           SET requires_number = ?,
               requires_document_date = ?,
               requires_register = ?,
               requires_register_entry_number = ?,
               updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?`,
        )
        .run(
          requirements.requiresNumber ? 1 : 0,
          requirements.requiresDocumentDate ? 1 : 0,
          requirements.requiresRegister ? 1 : 0,
          requirements.requiresRegisterEntryNumber ? 1 : 0,
          documentTypeId,
        );
      if (result.changes === 0) {
        return err(documentTypeNotFound(documentTypeId));
      }
    } catch {
      return err(storageFailure());
    }
    return this.find(documentTypeId);
  }

  public setCausesMovement(
    documentTypeId: string,
    causesMovement: boolean,
  ): Result<DocumentTypeDto, AppError> {
    try {
      const result = this.sqlite
        .prepare(
          `UPDATE document_types
           SET causes_movement = ?,
               updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?`,
        )
        .run(causesMovement ? 1 : 0, documentTypeId);
      if (result.changes === 0) {
        return err(documentTypeNotFound(documentTypeId));
      }
    } catch {
      return err(storageFailure());
    }
    return this.find(documentTypeId);
  }

  public deactivate(
    documentTypeId: string,
  ): Result<DocumentTypeDto, AppError> {
    try {
      const result = this.sqlite
        .prepare(
          `UPDATE document_types
           SET is_active = 0,
               updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?`,
        )
        .run(documentTypeId);
      if (result.changes === 0) {
        return err(documentTypeNotFound(documentTypeId));
      }
    } catch {
      return err(storageFailure());
    }
    return this.find(documentTypeId);
  }

  public hasPostedBasisOperations(
    documentTypeId: string,
  ): Result<boolean, AppError> {
    try {
      const row = this.sqlite
        .prepare(
          `SELECT 1
           FROM operations
           JOIN documents ON documents.id = operations.document_id
           WHERE documents.document_type_id = ? AND operations.state = 'POSTED'
           LIMIT 1`,
        )
        .get(documentTypeId);
      return ok(row !== undefined);
    } catch {
      return err(storageFailure());
    }
  }

  public listStatuses(
    documentTypeId: string,
    includeInactive: boolean,
  ): Result<readonly DocumentTypeStatusDto[], AppError> {
    try {
      const rows = this.sqlite
        .prepare(
          `SELECT ${selectStatusColumns}
           FROM document_type_statuses
           JOIN statuses ON statuses.id = document_type_statuses.status_id
           WHERE document_type_statuses.document_type_id = ?
             AND (? = 1 OR statuses.is_active = 1)
           ORDER BY document_type_statuses.sort_order`,
        )
        .all(documentTypeId, includeInactive ? 1 : 0) as DocumentTypeStatusRow[];
      return ok(rows.map(toStatusDto));
    } catch {
      return err(storageFailure());
    }
  }

  public replaceStatusRoute(
    documentTypeId: string,
    statusIds: readonly string[],
  ): Result<readonly DocumentTypeStatusDto[], AppError> {
    try {
      const documentType = this.sqlite
        .prepare('SELECT 1 FROM document_types WHERE id = ?')
        .get(documentTypeId);
      if (!documentType) {
        return err(documentTypeNotFound(documentTypeId));
      }

      for (const statusId of statusIds) {
        const status = this.sqlite
          .prepare('SELECT 1 FROM statuses WHERE id = ?')
          .get(statusId);
        if (!status) {
          return err(statusConfigurationNotFound());
        }
      }

      const inUseQuery = statusIds.length === 0
        ? `SELECT 1 FROM documents WHERE document_type_id = ? LIMIT 1`
        : `SELECT 1 FROM documents
           WHERE document_type_id = ?
             AND status_id NOT IN (${statusIds.map(() => '?').join(', ')})
           LIMIT 1`;
      const inUse = this.sqlite
        .prepare(inUseQuery)
        .get(documentTypeId, ...statusIds);
      if (inUse) {
        return err(statusConfigurationInUse());
      }

      const replace = this.sqlite.transaction(() => {
        const currentMaximum = this.sqlite
          .prepare(
            `SELECT COALESCE(MAX(sort_order), -1) AS maximum
             FROM document_type_statuses WHERE document_type_id = ?`,
          )
          .get(documentTypeId) as { maximum: number };
        const temporaryOffset = currentMaximum.maximum + 1;
        this.sqlite
          .prepare(
            `UPDATE document_type_statuses SET sort_order = sort_order + ?
             WHERE document_type_id = ?`,
          )
          .run(temporaryOffset, documentTypeId);

        const upsert = this.sqlite.prepare(
          `INSERT INTO document_type_statuses (
             document_type_id, status_id, sort_order, is_final
           ) VALUES (?, ?, ?, 0)
           ON CONFLICT(document_type_id, status_id) DO UPDATE SET
             sort_order = excluded.sort_order`,
        );
        statusIds.forEach((statusId, index) => {
          upsert.run(documentTypeId, statusId, index);
        });

        if (statusIds.length === 0) {
          this.sqlite
            .prepare('DELETE FROM document_type_statuses WHERE document_type_id = ?')
            .run(documentTypeId);
        } else {
          const placeholders = statusIds.map(() => '?').join(', ');
          this.sqlite
            .prepare(
              `DELETE FROM document_type_statuses
               WHERE document_type_id = ? AND status_id NOT IN (${placeholders})`,
            )
            .run(documentTypeId, ...statusIds);
        }
      });
      replace();

      return this.listStatuses(documentTypeId, true);
    } catch {
      return err(storageFailure());
    }
  }

  public setStatusFinality(input: {
    readonly documentTypeId: string;
    readonly statusId: string;
    readonly isFinal: boolean;
  }): Result<DocumentTypeStatusDto, AppError> {
    try {
      const result = this.sqlite
        .prepare(
          `UPDATE document_type_statuses
           SET is_final = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE document_type_id = ? AND status_id = ?`,
        )
        .run(input.isFinal ? 1 : 0, input.documentTypeId, input.statusId);
      if (result.changes === 0) {
        return err(statusConfigurationNotFound());
      }
      const row = this.sqlite
        .prepare(
          `SELECT ${selectStatusColumns}
           FROM document_type_statuses
           JOIN statuses ON statuses.id = document_type_statuses.status_id
           WHERE document_type_statuses.document_type_id = ?
             AND document_type_statuses.status_id = ?`,
        )
        .get(input.documentTypeId, input.statusId) as
        | DocumentTypeStatusRow
        | undefined;
      return row ? ok(toStatusDto(row)) : err(storageFailure());
    } catch {
      return err(storageFailure());
    }
  }
}
