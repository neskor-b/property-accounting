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
        `INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor, book_id, is_active)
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

  function operation(input: {
    readonly state: 'DRAFT' | 'POSTED';
    readonly sourceLocationId?: string;
    readonly sourcePersonId?: string;
    readonly destinationLocationId?: string;
    readonly destinationPersonId?: string;
  }): void {
    const typeId = nextId('operation-type');
    sqlite
      .prepare(`INSERT INTO operation_types (id, name, primitive) VALUES (?, ?, 'TRANSFER')`)
      .run(typeId, typeId);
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

  function assign(locationId: string, personId: string): void {
    sqlite
      .prepare('INSERT INTO location_person_assignments (location_id, person_id) VALUES (?, ?)')
      .run(locationId, personId);
  }

  return { references, record, card, operation, documentType, route, document, assign };
}
