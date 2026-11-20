import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { encodeBackupContainer } from '../../src/infrastructure/backup/backup-container';
import { SqliteMergeSourceReader } from '../../src/infrastructure/backup/sqlite-merge-source-reader';
import { openDatabase } from '../../src/infrastructure/database/connection';
import { SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';
import { isSupportedSchemaStamp } from '../../src/infrastructure/database/schema-migrations';
import { createSchema5Database } from '../support/schema-5-database';
import BetterSqlite3 from 'better-sqlite3';

const directories: string[] = [];

afterEach(() => {
  while (directories.length > 0) {
    rmSync(directories.pop()!, { recursive: true, force: true });
  }
});

function directory(purpose: string): string {
  const path = mkdtempSync(join(tmpdir(), `merge-reader-${purpose}-`));
  directories.push(path);
  return path;
}

function readerWithTemp() {
  const temporary = directory('temp');
  const reader = new SqliteMergeSourceReader({
    temporaryDirectory: temporary,
    supportsSchemaStamp: isSupportedSchemaStamp,
  });
  return { reader, temporary };
}

/** A copy file made from a fresh database that `fill` populates. */
function writeCopy(
  fill: (sqlite: BetterSqlite3.Database) => void,
  options: { schemaStamp?: number; schema?: 'current' | 'schema-5' } = {},
): string {
  const sqlite = new BetterSqlite3(':memory:');
  if (options.schema === 'schema-5') {
    createSchema5Database(sqlite);
  } else {
    sqlite.close();
    const context = openDatabase(':memory:');
    fill(context.sqlite);
    const body = context.sqlite.serialize();
    context.close();
    return save(body, options.schemaStamp ?? SCHEMA_STAMP);
  }
  fill(sqlite);
  const body = sqlite.serialize();
  sqlite.close();
  return save(body, options.schemaStamp ?? 5);
}

function save(body: Buffer, schemaStamp: number): string {
  const path = join(directory('copy'), 'copy.pabak');
  writeFileSync(
    path,
    encodeBackupContainer({ schemaStamp, createdAt: '2026-11-01T10:00:00.000Z', body }),
  );
  return path;
}

const addLocation = (sqlite: BetterSqlite3.Database) =>
  sqlite.prepare("INSERT INTO locations (id, name) VALUES ('L1', 'Склад')").run();

describe('SqliteMergeSourceReader', () => {
  it('reads every registered table of a valid copy', async () => {
    const path = writeCopy(addLocation);
    const { reader } = readerWithTemp();

    const result = await reader.read(path);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.source.id).toBe(path);
    expect(result.value.source.tables['locations']).toMatchObject([{ id: 'L1', name: 'Склад' }]);
    expect(result.value.createdAt).toBe('2026-11-01T10:00:00.000Z');
    expect(result.value.checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(result.value.byteLength).toBeGreaterThan(0);
  });

  it('the source file is byte-identical after reading', async () => {
    const path = writeCopy(addLocation);
    const before = readFileSync(path);
    const { reader } = readerWithTemp();

    await reader.read(path);

    expect(readFileSync(path).equals(before)).toBe(true);
  });

  it('an older supported schema stamp is migrated in the temporary place only', async () => {
    const path = writeCopy(
      (sqlite) => sqlite.prepare("INSERT INTO locations (id, name) VALUES ('L1', 'Склад')").run(),
      { schema: 'schema-5' },
    );
    const before = readFileSync(path);
    const { reader } = readerWithTemp();

    const result = await reader.read(path);

    expect(result.ok).toBe(true);
    expect(result.ok && result.value.source.tables['locations']).toMatchObject([{ id: 'L1' }]);
    expect(readFileSync(path).equals(before)).toBe(true);
  });

  it('a newer stamp gives MERGE_SCHEMA_UNSUPPORTED', async () => {
    const path = writeCopy(addLocation, { schemaStamp: SCHEMA_STAMP + 1 });
    const { reader } = readerWithTemp();

    const result = await reader.read(path);

    expect(result).toMatchObject({ ok: false, error: { code: 'MERGE_SCHEMA_UNSUPPORTED', path } });
  });

  it('a damaged checksum gives MERGE_SOURCE_INVALID naming the file', async () => {
    const path = writeCopy(addLocation);
    const bytes = readFileSync(path);
    bytes[bytes.byteLength - 10] = bytes[bytes.byteLength - 10]! ^ 0xff;
    writeFileSync(path, bytes);
    const { reader } = readerWithTemp();

    const result = await reader.read(path);

    expect(result).toMatchObject({ ok: false, error: { code: 'MERGE_SOURCE_INVALID', path } });
    expect(!result.ok && result.error.message).toContain('copy.pabak');
  });

  it('a non-backup file gives MERGE_SOURCE_INVALID', async () => {
    const path = join(directory('plain'), 'notes.txt');
    writeFileSync(path, 'just text');
    const { reader } = readerWithTemp();

    const result = await reader.read(path);

    expect(result).toMatchObject({ ok: false, error: { code: 'MERGE_SOURCE_INVALID', path } });
  });

  it('a missing file gives MERGE_SOURCE_INVALID', async () => {
    const { reader } = readerWithTemp();
    const path = join(directory('missing'), 'gone.pabak');

    expect(await reader.read(path)).toMatchObject({
      ok: false,
      error: { code: 'MERGE_SOURCE_INVALID', path },
    });
  });

  it('each decode failure has its own message', async () => {
    const { reader } = readerWithTemp();
    const plain = join(directory('plain'), 'notes.txt');
    writeFileSync(plain, 'just text');
    const damaged = writeCopy(addLocation);
    const bytes = readFileSync(damaged);
    bytes[bytes.byteLength - 10] = bytes[bytes.byteLength - 10]! ^ 0xff;
    writeFileSync(damaged, bytes);

    const notBackup = await reader.read(plain);
    const checksum = await reader.read(damaged);

    expect(
      !notBackup.ok && !checksum.ok && notBackup.error.message !== checksum.error.message,
    ).toBe(true);
  });

  it('temporary files are removed on success and on failure', async () => {
    const { reader, temporary } = readerWithTemp();
    await reader.read(writeCopy(addLocation));
    const damaged = writeCopy(addLocation);
    const bytes = readFileSync(damaged);
    bytes[bytes.byteLength - 10] = bytes[bytes.byteLength - 10]! ^ 0xff;
    writeFileSync(damaged, bytes);
    await reader.read(damaged);
    await reader.read(writeCopy(addLocation, { schemaStamp: SCHEMA_STAMP + 1 }));

    expect(readdirSync(temporary)).toEqual([]);
  });
});
