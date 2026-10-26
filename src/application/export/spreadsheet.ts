import type { Result } from '../../domain/result';

/**
 * The table-writing port every spreadsheet export shares. It knows a table, never «майно» or
 * «аналітика» (decision 129): a new export reuses this port and its adapter, because nothing here
 * names a business concept.
 *
 * A caller builds a `SpreadsheetTable` of business-typed cells and gets a `Result`: writing never
 * throws, and a failure carries a stable code and a Ukrainian message safe to show.
 */

/**
 * A cell's business type, not its Excel type. Deciding *how many decimals* and *what unit* a
 * number carries is a business rule (money vs. quantity), so the use case states it; deciding how
 * that becomes a spreadsheet number format is the adapter's job (decision 130 of the 14b design —
 * kopiykas, quantity-milli and shares become decimals once, in the adapter, never in `application`).
 */
export type SpreadsheetCell =
  | { readonly kind: 'TEXT'; readonly value: string }
  | { readonly kind: 'MONEY'; readonly minor: number }
  | { readonly kind: 'QUANTITY'; readonly milli: number }
  /** `part` of `whole` as a percentage; a zero `whole` is written as «—». */
  | { readonly kind: 'SHARE'; readonly part: number; readonly whole: number }
  /** An integer count, shown with a thousands separator. */
  | { readonly kind: 'COUNT'; readonly value: number };

/**
 * A row's structural role, not its styling: `GROUP` owns the rows written beneath it, `TOTAL`
 * closes the table. How a role reads in the file — weight, a rule, indentation — is the adapter's
 * call, the same division of labour decision 129 draws for everything else in this port.
 */
export type SpreadsheetRowRole = 'GROUP' | 'TOTAL';

export type SpreadsheetRow = {
  readonly cells: readonly SpreadsheetCell[];
  readonly role?: SpreadsheetRowRole;
};

export type SpreadsheetTable = {
  readonly sheetName: string;
  /** Free-text lines above the table — filters applied, timestamp. One string per printed line. */
  readonly heading: readonly string[];
  readonly columns: readonly { readonly title: string; readonly width: number }[];
  readonly rows: readonly SpreadsheetRow[];
};

export type SpreadsheetWriteError = {
  readonly code: 'EXPORT_WRITE_FAILURE';
  readonly message: string;
};

/** Strips the characters a file name cannot carry on any supported platform. */
export function sanitizeFileNameFragment(value: string): string {
  return value.replace(/[\\/:*?"<>|]/g, ' ').trim();
}

/** `26.10.2026` in local time: the day the file is made, as the clerk reads it. */
export function formatHeadingDate(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()}`;
}

/** `26.10.2026 14:05` in local time. */
export function formatHeadingTimestamp(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${formatHeadingDate(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export interface SpreadsheetWriter {
  write(input: {
    readonly destinationPath: string;
    readonly table: SpreadsheetTable;
  }): Promise<Result<void, SpreadsheetWriteError>>;
}
