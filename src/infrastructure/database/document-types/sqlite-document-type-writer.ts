import type BetterSqlite3 from 'better-sqlite3';
import type { DocumentTypeWriter } from '../../../application/document-types/ports';
import type { DocumentTypeRequirements } from '../../../domain/document-types/document-types';
import type {
  DocumentTypeDto,
  DocumentTypeStatusDto,
} from '../../../shared/document-types/contract';
import { selectDocumentType, selectRouteStatus, selectStatusRoute } from './select-document-types';

/** SQLite `DocumentTypeWriter`; `updated_at` is stamped by the database clock. */
export class SqliteDocumentTypeWriter implements DocumentTypeWriter<BetterSqlite3.Database> {
  public find(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string },
  ): DocumentTypeDto | null {
    return selectDocumentType(transaction, input.id);
  }

  public isNameTaken(
    transaction: BetterSqlite3.Database,
    input: { readonly name: string; readonly exceptId: string | null },
  ): boolean {
    return (
      transaction
        .prepare('SELECT 1 FROM document_types WHERE name = ? AND (? IS NULL OR id <> ?) LIMIT 1')
        .get(input.name, input.exceptId, input.exceptId) !== undefined
    );
  }

  public hasPostedBasisOperations(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string },
  ): boolean {
    return (
      transaction
        .prepare(
          `SELECT 1
           FROM operations
           JOIN operation_basis_documents ON operation_basis_documents.operation_id = operations.id
           JOIN documents ON documents.id = operation_basis_documents.document_id
           WHERE documents.document_type_id = ? AND operations.state = 'POSTED'
           LIMIT 1`,
        )
        .get(input.id) !== undefined
    );
  }

  public listExistingStatusIds(
    transaction: BetterSqlite3.Database,
    input: { readonly ids: readonly string[] },
  ): readonly string[] {
    if (input.ids.length === 0) return [];
    const placeholders = input.ids.map(() => '?').join(', ');
    return (
      transaction
        .prepare(`SELECT id FROM statuses WHERE id IN (${placeholders})`)
        .all(...input.ids) as { id: string }[]
    ).map((row) => row.id);
  }

  public hasDocumentsOutsideRoute(
    transaction: BetterSqlite3.Database,
    input: { readonly documentTypeId: string; readonly statusIds: readonly string[] },
  ): boolean {
    const placeholders = input.statusIds.map(() => '?').join(', ');
    const query =
      input.statusIds.length === 0
        ? 'SELECT 1 FROM documents WHERE document_type_id = ? LIMIT 1'
        : `SELECT 1 FROM documents
           WHERE document_type_id = ? AND status_id NOT IN (${placeholders})
           LIMIT 1`;
    return transaction.prepare(query).get(input.documentTypeId, ...input.statusIds) !== undefined;
  }

  public listStatuses(
    transaction: BetterSqlite3.Database,
    input: { readonly documentTypeId: string; readonly includeInactive: boolean },
  ): readonly DocumentTypeStatusDto[] {
    return selectStatusRoute(transaction, input);
  }

  public findStatus(
    transaction: BetterSqlite3.Database,
    input: { readonly documentTypeId: string; readonly statusId: string },
  ): DocumentTypeStatusDto | null {
    return selectRouteStatus(transaction, input);
  }

  public insert(
    transaction: BetterSqlite3.Database,
    input: {
      readonly id: string;
      readonly name: string;
      readonly causesMovement: boolean;
      readonly requirements: DocumentTypeRequirements;
    },
  ): void {
    transaction
      .prepare(
        `INSERT INTO document_types (
           id, name, causes_movement,
           requires_number, requires_document_date,
           requires_register, requires_register_entry_number
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.id,
        input.name,
        input.causesMovement ? 1 : 0,
        input.requirements.requiresNumber ? 1 : 0,
        input.requirements.requiresDocumentDate ? 1 : 0,
        input.requirements.requiresRegister ? 1 : 0,
        input.requirements.requiresRegisterEntryNumber ? 1 : 0,
      );
  }

  public rename(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly name: string },
  ): void {
    transaction
      .prepare(
        `UPDATE document_types
         SET name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
      )
      .run(input.name, input.id);
  }

  public setRequirements(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly requirements: DocumentTypeRequirements },
  ): void {
    transaction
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
        input.requirements.requiresNumber ? 1 : 0,
        input.requirements.requiresDocumentDate ? 1 : 0,
        input.requirements.requiresRegister ? 1 : 0,
        input.requirements.requiresRegisterEntryNumber ? 1 : 0,
        input.id,
      );
  }

  public setCausesMovement(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly causesMovement: boolean },
  ): void {
    transaction
      .prepare(
        `UPDATE document_types
         SET causes_movement = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
      )
      .run(input.causesMovement ? 1 : 0, input.id);
  }

  public deactivate(transaction: BetterSqlite3.Database, input: { readonly id: string }): void {
    transaction
      .prepare(
        `UPDATE document_types
         SET is_active = 0,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
      )
      .run(input.id);
  }

  public replaceStatusRoute(
    transaction: BetterSqlite3.Database,
    input: { readonly documentTypeId: string; readonly statusIds: readonly string[] },
  ): void {
    const { documentTypeId, statusIds } = input;
    // Existing rows move past the new positions first, so the (type, sort order) key never collides
    // while the new order is written.
    const currentMaximum = transaction
      .prepare(
        `SELECT COALESCE(MAX(sort_order), -1) AS maximum
         FROM document_type_statuses WHERE document_type_id = ?`,
      )
      .get(documentTypeId) as { maximum: number };
    transaction
      .prepare(
        `UPDATE document_type_statuses SET sort_order = sort_order + ?
         WHERE document_type_id = ?`,
      )
      .run(currentMaximum.maximum + 1, documentTypeId);
    const upsert = transaction.prepare(
      `INSERT INTO document_type_statuses (
         document_type_id, status_id, sort_order, is_final
       ) VALUES (?, ?, ?, 0)
       ON CONFLICT(document_type_id, status_id) DO UPDATE SET
         sort_order = excluded.sort_order`,
    );
    statusIds.forEach((statusId, index) => {
      upsert.run(documentTypeId, statusId, index);
    });
    const placeholders = statusIds.map(() => '?').join(', ');
    transaction
      .prepare(
        `DELETE FROM document_type_statuses
         WHERE document_type_id = ? AND status_id NOT IN (${placeholders})`,
      )
      .run(documentTypeId, ...statusIds);
  }

  public setStatusFinality(
    transaction: BetterSqlite3.Database,
    input: { readonly documentTypeId: string; readonly statusId: string; readonly isFinal: boolean },
  ): void {
    transaction
      .prepare(
        `UPDATE document_type_statuses
         SET is_final = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE document_type_id = ? AND status_id = ?`,
      )
      .run(input.isFinal ? 1 : 0, input.documentTypeId, input.statusId);
  }
}
