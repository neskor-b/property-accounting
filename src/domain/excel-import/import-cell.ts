/**
 * One spreadsheet cell as the file reader hands it over, and the ways the import reads it as
 * text. `null` is an empty cell; a missing cell (a row shorter than the mapped column) is
 * `undefined`. Neither is an error: both read as empty text.
 */
export type ImportCell = string | number | ExactNumberCell | boolean | Date | null;

/**
 * A number cell whose stored text is not the shortest decimal form of its value, e.g. a 20-digit
 * number or `1.1000000000000001`. `value` serves quantities and prices; `text` is what the file
 * stores, and identifiers are read from it so no digit is lost to a float.
 */
export type ExactNumberCell = { readonly value: number; readonly text: string };

function isExactNumber(cell: ImportCell | undefined): cell is ExactNumberCell {
  return typeof cell === 'object' && cell !== null && !(cell instanceof Date);
}

/**
 * The cell's text with surrounding space trimmed and inner runs of space collapsed. Empty,
 * missing and boolean cells give `''`; a date gives `YYYY-MM-DD`; a number gives its value.
 */
export function cellText(cell: ImportCell | undefined): string {
  if (cell === null || cell === undefined || typeof cell === 'boolean') return '';
  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime()) ? '' : cell.toISOString().slice(0, 10);
  }
  if (isExactNumber(cell)) return String(cell.value);
  return String(cell).replace(/\s+/gu, ' ').trim();
}

/**
 * The cell read as a card number: the text the file stores, only trimmed. Inner characters,
 * leading zeros and case are kept, so two numbers compare exactly as the registry stores them.
 */
export function identifierText(cell: ImportCell | undefined): string {
  if (isExactNumber(cell)) return cell.text.trim();
  if (typeof cell === 'string') return cell.trim();
  return cellText(cell);
}

/** The form a name is compared in: trimmed, single-spaced, lower case. Never shown to the user. */
export function foldName(text: string): string {
  return text.replace(/\s+/gu, ' ').trim().toLocaleLowerCase('uk');
}
