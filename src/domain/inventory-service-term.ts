import {
  addCalendarDays,
  calendarDifference,
  isValidCalendarDate,
  subtractCalendarMonths,
  type CalendarDuration,
} from './calendar-date';
import { err, ok, type Result } from './result';

export type ServiceMovement = {
  readonly operationId: string;
  readonly operationDate: string;
  readonly postedAt: string;
  readonly deltaMilli: number;
};

export type ServicePeriod = { readonly start: string; readonly end: string | null };

export type ServiceOverride = { readonly periodStart: string; readonly servedSince: string };

export type InventoryServiceTerm = CalendarDuration & {
  readonly since: string;
  readonly until: string | null;
  readonly isManual: boolean;
};

const maximumYears = 100;
const maximumMonths = 11;
const maximumDays = 30;
const notInServiceText = 'не в експлуатації';
const invalidServedSinceMessage = 'Дата початку експлуатації має бути коректною і не пізніше сьогодні';
const invalidTermMessage = 'Строк має бути цілим: років 0–100, місяців 0–11, днів 0–30';

const pluralRules = new Intl.PluralRules('uk-UA');
const unitForms = {
  years: { one: 'рік', few: 'роки', many: 'років' },
  months: { one: 'місяць', few: 'місяці', many: 'місяців' },
  days: { one: 'день', few: 'дні', many: 'днів' },
} as const;

function compareMovements(left: ServiceMovement, right: ServiceMovement): number {
  if (left.operationDate !== right.operationDate) {
    return left.operationDate < right.operationDate ? -1 : 1;
  }
  if (left.postedAt !== right.postedAt) {
    return left.postedAt < right.postedAt ? -1 : 1;
  }
  if (left.operationId === right.operationId) {
    return 0;
  }
  return left.operationId < right.operationId ? -1 : 1;
}

// A balance that dipped below zero through backdated operations counts as zero.
export function currentServicePeriod(movements: readonly ServiceMovement[]): ServicePeriod | null {
  let period: ServicePeriod | null = null;
  let balanceMilli = 0;
  for (const movement of [...movements].sort(compareMovements)) {
    const wasInService = balanceMilli > 0;
    balanceMilli += movement.deltaMilli;
    const isInService = balanceMilli > 0;
    if (!wasInService && isInService) {
      period = { start: movement.operationDate, end: null };
    } else if (wasInService && !isInService && period) {
      period = { start: period.start, end: movement.operationDate };
    }
  }
  return period;
}

export function describeServiceTerm(input: {
  readonly movements: readonly ServiceMovement[];
  readonly override: ServiceOverride | null;
  readonly today: string;
}): InventoryServiceTerm | null {
  const period = currentServicePeriod(input.movements);
  if (!period) {
    return null;
  }
  const isManual = input.override?.periodStart === period.start;
  const since = isManual && input.override ? input.override.servedSince : period.start;
  const until = period.end;
  return { ...calendarDifference(since, until ?? input.today), since, until, isManual };
}

export type ServiceTermInvalid = {
  readonly code: 'INVENTORY_SERVICE_TERM_INVALID';
  readonly message: string;
};

export const serviceTermInvalid: ServiceTermInvalid = {
  code: 'INVENTORY_SERVICE_TERM_INVALID',
  message: invalidTermMessage,
};

export function validateServiceTermParts(
  parts: CalendarDuration,
): Result<CalendarDuration, ServiceTermInvalid> {
  const isValid =
    Number.isInteger(parts.years) &&
    Number.isInteger(parts.months) &&
    Number.isInteger(parts.days) &&
    parts.years >= 0 &&
    parts.years <= maximumYears &&
    parts.months >= 0 &&
    parts.months <= maximumMonths &&
    parts.days >= 0 &&
    parts.days <= maximumDays;
  return isValid ? ok(parts) : err(serviceTermInvalid);
}

export function servedSinceDate(today: string, parts: CalendarDuration): string {
  return addCalendarDays(subtractCalendarMonths(today, parts.years * 12 + parts.months), -parts.days);
}

function formatDuration(term: CalendarDuration): string {
  const texts = (['years', 'months', 'days'] as const)
    .filter((unit) => term[unit] > 0)
    .map((unit) => {
      const form = pluralRules.select(term[unit]) as 'one' | 'few' | 'many';
      return `${term[unit]} ${unitForms[unit][form] ?? unitForms[unit].many}`;
    });
  return texts.length > 0 ? texts.join(' ') : '0 днів';
}

export function formatServiceTerm(term: InventoryServiceTerm | null): string {
  return term ? formatDuration(term) : notInServiceText;
}

export type ServiceStart = { readonly periodStart: string; readonly servedSince: string };

export type InventoryServiceState =
  | { readonly kind: 'NONE' }
  | { readonly kind: 'STORED' }
  | { readonly kind: 'IN_SERVICE'; readonly term: CalendarDuration; readonly since: string }
  | {
      readonly kind: 'WITHDRAWN';
      readonly term: CalendarDuration;
      readonly since: string;
      readonly withdrawnOn: string;
    };

export function describeServiceState(input: {
  readonly movements: readonly ServiceMovement[];
  readonly start: ServiceStart | null;
  readonly today: string;
}): InventoryServiceState {
  const period = currentServicePeriod(input.movements);
  if (!period) {
    return { kind: 'NONE' };
  }
  const start = input.start?.periodStart === period.start ? input.start : null;
  if (!start) {
    return period.end === null ? { kind: 'STORED' } : { kind: 'NONE' };
  }
  const since = start.servedSince;
  const term = calendarDifference(since, period.end ?? input.today);
  return period.end === null
    ? { kind: 'IN_SERVICE', term, since }
    : { kind: 'WITHDRAWN', term, since, withdrawnOn: period.end };
}

export function serviceStartRefusal(
  state: InventoryServiceState,
): 'ZERO_BALANCE' | 'ALREADY_IN_SERVICE' | null {
  switch (state.kind) {
    case 'STORED':
      return null;
    case 'IN_SERVICE':
      return 'ALREADY_IN_SERVICE';
    case 'NONE':
    case 'WITHDRAWN':
      return 'ZERO_BALANCE';
  }
}

export type ServiceDateInvalid = {
  readonly code: 'INVENTORY_SERVICE_DATE_INVALID';
  readonly message: string;
};

export function validateServedSince(input: {
  readonly servedSince: string;
  readonly today: string;
}): Result<string, ServiceDateInvalid> {
  // ISO calendar dates compare correctly as strings.
  const isValid = isValidCalendarDate(input.servedSince) && input.servedSince <= input.today;
  return isValid
    ? ok(input.servedSince)
    : err({ code: 'INVENTORY_SERVICE_DATE_INVALID', message: invalidServedSinceMessage });
}

export function formatServiceState(state: InventoryServiceState): string {
  switch (state.kind) {
    case 'NONE':
      return '—';
    case 'STORED':
      return 'на зберіганні';
    case 'IN_SERVICE':
      return formatDuration(state.term);
    case 'WITHDRAWN': {
      const [year, month, day] = state.withdrawnOn.split('-');
      return `${formatDuration(state.term)}, знято ${day}.${month}.${year}`;
    }
  }
}
