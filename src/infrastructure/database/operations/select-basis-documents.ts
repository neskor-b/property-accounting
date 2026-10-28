import type BetterSqlite3 from 'better-sqlite3';
import type { OperationBasisDocumentDto } from '../../../shared/operations/contract';
import { compareBasisDocuments } from '../../../shared/operation-types/basis-document-order';

type BasisDocumentRow = OperationBasisDocumentDto & {
  readonly operationId: string;
  readonly required: number | null;
};

/**
 * Basis documents of the given operations in basis order; an operation without any is absent.
 * One query for the whole set, whatever its size: list reads call it once per page.
 */
export function selectBasisDocuments(
  sqlite: BetterSqlite3.Database,
  operationIds: readonly string[],
): ReadonlyMap<string, readonly OperationBasisDocumentDto[]> {
  const rows = sqlite
    .prepare(
      `SELECT operation_basis_documents.operation_id AS operationId,
              documents.id AS documentId,
              documents.document_type_id AS documentTypeId,
              document_types.name AS documentTypeName,
              documents.number,
              documents.document_date AS documentDate,
              statuses.name AS statusName,
              CASE WHEN group_member.document_type_id IS NOT NULL THEN 1 ELSE requirement.is_required END AS required
       FROM operation_basis_documents
       JOIN operations ON operations.id = operation_basis_documents.operation_id
       JOIN documents ON documents.id = operation_basis_documents.document_id
       JOIN document_types ON document_types.id = documents.document_type_id
       JOIN statuses ON statuses.id = documents.status_id
       LEFT JOIN operation_type_document_types AS requirement
         ON requirement.operation_type_id = operations.operation_type_id
        AND requirement.document_type_id = documents.document_type_id
       LEFT JOIN operation_type_basis_group_types AS group_member
         ON group_member.operation_type_id = operations.operation_type_id
        AND group_member.document_type_id = documents.document_type_id
       WHERE operation_basis_documents.operation_id IN (SELECT value FROM json_each(?))`,
    )
    .all(JSON.stringify(operationIds)) as BasisDocumentRow[];
  const byOperation = new Map<string, OperationBasisDocumentDto[]>();
  rows.sort((left, right) =>
    compareBasisDocuments(
      { ...left, required: left.required === null ? null : left.required === 1 },
      { ...right, required: right.required === null ? null : right.required === 1 },
    ),
  );
  for (const row of rows) {
    const { operationId } = row;
    const basis: OperationBasisDocumentDto = {
      documentId: row.documentId,
      documentTypeId: row.documentTypeId,
      documentTypeName: row.documentTypeName,
      number: row.number,
      documentDate: row.documentDate,
      statusName: row.statusName,
    };
    const documents = byOperation.get(operationId) ?? [];
    documents.push(basis);
    byOperation.set(operationId, documents);
  }
  return byOperation;
}
