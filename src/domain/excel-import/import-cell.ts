/**
 * One spreadsheet cell as the file reader hands it over, and the two ways the import reads it as
 * text. `null` is an empty cell; a missing cell (a row shorter than the mapped column) is
 * `undefined`. Neither is an error: both read as empty text.
 */
export type ImportCell = string | number | boolean | Date | null;

/**
 * The cell's text with surrounding space trimmed and inner runs of space collapsed. Empty,
 * missing and boolean cells give `''`; a date gives `YYYY-MM-DD`.
 */
export function cellText(cell: ImportCell | undefined): string {
  if (cell === null || cell === undefined || typeof cell === 'boolean') return '';
  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime()) ? '' : cell.toISOString().slice(0, 10);
  }
  return String(cell).replace(/\s+/gu, ' ').trim();
}

/** The form a name is compared in: trimmed, single-spaced, lower case. Never shown to the user. */
export function foldName(text: string): string {
  return text.replace(/\s+/gu, ' ').trim().toLocaleLowerCase('uk');
}
