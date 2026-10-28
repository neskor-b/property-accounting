import type BetterSqlite3 from 'better-sqlite3';
import type {
  DocumentTypeState,
  OperationTypeWriter,
} from '../../../application/operation-types/ports';
import type {
  BasisDocumentGroupRule,
  BasisDocumentRule,
  OperationTypeDto,
} from '../../../shared/operation-types/contract';
import type { MovementPrimitive } from '../../../shared/operations/movement';
import { selectOperationType } from './select-operation-types';

/** SQLite `OperationTypeWriter`; `updated_at` is stamped by the database clock. */
export class SqliteOperationTypeWriter implements OperationTypeWriter<BetterSqlite3.Database> {
  public find(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string },
  ): OperationTypeDto | null {
    return selectOperationType(transaction, input.id);
  }

  public isNameTaken(
    transaction: BetterSqlite3.Database,
    input: { readonly name: string; readonly exceptId: string | null },
  ): boolean {
    return (
      transaction
        .prepare('SELECT 1 FROM operation_types WHERE name = ? AND (? IS NULL OR id <> ?) LIMIT 1')
        .get(input.name, input.exceptId, input.exceptId) !== undefined
    );
  }

  public listDocumentTypeStates(
    transaction: BetterSqlite3.Database,
    input: { readonly ids: readonly string[] },
  ): readonly DocumentTypeState[] {
    if (input.ids.length === 0) return [];
    const placeholders = input.ids.map(() => '?').join(', ');
    const rows = transaction
      .prepare(
        `SELECT id, causes_movement AS causesMovement, is_active AS isActive
         FROM document_types
         WHERE id IN (${placeholders})`,
      )
      .all(...input.ids) as { id: string; causesMovement: number; isActive: number }[];
    return rows.map((row) => ({
      id: row.id,
      causesMovement: row.causesMovement === 1,
      isActive: row.isActive === 1,
    }));
  }

  public insert(
    transaction: BetterSqlite3.Database,
    input: {
      readonly id: string;
      readonly name: string;
      readonly primitive: MovementPrimitive;
    },
  ): void {
    transaction
      .prepare('INSERT INTO operation_types (id, name, primitive) VALUES (?, ?, ?)')
      .run(input.id, input.name, input.primitive);
  }

  public rename(
    transaction: BetterSqlite3.Database,
    input: { readonly id: string; readonly name: string },
  ): void {
    transaction
      .prepare(
        `UPDATE operation_types
         SET name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
      )
      .run(input.name, input.id);
  }

  public deactivate(transaction: BetterSqlite3.Database, input: { readonly id: string }): void {
    transaction
      .prepare(
        `UPDATE operation_types
         SET is_active = 0,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
      )
      .run(input.id);
  }

  public replaceBasisDocuments(
    transaction: BetterSqlite3.Database,
    input: {
      readonly id: string;
      readonly basisDocuments: readonly BasisDocumentRule[];
      readonly basisDocumentGroups: readonly BasisDocumentGroupRule[];
    },
  ): void {
    transaction
      .prepare('DELETE FROM operation_type_basis_groups WHERE operation_type_id = ?')
      .run(input.id);
    const insertGroup = transaction.prepare(
      'INSERT INTO operation_type_basis_groups (operation_type_id, id, name) VALUES (?, ?, ?)',
    );
    const insertMember = transaction.prepare(
      'INSERT INTO operation_type_basis_group_types (operation_type_id, group_id, document_type_id) VALUES (?, ?, ?)',
    );
    for (const group of input.basisDocumentGroups) {
      insertGroup.run(input.id, group.id, group.name.trim());
      for (const typeId of group.documentTypeIds) insertMember.run(input.id, group.id, typeId);
    }
    transaction
      .prepare('DELETE FROM operation_type_document_types WHERE operation_type_id = ?')
      .run(input.id);
    const insert = transaction.prepare(
      `INSERT INTO operation_type_document_types (operation_type_id, document_type_id, is_required)
       VALUES (?, ?, ?)`,
    );
    for (const rule of input.basisDocuments) {
      insert.run(input.id, rule.documentTypeId, rule.required ? 1 : 0);
    }
    transaction
      .prepare(
        `UPDATE operation_types
         SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`,
      )
      .run(input.id);
  }
}
