import type { Result } from '../../domain/result';

/**
 * A cell's business type, not its Excel type. Deciding *how many decimals* and *what unit* a
 * number carries is a business rule (money vs. quantity), so the use case states it; deciding how
 * that becomes a spreadsheet number format is the adapter's job (decision 130 of the 14b design —
 * kopiykas and quantity-milli become decimals once, in the adapter, never in `application`).
 */
export type SpreadsheetCell =
  | { readonly kind: 'TEXT'; readonly value: string }
  | { readonly kind: 'MONEY'; readonly minor: number }
  | { readonly kind: 'QUANTITY'; readonly milli: number };

export type SpreadsheetTable = {
  readonly sheetName: string;
  /** Free-text lines above the table — filters applied, timestamp. One string per printed line. */
  readonly heading: readonly string[];
  readonly columns: readonly { readonly title: string; readonly width: number }[];
  readonly rows: readonly (readonly SpreadsheetCell[])[];
};

export type SpreadsheetWriteError = {
  readonly code: 'EXPORT_WRITE_FAILURE';
  readonly message: string;
};

/**
 * Knows a table, never "майно" (decision 129): the next export in this application reuses this
 * port and its adapter without a new one, because nothing here names an inventory concept.
 */
export interface SpreadsheetWriter {
  write(input: {
    readonly destinationPath: string;
    readonly table: SpreadsheetTable;
  }): Promise<Result<void, SpreadsheetWriteError>>;
}
