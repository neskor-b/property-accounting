import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteDocumentRepository } from '../../src/infrastructure/database/sqlite-catalog-repositories';
import { seedConfiguration } from '../support/seed-configuration';

describe('document deletion persistence', () => {
  let context: DatabaseContext;
  let repository: SqliteDocumentRepository;

  beforeEach(() => {
    context = openDatabase(':memory:');
    seedConfiguration(context.sqlite);
    repository = new SqliteDocumentRepository(context.sqlite);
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

  it('removes the document, both directions of links and tags while preserving other records', async () => {
    expect(await repository.countReferencingOperations('remove')).toBe(0);
    expect(await repository.delete('remove')).toEqual({ ok: true, value: undefined });
    expect(await repository.getCard('remove')).toBeNull();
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
    expect(await repository.delete('missing')).toMatchObject({
      ok: false,
      error: { code: 'CATALOG_RECORD_NOT_FOUND', recordType: 'DOCUMENT', recordId: 'missing' },
    });
  });

  it.each(['DRAFT', 'POSTED'] as const)(
    'rolls back links and tags when a %s operation blocks the foreign key',
    async (state) => {
      context.sqlite
        .prepare(
          `INSERT INTO operations (id, operation_type_id, state, operation_date, document_id, posted_at)
      VALUES ('operation', 'opening', ?, '2026-09-28', 'remove', ?)`,
        )
        .run(state, state === 'POSTED' ? '2026-09-28T10:00:00.000Z' : null);
      const before = await repository.getCard('remove');
      expect(await repository.countReferencingOperations('remove')).toBe(1);
      expect(await repository.delete('remove')).toMatchObject({
        ok: false,
        error: { code: 'DOCUMENT_HAS_OPERATIONS', operationCount: 1 },
      });
      expect(await repository.getCard('remove')).toEqual(before);
      expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM document_links').get()).toEqual({
        count: 3,
      });
    },
  );

  it('counts draft and posted operations only for the selected document', async () => {
    context.sqlite
      .exec(`INSERT INTO operations (id, operation_type_id, state, operation_date, document_id, posted_at)
      VALUES ('draft', 'opening', 'DRAFT', '2026-09-28', 'remove', NULL),
             ('posted', 'opening', 'POSTED', '2026-09-28', 'remove', '2026-09-28T10:00:00.000Z'),
             ('other', 'opening', 'DRAFT', '2026-09-28', 'keep-a', NULL);`);
    expect(await repository.countReferencingOperations('remove')).toBe(2);
  });
});
