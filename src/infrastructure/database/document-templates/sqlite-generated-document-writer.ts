import { generatedFind } from './sqlite-generated-records';
import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import type { GeneratedDocumentWriter, StoredGeneratedDocument } from '../../../application/document-templates/ports';

type RepositorySystem = { readonly createId: () => string; readonly now: () => string };
const defaultSystem: RepositorySystem = {
  createId: randomUUID,
  now: () => new Date().toISOString(),
};

/** Stores generated file changes using only the caller-owned SQLite transaction. */
export class SqliteGeneratedDocumentWriter implements GeneratedDocumentWriter<BetterSqlite3.Database> {
  public constructor(private readonly system: RepositorySystem = defaultSystem) {}

  public insert(
    transaction: BetterSqlite3.Database,
    input: { document: Omit<StoredGeneratedDocument, 'id' | 'createdAt' | 'updatedAt'> },
  ): StoredGeneratedDocument {
    const { document } = input;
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

  public find(
    transaction: BetterSqlite3.Database,
    input: { id: string },
  ): StoredGeneratedDocument | null {
    return generatedFind(transaction, input);
  }

  public rename(transaction: BetterSqlite3.Database, input: { id: string; title: string }): void {
    transaction
      .prepare('UPDATE generated_documents SET title = ?, updated_at = ? WHERE id = ?')
      .run(input.title, this.system.now(), input.id);
  }

  public setDocument(
    transaction: BetterSqlite3.Database,
    input: { id: string; documentId: string | null },
  ): void {
    transaction
      .prepare('UPDATE generated_documents SET document_id = ?, updated_at = ? WHERE id = ?')
      .run(input.documentId, this.system.now(), input.id);
  }

  public delete(transaction: BetterSqlite3.Database, input: { id: string }): void {
    transaction.prepare('DELETE FROM generated_documents WHERE id = ?').run(input.id);
  }

  public documentExists(
    transaction: BetterSqlite3.Database,
    input: { documentId: string },
  ): boolean {
    return (
      transaction.prepare('SELECT 1 FROM documents WHERE id = ?').get(input.documentId) !==
      undefined
    );
  }
}
