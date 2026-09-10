import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  openDatabase,
  type DatabaseContext,
} from '../../src/infrastructure/database/connection';
import {
  createSchema,
  SCHEMA_STAMP,
} from '../../src/infrastructure/database/create-schema';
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
