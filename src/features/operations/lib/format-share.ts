import { formatQuantity } from '../../../renderer/lib/format-quantity';
import { formatDate } from '../../../renderer/lib/format-date';

function servedSinceDate(servedSince: string): string {
  return formatDate(servedSince);
}

/** State of a share in an operation line: «на зберіганні» or «в експлуатації з 05.10.2026». */
export function formatShareState(servedSince: string | null): string {
  return servedSince === null
    ? 'на зберіганні'
    : `в експлуатації з ${servedSinceDate(servedSince)}`;
}

/** An option of the «Частка» field: «з 05.10.2026 — 10 шт.» or «на зберіганні — 5 шт.». */
export function formatShareOption(
  share: { readonly servedSince: string | null; readonly quantityMilli: number },
  unit: string,
): string {
  const state = formatShareState(share.servedSince);
  // The unit arrives with the card summary later than the shares; until then the number stands without it.
  return `${state} — ${formatQuantity(share.quantityMilli, unit).trimEnd()}`;
}
