import dayjs from 'dayjs';
import { formatQuantity } from '../../../renderer/lib/utils';

function servedSinceDate(servedSince: string): string {
  return dayjs(servedSince).format('DD.MM.YYYY');
}

/** Стан частки в рядку операції: «на зберіганні» або «в експлуатації з 05.10.2026». */
export function formatShareState(servedSince: string | null): string {
  return servedSince === null ? 'на зберіганні' : `в експлуатації з ${servedSinceDate(servedSince)}`;
}

/** Варіант поля «Частка»: «з 05.10.2026 — 10 шт.» або «на зберіганні — 5 шт.». */
export function formatShareOption(
  share: { readonly servedSince: string | null; readonly quantityMilli: number },
  unit: string,
): string {
  const state = share.servedSince === null ? 'на зберіганні' : `з ${servedSinceDate(share.servedSince)}`;
  // Одиниця приходить зведенням картки пізніше за частки; до того число стоїть без неї.
  return `${state} — ${formatQuantity(share.quantityMilli, unit).trimEnd()}`;
}
