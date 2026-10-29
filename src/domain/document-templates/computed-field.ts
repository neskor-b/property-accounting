import { err, ok, type Result } from '../result';
import type { TemplateFieldKindSetting, TemplateFieldAddress } from './field-kind';
import type { TemplateForm } from './template-form';
import type { GenerationValues } from './generation-values';

/** A bounded arithmetic operation; sources always refer to non-computed columns of one list. */
export type Computation = { list: string; format: 'NUMBER' | 'QUANTITY' | 'MONEY' } & (
  | { operation: 'COUNT' }
  | { operation: 'SUM'; column: string }
  | { operation: 'PRODUCT' | 'SUM_PRODUCT'; left: string; right: string }
);
export type ComputationFailure = { code: 'TEMPLATE_COMPUTATION_INVALID'; message: string };
export type ComputationIssue = TemplateFieldAddress & { rowIndex: number | null; message: string };
export type ComputationPreview = { values: GenerationValues; issues: readonly ComputationIssue[] };

/** Rejects unknown sources, cross-scope products and computed dependencies before any setting is saved. */
export function validateComputations(input: {
  form: TemplateForm;
  fieldKinds: readonly TemplateFieldKindSetting[];
}): Result<void, ComputationFailure> {
  for (const setting of input.fieldKinds) {
    if (setting.kind !== 'COMPUTED') continue;
    const calculation = setting.computation;
    const list = input.form.lists.find((candidate) => candidate.name === calculation.list);
    const sources =
      calculation.operation === 'COUNT'
        ? []
        : calculation.operation === 'SUM'
          ? [calculation.column]
          : [calculation.left, calculation.right];
    const validScope =
      calculation.operation === 'PRODUCT'
        ? setting.list === calculation.list
        : setting.list === null;
    const targetExists =
      setting.list === null
        ? input.form.fields.includes(setting.name)
        : input.form.lists.some(
            (candidate) =>
              candidate.name === setting.list && candidate.columns.includes(setting.name),
          );
    const validSources = sources.every((name) => {
      if (!list?.columns.includes(name)) return false;
      const kind =
        input.fieldKinds.find(
          (candidate) => candidate.list === calculation.list && candidate.name === name,
        )?.kind ?? 'TEXT';
      return kind === 'TEXT' || kind === 'INVENTORY_PRICE' || kind === 'OPERATION_QUANTITY';
    });
    if (!list || !validScope || !targetExists || !validSources)
      return err({
        code: 'TEMPLATE_COMPUTATION_INVALID',
        message: `Перевірте джерела обчислення поля «${setting.name}»: потрібні числові необчислювані колонки одного списку.`,
      });
  }
  return ok(undefined);
}

const maxMilli = 9007199254740991n;
const ownText = (row: Readonly<Record<string, string>>, name: string): string =>
  Object.hasOwn(row, name) ? row[name] : '';
const absolute = (value: bigint): bigint => (value < 0n ? -value : value);

function parseMilli(text: string): bigint | null {
  const normalized = text.trim();
  if (!/^[+-]?(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[,.]\d{1,3})?$/u.test(normalized))
    return null;
  const compact = normalized.replace(/[ \u00a0\u202f]/gu, '').replace(',', '.');
  const [whole, fraction = ''] = compact.replace(/^[+-]/u, '').split('.');
  if (whole.length > 16) return null;
  const milli = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'));
  if (milli > maxMilli) return null;
  return compact.startsWith('-') ? -milli : milli;
}

function rounded(value: bigint, divisor: bigint): bigint {
  const magnitude = (absolute(value) + divisor / 2n) / divisor;
  return value < 0n ? -magnitude : magnitude;
}

function printMilli(value: bigint, format: Computation['format']): string {
  const units = format === 'MONEY' ? rounded(value, 10n) : value;
  const places = format === 'MONEY' ? 2 : 3;
  const digits = absolute(units)
    .toString()
    .padStart(places + 1, '0');
  const whole = digits.slice(0, -places).replace(/\B(?=(\d{3})+(?!\d))/gu, '\u00a0');
  const fraction =
    format === 'MONEY' ? digits.slice(-places) : digits.slice(-places).replace(/0+$/u, '');
  return `${units < 0n ? '-' : ''}${whole}${fraction ? `,${fraction}` : ''}`;
}

/** Computes from current text using integer thousandths; invalid cells produce issues and blank results, never guessed zeroes. */
export function computeTemplateValues(input: {
  form: TemplateForm;
  fieldKinds: readonly TemplateFieldKindSetting[];
  values: GenerationValues;
}): ComputationPreview {
  const fields = { ...input.values.fields };
  const lists = Object.fromEntries(
    input.form.lists.map((list) => [
      list.name,
      (Object.hasOwn(input.values.lists, list.name) ? input.values.lists[list.name] : []).map(
        (row) => ({ ...row }),
      ),
    ]),
  );
  const issues: ComputationIssue[] = [];
  for (const setting of input.fieldKinds) {
    if (setting.kind !== 'COMPUTED') continue;
    const calculation = setting.computation;
    const rows = lists[calculation.list] ?? [];
    const list = input.form.lists.find((candidate) => candidate.name === calculation.list);
    const sourceColumns = (list?.columns ?? []).filter(
      (name) =>
        !input.fieldKinds.some(
          (candidate) =>
            candidate.list === calculation.list &&
            candidate.name === name &&
            candidate.kind === 'COMPUTED',
        ),
    );
    let total = 0n;
    let failed = false;
    const report = (rowIndex: number, name: string, reason: string) => {
      failed = true;
      issues.push({
        list: calculation.list,
        name,
        rowIndex,
        message: `Список «${calculation.list}», рядок ${rowIndex + 1}, «${name}»: ${reason}`,
      });
    };
    rows.forEach((row, rowIndex) => {
      const blank = sourceColumns.every((name) => ownText(row, name).trim() === '');
      if (setting.list !== null)
        Object.defineProperty(row, setting.name, {
          value: '',
          writable: true,
          enumerable: true,
          configurable: true,
        });
      if (blank) return;
      if (calculation.operation === 'COUNT') {
        total += 1000n;
        return;
      }
      let rowFailed = false;
      const read = (name: string): bigint => {
        const value = parseMilli(ownText(row, name));
        if (value !== null) return value;
        rowFailed = true;
        report(rowIndex, name, 'укажіть число до трьох десяткових знаків у допустимому діапазоні');
        return 0n;
      };
      let value: bigint;
      if (calculation.operation === 'SUM') value = read(calculation.column);
      else {
        const product = read(calculation.left) * read(calculation.right);
        value =
          calculation.format === 'MONEY' ? rounded(product, 10000n) * 10n : rounded(product, 1000n);
      }
      if (rowFailed) return;
      if (
        absolute(value) > maxMilli ||
        (calculation.operation !== 'PRODUCT' && absolute(total + value) > maxMilli)
      ) {
        report(rowIndex, setting.name, 'результат перевищує допустимий діапазон');
        return;
      }
      if (calculation.operation !== 'PRODUCT') total += value;
      if (setting.list !== null) row[setting.name] = printMilli(value, calculation.format);
    });
    if (setting.list === null)
      Object.defineProperty(fields, setting.name, {
        value: failed ? '' : printMilli(total, calculation.format),
        enumerable: true,
        writable: true,
        configurable: true,
      });
  }
  return { values: { fields, lists }, issues };
}
