import BetterSqlite3 from 'better-sqlite3';
import type { ReferenceKind } from '../../src/shared/references/contract';
import { createReferences } from './create-references';

/**
 * Raw-SQL builders for the rows that link to reference records (cards, operations, document
 * routes, documents, assignments), so a test can state the exact link shape it needs.
 * Catalog records themselves are created through the production `references` commands.
 */
export function createReferenceLinkFixture(sqlite: BetterSqlite3.Database) {
  const references = createReferences(sqlite);
  let counter = 0;
  const nextId = (prefix: string) => `${prefix}-${++counter}`;

  async function record(kind: ReferenceKind, name: string, active = true): Promise<string> {
    const created = await references.commands.create({ kind, name });
    if (!created.ok) throw new Error(created.error.code);
    if (!active) await references.commands.deactivate({ kind, id: created.value.id });
    return created.value.id;
  }

  function card(input: {
    readonly bookId?: string;
    readonly categoryId?: string;
    readonly sourceId?: string;
    readonly archived?: boolean;
  }): string {
    const id = nextId('item');
    sqlite
      .prepare(
        `INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor, book_id, is_active)
         VALUES (?, ?, 'Стіл', 'шт', 100, ?, ?)`,
      )
      .run(id, id, input.bookId ?? null, input.archived ? 0 : 1);
    if (input.categoryId) {
      sqlite
        .prepare(
          'INSERT INTO inventory_item_categories (inventory_item_id, category_id) VALUES (?, ?)',
        )
        .run(id, input.categoryId);
    }
    if (input.sourceId) {
      sqlite
        .prepare('INSERT INTO inventory_item_sources (inventory_item_id, source_id) VALUES (?, ?)')
        .run(id, input.sourceId);
    }
    return id;
  }

  function operationType(): string {
    const id = nextId('operation-type');
    sqlite
      .prepare(`INSERT INTO operation_types (id, name, primitive) VALUES (?, ?, 'TRANSFER')`)
      .run(id, id);
    return id;
  }

  function operation(input: {
    readonly state: 'DRAFT' | 'POSTED';
    readonly operationTypeId?: string;
    readonly sourceLocationId?: string;
    readonly sourcePersonId?: string;
    readonly destinationLocationId?: string;
    readonly destinationPersonId?: string;
  }): void {
    const typeId = input.operationTypeId ?? operationType();
    sqlite
      .prepare(
        `INSERT INTO operations (id, operation_type_id, state, operation_date, source_location_id,
           source_person_id, destination_location_id, destination_person_id, posted_at)
         VALUES (?, ?, ?, '2026-10-01', ?, ?, ?, ?, ?)`,
      )
      .run(
        nextId('operation'),
        typeId,
        input.state,
        input.sourceLocationId ?? null,
        input.sourcePersonId ?? null,
        input.destinationLocationId ?? null,
        input.destinationPersonId ?? null,
        input.state === 'POSTED' ? '2026-10-01T10:00:00.000Z' : null,
      );
  }

  function documentType(active: boolean): string {
    const id = nextId('document-type');
    sqlite
      .prepare('INSERT INTO document_types (id, name, is_active) VALUES (?, ?, ?)')
      .run(id, id, active ? 1 : 0);
    return id;
  }

  function route(documentTypeId: string, statusId: string): void {
    sqlite
      .prepare(
        'INSERT INTO document_type_statuses (document_type_id, status_id, sort_order) VALUES (?, ?, 0)',
      )
      .run(documentTypeId, statusId);
  }

  function document(input: {
    readonly documentTypeId: string;
    readonly statusId: string;
    readonly registerId?: string;
  }): void {
    sqlite
      .prepare(
        'INSERT INTO documents (id, document_type_id, status_id, register_id) VALUES (?, ?, ?, ?)',
      )
      .run(nextId('document'), input.documentTypeId, input.statusId, input.registerId ?? null);
  }

  function allowDocumentType(operationTypeId: string, documentTypeId: string): void {
    sqlite
      .prepare(
        'INSERT INTO operation_type_document_types (operation_type_id, document_type_id) VALUES (?, ?)',
      )
      .run(operationTypeId, documentTypeId);
  }

  /** One template whose roles and field sources name the operation type; it counts as one link. */
  function templateSetting(input: {
    readonly operationTypeId: string;
    readonly roleSides: number;
    readonly fieldSources: number;
  }): void {
    const templateId = nextId('template');
    sqlite
      .prepare(
        `INSERT INTO document_templates (id, name, source_file_name, source_bytes, source_sha256, created_at, updated_at)
         VALUES (?, ?, 'a.docx', x'00', 'sha', 'now', 'now')`,
      )
      .run(templateId, templateId);
    for (let index = 0; index < input.roleSides; index += 1) {
      const roleId = nextId('role');
      sqlite
        .prepare(
          `INSERT INTO document_template_roles (id, template_id, list_name, name, name_folded, kind, created_at)
           VALUES (?, ?, '', ?, ?, 'PERSON', 'now')`,
        )
        .run(roleId, templateId, roleId, roleId);
      sqlite
        .prepare(
          `INSERT INTO document_template_role_sides (role_id, operation_type_id, side) VALUES (?, ?, 'SOURCE')`,
        )
        .run(roleId, input.operationTypeId);
    }
    for (let index = 0; index < input.fieldSources; index += 1) {
      sqlite
        .prepare(
          `INSERT INTO document_template_field_sources (template_id, operation_type_id, field_name, source)
           VALUES (?, ?, ?, 'SOURCE')`,
        )
        .run(templateId, input.operationTypeId, nextId('field'));
    }
  }

  function assign(locationId: string, personId: string): void {
    sqlite
      .prepare('INSERT INTO location_person_assignments (location_id, person_id) VALUES (?, ?)')
      .run(locationId, personId);
  }

  return {
    references,
    record,
    card,
    operationType,
    operation,
    documentType,
    route,
    document,
    allowDocumentType,
    templateSetting,
    assign,
  };
}
