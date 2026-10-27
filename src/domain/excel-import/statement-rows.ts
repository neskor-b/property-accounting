/**
 * Turns the raw rows of a sheet into statement rows: the text of every mapped field (a column, a
 * fixed value, or an override the user typed), with the price and quantity parsed. A card number
 * is read by `identifierText`, and the row remembers which numbers came from number cells. Blank rows are
 * dropped here, so no later step ever sees them. A number that cannot be read is recorded as an
 * issue and leaves the parsed value `null`; deciding what that means is the caller's business.
 */
import { cellText, identifierText, type ImportCell } from './import-cell';
import { parsePriceText, parseQuantityText } from './decimal-text';
import {
  identifierFields,
  importFields,
  type ColumnMapping,
  type IdentifierField,
  type ImportField,
} from './import-fields';
import type { StatementIdentity } from './statement-matching';

/** One data row of the sheet; `row` is its 1-based number in Excel. */
export type SourceRow = { readonly row: number; readonly cells: readonly ImportCell[] };

/** A cell value the user typed in place of the file's, for one import only. */
export type ValueOverride = {
  readonly row: number;
  readonly field: ImportField;
  readonly value: string;
};

export type NumberIssue = {
  readonly field: 'PRICE' | 'QUANTITY';
  readonly text: string;
  readonly reason: 'FORMAT' | 'DECIMALS';
};

export type StatementRow = {
  readonly row: number;
  readonly values: Readonly<Record<ImportField, string>>;
  readonly priceMinor: number | null;
  readonly quantityMilli: number | null;
  readonly issues: readonly NumberIssue[];
  /** Card numbers the file holds in number cells; a typed override is text, so never listed. */
  readonly numberCellFields: readonly IdentifierField[];
};

function valueOf(
  source: SourceRow,
  field: ImportField,
  mapping: ColumnMapping,
  overrides: ReadonlyMap<string, string>,
): string {
  const override = overrides.get(`${source.row}:${field}`);
  if (override !== undefined) return override.trim();
  const origin = mapping[field];
  switch (origin.kind) {
    case 'NONE':
      return '';
    case 'FIXED':
      return origin.value.trim();
    case 'COLUMN': {
      const cell = source.cells[origin.column];
      return (identifierFields as readonly ImportField[]).includes(field)
        ? identifierText(cell)
        : cellText(cell);
    }
  }
}

function numberCellFieldsOf(
  source: SourceRow,
  mapping: ColumnMapping,
  overrides: ReadonlyMap<string, string>,
): readonly IdentifierField[] {
  return identifierFields.filter((field) => {
    const origin = mapping[field];
    return (
      origin.kind === 'COLUMN' &&
      !overrides.has(`${source.row}:${field}`) &&
      typeof source.cells[origin.column] === 'number'
    );
  });
}

export function readStatementRows(input: {
  readonly rows: readonly SourceRow[];
  readonly mapping: ColumnMapping;
  readonly overrides: readonly ValueOverride[];
}): readonly StatementRow[] {
  const overrides = new Map(
    input.overrides.map((override) => [`${override.row}:${override.field}`, override.value]),
  );
  const result: StatementRow[] = [];
  for (const source of input.rows) {
    const values = Object.fromEntries(
      importFields.map((field) => [field, valueOf(source, field, input.mapping, overrides)]),
    ) as Record<ImportField, string>;
    const isBlank = importFields.every(
      (field) => input.mapping[field].kind !== 'COLUMN' || values[field] === '',
    );
    if (isBlank) continue;
    const issues: NumberIssue[] = [];
    const price = parsePriceText(values.PRICE);
    if (!price.ok && price.error !== 'EMPTY') {
      issues.push({ field: 'PRICE', text: values.PRICE, reason: price.error });
    }
    const quantity = parseQuantityText(values.QUANTITY);
    if (!quantity.ok && quantity.error !== 'EMPTY') {
      issues.push({ field: 'QUANTITY', text: values.QUANTITY, reason: quantity.error });
    }
    result.push({
      row: source.row,
      values,
      priceMinor: price.ok ? price.value : null,
      quantityMilli: quantity.ok ? quantity.value : null,
      issues,
      numberCellFields: numberCellFieldsOf(source, input.mapping, overrides),
    });
  }
  return result;
}

/** What a row says about which card it is: numbers, name and, when mapped, unit and price. */
export function identityOf(row: StatementRow): StatementIdentity {
  return {
    nomenclatureNumber: row.values.NOMENCLATURE_NUMBER,
    inventoryNumber: row.values.INVENTORY_NUMBER,
    name: row.values.NAME,
    unit: row.values.UNIT,
    priceMinor: row.priceMinor,
    numberCellFields: row.numberCellFields,
  };
}
