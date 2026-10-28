import type BetterSqlite3 from 'better-sqlite3';
import type { TemplateAutofillWriter } from '../../../application/document-templates/ports';
import type { GenerationSource } from '../../../domain/document-templates';

/**
 * Stores the remembered role and field choices and the source operation of a generated file
 * using only the caller-owned SQLite transaction. Entries are upserted in order, so for a
 * repeated role or field the last one wins.
 */
export class SqliteTemplateAutofillWriter implements TemplateAutofillWriter<BetterSqlite3.Database> {
  public findOperation(
    transaction: BetterSqlite3.Database,
    input: { operationId: string },
  ): { operationTypeId: string; basisDocumentIds: readonly string[] } | null {
    const operationTypeId = transaction
      .prepare('SELECT operation_type_id FROM operations WHERE id = ?')
      .pluck()
      .get(input.operationId) as string | undefined;
    if (operationTypeId === undefined) return null;
    const basisDocumentIds = transaction
      .prepare('SELECT document_id FROM operation_basis_documents WHERE operation_id = ?')
      .pluck()
      .all(input.operationId) as string[];
    return { operationTypeId, basisDocumentIds };
  }

  public saveChoices(
    transaction: BetterSqlite3.Database,
    input: { templateId: string; operationTypeId: string; source: GenerationSource },
  ): void {
    const saveRole = transaction.prepare(
      `INSERT INTO document_template_role_sides (role_id, operation_type_id, side)
       VALUES (?, ?, ?)
       ON CONFLICT (role_id, operation_type_id) DO UPDATE SET side = excluded.side`,
    );
    for (const { roleId, side } of input.source.roleSides)
      saveRole.run(roleId, input.operationTypeId, side);
    const saveField = transaction.prepare(
      `INSERT INTO document_template_field_sources (template_id, operation_type_id, field_name, source)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (template_id, operation_type_id, field_name) DO UPDATE SET source = excluded.source`,
    );
    for (const { field, source } of input.source.fieldSources)
      saveField.run(input.templateId, input.operationTypeId, field, source);
  }

  public recordSourceOperation(
    transaction: BetterSqlite3.Database,
    input: { generatedDocumentId: string; operationId: string },
  ): void {
    transaction
      .prepare(
        'INSERT INTO generated_document_operations (generated_document_id, operation_id) VALUES (?, ?)',
      )
      .run(input.generatedDocumentId, input.operationId);
  }
}
