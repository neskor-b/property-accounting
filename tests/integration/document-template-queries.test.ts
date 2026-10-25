import BetterSqlite3 from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { SqliteDocumentTemplateReader } from '../../src/infrastructure/database/document-templates/sqlite-document-template-reader';
import { createSchema } from '../../src/infrastructure/database/create-schema';

describe('document-template reads', () => {
  it('reads without a transaction and reports a closed connection as storage failure', () => {
    const sqlite = new BetterSqlite3(':memory:');
    createSchema(sqlite);
    const reader = new SqliteDocumentTemplateReader(sqlite);
    expect(reader.listTemplates()).toMatchObject({
      ok: true,
      value: [
        {
          name: 'Навчальний приклад шаблону',
          sourceFileName: 'Навчальний приклад шаблону.docx',
          generatedCount: 0,
        },
      ],
    });
    expect(sqlite.inTransaction).toBe(false);
    sqlite.close();
    expect(reader.listTemplates()).toMatchObject({ ok: false, error: { code: 'STORAGE_FAILURE' } });
    expect(reader.listGenerated({ query: '', limit: 20, offset: 0 })).toMatchObject({
      ok: false,
      error: { code: 'STORAGE_FAILURE' },
    });
  });
});
