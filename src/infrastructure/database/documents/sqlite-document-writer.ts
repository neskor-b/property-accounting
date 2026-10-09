import type BetterSqlite3 from 'better-sqlite3';
import type { DocumentLinkPair, DocumentWriter } from '../../../application/documents/ports';
import type { DocumentDetails, DocumentInput } from '../../../domain/documents/documents';
import type { DocumentDto } from '../../../shared/documents/contract';
import { selectDocument } from './select-documents';

/** SQLite `DocumentWriter`; stamps `created_at` and `updated_at` from the injected clock. */
export class SqliteDocumentWriter implements DocumentWriter<BetterSqlite3.Database> {
  public constructor(private readonly clock: { readonly now: () => string }) {}

  public find(transaction: BetterSqlite3.Database, input: { readonly id: string }): DocumentDto | null {
    return selectDocument(transaction, input.id);
  }

  public findRegister(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string },
  ): { readonly isActive: boolean } | null {
    const row = transaction
      .prepare('SELECT is_active AS isActive FROM document_registers WHERE id = ?')
      .get(input.id) as { isActive: number } | undefined;
    return row ? { isActive: row.isActive === 1 } : null;
  }

  public isStatusAllowed(
    transaction: BetterSqlite3.Database,
    input: {
      readonly documentTypeId: string;
      readonly statusId: string;
      readonly retained: { readonly documentTypeId: string; readonly statusId: string } | null;
    },
  ): boolean {
    return (
      transaction
        .prepare(
          `SELECT 1
           FROM document_type_statuses
           JOIN document_types
             ON document_types.id = document_type_statuses.document_type_id
           JOIN statuses ON statuses.id = document_type_statuses.status_id
           WHERE document_type_statuses.document_type_id = ?
             AND document_type_statuses.status_id = ?
             AND document_types.is_active = 1
             AND (
               statuses.is_active = 1
               OR (? = document_type_statuses.document_type_id
                   AND ? = document_type_statuses.status_id)
             )`,
        )
        .get(
          input.documentTypeId,
          input.statusId,
          input.retained?.documentTypeId ?? '',
          input.retained?.statusId ?? '',
        ) !== undefined
    );
  }

  public hasDuplicate(
    transaction: BetterSqlite3.Database,
    input: { readonly details: DocumentDetails; readonly exceptId: string | null },
  ): boolean {
    const exclusion = input.exceptId === null ? '' : 'AND id <> ?';
    const parameters = [
      input.details.documentTypeId,
      input.details.number,
      input.details.documentDate,
      ...(input.exceptId === null ? [] : [input.exceptId]),
    ];
    return (
      transaction
        .prepare(
          `SELECT 1 FROM documents
           WHERE document_type_id = ? AND number = ? AND document_date = ?
           ${exclusion}
           LIMIT 1`,
        )
        .get(...parameters) !== undefined
    );
  }

  public countReferencingOperations(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string },
  ): number {
    return (
      transaction
        .prepare('SELECT COUNT(*) AS count FROM operations WHERE document_id = ?')
        .get(input.id) as { count: number }
    ).count;
  }

  public isLinked(transaction: BetterSqlite3.Database, input: DocumentLinkPair): boolean {
    return (
      transaction
        .prepare(
          'SELECT 1 FROM document_links WHERE source_document_id = ? AND target_document_id = ?',
        )
        .get(input.sourceDocumentId, input.targetDocumentId) !== undefined
    );
  }

  public insert(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly document: DocumentInput },
  ): void {
    const timestamp = this.clock.now();
    const { document } = input;
    transaction
      .prepare(
        `INSERT INTO documents (
           id, document_type_id, number, document_date, status_id,
           register_id, register_entry_number, registered_on, is_signed,
           note, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.id,
        document.documentTypeId,
        document.number,
        document.documentDate,
        document.statusId,
        document.registerId,
        document.registerEntryNumber,
        document.registeredOn,
        document.isSigned ? 1 : 0,
        document.note,
        timestamp,
        timestamp,
      );
  }

  public update(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly details: DocumentDetails },
  ): void {
    const { details } = input;
    transaction
      .prepare(
        `UPDATE documents
         SET document_type_id = ?, number = ?, document_date = ?,
             register_id = ?, register_entry_number = ?,
             registered_on = ?, note = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        details.documentTypeId,
        details.number,
        details.documentDate,
        details.registerId,
        details.registerEntryNumber,
        details.registeredOn,
        details.note,
        this.clock.now(),
        input.id,
      );
  }

  public setStatus(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly statusId: string },
  ): void {
    transaction
      .prepare('UPDATE documents SET status_id = ?, updated_at = ? WHERE id = ?')
      .run(input.statusId, this.clock.now(), input.id);
  }

  public setSigned(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly isSigned: boolean },
  ): void {
    transaction
      .prepare('UPDATE documents SET is_signed = ?, updated_at = ? WHERE id = ?')
      .run(input.isSigned ? 1 : 0, this.clock.now(), input.id);
  }

  public delete(transaction: BetterSqlite3.Database, input: { readonly id: string }): void {
    transaction
      .prepare('DELETE FROM document_links WHERE source_document_id = ? OR target_document_id = ?')
      .run(input.id, input.id);
    transaction.prepare('DELETE FROM documents WHERE id = ?').run(input.id);
  }

  public link(transaction: BetterSqlite3.Database, input: DocumentLinkPair): void {
    transaction
      .prepare(
        `INSERT INTO document_links (source_document_id, target_document_id, created_at)
         VALUES (?, ?, ?)`,
      )
      .run(input.sourceDocumentId, input.targetDocumentId, this.clock.now());
  }

  public unlink(transaction: BetterSqlite3.Database, input: DocumentLinkPair): void {
    transaction
      .prepare(
        `DELETE FROM document_links
         WHERE (source_document_id = ? AND target_document_id = ?)
            OR (source_document_id = ? AND target_document_id = ?)`,
      )
      .run(
        input.sourceDocumentId,
        input.targetDocumentId,
        input.targetDocumentId,
        input.sourceDocumentId,
      );
  }
}
