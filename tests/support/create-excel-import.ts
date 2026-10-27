import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { ExcelImportCommands } from '../../src/application/excel-import/excel-import-commands';
import { ExcelImportPreview } from '../../src/application/excel-import/excel-import-preview';
import type {
  ImportWriter,
  WorkbookReader,
  WorkbookSheet,
} from '../../src/application/excel-import/ports';
import { ok } from '../../src/domain/result';
import {
  SqliteExcelImportReader,
  SqliteExcelImportWriter,
} from '../../src/infrastructure/database/excel-import/sqlite-excel-import';
import { SqliteLocationAssignmentWriter } from '../../src/infrastructure/database/locations/sqlite-location-assignment-writer';
import { SqliteOperationTypeReader } from '../../src/infrastructure/database/operation-types/sqlite-operation-type-reader';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { createInventory } from './create-inventory';
import { createReferences } from './create-references';
import { createOperationCommands, createOperationFixture } from './operation-fixture';

/**
 * The production wiring of the Excel import over a real database and a fake workbook.
 * `afterCatalogRead` runs inside the commit's transaction right after it re-reads the registry,
 * so a test can change the database between that read and the first write.
 */
export function createExcelImport(
  sqlite: BetterSqlite3.Database,
  sheets: readonly WorkbookSheet[],
  hooks: { readonly afterCatalogRead?: () => void } = {},
) {
  const reader: WorkbookReader = { read: async () => ok(sheets) };
  const sqliteWriter = new SqliteExcelImportWriter(createReferences(sqlite).store);
  const writer: ImportWriter<BetterSqlite3.Database> = {
    readCatalog: (transaction) => {
      const catalog = sqliteWriter.readCatalog(transaction);
      hooks.afterCatalogRead?.();
      return catalog;
    },
    insertReference: (transaction, input) => sqliteWriter.insertReference(transaction, input),
  };
  let generated = 0;
  return {
    commands: new ExcelImportCommands({
      reader,
      transactions: new SqliteTransactionRunner(sqlite),
      writer,
      cards: createInventory(sqlite).commands,
      operations: createOperationCommands(createOperationFixture(sqlite)),
      operationTypes: new SqliteOperationTypeReader(sqlite),
      assignments: new SqliteLocationAssignmentWriter(),
      system: {
        createId: randomUUID,
        createNomenclatureNumber: () => `GEN-INV-TEST-${++generated}`,
      },
    }),
    preview: new ExcelImportPreview(reader, new SqliteExcelImportReader(sqlite)),
  };
}
