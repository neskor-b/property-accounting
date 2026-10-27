import BetterSqlite3 from 'better-sqlite3';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CreateBackup } from '../../src/application/data/create-backup';
import { decodeBackupContainer } from '../../src/infrastructure/backup/backup-container';
import { SqliteDatabaseSnapshotGateway } from '../../src/infrastructure/backup/sqlite-database-snapshot-gateway';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteIntegrityChecks } from '../../src/infrastructure/database/data/sqlite-integrity-checks';
import { SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';

const contexts: DatabaseContext[] = [];
const directories: string[] = [];

function temporaryDirectory(purpose: string): string {
  const directory = mkdtempSync(join(tmpdir(), `property-accounting-${purpose}-`));
  directories.push(directory);
  return directory;
}

function openWorkingDatabase(): { context: DatabaseContext; path: string } {
  const path = join(temporaryDirectory('working'), 'accounting.sqlite');
  const context = openDatabase(path);
  contexts.push(context);
  context.sqlite
    .prepare('INSERT INTO locations (id, name) VALUES (?, ?)')
    .run('location-1', 'Склад №1');
  return { context, path };
}

function gatewayFor(context: DatabaseContext, snapshotRoot: string) {
  return new SqliteDatabaseSnapshotGateway(
    context.sqlite,
    snapshotRoot,
    SCHEMA_STAMP,
    () => new Date('2026-09-07T09:00:00.000Z'),
  );
}

afterEach(() => {
  for (const context of contexts.splice(0)) context.close();
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

describe('backup creation', () => {
  it('writes a container that opens as the same database', async () => {
    const { context } = openWorkingDatabase();
    const snapshotRoot = temporaryDirectory('snapshots');
    const destination = join(temporaryDirectory('destination'), 'копія.pabak');

    const created = await new CreateBackup(gatewayFor(context, snapshotRoot)).execute({
      destinationPath: destination,
    });

    expect(created).toMatchObject({
      ok: true,
      value: {
        path: destination,
        createdAt: '2026-09-07T09:00:00.000Z',
        schemaStamp: SCHEMA_STAMP,
      },
    });

    const decoded = decodeBackupContainer(readFileSync(destination), {
      supportsSchemaStamp: (stamp) => stamp === SCHEMA_STAMP,
    });
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const restoredPath = join(temporaryDirectory('restored'), 'restored.sqlite');
    writeFileSync(restoredPath, decoded.value.body);
    const restored = new BetterSqlite3(restoredPath, { readonly: true });
    try {
      expect(restored.prepare('SELECT name FROM locations WHERE id = ?').get('location-1')).toEqual(
        { name: 'Склад №1' },
      );
    } finally {
      restored.close();
    }
  });

  it('leaves no temporary snapshot behind', async () => {
    const { context } = openWorkingDatabase();
    const snapshotRoot = temporaryDirectory('snapshots');

    await new CreateBackup(gatewayFor(context, snapshotRoot)).execute({
      destinationPath: join(temporaryDirectory('destination'), 'копія.pabak'),
    });

    expect(readdirSync(snapshotRoot)).toEqual([]);
  });

  it('refuses an unwritable destination without leaving a partial file', async () => {
    const { context } = openWorkingDatabase();
    const snapshotRoot = temporaryDirectory('snapshots');
    const destination = join(temporaryDirectory('destination'), 'відсутня-тека', 'копія.pabak');

    const created = await new CreateBackup(gatewayFor(context, snapshotRoot)).execute({
      destinationPath: destination,
    });

    expect(created).toMatchObject({
      ok: false,
      error: { code: 'BACKUP_DESTINATION_UNWRITABLE' },
    });
    expect(existsSync(destination)).toBe(false);
    expect(existsSync(`${destination}.part`)).toBe(false);
    expect(readdirSync(snapshotRoot)).toEqual([]);
    expect(context.sqlite.prepare('SELECT COUNT(*) AS total FROM locations').get()).toEqual({
      total: 1,
    });
  });
});

describe('data integrity report', () => {
  it('reports a healthy fresh database', async () => {
    const { context } = openWorkingDatabase();

    const structure = await new SqliteIntegrityChecks(context.sqlite).checkStructure();

    expect(structure).toEqual({
      ok: true,
      value: { pages: { status: 'OK' }, references: { status: 'OK' } },
    });
  });

  it('reports a broken reference written behind the foreign key check', async () => {
    const { context } = openWorkingDatabase();
    context.sqlite.pragma('foreign_keys = OFF');
    context.sqlite
      .prepare(
        `INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor, book_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run('inventory-1', '000123', 'Стіл', 'шт', 150000, 'missing-book');
    context.sqlite.pragma('foreign_keys = ON');

    const structure = await new SqliteIntegrityChecks(context.sqlite).checkStructure();

    expect(structure).toMatchObject({
      ok: true,
      value: {
        pages: { status: 'OK' },
        references: {
          status: 'VIOLATED',
          hasMore: false,
          problems: [
            {
              table: 'inventory_items',
              parentTable: 'accounting_books',
              constraintIndex: 0,
            },
          ],
        },
      },
    });
  });
});
