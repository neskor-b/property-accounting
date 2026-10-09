import BetterSqlite3 from 'better-sqlite3';
import {
  catalogValueOverflow,
  storageFailure,
  type CatalogValueOverflow,
  type StorageFailure,
} from '../../application/storage-failure';
import { err, ok, type Result } from '../../domain/result';

/**
 * True when `error` means storage is unavailable: a SQLite error, or a closed connection (which
 * better-sqlite3 reports as a plain `TypeError`). Anything else is a programming error.
 * Shared by `readOrStorageFailure` and `SqliteTransactionRunner`; no other module decides this.
 */
export function isStorageFailure(error: unknown, sqlite: BetterSqlite3.Database): boolean {
  return error instanceof BetterSqlite3.SqliteError || !sqlite.open;
}

/**
 * Runs a read; a SQLite error or a closed connection becomes `StorageFailure`, anything else is
 * rethrown so the IPC boundary records it.
 */
export function readOrStorageFailure<Value>(input: {
  readonly sqlite: BetterSqlite3.Database;
  readonly read: () => Value;
}): Result<Value, StorageFailure> {
  try {
    return ok(input.read());
  } catch (error) {
    if (isStorageFailure(error, input.sqlite)) {
      return err(storageFailure);
    }
    throw error;
  }
}

/**
 * Thrown by a catalog reader (or by a SQL aggregate it registers) when a total does not fit the
 * safe integer range. Only `readCatalogOrFailure` turns it into a result.
 */
export class CatalogValueOverflowError extends Error {
  public constructor() {
    super('Catalog value exceeds the safe integer range');
    this.name = 'CatalogValueOverflowError';
  }
}

/**
 * `readOrStorageFailure` for catalog reads that sum quantities and values: a
 * `CatalogValueOverflowError` becomes `CatalogValueOverflow` instead of being rethrown.
 */
export function readCatalogOrFailure<Value>(input: {
  readonly sqlite: BetterSqlite3.Database;
  readonly read: () => Value;
}): Result<Value, StorageFailure | CatalogValueOverflow> {
  try {
    return ok(input.read());
  } catch (error) {
    if (error instanceof CatalogValueOverflowError) {
      return err(catalogValueOverflow);
    }
    if (isStorageFailure(error, input.sqlite)) {
      return err(storageFailure);
    }
    throw error;
  }
}
