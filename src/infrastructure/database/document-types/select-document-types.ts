import type BetterSqlite3 from 'better-sqlite3';
import type {
  DocumentTypeDto,
  DocumentTypeStatusDto,
} from '../../../shared/document-types/contract';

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

const selectColumns = `document_types.id,
  document_types.name,
  document_types.causes_movement AS causesMovement,
  document_types.requires_number AS requiresNumber,
  document_types.requires_document_date AS requiresDocumentDate,
  document_types.requires_register AS requiresRegister,
  document_types.requires_register_entry_number AS requiresRegisterEntryNumber,
  document_types.is_active AS isActive,
  document_types.updated_at AS updatedAt`;

const selectStatusColumns = `document_type_statuses.document_type_id AS documentTypeId,
  document_type_statuses.status_id AS statusId,
  statuses.name AS statusName,
  statuses.is_active AS statusIsActive,
  document_type_statuses.sort_order AS sortOrder,
  document_type_statuses.is_final AS isFinal`;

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

/** One type, or `null` when the id is unknown. */
export function selectDocumentType(
  sqlite: BetterSqlite3.Database,
  id: string,
): DocumentTypeDto | null {
  const row = sqlite
    .prepare(`SELECT ${selectColumns} FROM document_types WHERE id = ?`)
    .get(id) as DocumentTypeRow | undefined;
  return row ? toDto(row) : null;
}

/** The type of one document, or `null` when the document is unknown. */
export function selectDocumentTypeOfDocument(
  sqlite: BetterSqlite3.Database,
  documentId: string,
): DocumentTypeDto | null {
  const row = sqlite
    .prepare(
      `SELECT ${selectColumns}
       FROM document_types
       JOIN documents ON documents.document_type_id = document_types.id
       WHERE documents.id = ?`,
    )
    .get(documentId) as DocumentTypeRow | undefined;
  return row ? toDto(row) : null;
}

/** Types ordered by name; deactivated ones only on request. */
export function selectDocumentTypes(
  sqlite: BetterSqlite3.Database,
  includeInactive: boolean,
): readonly DocumentTypeDto[] {
  const rows = sqlite
    .prepare(
      `SELECT ${selectColumns}
       FROM document_types
       ${includeInactive ? '' : 'WHERE document_types.is_active = 1'}
       ORDER BY document_types.name`,
    )
    .all() as DocumentTypeRow[];
  return rows.map(toDto);
}

/** The route of one type in order; statuses that were deactivated only on request. */
export function selectStatusRoute(
  sqlite: BetterSqlite3.Database,
  input: { readonly documentTypeId: string; readonly includeInactive: boolean },
): readonly DocumentTypeStatusDto[] {
  const rows = sqlite
    .prepare(
      `SELECT ${selectStatusColumns}
       FROM document_type_statuses
       JOIN statuses ON statuses.id = document_type_statuses.status_id
       WHERE document_type_statuses.document_type_id = ?
         AND (? = 1 OR statuses.is_active = 1)
       ORDER BY document_type_statuses.sort_order`,
    )
    .all(input.documentTypeId, input.includeInactive ? 1 : 0) as DocumentTypeStatusRow[];
  return rows.map(toStatusDto);
}

/** One step of a route, or `null` when the type's route does not contain the status. */
export function selectRouteStatus(
  sqlite: BetterSqlite3.Database,
  input: { readonly documentTypeId: string; readonly statusId: string },
): DocumentTypeStatusDto | null {
  const row = sqlite
    .prepare(
      `SELECT ${selectStatusColumns}
       FROM document_type_statuses
       JOIN statuses ON statuses.id = document_type_statuses.status_id
       WHERE document_type_statuses.document_type_id = ?
         AND document_type_statuses.status_id = ?`,
    )
    .get(input.documentTypeId, input.statusId) as DocumentTypeStatusRow | undefined;
  return row ? toStatusDto(row) : null;
}
