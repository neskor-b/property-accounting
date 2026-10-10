/**
 * The inverse of `format-quantity`: the one place where a typed quantity becomes the integer
 * thousandths the IPC boundary carries. The scale is restated here for the same reason it is
 * restated there — the renderer must not import from the domain zone.
 */
const quantityScale = 1000;
const quantityFractionDigits = 3;
// Mirrors `operationLineSchema` in `src/shared/operations/contract.ts`: a larger quantity is refused at the
// boundary anyway, and refusing it here keeps the message next to the field (§9).
const maximumQuantityMilli = 1_000_000_000_000;
const quantityLiteral = /^(\d+)(?:[.,](\d{1,3}))?$/u;

export function parseQuantityMilli(value: string): number | null {
  const matched = quantityLiteral.exec(value.trim());
  if (!matched) {
    return null;
  }
  const [, wholeUnits, fractionalUnits = ''] = matched;
  const quantityMilli =
    Number(wholeUnits) * quantityScale +
    Number(fractionalUnits.padEnd(quantityFractionDigits, '0'));
  return Number.isSafeInteger(quantityMilli) && quantityMilli <= maximumQuantityMilli
    ? quantityMilli
    : null;
}
