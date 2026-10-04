import dayjs from 'dayjs';
import { z } from 'zod';

const termInvalidMessage = 'Строк має бути цілим: років 0–100, місяців 0–11, днів 0–30';

export type ServiceTermParts = {
  readonly years: number;
  readonly months: number;
  readonly days: number;
};

/** The three form fields hold raw text; a blank one means zero. */
export type ServiceTermFieldsInput = {
  serviceYears: string;
  serviceMonths: string;
  serviceDays: string;
};

function servicePart(maximum: number) {
  return z.string().transform((text, context): number => {
    const trimmed = text.trim();
    if (trimmed === '') {
      return 0;
    }
    const value = /^\d+$/u.test(trimmed) ? Number(trimmed) : Number.NaN;
    if (!Number.isInteger(value) || value > maximum) {
      context.addIssue({ code: 'custom', message: termInvalidMessage });
      return z.NEVER;
    }
    return value;
  });
}

export const serviceTermFieldsShape = {
  serviceYears: servicePart(100),
  serviceMonths: servicePart(11),
  serviceDays: servicePart(30),
};

const serviceTermFieldsSchema = z.object(serviceTermFieldsShape);

export function serviceTermFieldDefaults(term: ServiceTermParts | null): ServiceTermFieldsInput {
  return term === null
    ? { serviceYears: '', serviceMonths: '', serviceDays: '' }
    : {
        serviceYears: String(term.years),
        serviceMonths: String(term.months),
        serviceDays: String(term.days),
      };
}

export function serviceTermPartsOf(values: {
  readonly serviceYears: number;
  readonly serviceMonths: number;
  readonly serviceDays: number;
}): ServiceTermParts {
  return { years: values.serviceYears, months: values.serviceMonths, days: values.serviceDays };
}

export function isZeroServiceTerm(parts: ServiceTermParts): boolean {
  return parts.years === 0 && parts.months === 0 && parts.days === 0;
}

export function sameServiceTerm(left: ServiceTermParts, right: ServiceTermParts): boolean {
  return left.years === right.years && left.months === right.months && left.days === right.days;
}

/**
 * «в експлуатації з ДД.ММ.РРРР» for the entered fields, or `null` while they are not a valid term.
 * Display only: it repeats the backend's date rule (today − years − months − days) for immediate
 * feedback, and the backend computes the stored date itself.
 */
export function servedSinceHint(today: string, input: ServiceTermFieldsInput): string | null {
  const parsed = serviceTermFieldsSchema.safeParse(input);
  if (!parsed.success) {
    return null;
  }
  const { serviceYears, serviceMonths, serviceDays } = parsed.data;
  return dayjs(today)
    .subtract(serviceYears * 12 + serviceMonths, 'month')
    .subtract(serviceDays, 'day')
    .format('DD.MM.YYYY');
}
