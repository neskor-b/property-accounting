import type BetterSqlite3 from 'better-sqlite3';
import type {
  OperationTypeBasisDocumentDto,
  OperationTypeDto,
} from '../../../shared/operation-types/contract';
import type { MovementPrimitive } from '../../../shared/operations/movement';
import { compareBasisDocuments } from '../../../shared/operation-types/basis-document-order';

type OperationTypeRow = {
  readonly id: string;
  readonly name: string;
  readonly primitive: MovementPrimitive;
  readonly isActive: number;
  readonly updatedAt: string;
};

const selectColumns = `id,
  name,
  primitive,
  is_active AS isActive,
  updated_at AS updatedAt`;

function toDto(
  row: OperationTypeRow,
  basisDocuments: readonly OperationTypeBasisDocumentDto[],
): OperationTypeDto {
  return {
    id: row.id,
    name: row.name,
    primitive: row.primitive,
    basisDocuments,
    isActive: row.isActive === 1,
    updatedAt: row.updatedAt,
  };
}

type BasisDocumentRow = {
  readonly operationTypeId: string;
  readonly documentTypeId: string;
  readonly documentTypeName: string;
  readonly documentTypeIsActive: number;
  readonly required: number;
};

const basisDocumentColumns = `requirement.operation_type_id AS operationTypeId,
  requirement.document_type_id AS documentTypeId,
  document_types.name AS documentTypeName,
  document_types.is_active AS documentTypeIsActive,
  requirement.is_required AS required`;

function toBasisDocument(row: BasisDocumentRow): OperationTypeBasisDocumentDto {
  return {
    documentTypeId: row.documentTypeId,
    documentTypeName: row.documentTypeName,
    documentTypeIsActive: row.documentTypeIsActive === 1,
    required: row.required === 1,
  };
}

/** One type with its basis list in basis order, or `null` when the id is unknown. */
export function selectOperationType(
  sqlite: BetterSqlite3.Database,
  id: string,
): OperationTypeDto | null {
  const row = sqlite
    .prepare(`SELECT ${selectColumns} FROM operation_types WHERE id = ?`)
    .get(id) as OperationTypeRow | undefined;
  if (!row) return null;
  const basisDocuments = sqlite
    .prepare(
      `SELECT ${basisDocumentColumns}
       FROM operation_type_document_types AS requirement
       JOIN document_types ON document_types.id = requirement.document_type_id
       WHERE requirement.operation_type_id = ?`,
    )
    .all(id) as BasisDocumentRow[];
  return toDto(row, basisDocuments.map(toBasisDocument).sort(compareBasisDocuments));
}

/** Types ordered by name, each with its basis list; deactivated ones only on request. */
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
  const basisRows = sqlite
    .prepare(
      `SELECT ${basisDocumentColumns}
       FROM operation_type_document_types AS requirement
       JOIN document_types ON document_types.id = requirement.document_type_id`,
    )
    .all() as BasisDocumentRow[];
  const basisByOperationType = new Map<string, OperationTypeBasisDocumentDto[]>();
  for (const basisRow of basisRows) {
    const existing = basisByOperationType.get(basisRow.operationTypeId);
    if (existing) {
      existing.push(toBasisDocument(basisRow));
    } else {
      basisByOperationType.set(basisRow.operationTypeId, [toBasisDocument(basisRow)]);
    }
  }
  return rows.map((row) =>
    toDto(row, (basisByOperationType.get(row.id) ?? []).sort(compareBasisDocuments)),
  );
}
