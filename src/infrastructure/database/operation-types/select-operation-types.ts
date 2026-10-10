import type BetterSqlite3 from 'better-sqlite3';
import type { OperationTypeDto } from '../../../shared/operation-types/contract';
import type { MovementPrimitive } from '../../../shared/operations/movement';

type OperationTypeRow = {
  readonly id: string;
  readonly name: string;
  readonly primitive: MovementPrimitive;
  readonly basisDocumentRequired: number;
  readonly isActive: number;
  readonly updatedAt: string;
};

const selectColumns = `id,
  name,
  primitive,
  basis_document_required AS basisDocumentRequired,
  is_active AS isActive,
  updated_at AS updatedAt`;

function toDto(row: OperationTypeRow, allowedDocumentTypeIds: readonly string[]): OperationTypeDto {
  return {
    id: row.id,
    name: row.name,
    primitive: row.primitive,
    basisDocumentRequired: row.basisDocumentRequired === 1,
    allowedDocumentTypeIds,
    isActive: row.isActive === 1,
    updatedAt: row.updatedAt,
  };
}

/** One type with its allow-list of document types, or `null` when the id is unknown. */
export function selectOperationType(
  sqlite: BetterSqlite3.Database,
  id: string,
): OperationTypeDto | null {
  const row = sqlite
    .prepare(`SELECT ${selectColumns} FROM operation_types WHERE id = ?`)
    .get(id) as OperationTypeRow | undefined;
  if (!row) return null;
  const allowed = sqlite
    .prepare(
      `SELECT document_type_id AS documentTypeId
       FROM operation_type_document_types
       WHERE operation_type_id = ?
       ORDER BY document_type_id`,
    )
    .all(id) as { documentTypeId: string }[];
  return toDto(
    row,
    allowed.map((entry) => entry.documentTypeId),
  );
}

/** Types ordered by name, each with its allow-list; deactivated ones only on request. */
export function selectOperationTypes(
  sqlite: BetterSqlite3.Database,
  includeInactive: boolean,
): readonly OperationTypeDto[] {
  const rows = sqlite
    .prepare(
      `SELECT ${selectColumns}
       FROM operation_types
       ${includeInactive ? '' : 'WHERE is_active = 1'}
       ORDER BY name`,
    )
    .all() as OperationTypeRow[];
  const allowlist = sqlite
    .prepare(
      `SELECT operation_type_id AS operationTypeId, document_type_id AS documentTypeId
       FROM operation_type_document_types
       ORDER BY document_type_id`,
    )
    .all() as { operationTypeId: string; documentTypeId: string }[];
  const allowedByOperationType = new Map<string, string[]>();
  for (const entry of allowlist) {
    const existing = allowedByOperationType.get(entry.operationTypeId);
    if (existing) {
      existing.push(entry.documentTypeId);
    } else {
      allowedByOperationType.set(entry.operationTypeId, [entry.documentTypeId]);
    }
  }
  return rows.map((row) => toDto(row, allowedByOperationType.get(row.id) ?? []));
}
