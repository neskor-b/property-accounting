import { afterEach, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteHomeReader } from '../../src/infrastructure/database/home/sqlite-home-reader';
import { SqliteDocumentReader } from '../../src/infrastructure/database/documents/sqlite-document-reader';

let database: DatabaseContext | undefined;
afterEach(() => database?.close());

it('selects exactly the documents counted by each overlapping reminder category', async () => {
  database = openDatabase(':memory:');
  const sqlite = database.sqlite;
  sqlite.exec(`
    INSERT INTO document_types (id, name, causes_movement) VALUES ('movement', 'Рух', 1), ('plain', 'Звичайний', 0);
    INSERT INTO statuses (id, name) VALUES ('open', 'Відкрито'), ('done', 'Завершено');
    INSERT INTO document_type_statuses (document_type_id, status_id, sort_order, is_final)
    VALUES ('movement', 'open', 0, 0), ('movement', 'done', 1, 1), ('plain', 'open', 0, 0), ('plain', 'done', 1, 1);
    INSERT INTO documents (id, document_type_id, status_id, is_signed)
    VALUES ('overlap', 'movement', 'open', 0), ('signed', 'movement', 'open', 1),
      ('posted', 'movement', 'done', 1), ('draft', 'movement', 'done', 1), ('plain', 'plain', 'done', 1);
    INSERT INTO operation_types (id, name, primitive) VALUES ('incoming', 'Надходження', 'INCOMING');
    INSERT INTO operations (id, operation_type_id, operation_date, state, posted_at)
    VALUES ('posted', 'incoming', '2026-01-01', 'POSTED', '2026-01-01T00:00:00.000Z'), ('draft', 'incoming', '2026-01-01', 'DRAFT', NULL);
    INSERT INTO operation_basis_documents (operation_id, document_id)
    VALUES ('posted', 'posted'), ('draft', 'draft');
  `);
  const reminders = await new SqliteHomeReader(sqlite).getReminders();
  if (!reminders.ok) throw new Error(reminders.error.code);
  expect(reminders.value.draftOperations.items).toEqual([
    expect.objectContaining({
      operationId: 'draft',
      basisDocuments: [expect.objectContaining({ documentId: 'draft', documentTypeName: 'Рух' })],
    }),
  ]);
  const reader = new SqliteDocumentReader(sqlite);
  for (const [attention, category] of [
    ['UNSIGNED', 'unsignedDocuments'],
    ['SIGNED_WITHOUT_POSTING', 'signedWithoutPostedOperation'],
    ['UNFINISHED', 'unfinishedDocuments'],
  ] as const) {
    const result = await reader.list({ query: '', attention, limit: 200, offset: 0 });
    if (!result.ok) throw new Error(result.error.code);
    expect(result.value.total, attention).toBe(reminders.value[category].totalCount);
    expect(result.value.items.map(({ id }) => id).sort()).toEqual(
      reminders.value[category].items.map(({ documentId }) => documentId).sort(),
    );
  }
});
