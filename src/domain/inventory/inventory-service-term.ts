import { calendarDifference, type CalendarDuration } from '../calendar-date';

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
const unitForms = {
  years: { one: 'рік', few: 'роки', many: 'років' },
  months: { one: 'місяць', few: 'місяці', many: 'місяців' },
  days: { one: 'день', few: 'дні', many: 'днів' },
} as const;

type PluralForms = {
  readonly one: string;
  readonly few: string;
  readonly many: string;
};

// Integer counts only reach one, few or many in Ukrainian; anything else reads as many.
function pluralize(count: number, forms: PluralForms): string {
  const category = pluralRules.select(count);
  if (category === 'one') {
    return forms.one;
  }
  return category === 'few' ? forms.few : forms.many;
}

/** Years, months and days as full words separated by spaces; an empty duration reads «0 днів». */
export function formatServiceDuration(term: CalendarDuration): string {
  return formatDuration(term);
}

function formatDuration(term: CalendarDuration, separator = ' '): string {
  const texts = (['years', 'months', 'days'] as const)
    .filter((unit) => term[unit] > 0)
    .map((unit) => `${term[unit]} ${pluralize(term[unit], unitForms[unit])}`);
  return texts.length > 0 ? texts.join(separator) : '0 днів';
}

export function formatServicePeriod(servedSince: string, today: string): string {
  return formatDuration(calendarDifference(servedSince, today), ', ');
}

// Card summary: years and months abbreviated, days keep their plural word.
function formatCompactDuration(term: CalendarDuration): string {
  const texts: string[] = [];
  if (term.years > 0) {
    texts.push(`${term.years} р.`);
  }
  if (term.months > 0) {
    texts.push(`${term.months} міс.`);
  }
  if (term.days > 0) {
    texts.push(`${term.days} ${pluralize(term.days, unitForms.days)}`);
  }
  return texts.length > 0 ? texts.join(' ') : '0 днів';
}

/** A calendar date as `дд.мм.рррр`. */
export function formatServiceDate(calendarDate: string): string {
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

export function formatShareService(servedSince: string | null, today: string): string {
  return servedSince === null
    ? 'на зберіганні'
    : `в експлуатації з ${formatServiceDate(servedSince)} · ${formatDuration(calendarDifference(servedSince, today))}`;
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
      return `в експлуатації · найдовше: ${formatCompactDuration(state.term)}`;
    case 'PARTIAL':
      return `в експлуатації: ${formatQuantity(state.inServiceMilli)} з ${formatQuantity(state.totalMilli)} · найдовше: ${formatCompactDuration(state.term)}`;
  }
}
