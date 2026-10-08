import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import type {
  TemplateFieldAddress,
  TemplateFieldCaseSetting,
  TemplateFieldKind,
  TemplateFieldKindSetting,
  TemplateFieldRoleSetting,
  TemplateRole,
} from '../../domain/document-templates';
import type { GrammaticalCase } from '../../domain/inflection';
import type {
  DocumentTemplateRepository,
  StoredTemplate,
  TemplateListSource,
  TemplateSummary,
} from '../../application/ports/document-template-repository';

type RepositorySystem = { readonly createId: () => string; readonly now: () => string };
const defaultSystem: RepositorySystem = {
  createId: randomUUID,
  now: () => new Date().toISOString(),
};

const templateColumns = `
  id, name, source_file_name AS sourceFileName, source_bytes AS sourceBytes,
  source_sha256 AS sourceSha256,
  created_at AS createdAt, updated_at AS updatedAt`;

export class SqliteDocumentTemplateRepository implements DocumentTemplateRepository<BetterSqlite3.Database> {
  public constructor(private readonly system: RepositorySystem = defaultSystem) {}

  public insert(input: {
    transaction: BetterSqlite3.Database;
    template: Omit<StoredTemplate, 'createdAt' | 'updatedAt'>;
  }): StoredTemplate {
    const { transaction, template } = input;
    const now = this.system.now();
    transaction
      .prepare(
        `INSERT INTO document_templates
      (id, name, source_file_name, source_bytes, source_sha256, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        template.id,
        template.name,
        template.sourceFileName,
        template.sourceBytes,
        template.sourceSha256,
        now,
        now,
      );
    return { ...template, createdAt: now, updatedAt: now };
  }

  public find(input: { transaction: BetterSqlite3.Database; id: string }): StoredTemplate | null {
    const row = input.transaction
      .prepare(`SELECT ${templateColumns} FROM document_templates WHERE id = ?`)
      .get(input.id) as StoredTemplate | undefined;
    return row ? { ...row, sourceBytes: new Uint8Array(row.sourceBytes) } : null;
  }

  public findSummary(input: {
    transaction: BetterSqlite3.Database;
    id: string;
  }): TemplateSummary | null {
    return (
      (input.transaction
        .prepare(
          `SELECT id, name, source_file_name AS sourceFileName,
      source_sha256 AS sourceSha256, created_at AS createdAt, updated_at AS updatedAt,
      (SELECT COUNT(*) FROM generated_documents WHERE template_id = document_templates.id) AS generatedCount
      FROM document_templates WHERE id = ?`,
        )
        .get(input.id) as TemplateSummary | undefined) ?? null
    );
  }

  public list(input: { transaction: BetterSqlite3.Database }): readonly TemplateListSource[] {
    const rows = input.transaction
      .prepare(
        `SELECT
      id, name, source_file_name AS sourceFileName, source_bytes AS sourceBytes, source_sha256 AS sourceSha256,
      created_at AS createdAt, updated_at AS updatedAt,
      (SELECT COUNT(*) FROM generated_documents WHERE template_id = document_templates.id) AS generatedCount
      FROM document_templates ORDER BY updated_at DESC, id`,
      )
      .all() as TemplateListSource[];
    return rows.map((row) => ({ ...row, sourceBytes: new Uint8Array(row.sourceBytes) }));
  }

  public rename(input: { transaction: BetterSqlite3.Database; id: string; name: string }): void {
    input.transaction
      .prepare('UPDATE document_templates SET name = ?, updated_at = ? WHERE id = ?')
      .run(input.name, this.system.now(), input.id);
  }

  public delete(input: { transaction: BetterSqlite3.Database; id: string }): void {
    input.transaction.prepare('DELETE FROM document_templates WHERE id = ?').run(input.id);
  }

  public listFieldKinds(input: {
    transaction: BetterSqlite3.Database;
    templateId: string;
  }): readonly TemplateFieldKindSetting[] {
    const rows = input.transaction
      .prepare(
        `SELECT list_name AS listName, field_name AS name, kind, NULL AS attributeId
        FROM document_template_field_kinds WHERE template_id = ?
      UNION ALL
      SELECT list_name, field_name, 'PERSON_ATTRIBUTE', attribute_id
        FROM document_template_person_attribute_fields WHERE template_id = ?
      UNION ALL
      SELECT list_name, field_name,
        CASE attribute WHEN 'CATEGORY' THEN 'INVENTORY_CATEGORY' ELSE 'INVENTORY_SERVICE_TERM' END, NULL
        FROM document_template_inventory_attribute_fields WHERE template_id = ?
      ORDER BY listName, name`,
      )
      .all(input.templateId, input.templateId, input.templateId) as {
      listName: string;
      name: string;
      kind: TemplateFieldKind;
      attributeId: string | null;
    }[];
    return rows.map((row): TemplateFieldKindSetting => {
      const address = { list: row.listName === '' ? null : row.listName, name: row.name };
      return row.attributeId === null
        ? { ...address, kind: row.kind as Exclude<TemplateFieldKind, 'TEXT' | 'PERSON_ATTRIBUTE'> }
        : { ...address, kind: 'PERSON_ATTRIBUTE', attributeId: row.attributeId };
    });
  }

  public saveFieldKind(input: {
    transaction: BetterSqlite3.Database;
    templateId: string;
    address: TemplateFieldAddress;
    kind: TemplateFieldKind;
    attributeId: string | null;
  }): void {
    const { transaction, templateId, address, kind, attributeId } = input;
    const listName = address.list ?? '';
    transaction
      .prepare(
        'DELETE FROM document_template_field_kinds WHERE template_id = ? AND list_name = ? AND field_name = ?',
      )
      .run(templateId, listName, address.name);
    transaction
      .prepare(
        'DELETE FROM document_template_person_attribute_fields WHERE template_id = ? AND list_name = ? AND field_name = ?',
      )
      .run(templateId, listName, address.name);
    transaction
      .prepare(
        'DELETE FROM document_template_inventory_attribute_fields WHERE template_id = ? AND list_name = ? AND field_name = ?',
      )
      .run(templateId, listName, address.name);
    if (kind === 'TEXT') return;
    if (kind === 'INVENTORY_CATEGORY' || kind === 'INVENTORY_SERVICE_TERM') {
      transaction
        .prepare(
          'INSERT INTO document_template_inventory_attribute_fields (template_id, list_name, field_name, attribute) VALUES (?, ?, ?, ?)',
        )
        .run(
          templateId,
          listName,
          address.name,
          kind === 'INVENTORY_CATEGORY' ? 'CATEGORY' : 'SERVICE_TERM',
        );
      return;
    }
    if (kind === 'PERSON_ATTRIBUTE') {
      transaction
        .prepare(
          'INSERT INTO document_template_person_attribute_fields (template_id, list_name, field_name, attribute_id) VALUES (?, ?, ?, ?)',
        )
        .run(templateId, listName, address.name, attributeId);
      return;
    }
    transaction
      .prepare(
        'INSERT INTO document_template_field_kinds (template_id, list_name, field_name, kind) VALUES (?, ?, ?, ?)',
      )
      .run(templateId, listName, address.name, kind);
  }

  public personAttributeExists(input: {
    transaction: BetterSqlite3.Database;
    attributeId: string;
  }): boolean {
    return (
      input.transaction
        .prepare('SELECT 1 FROM responsible_person_attributes WHERE id = ?')
        .get(input.attributeId) !== undefined
    );
  }

  public listFieldCases(input: {
    transaction: BetterSqlite3.Database;
    templateId: string;
  }): readonly TemplateFieldCaseSetting[] {
    const rows = input.transaction
      .prepare(
        `SELECT list_name AS listName, field_name AS name, grammatical_case AS grammaticalCase
      FROM document_template_field_cases WHERE template_id = ? ORDER BY list_name, field_name`,
      )
      .all(input.templateId) as {
      listName: string;
      name: string;
      grammaticalCase: TemplateFieldCaseSetting['grammaticalCase'];
    }[];
    return rows.map((row) => ({
      list: row.listName === '' ? null : row.listName,
      name: row.name,
      grammaticalCase: row.grammaticalCase,
    }));
  }

  public saveFieldCase(input: {
    transaction: BetterSqlite3.Database;
    templateId: string;
    address: TemplateFieldAddress;
    grammaticalCase: GrammaticalCase;
  }): void {
    const { transaction, templateId, address, grammaticalCase } = input;
    const listName = address.list ?? '';
    if (grammaticalCase === 'NOMINATIVE') {
      transaction
        .prepare(
          'DELETE FROM document_template_field_cases WHERE template_id = ? AND list_name = ? AND field_name = ?',
        )
        .run(templateId, listName, address.name);
      return;
    }
    transaction
      .prepare(
        `INSERT INTO document_template_field_cases (template_id, list_name, field_name, grammatical_case)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(template_id, list_name, field_name) DO UPDATE SET grammatical_case = excluded.grammatical_case`,
      )
      .run(templateId, listName, address.name, grammaticalCase);
  }

  public listRoles(input: {
    transaction: BetterSqlite3.Database;
    templateId: string;
  }): readonly TemplateRole[] {
    const rows = input.transaction
      .prepare(
        `SELECT id, list_name AS listName, name
      FROM document_template_roles WHERE template_id = ? ORDER BY created_at, rowid`,
      )
      .all(input.templateId) as { id: string; listName: string; name: string }[];
    return rows.map((row) => ({
      id: row.id,
      list: row.listName === '' ? null : row.listName,
      name: row.name,
    }));
  }

  public insertRole(input: {
    transaction: BetterSqlite3.Database;
    templateId: string;
    list: string | null;
    name: string;
  }): TemplateRole {
    const id = this.system.createId();
    input.transaction
      .prepare(
        `INSERT INTO document_template_roles (id, template_id, list_name, name, name_folded, kind, created_at)
      VALUES (?, ?, ?, ?, ?, 'PERSON', ?)`,
      )
      .run(
        id,
        input.templateId,
        input.list ?? '',
        input.name,
        input.name.toLocaleLowerCase('uk-UA'),
        this.system.now(),
      );
    return { id, list: input.list, name: input.name };
  }

  public renameRole(input: {
    transaction: BetterSqlite3.Database;
    roleId: string;
    name: string;
  }): void {
    input.transaction
      .prepare('UPDATE document_template_roles SET name = ?, name_folded = ? WHERE id = ?')
      .run(input.name, input.name.toLocaleLowerCase('uk-UA'), input.roleId);
  }

  public deleteRole(input: { transaction: BetterSqlite3.Database; roleId: string }): void {
    input.transaction.prepare('DELETE FROM document_template_roles WHERE id = ?').run(input.roleId);
  }

  public listFieldRoles(input: {
    transaction: BetterSqlite3.Database;
    templateId: string;
  }): readonly TemplateFieldRoleSetting[] {
    const rows = input.transaction
      .prepare(
        `SELECT list_name AS listName, field_name AS name, role_id AS roleId
      FROM document_template_field_roles WHERE template_id = ? ORDER BY list_name, field_name`,
      )
      .all(input.templateId) as { listName: string; name: string; roleId: string }[];
    return rows.map((row) => ({
      list: row.listName === '' ? null : row.listName,
      name: row.name,
      roleId: row.roleId,
    }));
  }

  public saveFieldRole(input: {
    transaction: BetterSqlite3.Database;
    templateId: string;
    address: TemplateFieldAddress;
    roleId: string | null;
  }): void {
    const { transaction, templateId, address, roleId } = input;
    const listName = address.list ?? '';
    if (roleId === null) {
      transaction
        .prepare(
          'DELETE FROM document_template_field_roles WHERE template_id = ? AND list_name = ? AND field_name = ?',
        )
        .run(templateId, listName, address.name);
      return;
    }
    transaction
      .prepare(
        `INSERT INTO document_template_field_roles (template_id, list_name, field_name, role_id)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(template_id, list_name, field_name) DO UPDATE SET role_id = excluded.role_id`,
      )
      .run(templateId, listName, address.name, roleId);
  }
}
