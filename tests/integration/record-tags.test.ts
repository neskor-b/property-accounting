import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  RecordTagError,
  RecordTagTarget,
} from '../../src/application/ports/record-tag-repository';
import { ManageDocuments } from '../../src/application/use-cases/documents/manage-documents';
import { ManageRecordTags } from '../../src/application/use-cases/tags/manage-record-tags';
import { err, ok, type Result } from '../../src/domain/result';
import type { TagLabel } from '../../src/domain/tags';
import {
  openDatabase,
  type DatabaseContext,
} from '../../src/infrastructure/database/connection';
import {
  createSchema,
  SCHEMA_STAMP,
} from '../../src/infrastructure/database/create-schema';
import {
  SqliteDocumentRepository,
  SqliteReferenceRepository,
} from '../../src/infrastructure/database/sqlite-catalog-repositories';
import { SqliteDocumentTypeRepository } from '../../src/infrastructure/database/sqlite-document-type-repository';
import { SqliteRecordTagRepository } from '../../src/infrastructure/database/sqlite-record-tag-repository';
import { readTagsByRecord } from '../../src/infrastructure/database/sqlite-record-tag-queries';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { seedConfiguration } from '../support/seed-configuration';

const contexts: DatabaseContext[] = [];
const directories = new Set<string>();

function openTestDatabase(): DatabaseContext {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-tags-'));
  directories.add(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  contexts.push(context);
  seedConfiguration(context.sqlite);
  return context;
}

const storageFailure: RecordTagError = {
  code: 'STORAGE_FAILURE',
  message: 'Не вдалося зберегти позначки',
};

function labels(...values: string[]): readonly TagLabel[] {
  return values as unknown as readonly TagLabel[];
}

function insertDocument(context: DatabaseContext, id: string): void {
  context.sqlite
    .prepare(
      `INSERT INTO documents (id, document_type_id, number, document_date, status_id, is_signed, created_at, updated_at)
       VALUES (?, 'demand-invoice', '17', '2026-09-10', 'drafted', 0, '2026-09-10T09:00:00.000Z', '2026-09-10T09:00:00.000Z')`,
    )
    .run(id);
}

function insertOperation(context: DatabaseContext, id: string): void {
  context.sqlite
    .prepare(
      `INSERT INTO operations (id, operation_type_id, state, operation_date)
       VALUES (?, 'opening', 'DRAFT', '2026-09-10')`,
    )
    .run(id);
}

function createDocumentService(context: DatabaseContext): ManageDocuments {
  return new ManageDocuments(
    new SqliteDocumentRepository(context.sqlite),
    new SqliteDocumentTypeRepository(context.sqlite),
    new SqliteReferenceRepository(context.sqlite),
  );
}

async function setDocumentTags(
  context: DatabaseContext,
  documentId: string,
  tagLabels: readonly string[],
): Promise<void> {
  const result = await new ManageRecordTags(
    new SqliteTransactionRunner(context.sqlite),
    new SqliteRecordTagRepository(),
  ).setDocumentTags(documentId, tagLabels);
  if (!result.ok) {
    throw new Error(`Document tag fixture failed: ${result.error.code}`);
  }
}

function notFound(target: RecordTagTarget): RecordTagError {
  return target.kind === 'DOCUMENT'
    ? { code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' }
    : { code: 'OPERATION_NOT_FOUND', message: 'Операцію не знайдено' };
}

async function replaceTags(
  context: DatabaseContext,
  target: RecordTagTarget,
  tagLabels: readonly TagLabel[],
): Promise<Result<readonly string[], RecordTagError>> {
  const transactionRunner = new SqliteTransactionRunner(context.sqlite);
  const repository = new SqliteRecordTagRepository();
  return transactionRunner.run({
    work: (transaction) => {
      if (!repository.targetExists({ transaction, target })) {
        return err(notFound(target));
      }
      repository.replaceTags({ transaction, target, labels: tagLabels });
      return ok(tagLabels.map((label) => String(label)));
    },
    persistenceFailure: storageFailure,
  });
}

afterEach(() => {
  while (contexts.length > 0) {
    contexts.pop()?.close();
  }
  for (const directory of directories) {
    rmSync(directory, { recursive: true, force: true });
  }
  directories.clear();
});

describe('схема позначок', () => {
  it('лишає штамп схеми незмінним', () => {
    expect(SCHEMA_STAMP).toBe(2);
  });

  it('створює обидві таблиці позначок', () => {
    const context = openTestDatabase();
    const tables = context.sqlite
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'table' AND name IN ('document_tags', 'operation_tags')
         ORDER BY name`,
      )
      .all() as { readonly name: string }[];
    expect(tables.map((table) => table.name)).toEqual(['document_tags', 'operation_tags']);
  });

  it('не пускає дві позначки з однаковим згорнутим написанням', () => {
    const context = openTestDatabase();
    context.sqlite
      .prepare(
        `INSERT INTO documents (id, document_type_id, number, document_date, status_id, is_signed, created_at, updated_at)
         VALUES ('doc-1', 'demand-invoice', '17', '2026-09-10', 'drafted', 0, '2026-09-10T09:00:00.000Z', '2026-09-10T09:00:00.000Z')`,
      )
      .run();
    const insert = context.sqlite.prepare(
      `INSERT INTO document_tags (document_id, label, label_folded, sort_order) VALUES (?, ?, ?, ?)`,
    );
    insert.run('doc-1', 'Терміново', 'терміново', 0);
    expect(() => insert.run('doc-1', 'терміново', 'терміново', 1)).toThrow();
  });

  it('додає таблиці до наявної бази з тим самим штампом', () => {
    const context = openTestDatabase();
    context.sqlite.exec('DROP TABLE document_tags; DROP TABLE operation_tags;');

    createSchema(context.sqlite);

    const tables = context.sqlite
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'table' AND name IN ('document_tags', 'operation_tags')
         ORDER BY name`,
      )
      .all() as { readonly name: string }[];
    expect(tables.map((table) => table.name)).toEqual(['document_tags', 'operation_tags']);
    expect(
      context.sqlite
        .prepare("SELECT value FROM app_metadata WHERE key = 'schema_stamp'")
        .get(),
    ).toEqual({ value: String(SCHEMA_STAMP) });
  });
});

describe('сховище позначок', () => {
  it('замінює перелік цілком і зберігає порядок', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');

    await replaceTags(context, { kind: 'DOCUMENT', recordId: 'doc-1' }, labels('чекаємо накладну', 'звірити'));
    const replaced = await replaceTags(
      context,
      { kind: 'DOCUMENT', recordId: 'doc-1' },
      labels('на підпис'),
    );

    expect(replaced).toEqual({ ok: true, value: ['на підпис'] });
    expect(readTagsByRecord(context.sqlite, 'DOCUMENT', ['doc-1']).get('doc-1')).toEqual([
      'на підпис',
    ]);
  });

  it('порожній перелік знімає всі позначки', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');
    await replaceTags(context, { kind: 'DOCUMENT', recordId: 'doc-1' }, labels('звірити'));

    const result = await replaceTags(context, { kind: 'DOCUMENT', recordId: 'doc-1' }, labels());

    expect(result).toEqual({ ok: true, value: [] });
    expect(readTagsByRecord(context.sqlite, 'DOCUMENT', ['doc-1']).get('doc-1')).toBeUndefined();
  });

  it('відмовляє на неіснуючому документі стабільним кодом', async () => {
    const context = openTestDatabase();

    const result = await replaceTags(
      context,
      { kind: 'DOCUMENT', recordId: 'відсутній' },
      labels('звірити'),
    );

    expect(result).toEqual({
      ok: false,
      error: { code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' },
    });
  });

  it('відмовляє на неіснуючій операції стабільним кодом', async () => {
    const context = openTestDatabase();

    const result = await replaceTags(
      context,
      { kind: 'OPERATION', recordId: 'відсутня' },
      labels('звірити'),
    );

    expect(result).toEqual({
      ok: false,
      error: { code: 'OPERATION_NOT_FOUND', message: 'Операцію не знайдено' },
    });
  });

  it('читає позначки кількох записів одним запитом', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');
    insertDocument(context, 'doc-2');
    await replaceTags(context, { kind: 'DOCUMENT', recordId: 'doc-1' }, labels('а', 'б'));
    await replaceTags(context, { kind: 'DOCUMENT', recordId: 'doc-2' }, labels('в'));

    const byRecord = readTagsByRecord(context.sqlite, 'DOCUMENT', ['doc-1', 'doc-2']);

    expect(byRecord.get('doc-1')).toEqual(['а', 'б']);
    expect(byRecord.get('doc-2')).toEqual(['в']);
  });

  it('видалення документа забирає його позначки каскадом', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');
    await replaceTags(context, { kind: 'DOCUMENT', recordId: 'doc-1' }, labels('звірити'));

    context.sqlite.prepare('DELETE FROM documents WHERE id = ?').run('doc-1');

    const orphanCount = context.sqlite
      .prepare('SELECT COUNT(*) AS count FROM document_tags')
      .get() as { readonly count: number };
    expect(orphanCount.count).toBe(0);
    expect(context.sqlite.pragma('foreign_key_check')).toEqual([]);
  });

  it('видалення операції забирає її позначки каскадом', async () => {
    const context = openTestDatabase();
    insertOperation(context, 'op-1');
    await replaceTags(context, { kind: 'OPERATION', recordId: 'op-1' }, labels('звірити'));

    context.sqlite.prepare('DELETE FROM operations WHERE id = ?').run('op-1');

    const orphanCount = context.sqlite
      .prepare('SELECT COUNT(*) AS count FROM operation_tags')
      .get() as { readonly count: number };
    expect(orphanCount.count).toBe(0);
    expect(context.sqlite.pragma('foreign_key_check')).toEqual([]);
  });

  it('відкочує заміну після помилки SQLite і лишає попередні позначки', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');
    await replaceTags(context, { kind: 'DOCUMENT', recordId: 'doc-1' }, labels('попередня'));

    const result = await replaceTags(
      context,
      { kind: 'DOCUMENT', recordId: 'doc-1' },
      labels('Терміново', 'терміново'),
    );

    expect(result).toEqual({ ok: false, error: storageFailure });
    expect(readTagsByRecord(context.sqlite, 'DOCUMENT', ['doc-1']).get('doc-1')).toEqual([
      'попередня',
    ]);
  });
});

describe('позначки в читанні документів', () => {
  it('віддає позначки і в списку, і в картці', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');
    await setDocumentTags(context, 'doc-1', ['чекаємо накладну', 'звірити']);
    const documents = createDocumentService(context);

    const page = await documents.list({ query: '', limit: 50, offset: 0 });
    const card = await documents.getCard('doc-1');

    expect(page.items[0]?.tags).toEqual(['чекаємо накладну', 'звірити']);
    expect(card?.tags).toEqual(['чекаємо накладну', 'звірити']);
  });

  it('віддає позначки пов’язаного документа в картці', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');
    insertDocument(context, 'doc-2');
    await setDocumentTags(context, 'doc-2', ['отримати оригінал']);
    const documents = createDocumentService(context);
    const linked = await documents.linkDocuments({
      sourceDocumentId: 'doc-1',
      targetDocumentId: 'doc-2',
    });
    if (!linked.ok) {
      throw new Error(`Document link fixture failed: ${linked.error.code}`);
    }

    const card = await documents.getCard('doc-1');

    expect(card?.linkedDocuments).toEqual([
      expect.objectContaining({ id: 'doc-2', tags: ['отримати оригінал'] }),
    ]);
  });

  it('віддає порожній перелік для документа без позначок', async () => {
    const context = openTestDatabase();
    insertDocument(context, 'doc-1');
    const documents = createDocumentService(context);

    const card = await documents.getCard('doc-1');

    expect(card?.tags).toEqual([]);
  });
});
