import { calendarDifference, type CalendarDuration } from './calendar-date';

export type ServiceShare = {
  readonly quantityMilli: number;
  readonly servedSince: string | null;
};

export type InventoryServiceState =
  | { readonly kind: 'NONE' }
  | { readonly kind: 'STORED' }
  | {
      readonly kind: 'IN_SERVICE';
      readonly since: string;
      readonly term: CalendarDuration;
    }
  | {
      readonly kind: 'PARTIAL';
      readonly inServiceMilli: number;
      readonly totalMilli: number;
      readonly since: string;
      readonly term: CalendarDuration;
    };

/** The states a list can be narrowed to: a card with no state is never asked for by name. */
export type ServiceStateFilter = 'STORED' | 'PARTIAL' | 'IN_SERVICE';

const pluralRules = new Intl.PluralRules('uk-UA');
const dayForms = { one: 'день', few: 'дні', many: 'днів' } as const;

function formatDuration(term: CalendarDuration): string {
  const parts: string[] = [];
  if (term.years > 0) {
    parts.push(`${term.years} р.`);
  }
  if (term.months > 0) {
    parts.push(`${term.months} міс.`);
  }
  if (term.days > 0) {
    const form = pluralRules.select(term.days) as keyof typeof dayForms;
    parts.push(`${term.days} ${dayForms[form] ?? dayForms.many}`);
  }
  return parts.length > 0 ? parts.join(' ') : '0 днів';
}

function formatDate(calendarDate: string): string {
  const [year, month, day] = calendarDate.split('-');
  return `${day}.${month}.${year}`;
}

// A zero share is not held, so it neither counts toward the total nor sets the date.
export function summarizeService(input: {
  readonly shares: readonly ServiceShare[];
  readonly today: string;
}): InventoryServiceState {
  let totalMilli = 0;
  let inServiceMilli = 0;
  let since: string | null = null;
  for (const share of input.shares) {
    if (share.quantityMilli <= 0) {
      continue;
    }
    totalMilli += share.quantityMilli;
    if (share.servedSince !== null) {
      inServiceMilli += share.quantityMilli;
      // ISO calendar dates compare correctly as strings.
      if (since === null || share.servedSince < since) {
        since = share.servedSince;
      }
    }
  }
  if (totalMilli === 0) {
    return { kind: 'NONE' };
  }
  if (since === null) {
    return { kind: 'STORED' };
  }
  const term = calendarDifference(since, input.today);
  return inServiceMilli === totalMilli
    ? { kind: 'IN_SERVICE', since, term }
    : { kind: 'PARTIAL', inServiceMilli, totalMilli, since, term };
}

export function formatShareService(
  servedSince: string | null,
  today: string,
): string {
  return servedSince === null
    ? 'на зберіганні'
    : `з ${formatDate(servedSince)} · ${formatDuration(calendarDifference(servedSince, today))}`;
}

// The domain has no quantity formatter; the caller supplies the one it already uses.
export function formatServiceState(
  state: InventoryServiceState,
  formatQuantity: (milli: number) => string,
): string {
  switch (state.kind) {
    case 'NONE':
      return '—';
    case 'STORED':
      return 'на зберіганні';
    case 'IN_SERVICE':
      return `в експлуатації · ${formatDuration(state.term)}`;
    case 'PARTIAL':
      return `${formatQuantity(state.inServiceMilli)} з ${formatQuantity(state.totalMilli)} · від ${formatDuration(state.term)}`;
  }
}
