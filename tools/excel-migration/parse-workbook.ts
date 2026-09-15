import { quantityScale } from '../../src/domain/quantity';

export type WorkbookRow = {
  readonly row: number;
  readonly section: string;
  readonly person: string | null;
  readonly inventoryNumber: string;
  readonly name: string;
  readonly bookName: string | null;
  readonly sheet: string | null;
  readonly unit: string;
  readonly priceMinor: number;
  /** `null` означає, що кількості немає в джерелі — картка буде, руху не буде. */
  readonly quantityMilli: number | null;
};

const BOOK_AND_SHEET = /^\s*№\s*(\S+?)\s*\(\s*арк\.?\s*(.*?)\s*\)?\s*$/;
const UNIT_SYNONYMS: Readonly<Record<string, string>> = {
  шт: 'шт.', 'к-кт': 'к-т', 'к-кт.': 'к-т', 'к-т.': 'к-т', ком: 'к-т', 'м.кв': 'м²', м2: 'м²',
};
const PERSON_TYPOS: Readonly<Record<string, string>> = {
  'Задушинський сереІгор Євгенович': 'Задушинський Ігор Євгенович',
};
const MINOR_UNITS_PER_HRYVNIA = 100;

export function parseBookAndSheet(raw: string | null): { readonly bookName: string | null; readonly sheet: string | null } {
  const text = raw?.trim() ?? '';
  const matched = BOOK_AND_SHEET.exec(text);
  if (!matched) return { bookName: null, sheet: null };
  const sheet = matched[2].replace(/\s+/g, '');
  return { bookName: `№ ${matched[1]}`, sheet: sheet === '' || sheet === '/' ? null : sheet };
}

export function normalizeUnit(raw: string): string {
  const trimmed = raw.trim();
  return UNIT_SYNONYMS[trimmed] ?? trimmed;
}

export function normalizePerson(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '?') return null;
  return PERSON_TYPOS[trimmed] ?? trimmed;
}

export function toMinor(price: number): number {
  return Math.round(price * MINOR_UNITS_PER_HRYVNIA);
}

export function toMilli(quantity: number): number {
  return Math.round(quantity * quantityScale);
}

function text(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim();
}

function isSectionHeader(row: readonly unknown[]): boolean {
  const first = text(row[0]);
  const tenth = text(row[9]);
  return first !== '' && first === tenth;
}

function isColumnHeader(row: readonly unknown[]): boolean {
  return text(row[0]) === '№' && text(row[3]) === 'Найменування';
}

export function parseWorkbookRows(rows: readonly (readonly unknown[])[]): readonly WorkbookRow[] {
  const parsed: WorkbookRow[] = [];
  let section: string | null = null;
  rows.forEach((row, index) => {
    if (isSectionHeader(row)) { section = text(row[0]); return; }
    if (section === null || isColumnHeader(row)) return;
    const name = text(row[3]);
    if (name === '') return;
    const quantity = Number(text(row[7]));
    parsed.push({
      row: index + 1,
      section,
      person: normalizePerson(text(row[1])),
      inventoryNumber: text(row[2]),
      name,
      ...parseBookAndSheet(text(row[4]) === '' ? null : text(row[4])),
      unit: normalizeUnit(text(row[5])),
      priceMinor: toMinor(Number(row[6])),
      quantityMilli: text(row[7]) === '' || !Number.isFinite(quantity) || quantity <= 0 ? null : toMilli(quantity),
    });
  });
  return parsed;
}
