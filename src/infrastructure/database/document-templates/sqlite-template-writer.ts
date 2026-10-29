import {
  templateFind,
  templateListFieldKinds,
  templateListFieldCases,
  templateListRoles,
  templateListFieldRoles,
} from './sqlite-template-records';
import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import type {
  TemplateFieldAddress,
  TemplateFieldCaseSetting,
  TemplateFieldKind,
  TemplateFieldKindSetting,
  TemplateFieldRoleSetting,
  TemplateRole,
} from '../../../domain/document-templates';
import type { GrammaticalCase } from '../../../domain/inflection';
import type { TemplateWriter, StoredTemplate } from '../../../application/document-templates/ports';

type RepositorySystem = { readonly createId: () => string; readonly now: () => string };
const defaultSystem: RepositorySystem = {
  createId: randomUUID,
  now: () => new Date().toISOString(),
};

/** The kinds kept in `document_template_inventory_attribute_fields` and their stored attribute. */
const inventoryAttributeOfKind: Partial<Record<TemplateFieldKind, string>> = {
  INVENTORY_CATEGORY: 'CATEGORY',
  INVENTORY_SERVICE_START: 'SERVICE_START',
  INVENTORY_SERVICE_TERM: 'SERVICE_TERM',
};

/** Stores template changes using only the caller-owned SQLite transaction. */
export class SqliteTemplateWriter implements TemplateWriter<BetterSqlite3.Database> {
  public constructor(private readonly system: RepositorySystem = defaultSystem) {}

  public insert(
    transaction: BetterSqlite3.Database,
    input: { template: Omit<StoredTemplate, 'createdAt' | 'updatedAt'> },
  ): StoredTemplate {
    const { template } = input;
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

  public find(transaction: BetterSqlite3.Database, input: { id: string }): StoredTemplate | null {
    return templateFind(transaction, input);
  }

  public rename(transaction: BetterSqlite3.Database, input: { id: string; name: string }): void {
    transaction
      .prepare('UPDATE document_templates SET name = ?, updated_at = ? WHERE id = ?')
      .run(input.name, this.system.now(), input.id);
  }

  public delete(transaction: BetterSqlite3.Database, input: { id: string }): void {
    transaction.prepare('DELETE FROM document_templates WHERE id = ?').run(input.id);
  }

  public listFieldKinds(
    transaction: BetterSqlite3.Database,
    input: { templateId: string },
  ): readonly TemplateFieldKindSetting[] {
    return templateListFieldKinds(transaction, input);
  }

  public saveFieldKind(
    transaction: BetterSqlite3.Database,
    input: {
      templateId: string;
      address: TemplateFieldAddress;
      kind: TemplateFieldKind;
      computation?: import('../../../domain/document-templates').Computation | null;
      attributeId: string | null;
    },
  ): void {
    const { templateId, address, kind, attributeId } = input;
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
    transaction
      .prepare(
        'DELETE FROM document_template_operation_quantity_fields WHERE template_id = ? AND list_name = ? AND field_name = ?',
      )
      .run(templateId, listName, address.name);
    transaction
      .prepare(
        'DELETE FROM document_template_computed_fields WHERE template_id = ? AND list_name = ? AND field_name = ?',
      )
      .run(templateId, listName, address.name);
    if (kind === 'COMPUTED') {
      transaction
        .prepare(
          'INSERT INTO document_template_computed_fields (template_id, list_name, field_name, computation_json) VALUES (?, ?, ?, ?)',
        )
        .run(templateId, listName, address.name, JSON.stringify(input.computation));
      return;
    }
    if (kind === 'TEXT') return;
    if (kind === 'OPERATION_QUANTITY') {
      transaction
        .prepare(
          'INSERT INTO document_template_operation_quantity_fields (template_id, list_name, field_name) VALUES (?, ?, ?)',
        )
        .run(templateId, listName, address.name);
      return;
    }
    const inventoryAttribute = inventoryAttributeOfKind[kind];
    if (inventoryAttribute !== undefined) {
      transaction
        .prepare(
          'INSERT INTO document_template_inventory_attribute_fields (template_id, list_name, field_name, attribute) VALUES (?, ?, ?, ?)',
        )
        .run(templateId, listName, address.name, inventoryAttribute);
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

  public personAttributeExists(
    transaction: BetterSqlite3.Database,
    input: { attributeId: string },
  ): boolean {
    return (
      transaction
        .prepare('SELECT 1 FROM responsible_person_attributes WHERE id = ?')
        .get(input.attributeId) !== undefined
    );
  }

  public listFieldCases(
    transaction: BetterSqlite3.Database,
    input: { templateId: string },
  ): readonly TemplateFieldCaseSetting[] {
    return templateListFieldCases(transaction, input);
  }

  public saveFieldCase(
    transaction: BetterSqlite3.Database,
    input: { templateId: string; address: TemplateFieldAddress; grammaticalCase: GrammaticalCase },
  ): void {
    const { templateId, address, grammaticalCase } = input;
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

  public listRoles(
    transaction: BetterSqlite3.Database,
    input: { templateId: string },
  ): readonly TemplateRole[] {
    return templateListRoles(transaction, input);
  }

  public insertRole(
    transaction: BetterSqlite3.Database,
    input: { templateId: string; list: string | null; name: string },
  ): TemplateRole {
    const id = this.system.createId();
    transaction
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

  public renameRole(
    transaction: BetterSqlite3.Database,
    input: { roleId: string; name: string },
  ): void {
    transaction
      .prepare('UPDATE document_template_roles SET name = ?, name_folded = ? WHERE id = ?')
      .run(input.name, input.name.toLocaleLowerCase('uk-UA'), input.roleId);
  }

  public deleteRole(transaction: BetterSqlite3.Database, input: { roleId: string }): void {
    transaction.prepare('DELETE FROM document_template_roles WHERE id = ?').run(input.roleId);
  }

  public listFieldRoles(
    transaction: BetterSqlite3.Database,
    input: { templateId: string },
  ): readonly TemplateFieldRoleSetting[] {
    return templateListFieldRoles(transaction, input);
  }

  public saveFieldRole(
    transaction: BetterSqlite3.Database,
    input: { templateId: string; address: TemplateFieldAddress; roleId: string | null },
  ): void {
    const { templateId, address, roleId } = input;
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
