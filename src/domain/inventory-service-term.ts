import {
  addCalendarDays,
  calendarDifference,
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

export function formatServiceTerm(term: InventoryServiceTerm | null): string {
  if (!term) {
    return notInServiceText;
  }
  const texts = (['years', 'months', 'days'] as const)
    .filter((unit) => term[unit] > 0)
    .map((unit) => {
      const form = pluralRules.select(term[unit]) as 'one' | 'few' | 'many';
      return `${term[unit]} ${unitForms[unit][form] ?? unitForms[unit].many}`;
    });
  return texts.length > 0 ? texts.join(' ') : '0 днів';
}
