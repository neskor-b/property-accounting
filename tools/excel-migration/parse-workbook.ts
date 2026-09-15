import { quantityScale } from '../../src/domain/quantity';

export type WorkbookRow = {
  readonly row: number;
  readonly section: string;
  readonly person: string | null;
  readonly inventoryNumber: string;
  readonly inventoryNumberWasNumeric: boolean;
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
  return toScaledInteger(price, String(MINOR_UNITS_PER_HRYVNIA).length - 1);
}

export function toMilli(quantity: number): number {
  return toScaledInteger(quantity, String(quantityScale).length - 1);
}

function toScaledInteger(value: number, decimalPlaces: number): number {
  if (!Number.isFinite(value)) {
    throw new RangeError('Value must be finite');
  }

  const matched = /^([+-]?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(String(value).toLowerCase());
  if (!matched) {
    throw new RangeError('Value must be a decimal number');
  }
  const fraction = matched[3] ?? '';
  const exponent = Number(matched[4] ?? 0);
  const significantFractionPlaces = fraction.length - exponent;
  if (significantFractionPlaces > decimalPlaces) {
    throw new RangeError(`Value must have at most ${decimalPlaces} decimal places`);
  }

  let scaled = BigInt(`${matched[1] === '-' ? '-' : ''}${matched[2]}${fraction}`);
  const power = decimalPlaces - significantFractionPlaces;
  if (power >= 0) {
    scaled *= 10n ** BigInt(power);
  } else {
    scaled /= 10n ** BigInt(-power);
  }
  const absolute = scaled < 0n ? -scaled : scaled;
  if (absolute > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('Scaled value must be within the safe integer range');
  }
  return Number(scaled);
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

function cellError(rowNumber: number, column: string, field: string, detail: string): Error {
  return new Error(`Рядок ${rowNumber}, колонка ${column} «${field}»: ${detail}`);
}

function priceMinorFrom(value: unknown, rowNumber: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw cellError(rowNumber, 'G', 'Ціна', 'очікується скінченне невідʼємне число');
  }
  try {
    return toMinor(value);
  } catch {
    throw cellError(
      rowNumber,
      'G',
      'Ціна',
      'значення має зайву точність або виходить за безпечний діапазон',
    );
  }
}

function quantityMilliFrom(value: unknown, rowNumber: number): number | null {
  const empty = value === null || value === undefined ||
    (typeof value === 'string' && value.trim() === '');
  if (empty) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw cellError(rowNumber, 'H', 'Кількість', 'очікується скінченне додатне число');
  }
  try {
    return toMilli(value);
  } catch {
    throw cellError(
      rowNumber,
      'H',
      'Кількість',
      'значення має зайву точність або виходить за безпечний діапазон',
    );
  }
}

export function parseWorkbookRows(rows: readonly (readonly unknown[])[]): readonly WorkbookRow[] {
  const parsed: WorkbookRow[] = [];
  let section: string | null = null;
  rows.forEach((row, index) => {
    if (isSectionHeader(row)) { section = text(row[0]); return; }
    if (section === null || isColumnHeader(row)) return;
    const name = text(row[3]);
    if (name === '') return;
    const rowNumber = index + 1;
    parsed.push({
      row: rowNumber,
      section,
      person: normalizePerson(text(row[1])),
      inventoryNumber: text(row[2]),
      inventoryNumberWasNumeric: typeof row[2] === 'number',
      name,
      ...parseBookAndSheet(text(row[4]) === '' ? null : text(row[4])),
      unit: normalizeUnit(text(row[5])),
      priceMinor: priceMinorFrom(row[6], rowNumber),
      quantityMilli: quantityMilliFrom(row[7], rowNumber),
    });
  });
  return parsed;
}
