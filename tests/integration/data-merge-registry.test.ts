import type BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { mergeRegistry } from '../../src/infrastructure/database/data-merge/merge-registry';

type ForeignKeyRow = { id: number; table: string; from: string };

const opened: DatabaseContext[] = [];

afterEach(() => {
  while (opened.length > 0) {
    opened.pop()!.close();
  }
});

function freshDatabase(): BetterSqlite3.Database {
  const database = openDatabase(':memory:');
  opened.push(database);
  return database.sqlite;
}

function tableNames(sqlite: BetterSqlite3.Database): string[] {
  const rows = sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all() as { name: string }[];
  return rows.map((row) => row.name);
}

/** Every way in which the schema escapes the registry, one readable line each. */
function registryGaps(sqlite: BetterSqlite3.Database): string[] {
  const gaps: string[] = [];
  const { aggregates, excludedTables } = mergeRegistry;
  const aggregateOf = new Map<string, string>();
  for (const aggregate of aggregates) {
    aggregateOf.set(aggregate.root, aggregate.root);
    for (const child of aggregate.children) {
      aggregateOf.set(child.table, aggregate.root);
    }
  }
  const roots = new Set(aggregates.map((aggregate) => aggregate.root));
  const tables = tableNames(sqlite);

  for (const table of tables) {
    if (!aggregateOf.has(table) && !(table in excludedTables)) {
      gaps.push(`table ${table} is neither an aggregate root, a registered child nor excluded`);
    }
  }
  for (const name of [...aggregateOf.keys(), ...Object.keys(excludedTables)]) {
    if (!tables.includes(name)) {
      gaps.push(`the registry names ${name}, which is not in the schema`);
    }
  }

  for (const aggregate of aggregates) {
    const ownedColumns = (table: string) =>
      new Set(
        aggregate.children
          .filter((link) => link.table === table)
          .flatMap((link) => link.childColumns),
      );
    const referencedColumns = (table: string) =>
      new Map(
        aggregate.references
          .filter((reference) => reference.table === table)
          .map((r) => [r.column, r.targetRoot]),
      );

    for (const table of [aggregate.root, ...aggregate.children.map((link) => link.table)]) {
      const owned = ownedColumns(table);
      const referenced = referencedColumns(table);
      const foreignKeys = sqlite
        .prepare(`PRAGMA foreign_key_list(${table})`)
        .all() as ForeignKeyRow[];
      const columnsByKey = new Map<number, ForeignKeyRow[]>();
      for (const row of foreignKeys) {
        columnsByKey.set(row.id, [...(columnsByKey.get(row.id) ?? []), row]);
      }
      for (const key of columnsByKey.values()) {
        const target = key[0]!.table;
        for (const { from } of key) {
          if (owned.has(from)) {
            continue;
          }
          if (roots.has(target) && key.length === 1) {
            if (referenced.get(from) !== target) {
              gaps.push(
                `${table}.${from} points at root ${target} but is not a declared reference to it`,
              );
            }
          } else if (!referenced.has(from) && aggregateOf.get(target) !== aggregate.root) {
            gaps.push(
              `${table}.${from} points at ${target} and is neither owned nor a declared reference`,
            );
          }
        }
      }
    }

    const uniqueIndexes = sqlite.prepare(`PRAGMA index_list(${aggregate.root})`).all() as {
      name: string;
      unique: number;
      origin: string;
    }[];
    const declared = new Set(aggregate.uniqueKeys.map((key) => key.columns.join(',')));
    for (const index of uniqueIndexes.filter(
      (candidate) => candidate.unique && candidate.origin !== 'pk',
    )) {
      const columns = (
        sqlite.prepare(`PRAGMA index_info(${index.name})`).all() as { name: string }[]
      ).map((column) => column.name);
      if (!declared.has(columns.join(','))) {
        gaps.push(
          `unique index ${index.name} (${columns.join(', ')}) of ${aggregate.root} is not a declared unique key`,
        );
      }
    }
  }
  return gaps;
}

describe('mergeRegistry', () => {
  it('every table is an aggregate root, a registered child, or excluded with a reason', () => {
    expect(registryGaps(freshDatabase()).filter((gap) => gap.startsWith('table '))).toEqual([]);
    expect(
      registryGaps(freshDatabase()).filter((gap) => gap.startsWith('the registry names')),
    ).toEqual([]);
    for (const reason of Object.values(mergeRegistry.excludedTables)) {
      expect(reason.length).toBeGreaterThan(0);
    }
  });

  it('every foreign key column is an owner link or a declared reference to the right root', () => {
    expect(registryGaps(freshDatabase()).filter((gap) => gap.includes('points at'))).toEqual([]);
  });

  it('every unique index on a root table is a declared unique key', () => {
    expect(registryGaps(freshDatabase()).filter((gap) => gap.startsWith('unique index'))).toEqual(
      [],
    );
  });

  it('no table is both an aggregate member and excluded, and none is listed twice', () => {
    const listed = mergeRegistry.aggregates.flatMap((aggregate) => [
      aggregate.root,
      ...aggregate.children.map((link) => link.table),
    ]);
    expect(new Set(listed).size).toBe(listed.length);
    expect(listed.filter((table) => table in mergeRegistry.excludedTables)).toEqual([]);
  });

  it('children are listed owner-before-child', () => {
    for (const aggregate of mergeRegistry.aggregates) {
      const known = new Set([aggregate.root]);
      for (const link of aggregate.children) {
        expect(
          known.has(link.ownerTable),
          `${link.table} before its owner ${link.ownerTable}`,
        ).toBe(true);
        known.add(link.table);
      }
    }
  });

  it('owner links name real columns of both tables', () => {
    const sqlite = freshDatabase();
    const columns = (table: string) =>
      new Set(
        (sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(
          (row) => row.name,
        ),
      );
    for (const aggregate of mergeRegistry.aggregates) {
      for (const link of aggregate.children) {
        for (const column of link.childColumns) {
          expect(columns(link.table).has(column), `${link.table}.${column}`).toBe(true);
        }
        for (const column of link.ownerColumns) {
          expect(columns(link.ownerTable).has(column), `${link.ownerTable}.${column}`).toBe(true);
        }
      }
      for (const key of aggregate.uniqueKeys) {
        for (const column of key.columns) {
          expect(columns(aggregate.root).has(column), `${aggregate.root}.${column}`).toBe(true);
        }
      }
    }
  });

  it('a table missing from the registry fails with its name', () => {
    const sqlite = freshDatabase();
    sqlite.exec('CREATE TABLE brand_new_table (id TEXT PRIMARY KEY NOT NULL)');
    expect(registryGaps(sqlite)).toEqual([
      'table brand_new_table is neither an aggregate root, a registered child nor excluded',
    ]);
  });

  it('a new foreign key on a registered table fails with its column', () => {
    const sqlite = freshDatabase();
    sqlite.exec(
      'CREATE TABLE stray_parent (id TEXT PRIMARY KEY NOT NULL);' +
        'ALTER TABLE locations ADD COLUMN stray_id TEXT REFERENCES stray_parent(id)',
    );
    expect(registryGaps(sqlite).some((gap) => gap.startsWith('locations.stray_id'))).toBe(true);
  });
});
