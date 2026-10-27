/**
 * One spreadsheet cell as the file reader hands it over, and the ways the import reads it as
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

/**
 * The cell read as a card number. A text cell keeps its text, only trimmed: inner characters,
 * leading zeros and case stay, so two numbers compare exactly as the registry stores them. A
 * number cell gives the number it stores, without the display format (`000125` shown by a format
 * reads as `125`); `CardIndex` flags such a number when it looks like a card's.
 */
export function identifierText(cell: ImportCell | undefined): string {
  return typeof cell === 'string' ? cell.trim() : cellText(cell);
}

/** The form a name is compared in: trimmed, single-spaced, lower case. Never shown to the user. */
export function foldName(text: string): string {
  return text.replace(/\s+/gu, ' ').trim().toLocaleLowerCase('uk');
}
