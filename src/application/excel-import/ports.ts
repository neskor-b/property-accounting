/**
 * What the Excel import needs from outside: the workbook reader, the registry read for screens,
 * and the writer whose calls run inside the transaction of `commit`. None of them decides
 * anything: matching, reconciliation and resolution are domain functions.
 */
import type { ImportCell } from '../../domain/excel-import/import-cell';
import type { ReferenceField } from '../../domain/excel-import/import-fields';
import type { StatementCatalog } from '../../domain/excel-import/statement-matching';
import type { Result } from '../../domain/result';
import type { StorageFailure } from '../storage-failure';
import type { ImportFileFailure } from './failures';

/** One sheet as the reader returns it: row 0 is Excel row 1, empty cells are `null`. */
export type WorkbookSheet = {
  readonly name: string;
  readonly rows: readonly (readonly ImportCell[])[];
};

export interface WorkbookReader {
  read(filePath: string): Promise<Result<readonly WorkbookSheet[], ImportFileFailure>>;
}

/** The registry as a statement is compared with it, for the read-only screens. */
export interface ExcelImportReader {
  readCatalog(): Result<StatementCatalog, StorageFailure>;
}

/**
 * Writes the records an import creates, inside the transaction `commit` opened. It holds no
 * rules and no `catch`. Cards and operations are written through `InventoryCommands` and
 * `OperationCommands`, so their rules apply unchanged.
 */
export interface ImportWriter<Transaction> {
  /** The registry as `commit` re-reads it inside its own transaction. */
  readCatalog(transaction: Transaction): StatementCatalog;
  /** Inserts an active record and returns its id. */
  insertReference(
    transaction: Transaction,
    input: { readonly field: ReferenceField; readonly name: string },
  ): string;
}
