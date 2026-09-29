import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import type { DocumentTemplateRepository, StoredTemplate, TemplateListSource, TemplateSummary } from '../../application/ports/document-template-repository';

type RepositorySystem = { readonly createId: () => string; readonly now: () => string };
const defaultSystem: RepositorySystem = { createId: randomUUID, now: () => new Date().toISOString() };

const templateColumns = `
  id, name, source_file_name AS sourceFileName, source_bytes AS sourceBytes,
  source_sha256 AS sourceSha256,
  created_at AS createdAt, updated_at AS updatedAt`;

export class SqliteDocumentTemplateRepository implements DocumentTemplateRepository<BetterSqlite3.Database> {
  public constructor(private readonly system: RepositorySystem = defaultSystem) {}

  public insert(input: { transaction: BetterSqlite3.Database; template: Omit<StoredTemplate, 'createdAt' | 'updatedAt'> }): StoredTemplate {
    const { transaction, template } = input;
    const now = this.system.now();
    transaction.prepare(`INSERT INTO document_templates
      (id, name, source_file_name, source_bytes, source_sha256, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(template.id, template.name, template.sourceFileName, template.sourceBytes, template.sourceSha256, now, now);
    return { ...template, createdAt: now, updatedAt: now };
  }

  public find(input: { transaction: BetterSqlite3.Database; id: string }): StoredTemplate | null {
    const row = input.transaction.prepare(`SELECT ${templateColumns} FROM document_templates WHERE id = ?`).get(input.id) as StoredTemplate | undefined;
    return row ? { ...row, sourceBytes: new Uint8Array(row.sourceBytes) } : null;
  }

  public findSummary(input: { transaction: BetterSqlite3.Database; id: string }): TemplateSummary | null {
    return input.transaction.prepare(`SELECT id, name, source_file_name AS sourceFileName,
      source_sha256 AS sourceSha256, created_at AS createdAt, updated_at AS updatedAt,
      (SELECT COUNT(*) FROM generated_documents WHERE template_id = document_templates.id) AS generatedCount
      FROM document_templates WHERE id = ?`).get(input.id) as TemplateSummary | undefined ?? null;
  }

  public list(input: { transaction: BetterSqlite3.Database }): readonly TemplateListSource[] {
    const rows = input.transaction.prepare(`SELECT
      id, name, source_file_name AS sourceFileName, source_bytes AS sourceBytes, source_sha256 AS sourceSha256,
      created_at AS createdAt, updated_at AS updatedAt,
      (SELECT COUNT(*) FROM generated_documents WHERE template_id = document_templates.id) AS generatedCount
      FROM document_templates ORDER BY updated_at DESC, id`).all() as TemplateListSource[];
    return rows.map((row) => ({ ...row, sourceBytes: new Uint8Array(row.sourceBytes) }));
  }

  public rename(input: { transaction: BetterSqlite3.Database; id: string; name: string }): void {
    input.transaction.prepare('UPDATE document_templates SET name = ?, updated_at = ? WHERE id = ?')
      .run(input.name, this.system.now(), input.id);
  }

  public delete(input: { transaction: BetterSqlite3.Database; id: string }): void {
    input.transaction.prepare('DELETE FROM document_templates WHERE id = ?').run(input.id);
  }
}
