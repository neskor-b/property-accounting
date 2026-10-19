/**
 * Keeps a copy of a database that is about to be upgraded to the current schema. Only the copy is
 * written; the source is opened read-only and stays as it was.
 */
import BetterSqlite3 from 'better-sqlite3';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { SCHEMA_STAMP } from './create-schema';
import { isSupportedSchemaStamp, readSchemaStamp } from './schema-migrations';

/**
 * Returns the path of the copy made beside the database, or `null` when there is nothing to
 * migrate: the file is missing, already current, has no stamp or has an unsupported one.
 * Throws when the copy itself cannot be written.
 */
export function preserveBeforeSchemaMigration(input: {
  readonly databasePath: string;
  readonly now: Date;
}): string | null {
  if (!existsSync(input.databasePath)) return null;
  let sqlite: BetterSqlite3.Database;
  try {
    sqlite = new BetterSqlite3(input.databasePath, { readonly: true, fileMustExist: true });
  } catch {
    return null;
  }
  try {
    let stamp: number | null;
    try {
      stamp = readSchemaStamp(sqlite);
    } catch {
      return null;
    }
    if (stamp === null || stamp === SCHEMA_STAMP || !isSupportedSchemaStamp(stamp)) return null;
    const timestamp = input.now.toISOString().replace(/[:.]/g, '-');
    const copyPath = join(
      dirname(input.databasePath),
      `property-accounting-before-schema-${SCHEMA_STAMP}-${timestamp}.sqlite`,
    );
    sqlite.prepare('VACUUM INTO ?').run(copyPath);
    return copyPath;
  } finally {
    sqlite.close();
  }
}
