import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { createDocuments } from '../support/create-documents';
import { seedConfiguration } from '../support/seed-configuration';

describe('document deletion persistence', () => {
  let context: DatabaseContext;
  let documents: ReturnType<typeof createDocuments>;

  beforeEach(() => {
    context = openDatabase(':memory:');
    seedConfiguration(context.sqlite);
    documents = createDocuments(context.sqlite);
    context.sqlite.exec(`
      INSERT INTO documents (id, document_type_id, status_id)
      VALUES ('remove', 'request', 'drafted'), ('keep-a', 'request', 'drafted'),
             ('keep-b', 'request', 'drafted');
      INSERT INTO document_links (source_document_id, target_document_id)
      VALUES ('remove', 'keep-a'), ('keep-b', 'remove'), ('keep-a', 'keep-b');
      INSERT INTO document_tags (document_id, label, label_folded, sort_order)
      VALUES ('remove', 'Перша', 'перша', 0), ('remove', 'Друга', 'друга', 1),
             ('keep-a', 'Інша', 'інша', 0);
    `);
  });

  afterEach(() => context.sqlite.close());

  const operationCount = (documentId: string) =>
    (
      context.sqlite
        .prepare('SELECT COUNT(*) AS count FROM operation_basis_documents WHERE document_id = ?')
        .get(documentId) as { count: number }
    ).count;
  const card = async (id: string) => {
    const result = await documents.queries.getCard(id);
    if (!result.ok) throw new Error(result.error.code);
    return result.value;
  };

  it('removes the document, both directions of links and tags while preserving other records', async () => {
    expect(operationCount('remove')).toBe(0);
    expect(await documents.commands.delete({ id: 'remove' })).toEqual({ ok: true, value: undefined });
    expect(await card('remove')).toBeNull();
    expect(context.sqlite.prepare('SELECT id FROM documents ORDER BY id').all()).toEqual([
      { id: 'keep-a' },
      { id: 'keep-b' },
    ]);
    expect(
      context.sqlite
        .prepare('SELECT source_document_id, target_document_id FROM document_links')
        .all(),
    ).toEqual([{ source_document_id: 'keep-a', target_document_id: 'keep-b' }]);
    expect(context.sqlite.prepare('SELECT document_id, label FROM document_tags').all()).toEqual([
      { document_id: 'keep-a', label: 'Інша' },
    ]);
  });

  it('reports a missing document', async () => {
    expect(await documents.commands.delete({ id: 'missing' })).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'DOCUMENT', recordId: 'missing' },
    });
  });

  it.each(['DRAFT', 'POSTED'] as const)(
    'rolls back links and tags when a %s operation blocks the foreign key',
    async (state) => {
      context.sqlite
        .prepare(
          `INSERT INTO operations (id, operation_type_id, state, operation_date, posted_at)
      VALUES ('operation', 'opening', ?, '2026-09-28', ?)`,
        )
        .run(state, state === 'POSTED' ? '2026-09-28T10:00:00.000Z' : null);
      context.sqlite.exec(
        "INSERT INTO operation_basis_documents (operation_id, document_id) VALUES ('operation', 'remove')",
      );
      const before = await card('remove');
      expect(operationCount('remove')).toBe(1);
      expect(await documents.commands.delete({ id: 'remove' })).toMatchObject({
        ok: false,
        error: { code: 'DOCUMENT_HAS_OPERATIONS', operationCount: 1 },
      });
      expect(await card('remove')).toEqual(before);
      expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM document_links').get()).toEqual({
        count: 3,
      });
    },
  );

  it('counts draft and posted operations only for the selected document', async () => {
    context.sqlite
      .exec(`INSERT INTO operations (id, operation_type_id, state, operation_date, posted_at)
      VALUES ('draft', 'opening', 'DRAFT', '2026-09-28', NULL),
             ('posted', 'opening', 'POSTED', '2026-09-28', '2026-09-28T10:00:00.000Z'),
             ('other', 'opening', 'DRAFT', '2026-09-28', NULL);
      INSERT INTO operation_basis_documents (operation_id, document_id)
      VALUES ('draft', 'remove'), ('posted', 'remove'), ('other', 'keep-a');`);
    expect(operationCount('remove')).toBe(2);
  });

  it('keeps the links and tags when removing the document row fails', async () => {
    context.sqlite.exec(
      `CREATE TRIGGER fail_document_delete BEFORE DELETE ON documents
       BEGIN SELECT RAISE(ABORT, 'delete refused'); END`,
    );

    expect(await documents.commands.delete({ id: 'remove' })).toMatchObject({
      ok: false,
      error: { code: 'STORAGE_FAILURE' },
    });

    expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM document_links').get()).toEqual({
      count: 3,
    });
    expect(await card('remove')).not.toBeNull();
  });

  it('reports a failed read as STORAGE_FAILURE', async () => {
    context.sqlite.exec('DROP TABLE document_tags');

    expect(await documents.queries.getCard('remove')).toMatchObject({
      ok: false,
      error: { code: 'STORAGE_FAILURE' },
    });
  });
});
