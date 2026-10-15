import { err, ok, type Result } from '../result';

/** Why a number cell could not be used; `NOT_POSITIVE` is added by callers that need more than zero. */
export type NumberFailure = 'EMPTY' | 'FORMAT' | 'DECIMALS' | 'NOT_POSITIVE';

const DECIMAL_TEXT = /^(\d+)(?:\.(\d+))?$/u;
const priceDecimals = 2;
const quantityDecimals = 3;

/**
 * Reads decimal text as an integer of `10^-decimals` units using integer steps only: the whole
 * and fractional digits are parsed apart, so no float is ever involved. A decimal comma or point
 * and space separators of thousands are accepted; a sign, an exponent or more fractional digits
 * than `decimals` (trailing zeros aside) are refused, never rounded.
 */
function parseScaledDecimal(
  text: string,
  decimals: number,
): Result<number, 'EMPTY' | 'FORMAT' | 'DECIMALS'> {
  const compact = text.replace(/[\s  ]/gu, '').replace(',', '.');
  if (compact === '') return err('EMPTY');
  const matched = DECIMAL_TEXT.exec(compact);
  if (matched === null) return err('FORMAT');
  const whole = matched[1] ?? '';
  const fraction = (matched[2] ?? '').replace(/0+$/u, '');
  if (fraction.length > decimals) return err('DECIMALS');
  const scaled = Number(whole) * 10 ** decimals + Number(fraction.padEnd(decimals, '0'));
  return Number.isSafeInteger(scaled) ? ok(scaled) : err('FORMAT');
}

/** A price as kopiykas. Zero is a valid price; the caller decides whether a missing one is. */
export function parsePriceText(text: string): Result<number, 'EMPTY' | 'FORMAT' | 'DECIMALS'> {
  return parseScaledDecimal(text, priceDecimals);
}

/** A quantity as thousandths. Zero is returned as `0`; the caller decides whether it is allowed. */
export function parseQuantityText(text: string): Result<number, 'EMPTY' | 'FORMAT' | 'DECIMALS'> {
  return parseScaledDecimal(text, quantityDecimals);
}
