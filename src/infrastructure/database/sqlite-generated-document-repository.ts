import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import type {
  GeneratedDocumentRepository,
  GeneratedDocumentSearch,
  GeneratedDocumentSummary,
  StoredGeneratedDocument,
} from '../../application/ports/document-template-repository';

type RepositorySystem = { readonly createId: () => string; readonly now: () => string };
const defaultSystem: RepositorySystem = {
  createId: randomUUID,
  now: () => new Date().toISOString(),
};

const generatedColumns = `
  generated_documents.id, template_id AS templateId, template_name AS templateName,
  document_id AS documentId, title, file_name AS fileName, file_bytes AS fileBytes,
  input_values AS inputValuesJson, generated_documents.created_at AS createdAt,
  generated_documents.updated_at AS updatedAt`;

export class SqliteGeneratedDocumentRepository implements GeneratedDocumentRepository<BetterSqlite3.Database> {
  public constructor(private readonly system: RepositorySystem = defaultSystem) {}

  public insert(input: {
    transaction: BetterSqlite3.Database;
    document: Omit<StoredGeneratedDocument, 'id' | 'createdAt' | 'updatedAt'>;
  }): StoredGeneratedDocument {
    const { transaction, document } = input;
    const id = this.system.createId();
    const now = this.system.now();
    transaction
      .prepare(
        `INSERT INTO generated_documents
      (id, template_id, template_name, document_id, title, file_name, file_bytes, input_values, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        document.templateId,
        document.templateName,
        document.documentId,
        document.title,
        document.fileName,
        document.fileBytes,
        document.inputValuesJson,
        now,
        now,
      );
    return { ...document, id, createdAt: now, updatedAt: now };
  }

  public find(input: {
    transaction: BetterSqlite3.Database;
    id: string;
  }): StoredGeneratedDocument | null {
    const row = input.transaction
      .prepare(
        `SELECT ${generatedColumns} FROM generated_documents WHERE generated_documents.id = ?`,
      )
      .get(input.id) as StoredGeneratedDocument | undefined;
    return row ? { ...row, fileBytes: new Uint8Array(row.fileBytes) } : null;
  }

  public list(input: { transaction: BetterSqlite3.Database; search: GeneratedDocumentSearch }): {
    items: readonly GeneratedDocumentSummary[];
    total: number;
  } {
    const { transaction, search } = input;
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

  public rename(input: { transaction: BetterSqlite3.Database; id: string; title: string }): void {
    input.transaction
      .prepare('UPDATE generated_documents SET title = ?, updated_at = ? WHERE id = ?')
      .run(input.title, this.system.now(), input.id);
  }

  public setDocument(input: {
    transaction: BetterSqlite3.Database;
    id: string;
    documentId: string | null;
  }): void {
    input.transaction
      .prepare('UPDATE generated_documents SET document_id = ?, updated_at = ? WHERE id = ?')
      .run(input.documentId, this.system.now(), input.id);
  }

  public delete(input: { transaction: BetterSqlite3.Database; id: string }): void {
    input.transaction.prepare('DELETE FROM generated_documents WHERE id = ?').run(input.id);
  }

  public documentExists(input: {
    transaction: BetterSqlite3.Database;
    documentId: string;
  }): boolean {
    return (
      input.transaction.prepare('SELECT 1 FROM documents WHERE id = ?').get(input.documentId) !==
      undefined
    );
  }
}
