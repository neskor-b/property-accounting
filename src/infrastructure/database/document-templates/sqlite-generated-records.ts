
import type BetterSqlite3 from 'better-sqlite3';
import type { GeneratedDocumentSearch, GeneratedDocumentSummary, StoredGeneratedDocument } from '../../../application/document-templates/ports';

const generatedColumns = `
  generated_documents.id, template_id AS templateId, template_name AS templateName,
  document_id AS documentId, title, file_name AS fileName, file_bytes AS fileBytes,
  input_values AS inputValuesJson, generated_documents.created_at AS createdAt,
  generated_documents.updated_at AS updatedAt`;

/** Reads stored generated records without a transaction or failure mapping. */
export function generatedFind(
  transaction: BetterSqlite3.Database,
  input: { id: string },
): StoredGeneratedDocument | null {
  const row = transaction
    .prepare(`SELECT ${generatedColumns} FROM generated_documents WHERE generated_documents.id = ?`)
    .get(input.id) as StoredGeneratedDocument | undefined;
  return row ? { ...row, fileBytes: new Uint8Array(row.fileBytes) } : null;
}

/** Reads stored generated records without a transaction or failure mapping. */
export function generatedList(
  transaction: BetterSqlite3.Database,
  input: { search: GeneratedDocumentSearch },
): {
  items: readonly GeneratedDocumentSummary[];
  total: number;
} {
  const { search } = input;
  transaction.function('generated_document_casefold', { deterministic: true }, (value: string) =>
    value.toLocaleLowerCase('uk-UA'),
  );
  const clauses: string[] = [];
  const values: string[] = [];
  if (search.query) {
    clauses.push('instr(generated_document_casefold(generated_documents.title), ?) > 0');
    values.push(search.query.toLocaleLowerCase('uk-UA'));
  }
  if (search.templateId !== undefined) {
    clauses.push('generated_documents.template_id = ?');
    values.push(search.templateId);
  }
  if (search.documentId !== undefined) {
    clauses.push('generated_documents.document_id = ?');
    values.push(search.documentId);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = transaction
    .prepare(`SELECT COUNT(*) AS count FROM generated_documents ${where}`)
    .get(...values) as { count: number };
  const items = transaction
    .prepare(
      `SELECT
      generated_documents.id, generated_documents.template_id AS templateId,
      generated_documents.template_name AS templateName,
      generated_documents.document_id AS documentId,
      generated_documents.title, generated_documents.file_name AS fileName,
      generated_documents.created_at AS createdAt, generated_documents.updated_at AS updatedAt,
      CASE WHEN documents.id IS NULL THEN NULL
        WHEN documents.number IS NULL THEN document_types.name
        ELSE document_types.name || ' ' || documents.number END AS documentLabel
      FROM generated_documents
      LEFT JOIN documents ON documents.id = generated_documents.document_id
      LEFT JOIN document_types ON document_types.id = documents.document_type_id
      ${where}
      ORDER BY generated_documents.created_at DESC, generated_documents.id
      LIMIT ? OFFSET ?`,
    )
    .all(...values, search.limit, search.offset) as GeneratedDocumentSummary[];
  return { items, total: total.count };
}
