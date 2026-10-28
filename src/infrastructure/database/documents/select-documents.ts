import { documentAttentionPredicate } from './document-attention-predicate';
import type BetterSqlite3 from 'better-sqlite3';
import type {
  DocumentAttentionFilter,
  DocumentCardDto,
  DocumentDto,
  LinkedOperationDto,
  LinkedOperationLineDto,
} from '../../../shared/documents/contract';
import { inventoryDocumentLinkPairs } from '../inventory/inventory-document-link-pairs';
import { readTagsByRecord } from '../record-tags/sqlite-record-tag-reader';

type DocumentRow = Omit<DocumentDto, 'isSigned' | 'tags'> & { readonly isSigned: number };

const documentSelect = `SELECT
  documents.id,
  documents.document_type_id AS documentTypeId,
  document_types.name AS documentTypeName,
  documents.number,
  documents.document_date AS documentDate,
  documents.status_id AS statusId,
  statuses.name AS statusName,
  documents.register_id AS registerId,
  document_registers.name AS registerName,
  documents.register_entry_number AS registerEntryNumber,
  documents.registered_on AS registeredOn,
  documents.is_signed AS isSigned,
  documents.note,
  documents.created_at AS createdAt,
  documents.updated_at AS updatedAt
FROM documents
JOIN document_types ON document_types.id = documents.document_type_id
JOIN statuses ON statuses.id = documents.status_id
JOIN document_type_statuses
  ON document_type_statuses.document_type_id = documents.document_type_id
 AND document_type_statuses.status_id = documents.status_id
LEFT JOIN document_registers ON document_registers.id = documents.register_id`;

function toDto(row: DocumentRow, tags: readonly string[]): DocumentDto {
  return { ...row, isSigned: row.isSigned === 1, tags };
}

/** One document with its tags, or `null` when the id is unknown. */
export function selectDocument(sqlite: BetterSqlite3.Database, id: string): DocumentDto | null {
  const row = sqlite.prepare(`${documentSelect} WHERE documents.id = ?`).get(id) as
    DocumentRow | undefined;
  if (!row) return null;
  return toDto(row, readTagsByRecord(sqlite, 'DOCUMENT', [id]).get(id) ?? []);
}

/** Filters of `selectDocumentPage`, already normalised by `DocumentQueries`. */
export type DocumentPageFilter = {
  readonly query: string;
  readonly ids?: readonly string[];
  readonly documentTypeIds?: readonly string[];
  readonly statusId?: string;
  readonly registerId?: string;
  readonly linkedToInventory?: true;
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly completion?: 'UNFINISHED' | 'FINAL';
  readonly attention?: DocumentAttentionFilter;
  readonly limit: number;
  readonly offset: number;
};

/** The page of documents, newest document date first, and the total the filter selects. */
export function selectDocumentPage(
  sqlite: BetterSqlite3.Database,
  filter: DocumentPageFilter,
): { readonly items: readonly DocumentDto[]; readonly total: number } {
  const parameters: unknown[] = [];
  const clauses: string[] = [];
  if (filter.query.length > 0) {
    clauses.push(`(
      catalog_casefold(documents.number) LIKE catalog_casefold(?)
      OR catalog_casefold(documents.register_entry_number) LIKE catalog_casefold(?)
    )`);
    const pattern = `%${filter.query}%`;
    parameters.push(pattern, pattern);
  }
  if (filter.ids !== undefined) {
    clauses.push(
      filter.ids.length === 0
        ? '0 = 1'
        : `documents.id IN (${filter.ids.map(() => '?').join(', ')})`,
    );
    parameters.push(...filter.ids);
  }
  if (filter.documentTypeIds !== undefined) {
    // An empty set excludes everything on purpose: it is how an operation type with no allowed
    // basis types is expressed, and degrading it into "no filter" would offer the user documents
    // the posting would then refuse.
    clauses.push(
      filter.documentTypeIds.length === 0
        ? '0 = 1'
        : `documents.document_type_id IN (${filter.documentTypeIds.map(() => '?').join(', ')})`,
    );
    parameters.push(...filter.documentTypeIds);
  }
  if (filter.statusId) {
    clauses.push('documents.status_id = ?');
    parameters.push(filter.statusId);
  }
  if (filter.registerId) {
    clauses.push('documents.register_id = ?');
    parameters.push(filter.registerId);
  }
  if (filter.linkedToInventory) {
    clauses.push(`documents.id IN (SELECT document_id FROM (${inventoryDocumentLinkPairs}))`);
  }
  if (filter.dateFrom) {
    clauses.push('documents.document_date >= ?');
    parameters.push(filter.dateFrom);
  }
  if (filter.dateTo) {
    clauses.push('documents.document_date <= ?');
    parameters.push(filter.dateTo);
  }
  if (filter.completion) {
    clauses.push('document_type_statuses.is_final = ?');
    parameters.push(filter.completion === 'FINAL' ? 1 : 0);
  }
  if (filter.attention) clauses.push(documentAttentionPredicate(filter.attention));
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = sqlite
    .prepare(
      `SELECT COUNT(*) AS count
       FROM documents
       JOIN document_types ON document_types.id = documents.document_type_id
       JOIN statuses ON statuses.id = documents.status_id
       JOIN document_type_statuses
         ON document_type_statuses.document_type_id = documents.document_type_id
        AND document_type_statuses.status_id = documents.status_id
       ${where}`,
    )
    .get(...parameters) as { count: number };
  const rows = sqlite
    .prepare(
      `${documentSelect}
       ${where}
       ORDER BY documents.document_date DESC, documents.created_at DESC, documents.id
       LIMIT ? OFFSET ?`,
    )
    .all(...parameters, filter.limit, filter.offset) as DocumentRow[];
  const tagsByDocument = readTagsByRecord(
    sqlite,
    'DOCUMENT',
    rows.map((row) => row.id),
  );
  return {
    items: rows.map((row) => toDto(row, tagsByDocument.get(row.id) ?? [])),
    total: total.count,
  };
}

function selectLinkedDocuments(sqlite: BetterSqlite3.Database, id: string): DocumentDto[] {
  const rows = sqlite
    .prepare(
      `${documentSelect}
       JOIN (
         SELECT target_document_id AS linked_document_id
         FROM document_links WHERE source_document_id = ?
         UNION
         SELECT source_document_id AS linked_document_id
         FROM document_links WHERE target_document_id = ?
       ) links ON links.linked_document_id = documents.id
       ORDER BY documents.document_date DESC, documents.id`,
    )
    .all(id, id) as DocumentRow[];
  const tagsByDocument = readTagsByRecord(
    sqlite,
    'DOCUMENT',
    rows.map((row) => row.id),
  );
  return rows.map((row) => toDto(row, tagsByDocument.get(row.id) ?? []));
}

function selectLinkedOperationLines(
  sqlite: BetterSqlite3.Database,
  operationId: string,
): LinkedOperationLineDto[] {
  return sqlite
    .prepare(
      `SELECT operation_lines.inventory_item_id AS inventoryItemId,
              inventory_items.nomenclature_number AS nomenclatureNumber,
              inventory_items.name AS inventoryName,
              inventory_items.unit,
              operation_lines.quantity_milli AS quantityMilli,
              operation_lines.served_since AS sourceServedSince,
              CASE operation_types.primitive
                WHEN 'TRANSFER' THEN operation_lines.served_since
                WHEN 'COMMISSION' THEN operations.operation_date
              END AS destinationServedSince
       FROM operation_lines
       JOIN operations ON operations.id = operation_lines.operation_id
       JOIN operation_types ON operation_types.id = operations.operation_type_id
       JOIN inventory_items ON inventory_items.id = operation_lines.inventory_item_id
       WHERE operation_lines.operation_id = ?
       ORDER BY operation_lines.created_at, operation_lines.id`,
    )
    .all(operationId) as LinkedOperationLineDto[];
}

function selectLinkedOperations(
  sqlite: BetterSqlite3.Database,
  documentId: string,
): LinkedOperationDto[] {
  const operations = sqlite
    .prepare(
      `SELECT
         operations.id,
         operations.operation_type_id AS operationTypeId,
         operation_types.name AS operationTypeName,
         operations.state,
         operations.operation_date AS operationDate,
         operations.note
       FROM operations
       JOIN operation_types ON operation_types.id = operations.operation_type_id
       JOIN operation_basis_documents ON operation_basis_documents.operation_id = operations.id
       WHERE operation_basis_documents.document_id = ?
       ORDER BY operations.operation_date DESC, operations.created_at DESC, operations.id`,
    )
    .all(documentId) as Omit<LinkedOperationDto, 'lines'>[];
  return operations.map((operation) => ({
    ...operation,
    lines: selectLinkedOperationLines(sqlite, operation.id),
  }));
}

/** The document with its linked documents, operations and inventory count; `null` when unknown. */
export function selectDocumentCard(
  sqlite: BetterSqlite3.Database,
  id: string,
): DocumentCardDto | null {
  const document = selectDocument(sqlite, id);
  if (!document) return null;
  const linkedInventoryCount = sqlite
    .prepare(
      `SELECT COUNT(DISTINCT inventory_item_id) FROM (${inventoryDocumentLinkPairs}) WHERE document_id = ?`,
    )
    .pluck()
    .get(id) as number;
  return {
    ...document,
    linkedInventoryCount,
    linkedDocuments: selectLinkedDocuments(sqlite, id),
    linkedOperations: selectLinkedOperations(sqlite, id),
  };
}
